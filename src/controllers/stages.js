// Les stages : déclarer, lister ceux qu'on a le droit de voir, lire le détail d'un dossier, lire son historique,
// affecter l'encadrant, rattacher le maître de stage, annuler.
// Chaque fonction : lit la requête, vérifie, appelle le service, répond.
// La règle d'accès (qui voit quel stage) est dans services/acces.js : on l'appelle, on ne la réécrit pas.

const stagesService = require("../services/stages");
const entreprisesService = require("../services/entreprises");
const { trouverStageAccessible } = require("../services/acces");
const {
  notifier,
  notifierAdminsDuDepartement,
  decrireAuteur,
} = require("../services/notifications");
const { supprimerFichierDepose } = require("../middleware/upload");
const pages = require("../services/pages");
const {
  nomDePersonneInvalide,
  texteSansLettre,
} = require("../services/textes");
const {
  telephoneInvalide,
  emailInvalide,
  MESSAGE_TELEPHONE,
} = require("../services/coordonnees");
const {
  listerAnneesUniversitairesPossibles,
  dateTropAncienne,
} = require("../services/dates");

function repondreIdentifiantInvalide(res) {
  return res.status(400).json({
    success: false,
    error: {
      code: "VALIDATION_ERROR",
      message: "Identifiant de stage invalide.",
    },
  });
}

// 404 aussi quand le stage existe mais que l'utilisateur n'a pas le droit de le voir :
// on ne révèle pas l'existence d'un dossier à quelqu'un qui n'a pas à le connaître
function repondreStageIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: { code: "INTROUVABLE", message: "Ce stage est introuvable." },
  });
}

// GET /api/stages
// Les stages visibles par l'utilisateur connecté (le service choisit la requête selon son rôle).
const STATUTS_STAGE = ["declare", "en_cours", "cloture", "annule"];

function repondreValidation(res, message) {
  return res.status(400).json({
    success: false,
    error: { code: "VALIDATION_ERROR", message: message },
  });
}

// GET /api/stages?page=2&statut=en_cours&recherche=faye&departement_id=2   (admin seulement)
// Une page de stages pour l'onglet « Stages » : { stages, total, page, par_page }.
async function listerUnePage(req, res) {
  const choixPage = pages.lireNumeroDePage(req.query.page);
  if (choixPage.message !== undefined) {
    return repondreValidation(res, choixPage.message);
  }
  const choixDepartement = await pages.choisirDepartementDuFiltre(
    req.utilisateur,
    req.query.departement_id,
  );
  if (choixDepartement.message !== undefined) {
    return repondreValidation(res, choixDepartement.message);
  }
  let statut = null;
  if (typeof req.query.statut === "string" && req.query.statut !== "") {
    statut = req.query.statut;
  }
  if (statut !== null && !STATUTS_STAGE.includes(statut)) {
    return repondreValidation(res, "Statut de stage inconnu.");
  }
  // ILIKE '%faye%' : contient « faye », sans tenir compte des majuscules
  let recherche = null;
  if (
    typeof req.query.recherche === "string" &&
    req.query.recherche.trim() !== ""
  ) {
    recherche = "%" + req.query.recherche.trim() + "%";
  }
  const filtres = {
    departementId: choixDepartement.departementId,
    statut: statut,
    recherche: recherche,
  };
  const total = await stagesService.compterStagesAdmin(filtres);
  const stages = await stagesService.listerPageDeStagesAdmin(
    filtres,
    pages.ELEMENTS_PAR_PAGE,
    pages.calculerDecalage(choixPage.page),
  );
  return res.json({
    success: true,
    data: {
      stages: stages,
      total: total,
      page: choixPage.page,
      par_page: pages.ELEMENTS_PAR_PAGE,
    },
  });
}

async function lister(req, res, next) {
  try {
    // Avec ?page= : l'onglet « Stages » de l'admin, découpé en pages de 50
    if (req.query.page !== undefined && req.utilisateur.role === "admin") {
      return await listerUnePage(req, res);
    }
    const stages = await stagesService.listerStages(req.utilisateur);
    return res.json({ success: true, data: stages });
  } catch (err) {
    next(err);
  }
}

// GET /api/stages/:id
async function detail(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }

    const stageAccessible = await trouverStageAccessible(
      req.utilisateur,
      stageId,
    );
    if (!stageAccessible) {
      return repondreStageIntrouvable(res);
    }

    const dossier = await stagesService.lireDetailStage(stageId);
    return res.json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

// GET /api/stages/:id/historique
async function historique(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }

    const stageAccessible = await trouverStageAccessible(
      req.utilisateur,
      stageId,
    );
    if (!stageAccessible) {
      return repondreStageIntrouvable(res);
    }

    const lignes = await stagesService.listerHistoriqueStage(stageId);
    return res.json({ success: true, data: lignes });
  } catch (err) {
    next(err);
  }
}

// ---------- Petits outils pour les écritures ----------

// Lit un identifiant envoyé dans le corps JSON : un nombre, ou un texte fait de chiffres.
// Renvoie un entier positif, ou null si la valeur est absente ou invalide.
function lireIdentifiantDuCorps(valeur) {
  if (typeof valeur !== "number" && typeof valeur !== "string") {
    return null;
  }
  const identifiant = Number(valeur);
  if (!Number.isInteger(identifiant) || identifiant <= 0) {
    return null;
  }
  return identifiant;
}

// Un stage « ouvert » est un stage dont le dossier vit encore : déclaré ou en cours.
// Annulé ou clôturé, il n'accepte plus de changement.
function stageEstOuvert(stage) {
  return stage.statut === "declare" || stage.statut === "en_cours";
}

function repondreStageModifieEntreTemps(res) {
  return res.status(409).json({
    success: false,
    error: {
      code: "CONFLIT",
      message:
        "Ce stage vient d'être modifié par quelqu'un d'autre. Rechargez la page puis réessayez.",
    },
  });
}

// Renvoie un message d'erreur en français, ou null si cet encadrant peut être affecté à ce stage
function verifierEncadrant(encadrant, stage) {
  if (!encadrant) {
    return "Cet encadrant est introuvable, ou son compte n'est pas actif.";
  }
  if (encadrant.departement_id !== stage.etudiant_departement_id) {
    return "Cet encadrant n'est pas du département de l'étudiant.";
  }
  return null;
}

// Renvoie un message d'erreur en français, ou null si ce maître de stage peut être rattaché à ce stage
function verifierMaitreStage(maitreStage, stage) {
  if (!maitreStage) {
    return "Ce maître de stage est introuvable, ou son compte n'est pas actif.";
  }
  if (maitreStage.entreprise_id !== stage.entreprise_id) {
    return "Ce maître de stage n'appartient pas à l'entreprise du stage.";
  }
  return null;
}

// ---------- Les écritures ----------

// PUT /api/stages/:id/encadrant   (admin)
// corps : { encadrant_id }
// Sert aussi à CHANGER d'encadrant, tant que le stage n'est pas clôturé (décidé le 12 décembre) :
// l'ancien encadrant est alors prévenu. Ses visites déjà faites gardent leur auteur.
async function affecterEncadrant(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }
    const encadrantId = lireIdentifiantDuCorps(req.body.encadrant_id);
    if (!encadrantId) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "L'identifiant de l'encadrant est obligatoire.",
        },
      });
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (!stage) {
      return repondreStageIntrouvable(res);
    }
    if (!stageEstOuvert(stage)) {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message:
            "On ne peut affecter un encadrant qu'à un stage déclaré ou en cours.",
        },
      });
    }

    const encadrant = await stagesService.trouverEncadrantActif(encadrantId);
    const messageErreur = verifierEncadrant(encadrant, stage);
    if (messageErreur) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: messageErreur },
      });
    }
    if (stage.encadrant_id === encadrant.id) {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message: "Cet encadrant suit déjà ce stage.",
        },
      });
    }
    const ancienEncadrantId = stage.encadrant_id;

    // On lit le nom de l'étudiant AVANT la transaction : une erreur de lecture ne doit pas arriver après le COMMIT
    const etudiant = await stagesService.trouverIdentiteUtilisateur(
      stage.etudiant_id,
    );
    const affecte = await stagesService.affecterEncadrantAuStage(
      stageId,
      stage.statut,
      encadrant,
      req.utilisateur.id,
    );
    if (!affecte) {
      return repondreStageModifieEntreTemps(res);
    }

    // Les notifications partent APRÈS le COMMIT
    await notifier(
      encadrant.id,
      `Vous avez été désigné(e) encadrant du stage de ${etudiant.prenom} ${etudiant.nom}.`,
      "encadrant.html#etudiants",
    );
    await notifier(
      stage.etudiant_id,
      `${encadrant.prenom} ${encadrant.nom} a été affecté(e) comme encadrant de votre stage.`,
      "etudiant.html#mon-stage",
    );
    if (ancienEncadrantId !== null) {
      await notifier(
        ancienEncadrantId,
        `L'administration vous a retiré l'encadrement du stage de ${etudiant.prenom} ${etudiant.nom} : ${encadrant.prenom} ${encadrant.nom} le suit désormais.`,
        "encadrant.html#etudiants",
      );
    }

    const dossier = await stagesService.lireDetailStage(stageId);
    return res.json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

// PUT /api/stages/:id/maitre-stage   (admin)
// corps : { maitre_stage_id }
// L'admin a d'abord créé le compte du maître de stage ; il le rattache ensuite au stage.
// Sans ce rattachement, C refuse de soumettre la convention.
async function rattacherMaitreStage(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }
    const maitreStageId = lireIdentifiantDuCorps(req.body.maitre_stage_id);
    if (!maitreStageId) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "L'identifiant du maître de stage est obligatoire.",
        },
      });
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (!stage) {
      return repondreStageIntrouvable(res);
    }
    if (!stageEstOuvert(stage)) {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message:
            "On ne peut rattacher un maître de stage qu'à un stage déclaré ou en cours.",
        },
      });
    }

    const maitreStage =
      await stagesService.trouverMaitreStageActif(maitreStageId);
    const messageErreur = verifierMaitreStage(maitreStage, stage);
    if (messageErreur) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: messageErreur },
      });
    }

    const rattache = await stagesService.rattacherMaitreStageAuStage(
      stageId,
      stage.statut,
      maitreStage,
      req.utilisateur.id,
    );
    if (!rattache) {
      return repondreStageModifieEntreTemps(res);
    }

    await notifier(
      stage.etudiant_id,
      `Le compte de votre maître de stage (${maitreStage.prenom} ${maitreStage.nom}) a été rattaché à votre stage.`,
      "etudiant.html#mon-stage",
    );

    const dossier = await stagesService.lireDetailStage(stageId);
    return res.json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

// PUT /api/stages/:id/annuler   (étudiant, admin)
// corps : { motif }
// L'étudiant renonce à SON stage tant qu'il est « declare » ; l'admin peut annuler un stage « declare » ou « en_cours ».
async function annuler(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }
    if (typeof req.body.motif !== "string" || req.body.motif.trim() === "") {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Le motif d'annulation est obligatoire.",
        },
      });
    }
    const motif = req.body.motif.trim();
    if (motif.length > LONGUEUR_MAX_MOTIF) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: `Le motif ne doit pas dépasser ${LONGUEUR_MAX_MOTIF} caractères.`,
        },
      });
    }

    // Pour un étudiant, trouverStageAccessible ne renvoie que SON stage : celui d'un autre donne 404
    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (!stage) {
      return repondreStageIntrouvable(res);
    }

    const estEtudiant = req.utilisateur.role === "etudiant";
    if (estEtudiant && stage.statut !== "declare") {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message:
            "Vous ne pouvez annuler que votre stage encore au statut déclaré. Pour un stage en cours, contactez l'administration.",
        },
      });
    }
    if (!estEtudiant && !stageEstOuvert(stage)) {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message: "Ce stage est déjà annulé ou clôturé.",
        },
      });
    }

    const annule = await stagesService.annulerStage(
      stageId,
      stage.statut,
      motif,
      req.utilisateur.id,
    );
    if (!annule) {
      return repondreStageModifieEntreTemps(res);
    }

    // Si l'étudiant annule lui-même, il le sait déjà : on ne le notifie que lorsque c'est l'admin
    if (!estEtudiant) {
      await notifier(
        stage.etudiant_id,
        `Votre stage a été annulé par l'administration. Motif : ${motif}`,
        "etudiant.html#mon-stage",
      );
    }

    const dossier = await stagesService.lireDetailStage(stageId);
    return res.json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

// ---------- La déclaration ----------

// Tailles maximales des colonnes de la table stages (voir db/schema.sql) : au-delà, PostgreSQL refuserait (500)
const LONGUEUR_MAX_POSTE = 150;
const LONGUEUR_MAX_MOTIF = 1000;
const LONGUEUR_MAX_MS_NOM = 150;
const LONGUEUR_MAX_MS_EMAIL = 255;
const LONGUEUR_MAX_MS_TELEPHONE = 30;

// Refuse la déclaration. Le fichier est déjà rangé dans uploads/ (multer passe avant le contrôleur) :
// on le supprime avant de répondre, sinon il resterait sur le disque sans aucun stage.
async function refuserDeclaration(req, res, statut, code, message) {
  await supprimerFichierDepose(req);
  return res
    .status(statut)
    .json({ success: false, error: { code: code, message: message } });
}

// En multipart, tous les champs arrivent en texte. Renvoie le texte sans espaces autour, ou '' si le champ manque.
function lireTexte(valeur) {
  if (typeof valeur !== "string") {
    return "";
  }
  return valeur.trim();
}

// La date du jour au format AAAA-MM-JJ
function dateDuJour() {
  const aujourdHui = new Date();
  const annee = aujourdHui.getFullYear();
  const mois = String(aujourdHui.getMonth() + 1).padStart(2, "0");
  const jour = String(aujourdHui.getDate()).padStart(2, "0");
  return `${annee}-${mois}-${jour}`;
}

// Renvoie un message d'erreur, ou null si le texte est une vraie date AAAA-MM-JJ qui n'est pas dans le futur
function verifierDateAcceptation(texte) {
  // Le modèle : 4 chiffres, tiret, 2 chiffres, tiret, 2 chiffres
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte)) {
    return "La date d'acceptation est obligatoire, au format AAAA-MM-JJ.";
  }
  const annee = Number(texte.slice(0, 4));
  const mois = Number(texte.slice(5, 7));
  const jour = Number(texte.slice(8, 10));
  // JavaScript accepte le 31 février et le transforme en 3 mars : si la date a « glissé », elle n'existe pas
  const date = new Date(annee, mois - 1, jour);
  if (
    date.getFullYear() !== annee ||
    date.getMonth() !== mois - 1 ||
    date.getDate() !== jour
  ) {
    return "La date d'acceptation n'existe pas.";
  }
  // Deux dates écrites AAAA-MM-JJ se comparent comme des textes
  if (texte > dateDuJour()) {
    return "La date d'acceptation ne peut pas être dans le futur.";
  }
  if (dateTropAncienne(texte)) {
    return "La date d'acceptation est trop ancienne (plus de 5 ans) : vérifiez l'année.";
  }
  return null;
}

// Les champs du stage lui-même. Renvoie un message d'erreur, ou null si tout va bien.
function verifierChampsDeclaration(corps) {
  if (!lireIdentifiantDuCorps(corps.entreprise_id)) {
    return "L'entreprise est obligatoire.";
  }
  const poste = lireTexte(corps.poste);
  if (poste === "") {
    return "Le poste est obligatoire.";
  }
  if (poste.length > LONGUEUR_MAX_POSTE) {
    return `Le poste est trop long (${LONGUEUR_MAX_POSTE} caractères au maximum).`;
  }
  if (texteSansLettre(poste)) {
    return "Le poste doit contenir au moins une lettre.";
  }
  return verifierDateAcceptation(lireTexte(corps.date_acceptation));
}

// Les coordonnées d'un maître de stage qui n'a pas encore de compte. Message d'erreur, ou null.
function verifierCoordonneesMaitreStage(corps) {
  const nom = lireTexte(corps.ms_nom);
  const email = lireTexte(corps.ms_email);
  if (nom === "") {
    return "Le nom du maître de stage est obligatoire.";
  }
  if (nom.length > LONGUEUR_MAX_MS_NOM) {
    return `Le nom du maître de stage est trop long (${LONGUEUR_MAX_MS_NOM} caractères au maximum).`;
  }
  if (nomDePersonneInvalide(nom)) {
    return "Le nom du maître de stage ne doit contenir ni chiffre ni symbole.";
  }
  if (emailInvalide(email)) {
    return "L'email du maître de stage est obligatoire et doit être valide.";
  }
  if (email.length > LONGUEUR_MAX_MS_EMAIL) {
    return `L'email du maître de stage est trop long (${LONGUEUR_MAX_MS_EMAIL} caractères au maximum).`;
  }
  if (lireTexte(corps.ms_telephone).length > LONGUEUR_MAX_MS_TELEPHONE) {
    return `Le téléphone du maître de stage est trop long (${LONGUEUR_MAX_MS_TELEPHONE} caractères au maximum).`;
  }
  if (telephoneInvalide(corps.ms_telephone)) {
    return MESSAGE_TELEPHONE;
  }
  return null;
}

// Le maître de stage : SOIT un compte existant (maitre_stage_id), SOIT ses coordonnées (ms_nom, ms_email).
// Jamais les deux, jamais aucun. Message d'erreur, ou null.
function verifierChoixMaitreStage(corps) {
  const aChoisiUnCompte = lireTexte(corps.maitre_stage_id) !== "";
  const aSaisiDesCoordonnees =
    lireTexte(corps.ms_nom) !== "" ||
    lireTexte(corps.ms_email) !== "" ||
    lireTexte(corps.ms_telephone) !== "";
  if (aChoisiUnCompte && aSaisiDesCoordonnees) {
    return "Choisissez un maître de stage dans la liste OU saisissez ses coordonnées, pas les deux.";
  }
  if (!aChoisiUnCompte && !aSaisiDesCoordonnees) {
    return "Le maître de stage est obligatoire : choisissez-le dans la liste ou saisissez ses coordonnées.";
  }
  if (aChoisiUnCompte) {
    if (!lireIdentifiantDuCorps(corps.maitre_stage_id)) {
      return "Identifiant de maître de stage invalide.";
    }
    return null;
  }
  return verifierCoordonneesMaitreStage(corps);
}

// Range les champs (déjà vérifiés) dans l'objet attendu par stagesService.declarerStage.
// Le maître de stage : on garde le compte OU les coordonnées, l'autre partie reste à null.
function lireDonneesDeclaration(corps, anneeUniversitaire) {
  const donnees = {
    entrepriseId: lireIdentifiantDuCorps(corps.entreprise_id),
    poste: lireTexte(corps.poste),
    dateAcceptation: lireTexte(corps.date_acceptation),
    anneeUniversitaire: anneeUniversitaire,
    maitreStageId: null,
    msNom: null,
    msEmail: null,
    msTelephone: null,
  };
  if (lireTexte(corps.maitre_stage_id) !== "") {
    donnees.maitreStageId = lireIdentifiantDuCorps(corps.maitre_stage_id);
    return donnees;
  }
  donnees.msNom = lireTexte(corps.ms_nom);
  donnees.msEmail = lireTexte(corps.ms_email).toLowerCase();
  if (lireTexte(corps.ms_telephone) !== "") {
    donnees.msTelephone = lireTexte(corps.ms_telephone);
  }
  return donnees;
}

// Si l'étudiant a choisi un compte : il doit être actif et travailler dans l'entreprise choisie.
// Message d'erreur, ou null. On réutilise verifierMaitreStage (plus haut) : le stage n'existe pas encore,
// on lui donne donc l'entreprise choisie à la place.
async function verifierCompteMaitreStage(donnees) {
  if (donnees.maitreStageId === null) {
    return null;
  }
  const maitreStage = await stagesService.trouverMaitreStageActif(
    donnees.maitreStageId,
  );
  return verifierMaitreStage(maitreStage, {
    entreprise_id: donnees.entrepriseId,
  });
}

// Les notifications de la déclaration (après le COMMIT). Elles ne bloquent jamais : la liste des stages
// sans encadrant, côté admin, montre de toute façon ce qu'il reste à faire.
async function notifierDeclaration(etudiant, donnees, entreprise, auteur) {
  const nomEtudiant = `${etudiant.prenom} ${etudiant.nom}`;
  await notifierAdminsDuDepartement(
    etudiant.departement_id,
    `Le stage de ${nomEtudiant} est déclaré : un encadrant est à affecter.`,
    "admin.html#stages",
  );
  // Déclaré par l'admin à la place de l'étudiant : l'étudiant est prévenu
  if (auteur.role === "admin") {
    await notifier(
      etudiant.id,
      `${decrireAuteur(auteur)} a déclaré votre stage chez ${entreprise.raison_sociale}.`,
      "etudiant.html#mon-stage",
    );
  }
  // Sans compte, le maître de stage ne pourra pas confirmer la convention : l'admin doit le créer
  if (donnees.maitreStageId === null) {
    await notifierAdminsDuDepartement(
      etudiant.departement_id,
      `Le maître de stage de ${nomEtudiant} (${donnees.msNom}, ${entreprise.raison_sociale}) n'a pas de compte : à créer.`,
      "admin.html#utilisateurs",
    );
  }
}

// L'année universitaire du stage est choisie, obligatoire (décidé le 20 décembre) : la précédente ou celle en cours.
// Message d'erreur, ou null.
function verifierAnneeDeclaration(corps) {
  const anneesPossibles = listerAnneesUniversitairesPossibles(new Date());
  if (!anneesPossibles.includes(corps.annee_universitaire)) {
    return (
      "Choisissez l'année universitaire du stage : " +
      anneesPossibles.join(" ou ") +
      "."
    );
  }
  return null;
}

// « Un stage à la fois » : le message quand l'étudiant a encore un stage déclaré ou en cours
function messageStageNonTermine(stage, auteur) {
  if (auteur.role === "admin") {
    return `Cet étudiant a déjà un stage en cours (${stage.annee_universitaire}) : il doit être clôturé ou annulé avant d'en déclarer un autre.`;
  }
  return `Vous avez déjà un stage en cours (${stage.annee_universitaire}) : il doit être clôturé ou annulé avant d'en déclarer un autre.`;
}

function messageStageDejaDeclare(anneeUniversitaire, auteur) {
  if (auteur.role === "admin") {
    return `Cet étudiant a déjà un stage déclaré pour l'année ${anneeUniversitaire}.`;
  }
  return `Vous avez déjà un stage déclaré pour l'année ${anneeUniversitaire}.`;
}

// Pour qui est la déclaration ? L'étudiant connecté, ou, si c'est l'admin, l'étudiant choisi dans etudiant_id :
// un étudiant actif de SON département (décidé le 12 décembre). Renvoie { etudiant } ou { statut, code, message }.
async function trouverEtudiantDeLaDeclaration(utilisateur, corps) {
  if (utilisateur.role !== "admin") {
    return { etudiant: utilisateur };
  }
  const etudiantId = lireIdentifiantDuCorps(corps.etudiant_id);
  if (!etudiantId) {
    return {
      statut: 400,
      code: "VALIDATION_ERROR",
      message: "Choisissez l'étudiant pour qui vous déclarez le stage.",
    };
  }
  const etudiant = await stagesService.trouverEtudiantActif(etudiantId);
  if (!etudiant || etudiant.departement_id !== utilisateur.departement_id) {
    return {
      statut: 404,
      code: "INTROUVABLE",
      message:
        "Cet étudiant est introuvable dans votre département, ou son compte n'est pas actif.",
    };
  }
  return { etudiant: etudiant };
}

// POST /api/stages   (étudiant, ou l'admin à sa place)
// multipart/form-data : entreprise_id, poste, date_acceptation, annee_universitaire,
// maitre_stage_id OU (ms_nom, ms_email, ms_telephone),
// et « fichier » = la preuve d'acceptation (obligatoire). L'admin envoie aussi etudiant_id.
async function declarer(req, res, next) {
  try {
    if (!req.file) {
      return refuserDeclaration(
        req,
        res,
        400,
        "VALIDATION_ERROR",
        "La preuve d'acceptation est obligatoire.",
      );
    }
    const erreurChamps = verifierChampsDeclaration(req.body);
    if (erreurChamps) {
      return refuserDeclaration(
        req,
        res,
        400,
        "VALIDATION_ERROR",
        erreurChamps,
      );
    }
    const erreurChoix = verifierChoixMaitreStage(req.body);
    if (erreurChoix) {
      return refuserDeclaration(req, res, 400, "VALIDATION_ERROR", erreurChoix);
    }
    const erreurAnnee = verifierAnneeDeclaration(req.body);
    if (erreurAnnee) {
      return refuserDeclaration(req, res, 400, "VALIDATION_ERROR", erreurAnnee);
    }

    const recherche = await trouverEtudiantDeLaDeclaration(
      req.utilisateur,
      req.body,
    );
    if (recherche.etudiant === undefined) {
      return refuserDeclaration(
        req,
        res,
        recherche.statut,
        recherche.code,
        recherche.message,
      );
    }
    const etudiant = recherche.etudiant;
    const donnees = lireDonneesDeclaration(
      req.body,
      req.body.annee_universitaire,
    );

    // Une entreprise encore « à valider » est acceptée : l'étudiant vient peut-être de la proposer
    const entreprise = await entreprisesService.trouverEntrepriseParId(
      donnees.entrepriseId,
    );
    if (!entreprise || entreprise.statut === "rejetee") {
      return refuserDeclaration(
        req,
        res,
        400,
        "VALIDATION_ERROR",
        "Cette entreprise est introuvable, ou elle a été rejetée.",
      );
    }
    const erreurCompte = await verifierCompteMaitreStage(donnees);
    if (erreurCompte) {
      return refuserDeclaration(
        req,
        res,
        400,
        "VALIDATION_ERROR",
        erreurCompte,
      );
    }
    const stageNonTermine = await stagesService.trouverStageNonTermine(
      etudiant.id,
    );
    if (stageNonTermine) {
      return refuserDeclaration(
        req,
        res,
        409,
        "CONFLIT",
        messageStageNonTermine(stageNonTermine, req.utilisateur),
      );
    }
    const stageExistant = await stagesService.trouverStageNonAnnule(
      etudiant.id,
      donnees.anneeUniversitaire,
    );
    if (stageExistant) {
      return refuserDeclaration(
        req,
        res,
        409,
        "CONFLIT",
        messageStageDejaDeclare(donnees.anneeUniversitaire, req.utilisateur),
      );
    }

    let stageId;
    try {
      stageId = await stagesService.declarerStage(
        etudiant.id,
        etudiant.departement_id,
        donnees,
        req.file,
        req.utilisateur.id,
      );
    } catch (err) {
      // 23505 = l'index unique uq_stage_par_annee : deux déclarations envoyées en même temps (double clic),
      // la seconde passe la vérification ci-dessus mais la base la refuse
      if (err.code === "23505") {
        return refuserDeclaration(
          req,
          res,
          409,
          "CONFLIT",
          messageStageDejaDeclare(donnees.anneeUniversitaire, req.utilisateur),
        );
      }
      throw err;
    }
    // Une autre déclaration envoyée en même temps vient de passer
    if (stageId === null) {
      return refuserDeclaration(
        req,
        res,
        409,
        "CONFLIT",
        "Un stage vient déjà d'être déclaré. Rechargez la page.",
      );
    }
    // Le fichier appartient maintenant à la base : si une erreur survenait plus loin,
    // gererErreurUpload ne doit surtout plus le supprimer (même règle que deposerScan, dans conventions).
    req.file = null;

    await notifierDeclaration(etudiant, donnees, entreprise, req.utilisateur);
    const dossier = await stagesService.lireDetailStage(stageId);
    return res.status(201).json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  declarer,
  lister,
  detail,
  historique,
  affecterEncadrant,
  rattacherMaitreStage,
  annuler,
};
