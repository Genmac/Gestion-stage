
const express = require("express");

const {
  authentifier,
  exigerRole,
} = require("../middleware/authentifier");

const {
  upload,
  validerContenuFichier,
  gererErreurUpload,
} = require("../middleware/upload");

const campagnesController = require("../controllers/campagnes");
const candidaturesController = require("../controllers/candidatures");
const transmissionsController = require("../controllers/transmissions");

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

// Annuler une campagne.
router.put(
  "/:id/annuler",
  authentifier,
  exigerRole("admin"),
  campagnesController.annuler,
);

// ===================== C2 : TRANSMISSION DES CV =====================

// Transmettre les CV sélectionnés à l'entreprise par e-mail.
// Un seul e-mail est envoyé pour toutes les candidatures sélectionnées.
router.put(
  "/:id/transmettre",
  authentifier,
  exigerRole("admin"),
  transmissionsController.transmettre,
);

// ===================== CANDIDATURES =====================

// Déposer une candidature avec un CV PDF.
router.post(
  "/:id/candidatures",
  authentifier,
  exigerRole("etudiant"),
  upload.single("cv"),
  validerContenuFichier,
  candidaturesController.candidater,
  gererErreurUpload,
);

module.exports = router;
