// src/controllers/evaluations.js
// Les deux notes de fin de stage (décidé le 12 décembre) :
//   - la note de stage, saisie par le maître de stage : un niveau par critère (ceux du département,
//     plus ceux qu'il ajoute pour cette fiche), les missions réalisées, la note et l'appréciation ;
//   - la note du jury, saisie par l'encadrant après la soutenance : la note, l'appréciation et le titre
//     décerné. La mention se calcule à partir de la note : elle n'est pas enregistrée.
// La note de rapport n'existe plus. Chaque fonction : lit la requête, vérifie, appelle le service,
// répond. Aucun SQL ici.

const evaluationsService = require('../services/evaluations');
const authService = require('../services/auth');
const stagesService = require('../services/stages');
const { trouverStageAccessible } = require('../services/acces');
const { notifier, notifierAdminsDuDepartement, decrireAuteur } = require('../services/notifications');
const { noterErreur } = require('../services/journal');

const LONGUEUR_MAXIMALE_APPRECIATION = 2000;
const LONGUEUR_MAXIMALE_MISSIONS = 4000;
const LONGUEUR_MAXIMALE_TITRE = 300;
const LONGUEUR_MAXIMALE_CRITERE = 100;        // la taille de la colonne evaluation_niveaux.critere
const NOMBRE_MAXIMAL_CRITERES_AJOUTES = 10;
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

// Le nom de la note dans les messages et l'historique.
function nommerNote(type) {
  if (type === 'stage') {
    return 'note de stage';
  }
  return 'note du jury';
}

// La mention, calculée à partir de la note du jury (décidé le 12 décembre).
// On ne l'enregistre pas : si la note change, la mention suit toute seule.
function calculerMention(note) {
  if (note >= 18) {
    return 'Excellent';
  }
  if (note >= 16) {
    return 'Très bien';
  }
  if (note >= 14) {
    return 'Bien';
  }
  if (note >= 12) {
    return 'Assez bien';
  }
  if (note >= 10) {
    return 'Passable';
  }
  return 'Ajourné';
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

// Un texte facultatif (appréciation, missions réalisées, titre décerné) :
// absent, null ou vide veut dire « rien ». nomDuChamp sert au message, par exemple « L'appréciation ».
function verifierTexteFacultatif(valeur, nomDuChamp, longueurMaximale) {
  if (valeur === undefined || valeur === null) {
    return null;
  }
  if (typeof valeur !== 'string') {
    return nomDuChamp + ' doit être du texte.';
  }
  if (valeur.trim().length > longueurMaximale) {
    return nomDuChamp + ' ne doit pas dépasser ' + longueurMaximale + ' caractères.';
  }
  return null;
}

// À appeler après verifierTexteFacultatif : renvoie le texte nettoyé, ou null s'il est vide.
function preparerTexte(valeur) {
  if (valeur === undefined || valeur === null) {
    return null;
  }
  const texte = valeur.trim();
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

// Un élément de la liste des niveaux : { critere, niveau }, avec un libellé non vide et un niveau connu.
function verifierElementNiveau(element) {
  if (typeof element !== 'object' || element === null || typeof element.critere !== 'string' || typeof element.niveau !== 'string') {
    return 'Chaque niveau doit contenir un critère et un niveau.';
  }
  const libelle = element.critere.trim();
  if (libelle === '') {
    return 'Le nom d\'un critère ne peut pas être vide.';
  }
  if (libelle.length > LONGUEUR_MAXIMALE_CRITERE) {
    return 'Le nom d\'un critère ne doit pas dépasser 100 caractères.';
  }
  if (!NIVEAUX_AUTORISES.includes(element.niveau)) {
    return 'Niveau invalide pour le critère « ' + libelle + ' » : choisissez parmi insuffisant, passable, assez_bien, bien, tres_bien.';
  }
  return null;
}

// Les niveaux de la note de stage :
// - un niveau pour CHAQUE critère du département du stage ;
// - plus, si le maître de stage le veut, des critères qu'il ajoute pour CETTE fiche (10 au plus) ;
// - pas de doublon, pas de niveau hors de la liste fixe.
// Un département sans critère n'en impose aucun : l'évaluation n'est jamais bloquée.
function verifierNiveaux(niveauxEnvoyes, criteres) {
  let liste = niveauxEnvoyes;
  if (liste === undefined || liste === null) {
    liste = [];
  }
  if (!Array.isArray(liste)) {
    return 'Les niveaux doivent être envoyés sous forme de liste.';
  }

  const libellesVus = [];
  let nombreAjoutes = 0;
  for (const element of liste) {
    const messageElement = verifierElementNiveau(element);
    if (messageElement !== null) {
      return messageElement;
    }
    const libelle = element.critere.trim();
    if (libellesVus.includes(libelle)) {
      return 'Le critère « ' + libelle + ' » est présent deux fois.';
    }
    if (trouverCritere(criteres, libelle) === null) {
      nombreAjoutes = nombreAjoutes + 1;
    }
    libellesVus.push(libelle);
  }

  if (nombreAjoutes > NOMBRE_MAXIMAL_CRITERES_AJOUTES) {
    return 'Vous pouvez ajouter au plus 10 critères.';
  }
  for (const critere of criteres) {
    if (!libellesVus.includes(critere.libelle)) {
      return 'Il manque le niveau du critère « ' + critere.libelle + ' ».';
    }
  }
  return null;
}

// Les niveaux dans l'ordre d'affichage : d'abord les critères du département (dans leur ordre),
// puis les critères ajoutés par le maître de stage, dans l'ordre où il les a envoyés.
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
  for (const element of niveauxEnvoyes) {
    const libelle = element.critere.trim();
    if (trouverCritere(criteres, libelle) === null) {
      resultat.push({ critere: libelle, niveau: element.niveau });
    }
  }
  return resultat;
}

// Les champs propres à chaque note, en plus de la note et de l'appréciation.
// Renvoie un message d'erreur, ou null.
function verifierChampsDuType(corps, type) {
  if (type === 'stage') {
    return verifierTexteFacultatif(corps.missions_realisees, 'Les missions réalisées', LONGUEUR_MAXIMALE_MISSIONS);
  }
  return verifierTexteFacultatif(corps.titre_decerne, 'Le titre décerné', LONGUEUR_MAXIMALE_TITRE);
}

// Les champs prêts à enregistrer. Une note de stage n'a pas de titre ; une note du jury n'a pas de missions.
function preparerChamps(corps, type) {
  const champs = {
    note: corps.note,
    appreciation: preparerTexte(corps.appreciation),
    missionsRealisees: null,
    titreDecerne: null,
  };
  if (type === 'stage') {
    champs.missionsRealisees = preparerTexte(corps.missions_realisees);
  } else {
    champs.titreDecerne = preparerTexte(corps.titre_decerne);
  }
  return champs;
}

// ===================== LECTURE =====================

// Une note prête à renvoyer : nombre (PostgreSQL envoie les NUMERIC en texte), appréciation, date, auteur.
// « Saisie par … le … » vaut signature (décidé le 12 décembre).
// Note de stage : avec ses niveaux et les missions réalisées. Note du jury : avec le titre et la mention.
function presenterNote(evaluation, type, niveaux) {
  const note = {
    note: Number(evaluation.note),
    appreciation: evaluation.appreciation,
    saisie_le: evaluation.saisie_le,
    saisie_par_nom: evaluation.saisie_par_nom,
  };
  if (type === 'stage') {
    note.niveaux = niveaux;
    note.missions_realisees = evaluation.missions_realisees;
  } else {
    note.titre_decerne = evaluation.titre_decerne;
    note.mention = calculerMention(note.note);
  }
  return note;
}

// Lit une note (avec ses niveaux pour la note de stage). Renvoie null si elle n'est pas saisie.
async function chargerNote(stageId, departementId, type) {
  const evaluation = await evaluationsService.lireEvaluation(stageId, type);
  if (evaluation === null) {
    return null;
  }
  let niveaux = null;
  if (type === 'stage') {
    niveaux = await evaluationsService.listerNiveaux(evaluation.id, departementId);
  }
  return presenterNote(evaluation, type, niveaux);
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
    const noteJury = await chargerNote(stage.id, departementId, 'jury');

    return res.json({
      success: true,
      data: { criteres: criteres, note_stage: noteStage, note_jury: noteJury },
    });
  } catch (err) {
    next(err);
  }
}

// Une note de la liste « toutes les notes » : le stage, le type et la note, sans les critères.
function presenterNoteDeListe(evaluation) {
  const note = {
    stage_id: evaluation.stage_id,
    type: evaluation.type,
    note: Number(evaluation.note),
    appreciation: evaluation.appreciation,
    saisie_le: evaluation.saisie_le,
    saisie_par_nom: evaluation.saisie_par_nom,
  };
  if (evaluation.type === 'jury') {
    note.titre_decerne = evaluation.titre_decerne;
    note.mention = calculerMention(note.note);
  }
  return note;
}

// GET /api/evaluations   (tous les rôles)
// Toutes les notes des stages que l'utilisateur peut voir, en une seule réponse :
// les pages n'ont plus à demander les notes stage par stage. Le détail des critères reste
// dans GET /api/evaluations/:stageId.
async function listerToutes(req, res, next) {
  try {
    const stageIds = await stagesService.listerIdentifiantsStagesVisibles(req.utilisateur);
    const evaluations = await evaluationsService.listerEvaluationsDesStages(stageIds);
    return res.json({ success: true, data: evaluations.map(presenterNoteDeListe) });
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

// Les notifications, APRÈS le COMMIT. Une erreur ici (par exemple en relisant le nom de l'étudiant)
// est seulement journalisée : la note est déjà enregistrée, on ne doit pas répondre « erreur ».
// - l'étudiant, à chaque saisie ou modification (il voit ses notes dès la saisie) ;
// - note du jury : le maître de stage aussi (il est membre du jury) et, à la première saisie,
//   les admins du département (le stage peut maintenant être clôturé) ;
// - si l'admin a saisi à la place de quelqu'un (décidé le 12 décembre), cette personne est prévenue :
//   le maître de stage pour la note de stage, l'encadrant pour la note du jury.
async function prevenirApresSaisie(stage, type, resultat, auteur, note) {
  try {
    let verbe = 'modifié';
    if (resultat.creation) {
      verbe = 'saisi';
    }
    const nomAuteur = decrireAuteur(auteur);
    const texteNote = nommerNote(type) + ' : ' + formaterNote(note) + '/20';

    await notifier(stage.etudiant_id, nomAuteur + ' a ' + verbe + ' votre ' + texteNote + '.', 'etudiant.html#fin-de-stage');

    const etudiant = await authService.trouverUtilisateurParId(stage.etudiant_id);
    const nomEtudiant = etudiant.prenom + ' ' + etudiant.nom;
    const messageAuJury = nomAuteur + ' a ' + verbe + ' la ' + texteNote + ' de ' + nomEtudiant + '.';
    if (type === 'stage') {
      if (auteur.role === 'admin' && stage.maitre_stage_id !== null) {
        await notifier(stage.maitre_stage_id, messageAuJury, 'maitre-stage.html#evaluation');
      }
      return;
    }

    if (auteur.role === 'admin' && stage.encadrant_id !== null) {
      await notifier(stage.encadrant_id, messageAuJury, 'encadrant.html#soutenances');
    }
    if (stage.maitre_stage_id !== null) {
      await notifier(stage.maitre_stage_id, messageAuJury, 'maitre-stage.html#evaluation');
    }
    if (resultat.creation) {
      await notifierAdminsDuDepartement(
        stage.etudiant_departement_id,
        'La note du jury de ' + nomEtudiant + ' est saisie : le stage peut être clôturé.',
        'admin.html#stages'
      );
    }
  } catch (err) {
    noterErreur('Notification après la saisie d\'une note impossible :', err);
  }
}

// Les conditions qui dépendent du stage. Renvoie un message de conflit (409), ou null.
// Note de stage : stage en cours. Note du jury : stage en cours ET soutenance réalisée.
async function verifierConditionsSaisie(stage, type) {
  if (stage.statut === 'cloture') {
    return 'Le stage est clôturé : la note ne peut plus être modifiée.';
  }
  if (stage.statut !== 'en_cours') {
    return 'Le stage n\'est pas en cours : la note ne peut pas être saisie.';
  }
  if (type === 'jury') {
    const statutSoutenance = await evaluationsService.lireStatutSoutenance(stage.id);
    if (statutSoutenance !== 'realisee') {
      return 'La note du jury pourra être saisie quand la soutenance sera marquée comme réalisée.';
    }
  }
  return null;
}

// Les champs envoyés. Renvoie { message } en cas d'erreur (400), sinon { niveaux } (vide pour la note du jury).
async function verifierCorps(corps, type, stage) {
  const messageNote = verifierNote(corps);
  if (messageNote !== null) {
    return { message: messageNote };
  }
  const messageAppreciation = verifierTexteFacultatif(corps.appreciation, 'L\'appréciation', LONGUEUR_MAXIMALE_APPRECIATION);
  if (messageAppreciation !== null) {
    return { message: messageAppreciation };
  }
  const messageChamps = verifierChampsDuType(corps, type);
  if (messageChamps !== null) {
    return { message: messageChamps };
  }
  if (type !== 'stage') {
    return { niveaux: [] };
  }
  const criteres = await evaluationsService.listerCriteresDuDepartement(stage.etudiant_departement_id);
  const messageNiveaux = verifierNiveaux(corps.niveaux, criteres);
  if (messageNiveaux !== null) {
    return { message: messageNiveaux };
  }
  return { niveaux: ordonnerNiveaux(corps.niveaux || [], criteres) };
}

// La saisie, commune aux deux notes (type = 'stage' ou 'jury'). Les vérifications, dans cet ordre :
// identifiant (400), accès (404), conditions du stage (409), champs (400).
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

    const messageConditions = await verifierConditionsSaisie(stage, type);
    if (messageConditions !== null) {
      return repondreConflit(res, messageConditions);
    }

    const verification = await verifierCorps(req.body, type, stage);
    if (verification.message !== undefined) {
      return repondreErreurValidation(res, verification.message);
    }

    // « Note du jury : 14,5/20 » ; la première lettre en majuscule pour l'historique
    const nom = nommerNote(type);
    const commentaire = nom.charAt(0).toUpperCase() + nom.slice(1) + ' : ' + formaterNote(req.body.note) + '/20';
    const resultat = await evaluationsService.enregistrerNote(
      stage.id, type, req.utilisateur.id, preparerChamps(req.body, type), verification.niveaux, commentaire
    );
    if (resultat === null) {
      // Le stage a été clôturé entre la vérification et l'écriture
      return repondreConflit(res, 'Le stage n\'est plus en cours : la note n\'a pas été enregistrée.');
    }

    // Après le COMMIT : une notification ratée n'annule jamais la saisie
    await prevenirApresSaisie(stage, type, resultat, req.utilisateur, req.body.note);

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

// PUT /api/evaluations/:stageId/note-stage   (maître de stage, ou l'admin à sa place)
// corps : { note, appreciation?, missions_realisees?, niveaux: [ { critere, niveau }, … ] }
function saisirNoteStage(req, res, next) {
  return saisirNote(req, res, next, 'stage');
}

// PUT /api/evaluations/:stageId/note-jury   (encadrant, ou l'admin à sa place ; après la soutenance réalisée)
// corps : { note, appreciation?, titre_decerne? }
function saisirNoteJury(req, res, next) {
  return saisirNote(req, res, next, 'jury');
}

module.exports = {
  listerToutes,
  lire,
  listerATraiter,
  saisirNoteStage,
  saisirNoteJury,
};
