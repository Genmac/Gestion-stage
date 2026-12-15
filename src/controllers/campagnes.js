// Les campagnes côté admin : lister, voir, créer, modifier, fermer, annuler.
// (Les candidatures des étudiants sont dans controllers/candidatures.js.)
// Chaque fonction : lit la requête, vérifie, appelle le service, répond. Aucun SQL ici.
// Un admin de département gère les campagnes de SON département ; l'administration générale (ALL) les lit toutes,
// mais ne peut rien écrire : authentifier le refuse déjà pour toute méthode autre que GET.

const campagnesService = require("../services/campagnes");
const entreprisesService = require("../services/entreprises");
const pages = require("../services/pages");
const { notifier } = require("../services/notifications");
const annonces = require("../services/annonces");
const {
  calculerAnneeUniversitaire,
  verifierDate,
} = require("../services/dates");

const TYPES_DE_CAMPAGNE = ["offre", "envoi_cv"];

// ===================== PETITES FONCTIONS COMMUNES =====================

function repondreErreurValidation(res, message) {
  return res.status(400).json({
    success: false,
    error: { code: "VALIDATION_ERROR", message: message },
  });
}

// Même réponse si la campagne n'existe pas ou si l'admin ne peut pas la voir
function repondreCampagneIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: {
      code: "INTROUVABLE",
      message: "Cette campagne est introuvable.",
    },
  });
}

function repondreConflit(res, message) {
  return res
    .status(409)
    .json({ success: false, error: { code: "CONFLIT", message: message } });
}

// Lit l'identifiant de l'URL. Renvoie l'entier, ou null s'il est invalide.
function lireIdentifiantCampagne(req) {
  const campagneId = Number(req.params.id);
  if (!Number.isInteger(campagneId) || campagneId <= 0) {
    return null;
  }
  return campagneId;
}

function estAdminGeneral(utilisateur) {
  return utilisateur.departement === "ALL";
}

// Lecture : l'administration générale voit tout, un admin de département voit les campagnes du sien
function peutVoirLaCampagne(utilisateur, campagne) {
  return (
    estAdminGeneral(utilisateur) ||
    campagne.departement_id === utilisateur.departement_id
  );
}

// Charge la campagne de l'URL pour une ÉCRITURE : elle doit être du département de l'admin.
// Renvoie la campagne, ou null après avoir répondu 400 (identifiant) ou 404.
async function chargerCampagneAModifier(req, res) {
  const campagneId = lireIdentifiantCampagne(req);
  if (campagneId === null) {
    repondreErreurValidation(res, "Identifiant de campagne invalide.");
    return null;
  }
  const campagne = await campagnesService.trouverCampagne(campagneId);
  if (
    campagne === null ||
    campagne.departement_id !== req.utilisateur.departement_id
  ) {
    repondreCampagneIntrouvable(res);
    return null;
  }
  return campagne;
}

// La campagne et ses candidatures : la réponse de « voir », « créer » et « modifier »
async function lireCampagneAvecCandidatures(campagneId) {
  const campagne = await campagnesService.trouverCampagne(campagneId);
  campagne.candidatures =
    await campagnesService.listerCandidaturesDeLaCampagne(campagneId);
  return campagne;
}

// ===================== VÉRIFICATION DES CHAMPS =====================
// Chaque fonction renvoie un message d'erreur en français, ou null si tout va bien.

function verifierTitre(corps) {
  if (typeof corps.titre !== "string" || corps.titre.trim() === "") {
    return "Le titre est obligatoire.";
  }
  if (corps.titre.trim().length > 150) {
    return "Le titre ne doit pas dépasser 150 caractères.";
  }
  return null;
}

function verifierDescription(corps) {
  if (corps.description === undefined || corps.description === null) {
    return null;
  }
  if (typeof corps.description !== "string") {
    return "La description doit être du texte.";
  }
  if (corps.description.trim().length > 5000) {
    return "La description ne doit pas dépasser 5 000 caractères.";
  }
  return null;
}

// Le niveau est facultatif (vide = tous les niveaux) ; sinon il doit exister chez les étudiants du département
function verifierNiveau(corps, niveauxExistants) {
  if (
    corps.niveau === undefined ||
    corps.niveau === null ||
    corps.niveau === ""
  ) {
    return null;
  }
  if (
    typeof corps.niveau !== "string" ||
    !niveauxExistants.includes(corps.niveau)
  ) {
    return "Ce niveau n'existe pas dans le département.";
  }
  return null;
}

// Les filières sont facultatives (aucune = toutes) ; chacune doit exister chez les étudiants du département
function verifierFilieres(corps, filieresExistantes) {
  if (corps.filieres === undefined || corps.filieres === null) {
    return null;
  }
  if (!Array.isArray(corps.filieres)) {
    return "Les filières doivent être une liste.";
  }
  for (const filiere of corps.filieres) {
    if (typeof filiere !== "string" || !filieresExistantes.includes(filiere)) {
      return (
        "La filière « " +
        String(filiere) +
        " » n'existe pas dans le département."
      );
    }
  }
  return null;
}

// Les places sont indicatives (décidé le 13 décembre) : un entier positif, ou rien
function verifierPlaces(corps) {
  if (
    corps.places === undefined ||
    corps.places === null ||
    corps.places === ""
  ) {
    return null;
  }
  if (
    typeof corps.places !== "number" ||
    !Number.isInteger(corps.places) ||
    corps.places <= 0
  ) {
    return "Le nombre de places doit être un entier positif.";
  }
  return null;
}

// La date limite doit être une vraie date, pas dans le passé. À la modification, on garde le droit de laisser
// la date actuelle telle quelle (une campagne fermée peut avoir une date limite passée) : dateActuelle.
function verifierDateLimite(corps, dateDuJour, dateActuelle) {
  const erreur = verifierDate(corps.date_limite, "La date limite");
  if (erreur !== null) {
    return erreur;
  }
  const dateLimite = corps.date_limite.trim();
  if (dateLimite < dateDuJour && dateLimite !== dateActuelle) {
    return "La date limite ne peut pas être dans le passé.";
  }
  return null;
}

// Les champs communs à la création et à la modification.
// Renvoie { message } (erreur 400) ou { donnees } prêtes pour le service.
async function lireChampsCommuns(corps, departementId, dateActuelle) {
  const existants =
    await campagnesService.listerFilieresEtNiveaux(departementId);
  const dateDuJour = await campagnesService.lireDateDuJour();
  const message =
    verifierTitre(corps) ||
    verifierDescription(corps) ||
    verifierFilieres(corps, existants.filieres) ||
    verifierNiveau(corps, existants.niveaux) ||
    verifierPlaces(corps) ||
    verifierDateLimite(corps, dateDuJour, dateActuelle);
  if (message) {
    return { message: message };
  }
  return {
    donnees: {
      titre: corps.titre.trim(),
      description:
        typeof corps.description === "string" && corps.description.trim() !== ""
          ? corps.description.trim()
          : null,
      niveau:
        typeof corps.niveau === "string" && corps.niveau !== ""
          ? corps.niveau
          : null,
      places: typeof corps.places === "number" ? corps.places : null,
      dateLimite: corps.date_limite.trim(),
      filieres: Array.isArray(corps.filieres)
        ? [...new Set(corps.filieres)]
        : [],
    },
  };
}

// Le type et l'entreprise (création seulement) : le type est connu, l'entreprise existe et est validée.
// Renvoie un message d'erreur, ou null.
async function verifierTypeEtEntreprise(corps) {
  if (!TYPES_DE_CAMPAGNE.includes(corps.type)) {
    return "Le type doit être « offre » ou « envoi_cv ».";
  }
  if (
    typeof corps.entreprise_id !== "number" ||
    !Number.isInteger(corps.entreprise_id) ||
    corps.entreprise_id <= 0
  ) {
    return "Précisez l'entreprise (entreprise_id).";
  }
  const entreprise = await entreprisesService.trouverEntrepriseParId(
    corps.entreprise_id,
  );
  if (entreprise === null || entreprise.statut !== "validee") {
    return "Choisissez une entreprise validée.";
  }
  return null;
}

// Le motif d'annulation est facultatif : absent, null ou vide veut dire « pas de motif »
function verifierMotif(corps) {
  if (corps.motif === undefined || corps.motif === null) {
    return null;
  }
  if (typeof corps.motif !== "string") {
    return "Le motif doit être du texte.";
  }
  if (corps.motif.trim().length > 500) {
    return "Le motif ne doit pas dépasser 500 caractères.";
  }
  return null;
}

// ===================== LES ROUTES : LECTURE =====================

// Un étudiant : les campagnes qu'il voit (campagnes-et-emails.md §4.2), avec ma_candidature
async function listerPourEtudiant(req, res, next) {
  try {
    const profil = await campagnesService.trouverProfilEtudiant(
      req.utilisateur.id,
    );
    if (profil === null) {
      return res.json({ success: true, data: [] });
    }
    const campagnes = await campagnesService.listerCampagnesPourEtudiant(
      profil,
      null,
    );
    return res.json({ success: true, data: campagnes });
  } catch (err) {
    next(err);
  }
}

// GET /api/campagnes?departement_id=2   (admin)
// L'administration générale peut filtrer par département ; un admin de département voit toujours le sien.
// Étudiant : les campagnes qu'il voit, avec ouverte_aux_candidatures et ma_candidature ({ id, statut } ou null).
async function lister(req, res, next) {
  if (req.utilisateur.role === "etudiant") {
    return listerPourEtudiant(req, res, next);
  }

  try {
    const choix = await pages.choisirDepartementDuFiltre(
      req.utilisateur,
      req.query.departement_id,
    );
    if (choix.message) {
      return repondreErreurValidation(res, choix.message);
    }
    const campagnes = await campagnesService.listerCampagnes(
      choix.departementId,
    );
    return res.json({ success: true, data: campagnes });
  } catch (err) {
    next(err);
  }
}

// GET /api/campagnes/filieres   (admin) : { filieres, niveaux } qui existent chez les étudiants du département
async function listerFilieres(req, res, next) {
  try {
    const choix = await pages.choisirDepartementDuFiltre(
      req.utilisateur,
      req.query.departement_id,
    );
    if (choix.message) {
      return repondreErreurValidation(res, choix.message);
    }
    const valeurs = await campagnesService.listerFilieresEtNiveaux(
      choix.departementId,
    );
    return res.json({ success: true, data: valeurs });
  } catch (err) {
    next(err);
  }
}

// Un étudiant : la campagne si elle fait partie de celles qu'il voit, sinon 404. Sans l'e-mail de l'entreprise
// (les CV passent par l'école), sans les candidatures des autres.
async function detailPourEtudiant(req, res, campagneId) {
  const profil = await campagnesService.trouverProfilEtudiant(
    req.utilisateur.id,
  );
  const campagne =
    profil === null
      ? null
      : await campagnesService.trouverCampagnePourEtudiant(profil, campagneId);
  if (campagne === null) {
    return repondreCampagneIntrouvable(res);
  }
  return res.json({ success: true, data: campagne });
}

// GET /api/campagnes/:id   (admin, etudiant)
// Admin : la campagne, ses filières, son entreprise (nom, ville, pays, e-mail) et ses candidatures.
async function detail(req, res, next) {
  try {
    const campagneId = lireIdentifiantCampagne(req);
    if (campagneId === null) {
      return repondreErreurValidation(res, "Identifiant de campagne invalide.");
    }

    if (req.utilisateur.role === "etudiant") {
      return await detailPourEtudiant(req, res, campagneId);
    }
    const campagne = await campagnesService.trouverCampagne(campagneId);
    if (campagne === null || !peutVoirLaCampagne(req.utilisateur, campagne)) {
      return repondreCampagneIntrouvable(res);
    }
    campagne.candidatures =
      await campagnesService.listerCandidaturesDeLaCampagne(campagneId);
    return res.json({ success: true, data: campagne });
  } catch (err) {
    next(err);
  }
}

// ===================== LES ROUTES : ÉCRITURE =====================

// POST /api/campagnes
// corps : { type, entreprise_id, titre, description, filieres, niveau, places, date_limite }
// La campagne appartient au département de l'admin qui la crée. Après le COMMIT, l'annonce aux étudiants visés
// (notification et e-mail, écrite par C) : elle ne bloque jamais la création.
async function creer(req, res, next) {
  try {
    const corps = req.body;
    const messageType = await verifierTypeEtEntreprise(corps);
    if (messageType !== null) {
      return repondreErreurValidation(res, messageType);
    }
    const departementId = req.utilisateur.departement_id;
    const champs = await lireChampsCommuns(corps, departementId, null);
    if (champs.message) {
      return repondreErreurValidation(res, champs.message);
    }

    const donnees = {
      ...champs.donnees,
      type: corps.type,
      departementId: departementId,
      entrepriseId: corps.entreprise_id,
      anneeUniversitaire: calculerAnneeUniversitaire(new Date()),
    };
    const campagneId = await campagnesService.creerCampagne(
      donnees,
      req.utilisateur.id,
    );

    try {
      await annonces.annoncerCampagne(campagneId);
    } catch (err) {
      console.error(
        "Annonce de la campagne " + campagneId + " non envoyée :",
        err.message,
      );
    }
    const campagne = await lireCampagneAvecCandidatures(campagneId);
    return res.status(201).json({ success: true, data: campagne });
  } catch (err) {
    next(err);
  }
}

// PUT /api/campagnes/:id
// corps : { titre, description, filieres, niveau, places, date_limite }. Le type et l'entreprise ne changent pas :
// s'ils sont envoyés et différents, c'est une erreur plutôt qu'un changement ignoré en silence.
async function modifier(req, res, next) {
  try {
    const campagne = await chargerCampagneAModifier(req, res);
    if (campagne === null) {
      return;
    }
    if (campagne.statut === "annulee") {
      return repondreConflit(
        res,
        "Cette campagne est annulée : elle ne peut plus être modifiée.",
      );
    }
    const corps = req.body;
    if (
      (corps.type !== undefined && corps.type !== campagne.type) ||
      (corps.entreprise_id !== undefined &&
        corps.entreprise_id !== campagne.entreprise_id)
    ) {
      return repondreErreurValidation(
        res,
        "Le type et l'entreprise d'une campagne ne peuvent pas être modifiés.",
      );
    }
    const champs = await lireChampsCommuns(
      corps,
      campagne.departement_id,
      campagne.date_limite,
    );
    if (champs.message) {
      return repondreErreurValidation(res, champs.message);
    }

    const modifiee = await campagnesService.modifierCampagne(
      campagne.id,
      champs.donnees,
    );
    if (!modifiee) {
      return repondreConflit(
        res,
        "Cette campagne est annulée : elle ne peut plus être modifiée.",
      );
    }
    return res.json({
      success: true,
      data: await lireCampagneAvecCandidatures(campagne.id),
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/campagnes/:id/fermer : plus de candidatures, mais l'admin peut encore transmettre et décider
async function fermer(req, res, next) {
  try {
    const campagne = await chargerCampagneAModifier(req, res);
    if (campagne === null) {
      return;
    }
    const fermee = await campagnesService.fermerCampagne(campagne.id);
    if (!fermee) {
      return repondreConflit(
        res,
        "Seule une campagne ouverte peut être fermée.",
      );
    }
    return res.json({
      success: true,
      data: await lireCampagneAvecCandidatures(campagne.id),
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/campagnes/:id/annuler   corps : { motif } (facultatif)
// Les candidatures envoyées ou transmises sont annulées dans la même transaction ; leurs étudiants sont
// prévenus APRÈS le COMMIT (une notification ratée n'annule jamais l'annulation).
async function annuler(req, res, next) {
  try {
    const campagne = await chargerCampagneAModifier(req, res);
    if (campagne === null) {
      return;
    }
    const messageMotif = verifierMotif(req.body);
    if (messageMotif !== null) {
      return repondreErreurValidation(res, messageMotif);
    }
    let motif = null;
    if (typeof req.body.motif === "string" && req.body.motif.trim() !== "") {
      motif = req.body.motif.trim();
    }

    const resultat = await campagnesService.annulerCampagne(campagne.id, motif);
    if (!resultat.annulee) {
      return repondreConflit(res, "Cette campagne est déjà annulée.");
    }

    let message =
      "La campagne « " +
      campagne.titre +
      " » (" +
      campagne.entreprise +
      ") est annulée : votre candidature est annulée.";
    if (motif !== null) {
      message = message + " Motif : " + motif;
    }
    for (const etudiantId of resultat.etudiantIds) {
      await notifier(etudiantId, message, "etudiant.html#obtenir-stage");
    }
    return res.json({
      success: true,
      data: await lireCampagneAvecCandidatures(campagne.id),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  lister,
  listerFilieres,
  detail,
  creer,
  modifier,
  fermer,
  annuler,
};
