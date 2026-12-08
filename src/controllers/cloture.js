// src/controllers/cloture.js
// Clôturer un stage, ou annuler sa clôture. Réservé aux admins (du département du stage, ou « ALL »).
// Chaque fonction : lit la requête, vérifie, appelle le service, répond. Aucun SQL ici.
// Les routes sont branchées dans routes/stages.js (sous /api/stages/:id/...).

const clotureService = require('../services/cloture');
const { trouverStageAccessible } = require('../services/acces');
const { notifier } = require('../services/notifications');

const LONGUEUR_MAXIMALE_MOTIF = 500;

// Ce qui manque, dit comme on le lirait dans une phrase (une entrée par code du service)
const MESSAGES_MANQUES = {
  convention: 'la convention n\'est pas validée',
  rapport_final: 'le rapport final n\'est pas validé',
  attestation: 'l\'attestation n\'est pas validée',
  note_stage: 'la note de stage n\'est pas saisie',
  note_rapport: 'la note de rapport n\'est pas saisie',
  soutenance: 'la soutenance n\'a pas encore eu lieu',
};

// ===================== PETITES FONCTIONS COMMUNES =====================

function repondreErreurValidation(res, message) {
  return res.status(400).json({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: message },
  });
}

function repondreStageIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: { code: 'INTROUVABLE', message: 'Ce stage est introuvable.' },
  });
}

function repondreConflit(res, message) {
  return res.status(409).json({
    success: false,
    error: { code: 'CONFLIT', message: message },
  });
}

// Lit l'identifiant de stage de l'URL. Renvoie l'entier, ou null s'il est invalide.
function lireIdentifiantStage(req) {
  const stageId = Number(req.params.id);
  if (!Number.isInteger(stageId) || stageId <= 0) {
    return null;
  }
  return stageId;
}

// Un seul message qui dit TOUT ce qui manque, pas seulement le premier
function fabriquerMessageManques(manques) {
  const phrases = manques.map((code) => MESSAGES_MANQUES[code]);
  return 'Impossible de clôturer : ' + phrases.join(' ; ') + '.';
}

// Le motif est facultatif : absent, null ou vide veut dire « pas de motif ».
// Renvoie { erreur } si le motif est invalide, sinon { motif } (le texte nettoyé ou null).
function lireMotif(corps) {
  if (corps.motif === undefined || corps.motif === null) {
    return { motif: null };
  }
  if (typeof corps.motif !== 'string') {
    return { erreur: 'Le motif doit être du texte.' };
  }
  const texte = corps.motif.trim();
  if (texte.length > LONGUEUR_MAXIMALE_MOTIF) {
    return { erreur: 'Le motif ne doit pas dépasser 500 caractères.' };
  }
  if (texte === '') {
    return { motif: null };
  }
  return { motif: texte };
}

// ===================== LES ROUTES =====================

// PUT /api/stages/:id/cloturer   (admin)
// Les vérifications, dans cet ordre : identifiant (400), accès (404), stage en cours (409),
// puis le service vérifie les 6 conditions DANS la transaction (409 qui les liste toutes).
async function cloturer(req, res, next) {
  try {
    const stageId = lireIdentifiantStage(req);
    if (stageId === null) {
      return repondreErreurValidation(res, 'Identifiant de stage invalide.');
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (stage === null) {
      return repondreStageIntrouvable(res);
    }
    if (stage.statut !== 'en_cours') {
      return repondreConflit(res, 'Seul un stage en cours peut être clôturé.');
    }

    const resultat = await clotureService.cloturerStage(stageId, req.utilisateur.id);
    if (resultat.resultat === 'conditions') {
      return repondreConflit(res, fabriquerMessageManques(resultat.manques));
    }
    if (resultat.resultat === 'statut_change') {
      // Quelqu'un l'a clôturé entre-temps (double clic)
      return repondreConflit(res, 'Ce stage vient de changer : rechargez la page.');
    }

    // Après le COMMIT : une notification ratée n'annule jamais la clôture
    await notifier(stage.etudiant_id, 'Votre stage est clôturé.', 'etudiant.html#fin-de-stage');
    return res.json({ success: true, data: { id: stageId, statut: 'cloture' } });
  } catch (err) {
    next(err);
  }
}

// PUT /api/stages/:id/decloturer   (admin)   corps : { motif? }
// Pour un stage clôturé par erreur : il redevient « en_cours ».
// Notes, jalons, dépôts et soutenance redeviennent modifiables ; la soutenance reste « realisee »
// (l'admin peut la remettre à « planifiee » avec annuler-realisation si c'était aussi une erreur).
async function decloturer(req, res, next) {
  try {
    const stageId = lireIdentifiantStage(req);
    if (stageId === null) {
      return repondreErreurValidation(res, 'Identifiant de stage invalide.');
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (stage === null) {
      return repondreStageIntrouvable(res);
    }
    if (stage.statut !== 'cloture') {
      return repondreConflit(res, 'Ce stage n\'est pas clôturé.');
    }

    const lecture = lireMotif(req.body);
    if (lecture.erreur) {
      return repondreErreurValidation(res, lecture.erreur);
    }

    const rouvert = await clotureService.decloturerStage(stageId, req.utilisateur.id, lecture.motif);
    if (!rouvert) {
      return repondreConflit(res, 'Ce stage vient de changer : rechargez la page.');
    }

    let message = 'La clôture de votre stage a été annulée.';
    if (lecture.motif !== null) {
      message = message + ' Motif : ' + lecture.motif;
    }
    await notifier(stage.etudiant_id, message, 'etudiant.html#fin-de-stage');
    return res.json({ success: true, data: { id: stageId, statut: 'en_cours' } });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  cloturer,
  decloturer,
};