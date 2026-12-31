// src/controllers/conventions.js
// Le circuit de la convention. Chaque fonction : lit la requête, vérifie,
// appelle le service, répond. Aucun SQL ici.

const fs = require('fs');
const path = require('path');
const conventionsService = require('../services/conventions');
const { trouverStageAccessible } = require('../services/acces');
const { notifier, notifierAdminsDuDepartement, decrireAuteur } = require('../services/notifications');
const { supprimerFichierDepose } = require('../middleware/upload');
const { dateTropLointaine } = require('../services/dates');
const { texteSansLettre } = require('../services/textes');

// ===================== PETITES FONCTIONS COMMUNES =====================

function repondreIdentifiantInvalide(res) {
  return res.status(400).json({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: 'Identifiant de convention invalide.' },
  });
}

// Même réponse si la convention n'existe pas ou si l'utilisateur n'a pas le droit de la voir :
// on ne révèle pas l'existence d'une convention à quelqu'un qui ne peut pas la voir.
function repondreConventionIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: { code: 'INTROUVABLE', message: 'Cette convention est introuvable.' },
  });
}

function repondreErreurValidation(res, message) {
  return res.status(400).json({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: message },
  });
}

function repondreConflit(res, message) {
  return res.status(409).json({
    success: false,
    error: { code: 'CONFLIT', message: message },
  });
}

function repondreAccesRefuse(res, message) {
  return res.status(403).json({
    success: false,
    error: { code: 'ACCES_REFUSE', message: message },
  });
}

// Lit l'identifiant de l'URL. Renvoie l'entier, ou null s'il est invalide.
function lireIdentifiantConvention(req) {
  const conventionId = Number(req.params.id);
  if (!Number.isInteger(conventionId) || conventionId <= 0) {
    return null;
  }
  return conventionId;
}

// Charge la convention et vérifie que l'utilisateur a le droit de voir son stage.
// Renvoie { convention, stage }, ou null si elle n'existe pas OU si l'utilisateur
// n'a pas le droit de la voir (le contrôleur répond 404 dans les deux cas).
async function chargerConventionEtStage(utilisateur, conventionId) {
  const convention = await conventionsService.lireConventionBrute(conventionId);
  if (convention === null) {
    return null;
  }
  const stage = await trouverStageAccessible(utilisateur, convention.stage_id);
  if (stage === null) {
    return null;
  }
  return { convention: convention, stage: stage };
}

// « Prénom Nom », pour les messages des notifications.
function nomComplet(prenom, nom) {
  return prenom + ' ' + nom;
}

// Met en forme la ligne SQL (à plat) en un objet plus lisible pour le client.
function presenterConvention(ligne) {
  let gratification = null;
  if (ligne.gratification !== null) {
    // PostgreSQL renvoie les NUMERIC sous forme de texte (« 75000.00 ») : on en fait un nombre
    gratification = Number(ligne.gratification);
  }

  let maitreStage = null;
  if (ligne.maitre_stage_id !== null) {
    maitreStage = {
      id: ligne.maitre_stage_id,
      nom: ligne.maitre_stage_nom,
      prenom: ligne.maitre_stage_prenom,
      fonction: ligne.maitre_stage_fonction,
    };
  }

  let encadrant = null;
  if (ligne.encadrant_id !== null) {
    encadrant = {
      id: ligne.encadrant_id,
      nom: ligne.encadrant_nom,
      prenom: ligne.encadrant_prenom,
    };
  }

  return {
    id: ligne.id,
    stage_id: ligne.stage_id,
    sujet: ligne.sujet,
    missions: ligne.missions,
    date_debut: ligne.date_debut,
    date_fin: ligne.date_fin,
    gratification: gratification,
    statut: ligne.statut,
    motif: ligne.motif,
    numero: ligne.numero,
    pdf_disponible: ligne.pdf_disponible,
    created_at: ligne.created_at,
    stage: {
      statut: ligne.stage_statut,
      poste: ligne.poste,
      annee_universitaire: ligne.annee_universitaire,
    },
    etudiant: {
      id: ligne.etudiant_id,
      nom: ligne.etudiant_nom,
      prenom: ligne.etudiant_prenom,
      code_permanent: ligne.etudiant_code_permanent,
      filiere: ligne.etudiant_filiere,
      niveau: ligne.etudiant_niveau,
    },
    entreprise: {
      id: ligne.entreprise_id,
      raison_sociale: ligne.entreprise_raison_sociale,
      ville: ligne.entreprise_ville,
      pays: ligne.entreprise_pays,
    },
    maitre_stage: maitreStage,
    encadrant: encadrant,
  };
}

// ===================== VÉRIFICATION DES CHAMPS =====================
// Les champs sont tous facultatifs (un brouillon peut être incomplet) :
// « undefined » veut dire « non envoyé », et « null » veut dire « à vider » : rien à vérifier dans les deux cas.
// Chaque fonction renvoie un message d'erreur en français, ou null si tout va bien.

const FORMAT_DATE = /^\d{4}-\d{2}-\d{2}$/;
const GRATIFICATION_MAXIMALE = 9999999999;   // limite de la colonne NUMERIC(12, 2)
const LONGUEUR_MAXIMALE_MOTIF = 1000;
const LONGUEUR_MAXIMALE_MISSIONS = 4000;

// « 2026-02-30 » a le bon format mais n'existe pas : on le détecte en recalculant la date.
function dateValide(texte) {
  if (typeof texte !== 'string' || !FORMAT_DATE.test(texte)) {
    return false;
  }
  const date = new Date(texte + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  return date.toISOString().slice(0, 10) === texte;
}

function verifierTextes(corps) {
  if (corps.sujet !== undefined && corps.sujet !== null) {
    if (typeof corps.sujet !== 'string' || corps.sujet.trim() === '') {
      return 'Le sujet ne peut pas être vide.';
    }
    if (corps.sujet.trim().length > 255) {
      return 'Le sujet ne doit pas dépasser 255 caractères.';
    }
    if (texteSansLettre(corps.sujet)) {
      return 'Le sujet doit contenir au moins une lettre.';
    }
  }
  if (corps.missions !== undefined && corps.missions !== null) {
    if (typeof corps.missions !== 'string' || corps.missions.trim() === '') {
      return 'Les missions ne peuvent pas être vides.';
    }
    if (corps.missions.trim().length > LONGUEUR_MAXIMALE_MISSIONS) {
      return 'Les missions ne doivent pas dépasser 4000 caractères.';
    }
  }
  return null;
}

// dateDebutActuelle et dateFinActuelle : les dates déjà enregistrées (ou null).
// Elles servent quand un seul des deux champs est envoyé : on compare avec l'autre, déjà en base.
function verifierDates(corps, dateDebutActuelle, dateFinActuelle) {
  if (corps.date_debut !== undefined && corps.date_debut !== null && !dateValide(corps.date_debut)) {
    return 'La date de début est invalide (format attendu : AAAA-MM-JJ).';
  }
  if (corps.date_fin !== undefined && corps.date_fin !== null && !dateValide(corps.date_fin)) {
    return 'La date de fin est invalide (format attendu : AAAA-MM-JJ).';
  }

  // Une date non envoyée (undefined) ou vidée (null) donne une comparaison fausse : rien n'est refusé
  if (dateTropLointaine(corps.date_debut) || dateTropLointaine(corps.date_fin)) {
    return 'Une des dates est trop lointaine (plus de 5 ans) : vérifiez l\'année.';
  }

  let dateDebut = dateDebutActuelle;
  if (corps.date_debut !== undefined) {
    dateDebut = corps.date_debut;
  }
  let dateFin = dateFinActuelle;
  if (corps.date_fin !== undefined) {
    dateFin = corps.date_fin;
  }

  // Les dates « AAAA-MM-JJ » se comparent correctement comme du texte
  if (dateDebut && dateFin && dateFin <= dateDebut) {
    return 'La date de fin doit être postérieure à la date de début.';
  }
  return null;
}

// Un stage ne commence pas avant son année universitaire (décidé le 27 décembre) : pour 2026-2027,
// pas avant le 1er septembre 2026. Il peut finir après : pas de limite de l'autre côté.
function verifierDebutDansLAnnee(corps, anneeUniversitaire) {
  if (corps.date_debut === undefined || corps.date_debut === null) {
    return null;
  }
  const premiereAnnee = anneeUniversitaire.slice(0, 4);   // '2026-2027' → '2026'
  if (corps.date_debut < premiereAnnee + '-09-01') {
    return 'La date de début ne peut pas être avant le 1er septembre ' + premiereAnnee
      + ' : le stage est déclaré pour l\'année universitaire ' + anneeUniversitaire + '.';
  }
  return null;
}

function verifierGratification(corps) {
  if (corps.gratification === undefined || corps.gratification === null) {
    return null;
  }
  const valeur = corps.gratification;
  if (typeof valeur !== 'number' || !Number.isFinite(valeur) || valeur < 0 || valeur > GRATIFICATION_MAXIMALE) {
    return 'La gratification doit être un nombre positif ou nul (en FCFA par mois).';
  }
  return null;
}

function verifierChampsConvention(corps, dateDebutActuelle, dateFinActuelle) {
  const erreurTextes = verifierTextes(corps);
  if (erreurTextes !== null) {
    return erreurTextes;
  }
  const erreurDates = verifierDates(corps, dateDebutActuelle, dateFinActuelle);
  if (erreurDates !== null) {
    return erreurDates;
  }
  return verifierGratification(corps);
}

// Aucun des cinq champs n'est envoyé : il n'y a rien à modifier.
function aucunChampFourni(corps) {
  return corps.sujet === undefined
    && corps.missions === undefined
    && corps.date_debut === undefined
    && corps.date_fin === undefined
    && corps.gratification === undefined;
}

function nettoyerTexte(texte) {
  if (texte === null) {
    return null;
  }
  return texte.trim();
}

// À la création, aucune valeur n'est encore enregistrée
const CONVENTION_VIDE = { sujet: null, missions: null, date_debut: null, date_fin: null, gratification: null };

// Prépare les cinq valeurs à enregistrer. Un champ non envoyé garde sa valeur actuelle ;
// un champ envoyé à null est vidé (l'étudiant a effacé ce qu'il avait écrit).
function preparerChamps(corps, valeursActuelles) {
  const champs = {
    sujet: valeursActuelles.sujet,
    missions: valeursActuelles.missions,
    date_debut: valeursActuelles.date_debut,
    date_fin: valeursActuelles.date_fin,
    gratification: valeursActuelles.gratification,
  };
  if (corps.sujet !== undefined) {
    champs.sujet = nettoyerTexte(corps.sujet);
  }
  if (corps.missions !== undefined) {
    champs.missions = nettoyerTexte(corps.missions);
  }
  if (corps.date_debut !== undefined) {
    champs.date_debut = corps.date_debut;
  }
  if (corps.date_fin !== undefined) {
    champs.date_fin = corps.date_fin;
  }
  if (corps.gratification !== undefined) {
    champs.gratification = corps.gratification;
  }
  return champs;
}

// Pour soumettre, TOUS les champs doivent être remplis. On les annonce tous en une fois :
// sinon l'étudiant corrige un champ, renvoie, et découvre le suivant (test utilisateur du 27 décembre).
// Renvoie le message, ou null si la convention est complète.
function trouverChampsManquants(convention) {
  const manquants = [];
  if (convention.date_debut === null) {
    manquants.push('la date de début');
  }
  if (convention.date_fin === null) {
    manquants.push('la date de fin');
  }
  if (convention.sujet === null || convention.sujet.trim() === '') {
    manquants.push('le sujet');
  }
  if (convention.missions === null || convention.missions.trim() === '') {
    manquants.push('les missions');
  }
  if (convention.gratification === null) {
    manquants.push('la gratification (0 s\'il n\'y en a pas)');
  }
  if (manquants.length === 0) {
    return null;
  }
  return 'Pour soumettre la convention, il manque : ' + manquants.join(', ') + '.';
}

// Le motif d'une correction (ou d'un refus) est obligatoire.
// Renvoie le message d'erreur, ou null si le motif est correct.
function verifierMotif(corps) {
  if (typeof corps.motif !== 'string' || corps.motif.trim() === '') {
    return 'Le motif est obligatoire.';
  }
  if (corps.motif.trim().length > LONGUEUR_MAXIMALE_MOTIF) {
    return 'Le motif ne doit pas dépasser 1000 caractères.';
  }
  return null;
}

// ===================== LECTURES =====================

// GET /api/conventions/a-traiter
// Les conventions qui attendent une action de la personne connectée.
// Le rôle « etudiant » n'arrive jamais ici : exigerRole le refuse dans la route (403).
async function listerATraiter(req, res, next) {
  try {
    const utilisateur = req.utilisateur;
    let conventions = [];

    if (utilisateur.role === 'maitre_stage') {
      conventions = await conventionsService.listerATraiterMaitreStage(utilisateur.id);
    } else if (utilisateur.role === 'encadrant') {
      conventions = await conventionsService.listerATraiterEncadrant(utilisateur.id);
    } else if (utilisateur.role === 'admin' && utilisateur.departement === 'ALL') {
      conventions = await conventionsService.listerATraiterAdminTous();
    } else if (utilisateur.role === 'admin') {
      conventions = await conventionsService.listerATraiterAdminDepartement(utilisateur.departement_id);
    }

    return res.json({ success: true, data: conventions });
  } catch (err) {
    next(err);
  }
}

// GET /api/conventions/:id
async function lire(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const stageId = await conventionsService.trouverStageIdDeLaConvention(conventionId);
    if (stageId === null) {
      return repondreConventionIntrouvable(res);
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (stage === null) {
      return repondreConventionIntrouvable(res);
    }

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// Le fichier existe-t-il vraiment sur le disque ? (il peut avoir été supprimé à la main,
// ou oublié en déplaçant la base sur un autre ordinateur)
async function fichierExiste(chemin) {
  try {
    await fs.promises.access(chemin);
    return true;
  } catch (err) {
    return false;
  }
}

// GET /api/conventions/:id/pdf
// Le PDF ne sort que par cette route, après la règle d'accès : le dossier uploads/ n'est jamais
// servi directement. Disponible à partir de « generee » ; après une demande de correction
// il est périmé, donc il n'est plus servi.
async function telechargerPdf(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }

    const infos = await conventionsService.lireInfosPdf(conventionId);
    const statutsAvecPdf = ['generee', 'signee', 'validee'];
    if (!statutsAvecPdf.includes(infos.statut) || infos.chemin_pdf === null) {
      return res.status(404).json({
        success: false,
        error: { code: 'INTROUVABLE', message: 'Le PDF n\'est pas encore disponible.' },
      });
    }

    const cheminComplet = path.resolve(infos.chemin_pdf);
    if (!(await fichierExiste(cheminComplet))) {
      return res.status(404).json({
        success: false,
        error: { code: 'INTROUVABLE', message: 'Le fichier PDF est introuvable.' },
      });
    }

    // Le fichier téléchargé porte le numéro de la convention : CONV-2026-0006.pdf
    return res.download(cheminComplet, infos.numero + '.pdf', function (err) {
      if (err && !res.headersSent) {
        next(err);
      }
    });
  } catch (err) {
    next(err);
  }
}

// ===================== PARTIE DE L'ÉTUDIANT =====================
// L'admin peut faire chaque étape à la place de l'étudiant (décidé le 12 décembre) : l'étudiant est alors prévenu.

// L'étudiant du stage, ou l'admin à sa place (trouverStageAccessible a déjà vérifié que c'est son département)
function agitPourLEtudiant(utilisateur, stage) {
  return utilisateur.role === 'admin' || stage.etudiant_id === utilisateur.id;
}

// Quand l'admin agit à la place de l'étudiant, l'étudiant reçoit un mot (« L'administration (…) a … »)
async function prevenirEtudiantSiAdmin(auteur, stage, ceQuiAEteFait) {
  if (auteur.role !== 'admin') {
    return;
  }
  await notifier(stage.etudiant_id, decrireAuteur(auteur) + ' ' + ceQuiAEteFait, 'etudiant.html#convention');
}

// POST /api/conventions   corps : { stage_id, sujet?, missions?, date_debut?, date_fin?, gratification? }
async function creer(req, res, next) {
  try {
    const corps = req.body;

    if (typeof corps.stage_id !== 'number' || !Number.isInteger(corps.stage_id) || corps.stage_id <= 0) {
      return repondreErreurValidation(res, 'Identifiant de stage invalide.');
    }
    const messageErreur = verifierChampsConvention(corps, null, null);
    if (messageErreur !== null) {
      return repondreErreurValidation(res, messageErreur);
    }

    // 404 si le stage n'existe pas OU si l'utilisateur n'a pas le droit de le voir
    const stage = await trouverStageAccessible(req.utilisateur, corps.stage_id);
    if (stage === null) {
      return res.status(404).json({
        success: false,
        error: { code: 'INTROUVABLE', message: 'Ce stage est introuvable.' },
      });
    }
    if (!agitPourLEtudiant(req.utilisateur, stage)) {
      return repondreAccesRefuse(res, 'Vous ne pouvez créer une convention que pour votre propre stage.');
    }
    if (stage.statut !== 'declare') {
      return repondreConflit(res, 'Une convention ne peut être créée que pour un stage déclaré.');
    }
    const erreurDebut = verifierDebutDansLAnnee(corps, stage.annee_universitaire);
    if (erreurDebut !== null) {
      return repondreErreurValidation(res, erreurDebut);
    }
    if (await conventionsService.conventionExistePourStage(stage.id)) {
      return repondreConflit(res, 'Une convention existe déjà pour ce stage.');
    }

    const conventionId = await conventionsService.creerBrouillon(stage.id, preparerChamps(corps, CONVENTION_VIDE));
    await prevenirEtudiantSiAdmin(req.utilisateur, stage, 'a commencé votre convention à votre place.');
    const ligne = await conventionsService.lireConventionComplete(conventionId);
    return res.status(201).json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    // 23505 : violation d'unicité. Deux créations en même temps ont passé la vérification
    // ci-dessus ; la base (stage_id UNIQUE) a arrêté la seconde.
    if (err.code === '23505') {
      return repondreConflit(res, 'Une convention existe déjà pour ce stage.');
    }
    next(err);
  }
}

// PUT /api/conventions/:id   corps : un ou plusieurs de { sujet, missions, date_debut, date_fin, gratification }
async function modifier(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    if (!agitPourLEtudiant(req.utilisateur, stage)) {
      return repondreAccesRefuse(res, 'Seul l\'étudiant du stage peut modifier sa convention.');
    }
    // Après la génération, le contenu est figé : seul l'admin peut la renvoyer en « à corriger »
    if (convention.statut !== 'brouillon' && convention.statut !== 'a_corriger') {
      return repondreConflit(res, 'La convention ne peut plus être modifiée.');
    }

    const corps = req.body;
    if (aucunChampFourni(corps)) {
      return repondreErreurValidation(res, 'Envoyez au moins un champ à modifier.');
    }
    const messageErreur = verifierChampsConvention(corps, convention.date_debut, convention.date_fin);
    if (messageErreur !== null) {
      return repondreErreurValidation(res, messageErreur);
    }
    const erreurDebut = verifierDebutDansLAnnee(corps, stage.annee_universitaire);
    if (erreurDebut !== null) {
      return repondreErreurValidation(res, erreurDebut);
    }

    const modifiee = await conventionsService.modifierBrouillon(conventionId, preparerChamps(corps, convention));
    if (!modifiee) {
      return repondreConflit(res, 'La convention ne peut plus être modifiée.');
    }
    await prevenirEtudiantSiAdmin(req.utilisateur, stage, 'a modifié votre convention.');

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// POST /api/conventions/:id/soumettre
async function soumettre(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    if (!agitPourLEtudiant(req.utilisateur, stage)) {
      return repondreAccesRefuse(res, 'Seul l\'étudiant du stage peut soumettre sa convention.');
    }
    if (convention.statut !== 'brouillon' && convention.statut !== 'a_corriger') {
      return repondreConflit(res, 'Cette convention ne peut pas être soumise dans son état actuel.');
    }

    const champsManquants = trouverChampsManquants(convention);
    if (champsManquants !== null) {
      return repondreErreurValidation(res, champsManquants);
    }

    // Sans compte rattaché, personne ne pourrait confirmer la convention
    if (stage.maitre_stage_id === null) {
      return repondreConflit(res, 'Votre maître de stage n\'a pas encore de compte : l\'administration doit le créer avant que vous puissiez soumettre.');
    }

    const soumise = await conventionsService.soumettreConvention(
      conventionId, stage.id, convention.statut, req.utilisateur.id
    );
    if (!soumise) {
      return repondreConflit(res, 'Cette convention ne peut pas être soumise dans son état actuel.');
    }

    // Après le COMMIT : une notification ratée n'annule jamais la soumission
    const ligne = await conventionsService.lireConventionComplete(conventionId);
    const nomEtudiant = nomComplet(ligne.etudiant_prenom, ligne.etudiant_nom);
    await notifier(
      stage.maitre_stage_id,
      'La convention de ' + nomEtudiant + ' est soumise : elle est à confirmer.',
      'maitre-stage.html#conventions'
    );
    await prevenirEtudiantSiAdmin(req.utilisateur, stage, 'a soumis votre convention à votre maître de stage.');

    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// ===================== LE CIRCUIT DES VALIDATEURS =====================

// POST /api/conventions/:id/confirmer   (maître de stage du stage, ou l'admin à sa place)
// Pas de test « est-ce bien SON stage ? » : trouverStageAccessible renvoie déjà null
// pour un maître de stage qui n'est pas celui du stage, donc la réponse est un 404.
async function confirmer(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    if (convention.statut !== 'soumise') {
      return repondreConflit(res, 'Cette convention n\'est pas en attente de confirmation.');
    }

    const confirmee = await conventionsService.confirmerConvention(conventionId, stage.id, req.utilisateur.id);
    if (!confirmee) {
      return repondreConflit(res, 'Cette convention n\'est pas en attente de confirmation.');
    }

    // Après le COMMIT : on relit la convention pour avoir le nom de l'étudiant
    const ligne = await conventionsService.lireConventionComplete(conventionId);
    const nomMaitreStage = decrireAuteur(req.utilisateur);
    const nomEtudiant = nomComplet(ligne.etudiant_prenom, ligne.etudiant_nom);
    // Confirmée par l'admin à la place du maître de stage : le maître de stage est prévenu
    if (req.utilisateur.role === 'admin') {
      await notifier(
        stage.maitre_stage_id,
        nomMaitreStage + ' a confirmé à votre place la convention de ' + nomEtudiant + '.',
        'maitre-stage.html#conventions'
      );
    }

    if (stage.encadrant_id !== null) {
      await notifier(
        stage.encadrant_id,
        nomMaitreStage + ' a confirmé la convention de ' + nomEtudiant + ' : elle est à valider.',
        'encadrant.html#conventions'
      );
    } else {
      // Sans encadrant, personne ne peut valider : on prévient l'administration du département
      await notifierAdminsDuDepartement(
        stage.etudiant_departement_id,
        nomMaitreStage + ' a confirmé la convention de ' + nomEtudiant + ' : aucun encadrant n\'est encore affecté.',
        'admin.html#conventions'
      );
    }

    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// POST /api/conventions/:id/valider   (encadrant du stage, ou l'admin à sa place)
// Même remarque que pour confirmer : un encadrant qui n'encadre pas ce stage reçoit un 404.
async function valider(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    if (convention.statut !== 'confirmee') {
      return repondreConflit(res, 'Cette convention n\'est pas en attente de validation.');
    }

    const validee = await conventionsService.validerConvention(conventionId, stage.id, req.utilisateur.id);
    if (!validee) {
      return repondreConflit(res, 'Cette convention n\'est pas en attente de validation.');
    }

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    const nomEncadrant = decrireAuteur(req.utilisateur);
    const nomEtudiant = nomComplet(ligne.etudiant_prenom, ligne.etudiant_nom);
    // Validée par l'admin à la place de l'encadrant : l'encadrant est prévenu
    if (req.utilisateur.role === 'admin' && stage.encadrant_id !== null) {
      await notifier(
        stage.encadrant_id,
        nomEncadrant + ' a validé à votre place la convention de ' + nomEtudiant + '.',
        'encadrant.html#conventions'
      );
    }
    await notifierAdminsDuDepartement(
      stage.etudiant_departement_id,
      nomEncadrant + ' a validé la convention de ' + nomEtudiant + ' : elle est à générer.',
      'admin.html#conventions'
    );

    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// Qui a le droit de demander une correction, selon le statut ACTUEL ?
// Renvoie la liste des rôles autorisés (vide si personne ne peut corriger dans ce statut).
// « confirmee » : l'encadrant, mais aussi le maître de stage qui s'aperçoit d'une erreur après avoir
// confirmé, tant que l'encadrant n'a pas validé (décidé le 12 décembre).
// L'admin peut toujours agir à la place de celui dont c'est le tour (décidé le 12 décembre).
function trouverRolesQuiPeuventCorriger(statut) {
  if (statut === 'soumise') {
    return ['maitre_stage', 'admin'];
  }
  if (statut === 'confirmee') {
    return ['encadrant', 'maitre_stage', 'admin'];
  }
  if (statut === 'validee_encadrant' || statut === 'generee') {
    return ['admin'];
  }
  return [];
}

// Après le COMMIT : l'étudiant doit corriger. Si le maître de stage reprend une convention qu'il avait
// confirmée, l'encadrant est prévenu aussi : elle disparaît de ses conventions à valider.
async function prevenirDeLaCorrection(stage, ancienStatut, auteur, motif) {
  const nomAuteur = decrireAuteur(auteur);
  await notifier(
    stage.etudiant_id,
    nomAuteur + ' demande une correction de votre convention : ' + motif,
    'etudiant.html#convention'
  );
  if (ancienStatut === 'confirmee' && auteur.role === 'maitre_stage' && stage.encadrant_id !== null) {
    await notifier(
      stage.encadrant_id,
      nomAuteur + ' a renvoyé en correction une convention déjà confirmée : ' + motif,
      'encadrant.html#conventions'
    );
  }
}

// POST /api/conventions/:id/corriger   corps : { motif }
async function corriger(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const messageMotif = verifierMotif(req.body);
    if (messageMotif !== null) {
      return repondreErreurValidation(res, messageMotif);
    }
    const motif = req.body.motif.trim();

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    // Statut où personne ne peut corriger (brouillon, a_corriger, signee, validee, refusee) : 409
    const rolesAutorises = trouverRolesQuiPeuventCorriger(convention.statut);
    if (rolesAutorises.length === 0) {
      return repondreConflit(res, 'Cette convention ne peut pas être renvoyée en correction dans son état actuel.');
    }
    // Bon stage, mais ce n'est pas à cette personne d'agir dans ce statut : 403
    if (!rolesAutorises.includes(req.utilisateur.role)) {
      return repondreAccesRefuse(res, 'Ce n\'est pas à vous d\'agir sur cette convention dans son état actuel.');
    }

    const corrigee = await conventionsService.corrigerConvention(
      conventionId, stage.id, convention.statut, motif, req.utilisateur.id
    );
    if (!corrigee) {
      return repondreConflit(res, 'Cette convention ne peut pas être renvoyée en correction dans son état actuel.');
    }

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    await prevenirDeLaCorrection(stage, convention.statut, req.utilisateur, motif);

    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// ===================== LA PARTIE DE L'ADMIN =====================

// POST /api/conventions/:id/refuser   corps : { motif }   (admin)
// La preuve d'acceptation n'est pas valable : la convention est refusée ET le stage annulé.
// L'étudiant pourra déclarer un nouveau stage (un stage annulé ne compte plus dans la limite annuelle).
async function refuser(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const messageMotif = verifierMotif(req.body);
    if (messageMotif !== null) {
      return repondreErreurValidation(res, messageMotif);
    }
    const motif = req.body.motif.trim();

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    if (convention.statut !== 'validee_encadrant') {
      return repondreConflit(res, 'Cette convention ne peut pas être refusée dans son état actuel.');
    }
    if (stage.statut !== 'declare') {
      return repondreConflit(res, 'Le stage n\'est plus à l\'état « déclaré » : la convention ne peut pas être refusée.');
    }

    const refusee = await conventionsService.refuserConvention(conventionId, stage.id, motif, req.utilisateur.id);
    if (!refusee) {
      return repondreConflit(res, 'Cette convention ne peut pas être refusée dans son état actuel.');
    }

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    const nomAdmin = nomComplet(req.utilisateur.prenom, req.utilisateur.nom);
    await notifier(
      stage.etudiant_id,
      nomAdmin + ' a refusé votre convention : ' + motif + ' Votre stage est annulé : vous pouvez en déclarer un nouveau.',
      'etudiant.html#convention'
    );

    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// POST /api/conventions/:id/generer   (admin)
// L'admin a vérifié la preuve d'acceptation : la convention reçoit son numéro officiel
// et son PDF (créé dans la même transaction, voir genererConvention dans le service).
async function generer(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    if (convention.statut !== 'validee_encadrant') {
      return repondreConflit(res, 'Cette convention n\'est pas prête à être générée.');
    }

    const numero = await conventionsService.genererConvention(conventionId, stage.id, req.utilisateur.id);
    if (numero === null) {
      return repondreConflit(res, 'Cette convention n\'est pas prête à être générée.');
    }

    await notifier(
      stage.etudiant_id,
      'Votre convention ' + numero + ' est générée : téléchargez-la, faites-la signer, puis déposez le scan.',
      'etudiant.html#convention'
    );

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// ===================== LE SCAN SIGNÉ =====================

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

// POST /api/conventions/:id/scan   (étudiant du stage, ou l'admin à sa place ; fichier dans le champ « fichier »)
// Le fichier est déjà écrit sur le disque quand on arrive ici : à chaque refus,
// on le supprime avant de répondre.
async function deposerScan(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      await supprimerFichierDepose(req);
      return repondreIdentifiantInvalide(res);
    }
    if (!req.file) {
      return repondreErreurValidation(res, 'Le fichier est obligatoire : envoyez le scan signé dans le champ « fichier ».');
    }

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      await supprimerFichierDepose(req);
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    if (!agitPourLEtudiant(req.utilisateur, stage)) {
      await supprimerFichierDepose(req);
      return repondreAccesRefuse(res, 'Seul l\'étudiant du stage peut déposer le scan de sa convention.');
    }
    if (convention.statut !== 'generee') {
      await supprimerFichierDepose(req);
      return repondreConflit(res, 'Le scan signé ne peut être déposé que lorsque la convention est générée.');
    }

    const depose = await conventionsService.deposerScanSigne(
      conventionId, stage.id, lireFichierDepose(req), req.utilisateur.id
    );
    if (!depose) {
      await supprimerFichierDepose(req);
      return repondreConflit(res, 'Le scan signé ne peut être déposé que lorsque la convention est générée.');
    }

    // Le fichier appartient maintenant à la base : si une erreur survenait plus loin,
    // gererErreurUpload ne doit surtout plus le supprimer.
    req.file = null;

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    const nomEtudiant = nomComplet(ligne.etudiant_prenom, ligne.etudiant_nom);
    await notifierAdminsDuDepartement(
      stage.etudiant_departement_id,
      'Le scan signé de la convention de ' + nomEtudiant + ' est déposé : il est à valider.',
      'admin.html#conventions'
    );
    await prevenirEtudiantSiAdmin(req.utilisateur, stage, 'a déposé le scan signé de votre convention.');

    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// Prévient les trois personnes concernées que le stage a démarré.
// Le maître de stage et l'encadrant peuvent être absents : on ne les prévient que s'ils existent.
async function prevenirDuDemarrageDuStage(stage, ligne) {
  const nomEtudiant = nomComplet(ligne.etudiant_prenom, ligne.etudiant_nom);
  const entreprise = ligne.entreprise_raison_sociale;

  await notifier(
    stage.etudiant_id,
    'Votre convention est validée : votre stage chez ' + entreprise + ' a démarré.',
    'etudiant.html#mon-stage'
  );
  if (stage.maitre_stage_id !== null) {
    await notifier(
      stage.maitre_stage_id,
      'Le stage de ' + nomEtudiant + ' chez ' + entreprise + ' a démarré.',
      'maitre-stage.html#stagiaires'
    );
  }
  if (stage.encadrant_id !== null) {
    await notifier(
      stage.encadrant_id,
      'Le stage de ' + nomEtudiant + ' chez ' + entreprise + ' a démarré.',
      'encadrant.html#etudiants'
    );
  }
}

// POST /api/conventions/:id/valider-scan   (admin)
// L'admin a vérifié le scan : la convention est validée et LE STAGE DÉMARRE.
async function validerScan(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    if (convention.statut !== 'signee') {
      return repondreConflit(res, 'Le scan de cette convention n\'est pas en attente de validation.');
    }
    if (stage.statut !== 'declare') {
      return repondreConflit(res, 'Le stage n\'est plus à l\'état « déclaré » : le scan ne peut pas être validé.');
    }

    const validee = await conventionsService.validerScan(conventionId, stage.id, req.utilisateur.id);
    if (!validee) {
      return repondreConflit(res, 'Le scan de cette convention n\'est pas en attente de validation.');
    }

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    await prevenirDuDemarrageDuStage(stage, ligne);

    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

// POST /api/conventions/:id/refuser-scan   corps : { motif }   (admin)
// Le scan est illisible ou incomplet : la convention redevient « generee », l'étudiant redépose.
async function refuserScan(req, res, next) {
  try {
    const conventionId = lireIdentifiantConvention(req);
    if (conventionId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const messageMotif = verifierMotif(req.body);
    if (messageMotif !== null) {
      return repondreErreurValidation(res, messageMotif);
    }
    const motif = req.body.motif.trim();

    const chargement = await chargerConventionEtStage(req.utilisateur, conventionId);
    if (chargement === null) {
      return repondreConventionIntrouvable(res);
    }
    const convention = chargement.convention;
    const stage = chargement.stage;

    if (convention.statut !== 'signee') {
      return repondreConflit(res, 'Le scan de cette convention n\'est pas en attente de validation.');
    }

    const refuse = await conventionsService.refuserScan(conventionId, stage.id, motif, req.utilisateur.id);
    if (!refuse) {
      return repondreConflit(res, 'Le scan de cette convention n\'est pas en attente de validation.');
    }

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    const nomAdmin = nomComplet(req.utilisateur.prenom, req.utilisateur.nom);
    await notifier(
      stage.etudiant_id,
      nomAdmin + ' a refusé le scan de votre convention : ' + motif + ' Déposez un nouveau scan.',
      'etudiant.html#convention'
    );

    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listerATraiter,
  lire,
  telechargerPdf,
  creer,
  modifier,
  soumettre,
  confirmer,
  valider,
  corriger,
  refuser,
  generer,
  deposerScan,
  validerScan,
  refuserScan,
};