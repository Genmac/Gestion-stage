
const express = require("express");

const {
  authentifier,
  exigerRole,
} = require("../middleware/authentifier");

const {
  uploadCandidature,
  validerContenuFichier,
  gererErreurUpload,
} = require("../middleware/upload");

const campagnesController = require("../controllers/campagnes");
const candidaturesController = require("../controllers/candidatures");
const transmissionsController = require("../controllers/transmissions");
const envoisCvController = require("../controllers/envois-cv");

const router = express.Router();

// ===================== LECTURE =====================

// Liste des campagnes.
router.get(
  "/",
  authentifier,
  exigerRole("admin", "etudiant"),
  campagnesController.lister,
);

// Liste des filières.
// Cette route doit rester AVANT /:id.
router.get(
  "/filieres",
  authentifier,
  exigerRole("admin"),
  campagnesController.listerFilieres,
);

// Détail d'une campagne.
router.get(
  "/:id",
  authentifier,
  exigerRole("admin", "etudiant"),
  campagnesController.detail,
);

// ===================== ÉCRITURE DES CAMPAGNES =====================

// Créer une campagne.
router.post(
  "/",
  authentifier,
  exigerRole("admin"),
  campagnesController.creer,
);

// Modifier une campagne.
router.put(
  "/:id",
  authentifier,
  exigerRole("admin"),
  campagnesController.modifier,
);

// Fermer une campagne.
router.put(
  "/:id/fermer",
  authentifier,
  exigerRole("admin"),
  campagnesController.fermer,
);

// Rouvrir une campagne fermée (décidé le 20 décembre).
router.put(
  "/:id/rouvrir",
  authentifier,
  exigerRole("admin"),
  campagnesController.rouvrir,
);

// Annuler une campagne.
router.put(
  "/:id/annuler",
  authentifier,
  exigerRole("admin"),
  campagnesController.annuler,
);

// ===================== C2 : TRANSMISSION DES CV =====================

// Marquer comme transmis les CV que l'admin a envoyés lui-même, hors plateforme (décidé le 20 décembre).
router.put(
  "/:id/transmettre",
  authentifier,
  exigerRole("admin"),
  transmissionsController.transmettre,
);

// Envoyer des CV à une entreprise par e-mail, depuis la plateforme (décidé le 27 décembre).
router.post(
  "/:id/envois",
  authentifier,
  exigerRole("admin"),
  envoisCvController.envoyer,
);

// ===================== CANDIDATURES =====================

// Déposer une candidature : le CV (PDF, champ « cv ») et, pour une offre, la lettre de motivation facultative
// (PDF, champ « lettre »). Deux fichiers dans une requête : uploadCandidature au lieu de upload.single.
router.post(
  "/:id/candidatures",
  authentifier,
  exigerRole("etudiant"),
  uploadCandidature,
  validerContenuFichier,
  candidaturesController.candidater,
  gererErreurUpload,
);

module.exports = router;
