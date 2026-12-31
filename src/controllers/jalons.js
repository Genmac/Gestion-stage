// Les jalons d'un stage : lister, ajouter, modifier, supprimer, déposer un fichier, valider ou demander de revoir,
// et la liste « à traiter ».
// Chaque fonction : lit la requête, vérifie, appelle le service, notifie APRÈS le COMMIT, répond.
// Cycle d'un jalon : a_faire → (dépôt) → depose → (valider) → valide
//                                                  ↘ (à revoir, commentaire obligatoire) → a_revoir → (dépôt) → depose

const jalonsService = require('../services/jalons');
const stagesService = require('../services/stages');
const { trouverStageAccessible } = require('../services/acces');
const {
  notifier,
  notifierAdminsDuDepartement,
  decrireAuteur,
} = require('../services/notifications');
const { supprimerFichierDepose } = require('../middleware/upload');
const { dateDuJour, verifierDate, formaterDate } = require('../services/dates');
const { texteSansLettre } = require('../services/textes');

const LONGUEUR_MAX_LIBELLE = 150;
const LONGUEUR_MAX_COMMENTAIRE = 2000;

// ---------- Petits outils ----------

function repondreErreur(res, statut, code, message) {
  return res
    .status(statut)
    .json({ success: false, error: { code: code, message: message } });
}

// 404 aussi quand le jalon existe mais que l'utilisateur ne peut pas voir son stage :
// on ne révèle pas l'existence d'un dossier à quelqu'un qui n'a pas à le connaître
function repondreJalonIntrouvable(res) {
  return repondreErreur(res, 404, 'INTROUVABLE', 'Ce jalon est introuvable.');
}

function repondreStageIntrouvable(res) {
  return repondreErreur(res, 404, 'INTROUVABLE', 'Ce stage est introuvable.');
}

function repondreStagePasEnCours(res) {
  return repondreErreur(res, 409, 'CONFLIT', "Le stage n'est pas en cours.");
}

function repondreJalonModifieEntreTemps(res) {
  return repondreErreur(
    res,
    409,
    'CONFLIT',
    "Ce jalon vient d'être modifié par quelqu'un d'autre. Rechargez la page puis réessayez.",
  );
}

// L'identifiant de l'URL (/…/:id), ou null s'il n'est pas un entier positif
function lireIdentifiantDeLUrl(req) {
  const identifiant = Number(req.params.id);
  if (!Number.isInteger(identifiant) || identifiant <= 0) {
    return null;
  }
  return identifiant;
}

function nomComplet(utilisateur) {
  return `${utilisateur.prenom} ${utilisateur.nom}`;
}

// L'admin peut organiser les jalons à la place de l'encadrant (décidé le 12 décembre) :
// l'encadrant du stage est alors prévenu, pour ne pas découvrir le changement par hasard.
async function prevenirEncadrantSiAdmin(auteur, stage, message) {
  if (auteur.role !== 'admin' || stage.encadrant_id === null) {
    return;
  }
  await notifier(stage.encadrant_id, message, 'encadrant.html#etudiants');
}

// Lit le jalon, puis vérifie que l'utilisateur a le droit de voir son stage.
// Renvoie { jalon, stage }, ou null : le jalon n'existe pas OU l'utilisateur n'a pas le droit de le voir (404 dans les deux cas).
async function chargerJalonEtStage(utilisateur, jalonId) {
  const jalon = await jalonsService.lireJalon(jalonId);
  if (jalon === null) {
    return null;
  }
  const stage = await trouverStageAccessible(utilisateur, jalon.stage_id);
  if (stage === null) {
    return null;
  }
  return { jalon: jalon, stage: stage };
}

// Une date limite : une vraie date AAAA-MM-JJ, aujourd'hui ou plus tard. Message d'erreur, ou null.
function verifierDateLimite(valeur) {
  const erreur = verifierDate(valeur, 'La date limite');
  if (erreur) {
    return erreur;
  }
  // Deux dates écrites AAAA-MM-JJ se comparent comme des textes
  if (valeur.trim() < dateDuJour()) {
    return 'La date limite ne peut pas être dans le passé.';
  }
  return null;
}

// Le nom d'un jalon. Message d'erreur, ou null.
function verifierLibelle(valeur) {
  if (typeof valeur !== 'string' || valeur.trim() === '') {
    return 'Le libellé est obligatoire.';
  }
  if (valeur.trim().length > LONGUEUR_MAX_LIBELLE) {
    return `Le libellé est trop long (${LONGUEUR_MAX_LIBELLE} caractères au maximum).`;
  }
  if (texteSansLettre(valeur)) {
    return 'Le libellé doit contenir au moins une lettre.';
  }
  return null;
}

// Les champs d'un nouveau jalon. Message d'erreur, ou null.
function verifierNouveauJalon(corps) {
  const erreurLibelle = verifierLibelle(corps.libelle);
  if (erreurLibelle) {
    return erreurLibelle;
  }
  return verifierDateLimite(corps.date_limite);
}

// Les champs d'un jalon modifié. Message d'erreur, ou null.
// La date n'est vérifiée que si elle change : on doit pouvoir renommer un jalon déjà en retard
// sans être obligé de repousser sa date limite.
function verifierJalonModifie(corps, jalon) {
  const erreurLibelle = verifierLibelle(corps.libelle);
  if (erreurLibelle) {
    return erreurLibelle;
  }
  if (corps.date_limite === jalon.date_limite) {
    return null;
  }
  return verifierDateLimite(corps.date_limite);
}

// ---------- La lecture ----------

// GET /api/stages/:id/jalons
// Les jalons du stage, avec « en_retard » et leurs documents. La lecture reste possible quel que soit le statut du stage.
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
    const jalons = await jalonsService.listerJalonsDuStage(stageId);
    return res.json({ success: true, data: jalons });
  } catch (err) {
    next(err);
  }
}

// GET /api/jalons   (tous les rôles)
// Tous les jalons des stages que l'utilisateur peut voir, en une seule réponse :
// les pages encadrant et maître de stage n'ont plus à demander les jalons stage par stage.
async function listerTous(req, res, next) {
  try {
    const stageIds = await stagesService.listerIdentifiantsStagesVisibles(req.utilisateur);
    const jalons = await jalonsService.listerJalonsDesStages(stageIds);
    return res.json({ success: true, data: jalons });
  } catch (err) {
    next(err);
  }
}

// GET /api/jalons/a-traiter   (encadrant, admin)
// Les jalons déposés qui attendent SA décision. L'encadrant : rapports et jalons « autre » de ses stages.
// L'admin : les attestations (de son département, ou de toute l'école pour l'admin « ALL »).
async function listerATraiter(req, res, next) {
  try {
    const utilisateur = req.utilisateur;
    let jalons;
    if (utilisateur.role === 'encadrant') {
      jalons = await jalonsService.listerATraiterEncadrant(utilisateur.id);
    } else if (utilisateur.departement === 'ALL') {
      jalons = await jalonsService.listerATraiterAdminTous();
    } else {
      jalons = await jalonsService.listerATraiterAdminDepartement(
        utilisateur.departement_id,
      );
    }
    return res.json({ success: true, data: jalons });
  } catch (err) {
    next(err);
  }
}

// ---------- L'encadrant organise le suivi ----------

// POST /api/stages/:id/jalons   (encadrant du stage)
// corps : { libelle, date_limite }. Le type est toujours « autre » (les trois autres naissent automatiquement).
async function ajouter(req, res, next) {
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
    const messageErreur = verifierNouveauJalon(req.body);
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

    const libelle = req.body.libelle.trim();
    const dateLimite = req.body.date_limite.trim();
    const jalonId = await jalonsService.ajouterJalon(
      stageId,
      libelle,
      dateLimite,
      req.utilisateur.id,
    );

    const message = `${decrireAuteur(req.utilisateur)} a ajouté un jalon au stage : « ${libelle} », à rendre avant le ${formaterDate(dateLimite)}.`;
    await notifier(stage.etudiant_id, message, 'etudiant.html#mon-stage');
    await prevenirEncadrantSiAdmin(req.utilisateur, stage, message);

    const jalon = await jalonsService.lireJalonComplet(jalonId);
    return res.status(201).json({ success: true, data: jalon });
  } catch (err) {
    next(err);
  }
}

// Peut-on modifier ou supprimer ce jalon ? Seulement un jalon AJOUTÉ (type « autre »), pas encore validé,
// d'un stage en cours : les deux rapports et l'attestation sont nécessaires à la fin de stage.
// Répond et renvoie true si c'est refusé.
function refuserSiJalonFige(res, jalon, stage) {
  if (stage.statut !== 'en_cours') {
    repondreStagePasEnCours(res);
    return true;
  }
  if (jalon.type !== 'autre') {
    repondreErreur(
      res,
      409,
      'CONFLIT',
      'Ce jalon est créé automatiquement : seule sa date limite peut changer.',
    );
    return true;
  }
  if (jalon.statut === 'valide') {
    repondreErreur(
      res,
      409,
      'CONFLIT',
      'Ce jalon est déjà validé : il ne peut plus être modifié ni supprimé.',
    );
    return true;
  }
  return false;
}

// Le texte de la notification : on dit seulement ce qui a changé. null si rien n'a changé.
function decrireModification(auteur, jalon, libelle, dateLimite) {
  const nomChange = libelle !== jalon.libelle;
  const dateChange = dateLimite !== jalon.date_limite;
  if (nomChange && dateChange) {
    return `${decrireAuteur(auteur)} a modifié le jalon « ${jalon.libelle} » : il s'appelle maintenant « ${libelle} », à rendre avant le ${formaterDate(dateLimite)}.`;
  }
  if (nomChange) {
    return `${decrireAuteur(auteur)} a renommé le jalon « ${jalon.libelle} » en « ${libelle} ».`;
  }
  if (dateChange) {
    return `${decrireAuteur(auteur)} a changé la date limite de « ${libelle} » : ${formaterDate(dateLimite)}.`;
  }
  return null;
}

// PUT /api/jalons/:id   (encadrant du stage, admin du département)
// corps : { libelle, date_limite }. Pas de ligne d'historique : le statut ne change pas.
async function modifier(req, res, next) {
  try {
    const jalonId = lireIdentifiantDeLUrl(req);
    if (jalonId === null) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', 'Identifiant de jalon invalide.');
    }
    const chargement = await chargerJalonEtStage(req.utilisateur, jalonId);
    if (chargement === null) {
      return repondreJalonIntrouvable(res);
    }
    const { jalon, stage } = chargement;
    if (refuserSiJalonFige(res, jalon, stage)) {
      return;
    }
    const messageErreur = verifierJalonModifie(req.body, jalon);
    if (messageErreur) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', messageErreur);
    }

    const libelle = req.body.libelle.trim();
    const dateLimite = req.body.date_limite.trim();
    const change = await jalonsService.modifierJalon(jalonId, libelle, dateLimite);
    if (!change) {
      return repondreJalonModifieEntreTemps(res);
    }

    const message = decrireModification(req.utilisateur, jalon, libelle, dateLimite);
    if (message !== null) {
      await notifier(stage.etudiant_id, message, 'etudiant.html#mon-stage');
      await prevenirEncadrantSiAdmin(req.utilisateur, stage, message);
    }

    const jalonMisAJour = await jalonsService.lireJalonComplet(jalonId);
    return res.json({ success: true, data: jalonMisAJour });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/jalons/:id   (encadrant du stage, admin du département)
// Refusé dès qu'un fichier est déposé : le travail de l'étudiant n'est jamais perdu.
async function supprimer(req, res, next) {
  try {
    const jalonId = lireIdentifiantDeLUrl(req);
    if (jalonId === null) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', 'Identifiant de jalon invalide.');
    }
    const chargement = await chargerJalonEtStage(req.utilisateur, jalonId);
    if (chargement === null) {
      return repondreJalonIntrouvable(res);
    }
    const { jalon, stage } = chargement;
    if (refuserSiJalonFige(res, jalon, stage)) {
      return;
    }
    if (await jalonsService.jalonADesDocuments(jalonId)) {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        'Un fichier est déposé sur ce jalon : il ne peut pas être supprimé.',
      );
    }

    const supprime = await jalonsService.supprimerJalon(jalon, req.utilisateur.id);
    if (!supprime) {
      return repondreJalonModifieEntreTemps(res);
    }

    const message = `${decrireAuteur(req.utilisateur)} a supprimé le jalon « ${jalon.libelle} » : il n'y a plus rien à déposer.`;
    await notifier(stage.etudiant_id, message, 'etudiant.html#mon-stage');
    await prevenirEncadrantSiAdmin(req.utilisateur, stage, message);

    return res.json({ success: true, data: { id: jalonId } });
  } catch (err) {
    next(err);
  }
}

// PUT /api/jalons/:id/date-limite   (encadrant du stage, admin du département)
// Pour tous les jalons, même les automatiques (rapports, attestation).
// corps : { date_limite }. Pas de ligne d'historique : le statut ne change pas.
async function changerDateLimite(req, res, next) {
  try {
    const jalonId = lireIdentifiantDeLUrl(req);
    if (jalonId === null) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Identifiant de jalon invalide.',
      );
    }
    const messageErreur = verifierDateLimite(req.body.date_limite);
    if (messageErreur) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', messageErreur);
    }

    const chargement = await chargerJalonEtStage(req.utilisateur, jalonId);
    if (chargement === null) {
      return repondreJalonIntrouvable(res);
    }
    const { jalon, stage } = chargement;
    if (stage.statut !== 'en_cours') {
      return repondreStagePasEnCours(res);
    }
    if (jalon.statut === 'valide') {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        'Ce jalon est déjà validé : sa date limite ne peut plus changer.',
      );
    }

    const dateLimite = req.body.date_limite.trim();
    const change = await jalonsService.changerDateLimite(jalonId, dateLimite);
    if (!change) {
      return repondreJalonModifieEntreTemps(res);
    }

    const message = `${decrireAuteur(req.utilisateur)} a changé la date limite de « ${jalon.libelle} » : ${formaterDate(dateLimite)}.`;
    await notifier(stage.etudiant_id, message, 'etudiant.html#mon-stage');
    await prevenirEncadrantSiAdmin(req.utilisateur, stage, message);

    const jalonMisAJour = await jalonsService.lireJalonComplet(jalonId);
    return res.json({ success: true, data: jalonMisAJour });
  } catch (err) {
    next(err);
  }
}

// ---------- Le dépôt ----------

// Les informations du fichier déposé, telles qu'elles seront enregistrées dans « documents ».
// Le nom et le type sont coupés à la taille de leur colonne (255 et 100 caractères).
function lireFichierDepose(req) {
  return {
    nomOriginal: req.file.originalname.slice(0, 255),
    chemin: req.file.path,
    typeMime: req.file.mimetype.slice(0, 100),
    taille: req.file.size,
  };
}

// Le fichier est déjà écrit sur le disque quand on arrive au contrôleur (multer passe avant) :
// à chaque refus, on le supprime avant de répondre, sinon il resterait dans uploads/ sans aucun document.
async function refuserDepot(req, res, statut, code, message) {
  await supprimerFichierDepose(req);
  return repondreErreur(res, statut, code, message);
}

// Les notifications d'un dépôt (après le COMMIT).
// Attestation : les admins du département du stage. Rapport ou jalon « autre » : l'encadrant du stage.
async function notifierDepot(stage, jalon, etudiant, auteur) {
  const nomEtudiant = nomComplet(etudiant);
  // Un dépôt fait par l'admin à la place de quelqu'un : l'étudiant est prévenu (décidé le 12 décembre)
  if (auteur.role === 'admin') {
    await notifier(
      stage.etudiant_id,
      `${decrireAuteur(auteur)} a déposé « ${jalon.libelle} » sur votre stage.`,
      'etudiant.html#mon-stage',
    );
  }
  if (jalon.type === 'attestation') {
    await notifierAdminsDuDepartement(
      stage.etudiant_departement_id,
      `L'attestation de fin de stage de ${nomEtudiant} a été déposée : elle est à valider.`,
      'admin.html#stages',
    );
    return;
  }
  if (stage.encadrant_id !== null) {
    await notifier(
      stage.encadrant_id,
      `${nomEtudiant} a déposé « ${jalon.libelle} » : il est à relire.`,
      'encadrant.html#suivi',
    );
  }
}

// POST /api/jalons/:id/depot   (étudiant du stage ; pour l'attestation : l'étudiant OU le maître de stage)
// Le fichier est dans le champ « fichier » (multipart).
async function deposer(req, res, next) {
  try {
    const jalonId = lireIdentifiantDeLUrl(req);
    if (jalonId === null) {
      return refuserDepot(
        req,
        res,
        400,
        'VALIDATION_ERROR',
        'Identifiant de jalon invalide.',
      );
    }
    if (!req.file) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Le fichier est obligatoire : envoyez-le dans le champ « fichier ».',
      );
    }

    const chargement = await chargerJalonEtStage(req.utilisateur, jalonId);
    if (chargement === null) {
      return refuserDepot(
        req,
        res,
        404,
        'INTROUVABLE',
        'Ce jalon est introuvable.',
      );
    }
    const { jalon, stage } = chargement;

    // Le maître de stage ne dépose que l'attestation
    if (
      req.utilisateur.role === 'maitre_stage' &&
      jalon.type !== 'attestation'
    ) {
      return refuserDepot(
        req,
        res,
        403,
        'ACCES_REFUSE',
        "Le maître de stage ne dépose que l'attestation de fin de stage.",
      );
    }
    if (stage.statut !== 'en_cours') {
      return refuserDepot(
        req,
        res,
        409,
        'CONFLIT',
        "Le stage n'est pas en cours.",
      );
    }
    if (jalon.statut !== 'a_faire' && jalon.statut !== 'a_revoir') {
      return refuserDepot(
        req,
        res,
        409,
        'CONFLIT',
        'Ce document a déjà été déposé.',
      );
    }

    // On lit le nom de l'étudiant AVANT la transaction : une erreur de lecture ne doit pas arriver après le COMMIT
    const etudiant = await stagesService.trouverIdentiteUtilisateur(
      stage.etudiant_id,
    );
    const depose = await jalonsService.deposerDocument(
      jalon,
      lireFichierDepose(req),
      req.utilisateur.id,
    );
    if (!depose) {
      return refuserDepot(
        req,
        res,
        409,
        'CONFLIT',
        'Ce document a déjà été déposé.',
      );
    }

    // Le fichier appartient maintenant à la base : si une erreur survenait plus loin,
    // gererErreurUpload ne doit surtout plus le supprimer.
    req.file = null;

    await notifierDepot(stage, jalon, etudiant, req.utilisateur);

    const jalonMisAJour = await jalonsService.lireJalonComplet(jalonId);
    return res.json({ success: true, data: jalonMisAJour });
  } catch (err) {
    next(err);
  }
}

// ---------- La décision ----------

// Qui décide : l'admin pour l'attestation, l'encadrant du stage pour tout le reste
// (la règle d'accès garantit déjà que c'est SON stage).
// L'attestation est décidée par l'admin ; les autres jalons par l'encadrant, ou par l'admin à sa place
// (décidé le 12 décembre : l'admin peut tout faire à la place des autres).
function peutDecider(utilisateur, jalon) {
  if (utilisateur.role === 'admin') {
    return true;
  }
  return jalon.type !== 'attestation' && utilisateur.role === 'encadrant';
}

// Le texte du commentaire sans espaces autour, ou null s'il est absent ou vide
function nettoyerCommentaire(valeur) {
  if (typeof valeur !== 'string' || valeur.trim() === '') {
    return null;
  }
  return valeur.trim();
}

// « À revoir » quand la date limite est déjà passée : il faut donner une nouvelle date (décidé le 27 décembre),
// sinon l'étudiant serait « en retard » à la seconde où on lui renvoie son rapport.
// Tant que la date n'est pas passée, elle reste valable : la nouvelle date est alors facultative.
// Renvoie un message d'erreur, ou null.
function verifierNouvelleDate(jalon, nouvelleDate) {
  const datePassee = jalon.date_limite < dateDuJour();
  if (!nouvelleDate && datePassee) {
    return 'La date limite est passée : donnez une nouvelle date limite pour la nouvelle version.';
  }
  if (!nouvelleDate) {
    return null;
  }
  return verifierDateLimite(nouvelleDate);
}

// Les notifications d'une décision (après le COMMIT) : l'étudiant est prévenu
async function notifierDecision(
  stage,
  jalon,
  auteur,
  nouveauStatut,
  commentaire,
  nouvelleDate,
) {
  let message = `${decrireAuteur(auteur)} a validé « ${jalon.libelle} ».`;
  if (nouveauStatut === 'a_revoir') {
    message = `${decrireAuteur(auteur)} a demandé de revoir « ${jalon.libelle} » : ${commentaire}`;
  }
  if (nouvelleDate !== null) {
    message = `${message} (nouvelle date limite : ${formaterDate(nouvelleDate)})`;
  }
  await notifier(stage.etudiant_id, message, 'etudiant.html#mon-stage');
  // Un rapport décidé par l'admin à la place de l'encadrant : l'encadrant est prévenu aussi
  if (jalon.type !== 'attestation') {
    await prevenirEncadrantSiAdmin(auteur, stage, message);
  }
}

// Le travail commun de « valider » et « à revoir » : seul le nouveau statut et l'obligation du commentaire changent.
async function decider(req, res, next, nouveauStatut) {
  try {
    const jalonId = lireIdentifiantDeLUrl(req);
    if (jalonId === null) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Identifiant de jalon invalide.',
      );
    }
    const corps = req.body;
    if (
      corps.commentaire !== undefined &&
      corps.commentaire !== null &&
      typeof corps.commentaire !== 'string'
    ) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Le commentaire doit être un texte.',
      );
    }
    const commentaire = nettoyerCommentaire(corps.commentaire);
    if (commentaire !== null && commentaire.length > LONGUEUR_MAX_COMMENTAIRE) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        `Le commentaire ne doit pas dépasser ${LONGUEUR_MAX_COMMENTAIRE} caractères.`,
      );
    }
    if (nouveauStatut === 'a_revoir' && commentaire === null) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Le commentaire est obligatoire pour demander une révision.',
      );
    }

    const chargement = await chargerJalonEtStage(req.utilisateur, jalonId);
    if (chargement === null) {
      return repondreJalonIntrouvable(res);
    }
    const { jalon, stage } = chargement;

    if (!peutDecider(req.utilisateur, jalon)) {
      if (jalon.type === 'attestation') {
        return repondreErreur(
          res,
          403,
          'ACCES_REFUSE',
          "Seule l'administration valide l'attestation de fin de stage.",
        );
      }
      return repondreErreur(
        res,
        403,
        'ACCES_REFUSE',
        "Seul l'encadrant du stage décide de ce jalon.",
      );
    }
    if (stage.statut !== 'en_cours') {
      return repondreStagePasEnCours(res);
    }
    if (jalon.statut !== 'depose') {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        "Ce jalon n'attend pas de décision : aucun document n'a été déposé.",
      );
    }

    // La nouvelle date ne concerne que « à revoir » : valider ne change jamais la date limite
    let nouvelleDate = null;
    if (nouveauStatut === 'a_revoir') {
      const erreurDate = verifierNouvelleDate(jalon, corps.date_limite);
      if (erreurDate !== null) {
        return repondreErreur(res, 400, 'VALIDATION_ERROR', erreurDate);
      }
      nouvelleDate = corps.date_limite ? corps.date_limite.trim() : null;
    }

    const decide = await jalonsService.deciderJalon(
      jalon,
      nouveauStatut,
      commentaire,
      nouvelleDate,
      req.utilisateur.id,
    );
    if (!decide) {
      return repondreJalonModifieEntreTemps(res);
    }

    await notifierDecision(
      stage,
      jalon,
      req.utilisateur,
      nouveauStatut,
      commentaire,
      nouvelleDate,
    );

    const jalonMisAJour = await jalonsService.lireJalonComplet(jalonId);
    return res.json({ success: true, data: jalonMisAJour });
  } catch (err) {
    next(err);
  }
}

// PUT /api/jalons/:id/valider   (encadrant ; admin pour l'attestation)   corps : { commentaire? }
async function valider(req, res, next) {
  return decider(req, res, next, 'valide');
}

// PUT /api/jalons/:id/a-revoir   (encadrant ; admin pour l'attestation)   corps : { commentaire, date_limite? }
// commentaire obligatoire ; date_limite obligatoire si la date limite actuelle est passée
async function aRevoir(req, res, next) {
  return decider(req, res, next, 'a_revoir');
}

module.exports = {
  lister,
  listerTous,
  listerATraiter,
  ajouter,
  changerDateLimite,
  modifier,
  supprimer,
  deposer,
  valider,
  aRevoir,
};
