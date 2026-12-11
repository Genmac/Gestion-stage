// src/controllers/evaluations.js
// Les deux notes de fin de stage : la note de stage (maître de stage, avec un niveau par critère)
// et la note de rapport (encadrant). Chaque fonction : lit la requête, vérifie, appelle le service,
// répond. Aucun SQL ici.

const evaluationsService = require('../services/evaluations');
const authService = require('../services/auth');
const { trouverStageAccessible } = require('../services/acces');
const { notifier, notifierAdminsDuDepartement } = require('../services/notifications');

const LONGUEUR_MAXIMALE_APPRECIATION = 2000;
const NIVEAUX_AUTORISES = ['insuffisant', 'passable', 'assez_bien', 'bien', 'tres_bien'];

// ===================== PETITES FONCTIONS COMMUNES =====================

function repondreIdentifiantInvalide(res) {
  return res.status(400).json({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: 'Identifiant de stage invalide.' },
  });
}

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
  const stageId = Number(req.params.stageId);
  if (!Number.isInteger(stageId) || stageId <= 0) {
    return null;
  }
  return stageId;
}

// « 14.5 » s'écrit « 14,5 » dans les messages destinés aux utilisateurs.
function formaterNote(note) {
  return String(note).replace('.', ',');
}

// ===================== VÉRIFICATION DES CHAMPS =====================
// Chaque fonction renvoie un message d'erreur en français, ou null si tout va bien.

// La note doit être un VRAI nombre (pas une chaîne « 15 »), entre 0 et 20, avec deux décimales au plus.
// Number(note.toFixed(2)) === note : 15.555 devient 15.56, différent de 15.555, donc refusé.
function verifierNote(corps) {
  const note = corps.note;
  if (typeof note !== 'number' || !Number.isFinite(note) || note < 0 || note > 20 || Number(note.toFixed(2)) !== note) {
    return 'La note doit être un nombre entre 0 et 20, avec deux décimales au plus.';
  }
  return null;
}

// L'appréciation est facultative : absente, null ou vide veut dire « pas d'appréciation ».
function verifierAppreciation(corps) {
  if (corps.appreciation === undefined || corps.appreciation === null) {
    return null;
  }
  if (typeof corps.appreciation !== 'string') {
    return 'L\'appréciation doit être du texte.';
  }
  if (corps.appreciation.trim().length > LONGUEUR_MAXIMALE_APPRECIATION) {
    return 'L\'appréciation ne doit pas dépasser 2000 caractères.';
  }
  return null;
}

function preparerAppreciation(corps) {
  if (corps.appreciation === undefined || corps.appreciation === null) {
    return null;
  }
  const texte = corps.appreciation.trim();
  if (texte === '') {
    return null;
  }
  return texte;
}

// Cherche un critère par son libellé dans la liste du département. Renvoie le critère, ou null.
function trouverCritere(criteres, libelle) {
  for (const critere of criteres) {
    if (critere.libelle === libelle) {
      return critere;
    }
  }
  return null;
}

// Les niveaux de la note de stage : EXACTEMENT un niveau pour CHAQUE critère du département du stage.
// Pas de critère inconnu, pas de doublon, pas de niveau hors de la liste fixe.
// Un département sans aucun critère n'envoie aucun niveau : l'évaluation n'est jamais bloquée.
function verifierNiveaux(niveauxEnvoyes, criteres) {
  let liste = niveauxEnvoyes;
  if (liste === undefined || liste === null) {
    liste = [];
  }
  if (!Array.isArray(liste)) {
    return 'Les niveaux doivent être envoyés sous forme de liste.';
  }

  if (criteres.length === 0) {
    if (liste.length > 0) {
      return 'Ce département n\'a aucun critère d\'évaluation : n\'envoyez pas de niveaux.';
    }
    return null;
  }

  const libellesVus = [];
  for (const element of liste) {
    if (typeof element !== 'object' || element === null || typeof element.critere !== 'string' || typeof element.niveau !== 'string') {
      return 'Chaque niveau doit contenir un critère et un niveau.';
    }
    const libelle = element.critere.trim();
    if (trouverCritere(criteres, libelle) === null) {
      return 'Le critère « ' + libelle + ' » n\'existe pas dans le département du stage.';
    }
    if (libellesVus.includes(libelle)) {
      return 'Le critère « ' + libelle + ' » est présent deux fois.';
    }
    if (!NIVEAUX_AUTORISES.includes(element.niveau)) {
      return 'Niveau invalide pour le critère « ' + libelle + ' » : choisissez parmi insuffisant, passable, assez_bien, bien, tres_bien.';
    }
    libellesVus.push(libelle);
  }

  for (const critere of criteres) {
    if (!libellesVus.includes(critere.libelle)) {
      return 'Il manque le niveau du critère « ' + critere.libelle + ' ».';
    }
  }
  return null;
}

// Les niveaux sont enregistrés dans l'ordre des critères (ceux du formulaire), quel que soit l'ordre d'envoi.
// À appeler seulement après verifierNiveaux.
function ordonnerNiveaux(niveauxEnvoyes, criteres) {
  const resultat = [];
  for (const critere of criteres) {
    for (const element of niveauxEnvoyes) {
      if (element.critere.trim() === critere.libelle) {
        resultat.push({ critere: critere.libelle, niveau: element.niveau });
      }
    }
  }
  return resultat;
}

// ===================== LECTURE =====================

// Une note prête à renvoyer : nombre (PostgreSQL envoie les NUMERIC en texte), appréciation, date, auteur.
// niveaux : la liste pour la note de stage, null pour la note de rapport (qui n'a pas de niveaux).
function presenterNote(evaluation, niveaux) {
  const note = {
    note: Number(evaluation.note),
    appreciation: evaluation.appreciation,
    saisie_le: evaluation.saisie_le,
    saisie_par_nom: evaluation.saisie_par_nom,
  };
  if (niveaux !== null) {
    note.niveaux = niveaux;
  }
  return note;
}

// Lit une note (avec ses niveaux pour la note de stage). Renvoie null si elle n'est pas saisie.
async function chargerNote(stageId, departementId, type) {
  const evaluation = await evaluationsService.lireEvaluation(stageId, type);
  if (evaluation === null) {
    return null;
  }
  if (type === 'stage') {
    const niveaux = await evaluationsService.listerNiveaux(evaluation.id, departementId);
    return presenterNote(evaluation, niveaux);
  }
  return presenterNote(evaluation, null);
}

// GET /api/evaluations/:stageId
// Tous les rôles qui ont accès au stage : l'étudiant voit donc ses deux notes dès leur saisie.
async function lire(req, res, next) {
  try {
    const stageId = lireIdentifiantStage(req);
    if (stageId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (stage === null) {
      return repondreStageIntrouvable(res);
    }

    const departementId = stage.etudiant_departement_id;
    const criteres = await evaluationsService.listerCriteresDuDepartement(departementId);
    const noteStage = await chargerNote(stage.id, departementId, 'stage');
    const noteRapport = await chargerNote(stage.id, departementId, 'rapport');

    return res.json({
      success: true,
      data: { criteres: criteres, note_stage: noteStage, note_rapport: noteRapport },
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/evaluations/a-traiter   (maître de stage ou encadrant)
// Les notes que la personne connectée doit encore saisir.
async function listerATraiter(req, res, next) {
  try {
    let stages;
    if (req.utilisateur.role === 'maitre_stage') {
      stages = await evaluationsService.listerNotesAFaireMaitreStage(req.utilisateur.id);
    } else {
      stages = await evaluationsService.listerNotesAFaireEncadrant(req.utilisateur.id);
    }
    return res.json({ success: true, data: stages });
  } catch (err) {
    next(err);
  }
}

// ===================== SAISIE =====================

// Prévient l'étudiant (à chaque saisie ou modification : il voit ses notes), et les admins du
// département quand la deuxième note vient d'être créée : la soutenance peut alors être planifiée.
async function prevenirApresSaisie(stage, type, resultat, auteur, note) {
  let libelleNote = 'note de rapport';
  if (type === 'stage') {
    libelleNote = 'note de stage';
  }
  let verbe = 'modifié';
  if (resultat.creation) {
    verbe = 'saisi';
  }
  const nomAuteur = auteur.prenom + ' ' + auteur.nom;

  await notifier(
    stage.etudiant_id,
    nomAuteur + ' a ' + verbe + ' votre ' + libelleNote + ' : ' + formaterNote(note) + '/20.',
    'etudiant.html#fin-de-stage'
  );

  if (resultat.creation && resultat.lesDeuxNotesSaisies) {
    const etudiant = await authService.trouverUtilisateurParId(stage.etudiant_id);
    await notifierAdminsDuDepartement(
      stage.etudiant_departement_id,
      'Les deux notes de ' + etudiant.prenom + ' ' + etudiant.nom + ' sont saisies : la soutenance peut être planifiée.',
      'admin.html#soutenances'
    );
  }
}

// La saisie, commune aux deux notes (type = 'stage' ou 'rapport'). Les vérifications, dans cet ordre :
// identifiant (400), accès (404), stage en cours (409), rapport final validé pour la note de rapport (409),
// note et appréciation (400), niveaux pour la note de stage (400).
async function saisirNote(req, res, next, type) {
  try {
    const stageId = lireIdentifiantStage(req);
    if (stageId === null) {
      return repondreIdentifiantInvalide(res);
    }

    // La règle d'accès garantit déjà que c'est SON stage (maître de stage ou encadrant du stage)
    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (stage === null) {
      return repondreStageIntrouvable(res);
    }

    if (stage.statut === 'cloture') {
      return repondreConflit(res, 'Le stage est clôturé : la note ne peut plus être modifiée.');
    }
    if (stage.statut !== 'en_cours') {
      return repondreConflit(res, 'Le stage n\'est pas en cours : la note ne peut pas être saisie.');
    }

    if (type === 'rapport') {
      const statutRapport = await evaluationsService.lireStatutRapportFinal(stage.id);
      if (statutRapport !== 'valide') {
        return repondreConflit(res, 'La note de rapport pourra être saisie quand le rapport final sera validé.');
      }
    }

    const corps = req.body;
    const messageNote = verifierNote(corps);
    if (messageNote !== null) {
      return repondreErreurValidation(res, messageNote);
    }
    const messageAppreciation = verifierAppreciation(corps);
    if (messageAppreciation !== null) {
      return repondreErreurValidation(res, messageAppreciation);
    }

    let niveaux = [];
    if (type === 'stage') {
      const criteres = await evaluationsService.listerCriteresDuDepartement(stage.etudiant_departement_id);
      const messageNiveaux = verifierNiveaux(corps.niveaux, criteres);
      if (messageNiveaux !== null) {
        return repondreErreurValidation(res, messageNiveaux);
      }
      niveaux = ordonnerNiveaux(corps.niveaux || [], criteres);
    }

    let titreHistorique = 'Note de rapport';
    if (type === 'stage') {
      titreHistorique = 'Note de stage';
    }
    const commentaire = titreHistorique + ' : ' + formaterNote(corps.note) + '/20';

    const resultat = await evaluationsService.enregistrerNote(
      stage.id, type, req.utilisateur.id, corps.note, preparerAppreciation(corps), niveaux, commentaire
    );
    if (resultat === null) {
      // Le stage a été clôturé entre la vérification et l'écriture
      return repondreConflit(res, 'Le stage n\'est plus en cours : la note n\'a pas été enregistrée.');
    }

    // Après le COMMIT : une notification ratée n'annule jamais la saisie
    await prevenirApresSaisie(stage, type, resultat, req.utilisateur, corps.note);

    const noteEnregistree = await chargerNote(stage.id, stage.etudiant_departement_id, type);
    let statut = 200;
    if (resultat.creation) {
      statut = 201;
    }
    return res.status(statut).json({ success: true, data: noteEnregistree });
  } catch (err) {
    // 23505 : deux envois en même temps ont tous deux cru que la note n'existait pas ;
    // l'index unique (stage_id, type) a arrêté le second.
    if (err.code === '23505') {
      return repondreConflit(res, 'Cette note vient d\'être enregistrée : rechargez la page.');
    }
    next(err);
  }
}

// PUT /api/evaluations/:stageId/note-stage   (maître de stage)
// corps : { note, appreciation?, niveaux: [ { critere, niveau }, … ] }
function saisirNoteStage(req, res, next) {
  return saisirNote(req, res, next, 'stage');
}

// PUT /api/evaluations/:stageId/note-rapport   (encadrant)
// corps : { note, appreciation? }
function saisirNoteRapport(req, res, next) {
  return saisirNote(req, res, next, 'rapport');
}

module.exports = {
  lire,
  listerATraiter,
  saisirNoteStage,
  saisirNoteRapport,
};