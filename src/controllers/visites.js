// Les visites de suivi de l'encadrant : lister, planifier, réaliser (avec compte rendu), annuler.
// Une visite n'a que sa date et son mode. Une visite réalisée est figée : son compte rendu ne se modifie plus.
// Chaque fonction : lit la requête, vérifie, appelle le service, notifie APRÈS le COMMIT, répond.

const visitesService = require('../services/visites');
const stagesService = require('../services/stages');
const { trouverStageAccessible } = require('../services/acces');
const { notifier, decrireAuteur } = require('../services/notifications');
const { dateDuJour, verifierDate, formaterDate } = require('../services/dates');

const LONGUEUR_MAX_COMPTE_RENDU = 4000;
const LONGUEUR_MAX_MOTIF = 1000;

function repondreErreur(res, statut, code, message) {
  return res
    .status(statut)
    .json({ success: false, error: { code: code, message: message } });
}

function repondreStageIntrouvable(res) {
  return repondreErreur(res, 404, 'INTROUVABLE', 'Ce stage est introuvable.');
}

// 404 aussi quand la visite existe mais que l'utilisateur ne peut pas voir son stage
function repondreVisiteIntrouvable(res) {
  return repondreErreur(
    res,
    404,
    'INTROUVABLE',
    'Cette visite est introuvable.',
  );
}

function repondreStagePasEnCours(res) {
  return repondreErreur(res, 409, 'CONFLIT', "Le stage n'est pas en cours.");
}

function repondreVisiteModifieeEntreTemps(res) {
  return repondreErreur(
    res,
    409,
    'CONFLIT',
    "Cette visite vient d'être modifiée par quelqu'un d'autre. Rechargez la page puis réessayez.",
  );
}

function lireIdentifiantDeLUrl(req) {
  const identifiant = Number(req.params.id);
  if (!Number.isInteger(identifiant) || identifiant <= 0) {
    return null;
  }
  return identifiant;
}

// « sur place » ou « à distance », pour les messages
function libelleDuMode(mode) {
  if (mode === 'sur_place') {
    return 'sur place';
  }
  return 'à distance';
}

// Lit la visite, puis vérifie que l'utilisateur a le droit de voir son stage.
// Renvoie { visite, stage }, ou null : la visite n'existe pas OU l'utilisateur n'a pas le droit de la voir (404 dans les deux cas).
async function chargerVisiteEtStage(utilisateur, visiteId) {
  const visite = await visitesService.lireVisite(visiteId);
  if (visite === null) {
    return null;
  }
  const stage = await trouverStageAccessible(utilisateur, visite.stage_id);
  if (stage === null) {
    return null;
  }
  return { visite: visite, stage: stage };
}

// Prévient l'étudiant ET le maître de stage. Le stage peut ne pas avoir encore de maître de stage avec un compte
// (maitre_stage_id à NULL) : dans ce cas on ne le prévient pas, sans erreur.
// L'admin peut gérer les visites à la place de l'encadrant (décidé le 12 décembre) : l'encadrant est alors prévenu
async function prevenirEncadrantSiAdmin(auteur, stage, message) {
  if (auteur.role !== 'admin' || stage.encadrant_id === null) {
    return;
  }
  await notifier(stage.encadrant_id, message, 'encadrant.html#suivi');
}

async function notifierEtudiantEtMaitreStage(stage, message) {
  await notifier(stage.etudiant_id, message, 'etudiant.html#mon-stage');
  if (stage.maitre_stage_id !== null) {
    await notifier(
      stage.maitre_stage_id,
      message,
      'maitre-stage.html#stagiaires',
    );
  }
}

// ---------- La lecture ----------

// GET /api/visites   (tous les rôles)
// Toutes les visites des stages que l'utilisateur peut voir, en une seule réponse.
async function listerToutes(req, res, next) {
  try {
    const stageIds = await stagesService.listerIdentifiantsStagesVisibles(req.utilisateur);
    const visites = await visitesService.listerVisitesDesStages(stageIds);
    return res.json({ success: true, data: visites });
  } catch (err) {
    next(err);
  }
}

// GET /api/stages/:id/visites   (tout rôle qui a le droit de voir le stage)
async function lister(req, res, next) {
  try {
    const stageId = lireIdentifiantDeLUrl(req);
    if (stageId === null) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Identifiant de stage invalide.',
      );
    }
    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (stage === null) {
      return repondreStageIntrouvable(res);
    }
    const visites = await visitesService.listerVisitesDuStage(stageId);
    return res.json({ success: true, data: visites });
  } catch (err) {
    next(err);
  }
}

// ---------- Les écritures (l'encadrant du stage) ----------

// Les champs d'une visite à planifier : le mode exact, une vraie date, aujourd'hui ou plus tard. Message d'erreur, ou null.
function verifierNouvelleVisite(corps) {
  if (corps.mode !== 'sur_place' && corps.mode !== 'a_distance') {
    return 'Le mode doit être « sur_place » ou « a_distance ».';
  }
  const erreur = verifierDate(corps.date_visite, 'La date de la visite');
  if (erreur) {
    return erreur;
  }
  if (corps.date_visite.trim() < dateDuJour()) {
    return 'La date de la visite ne peut pas être dans le passé.';
  }
  return null;
}

// POST /api/stages/:id/visites   corps : { date_visite, mode }
async function planifier(req, res, next) {
  try {
    const stageId = lireIdentifiantDeLUrl(req);
    if (stageId === null) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Identifiant de stage invalide.',
      );
    }
    const messageErreur = verifierNouvelleVisite(req.body);
    if (messageErreur) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', messageErreur);
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (stage === null) {
      return repondreStageIntrouvable(res);
    }
    if (stage.statut !== 'en_cours') {
      return repondreStagePasEnCours(res);
    }
    // La visite est faite par l'encadrant du stage : sans encadrant, pas de visite
    if (stage.encadrant_id === null) {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        'Ce stage n\'a pas encore d\'encadrant : affectez-en un avant de planifier une visite.',
      );
    }

    const dateVisite = req.body.date_visite.trim();
    const visiteId = await visitesService.planifierVisite(
      stageId,
      dateVisite,
      req.body.mode,
      stage.encadrant_id,
      req.utilisateur.id,
    );

    const message = `${decrireAuteur(req.utilisateur)} a planifié une visite de suivi le ${formaterDate(dateVisite)} (${libelleDuMode(req.body.mode)}).`;
    await notifierEtudiantEtMaitreStage(stage, message);
    await prevenirEncadrantSiAdmin(req.utilisateur, stage, message);

    const visite = await visitesService.lireVisite(visiteId);
    return res.status(201).json({ success: true, data: visite });
  } catch (err) {
    next(err);
  }
}

// PUT /api/visites/:id/realiser   corps : { compte_rendu } obligatoire
// Refusé si la visite est encore dans le futur. Aucune notification : le compte rendu est destiné à l'encadrant.
async function realiser(req, res, next) {
  try {
    const visiteId = lireIdentifiantDeLUrl(req);
    if (visiteId === null) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Identifiant de visite invalide.',
      );
    }
    if (
      typeof req.body.compte_rendu !== 'string' ||
      req.body.compte_rendu.trim() === ''
    ) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Le compte rendu est obligatoire.',
      );
    }
    if (req.body.compte_rendu.trim().length > LONGUEUR_MAX_COMPTE_RENDU) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        `Le compte rendu ne doit pas dépasser ${LONGUEUR_MAX_COMPTE_RENDU} caractères.`,
      );
    }

    const chargement = await chargerVisiteEtStage(req.utilisateur, visiteId);
    if (chargement === null) {
      return repondreVisiteIntrouvable(res);
    }
    const { visite, stage } = chargement;
    if (stage.statut !== 'en_cours') {
      return repondreStagePasEnCours(res);
    }
    if (visite.statut !== 'planifiee') {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        "Cette visite n'est plus planifiée : elle ne peut plus être modifiée.",
      );
    }
    // Deux dates écrites AAAA-MM-JJ se comparent comme des textes
    if (visite.date_visite > dateDuJour()) {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        "Cette visite n'a pas encore eu lieu.",
      );
    }

    const realisee = await visitesService.realiserVisite(
      visite,
      req.body.compte_rendu.trim(),
      req.utilisateur.id,
    );
    if (!realisee) {
      return repondreVisiteModifieeEntreTemps(res);
    }
    await prevenirEncadrantSiAdmin(
      req.utilisateur,
      stage,
      `${decrireAuteur(req.utilisateur)} a enregistré le compte rendu de la visite du ${formaterDate(visite.date_visite)}.`,
    );

    const visiteMiseAJour = await visitesService.lireVisite(visiteId);
    return res.json({ success: true, data: visiteMiseAJour });
  } catch (err) {
    next(err);
  }
}

// PUT /api/visites/:id/annuler   corps : { motif } facultatif (il va dans l'historique et dans la notification)
async function annuler(req, res, next) {
  try {
    const visiteId = lireIdentifiantDeLUrl(req);
    if (visiteId === null) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Identifiant de visite invalide.',
      );
    }
    const motifDonne = req.body.motif;
    if (
      motifDonne !== undefined &&
      motifDonne !== null &&
      typeof motifDonne !== 'string'
    ) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Le motif doit être un texte.',
      );
    }
    if (typeof motifDonne === 'string' && motifDonne.trim().length > LONGUEUR_MAX_MOTIF) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        `Le motif ne doit pas dépasser ${LONGUEUR_MAX_MOTIF} caractères.`,
      );
    }

    const chargement = await chargerVisiteEtStage(req.utilisateur, visiteId);
    if (chargement === null) {
      return repondreVisiteIntrouvable(res);
    }
    const { visite, stage } = chargement;
    if (stage.statut !== 'en_cours') {
      return repondreStagePasEnCours(res);
    }
    if (visite.statut !== 'planifiee') {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        "Cette visite n'est plus planifiée : elle ne peut plus être annulée.",
      );
    }

    let motif = null;
    if (typeof motifDonne === 'string' && motifDonne.trim() !== '') {
      motif = motifDonne.trim();
    }
    const annulee = await visitesService.annulerVisite(
      visite,
      motif,
      req.utilisateur.id,
    );
    if (!annulee) {
      return repondreVisiteModifieeEntreTemps(res);
    }

    let message = `${decrireAuteur(req.utilisateur)} a annulé la visite de suivi du ${formaterDate(visite.date_visite)}.`;
    if (motif !== null) {
      message = `${message} Motif : ${motif}`;
    }
    await notifierEtudiantEtMaitreStage(stage, message);
    await prevenirEncadrantSiAdmin(req.utilisateur, stage, message);

    const visiteMiseAJour = await visitesService.lireVisite(visiteId);
    return res.json({ success: true, data: visiteMiseAJour });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listerToutes,
  lister,
  planifier,
  realiser,
  annuler,
};
