// Les URL des campagnes et leurs middlewares. Aucune logique ici.
// Branché dans server.js sous /api/campagnes.
//
// ATTENTION à l'ordre : GET /filieres doit rester AVANT toute route en /:id,
// sinon Express prendrait « filieres » pour un identifiant.
// Lecture (liste et détail) : les admins et les étudiants. Chacun ne voit que ses campagnes (controllers/campagnes.js).

const express = require("express");
const { authentifier, exigerRole } = require("../middleware/authentifier");
const {
  upload,
  validerContenuFichier,
  gererErreurUpload,
} = require("../middleware/upload");
const campagnesController = require("../controllers/campagnes");
const candidaturesController = require("../controllers/candidatures");
const transmissionsController = require("../controllers/transmissions");
const router = express.Router();

// Lecture : admins (l'administration générale voit toutes les campagnes)
router.get(
  "/",
  authentifier,
  exigerRole("admin", "etudiant"),
  campagnesController.lister,
);
router.get(
  "/filieres",
  authentifier,
  exigerRole("admin"),
  campagnesController.listerFilieres,
);
router.get(
  "/:id",
  authentifier,
  exigerRole("admin", "etudiant"),
  campagnesController.detail,
);

// Écriture : admin de département seulement (authentifier refuse déjà l'écriture à l'administration générale)
router.post("/", authentifier, exigerRole("admin"), campagnesController.creer);
router.put(
  "/:id",
  authentifier,
  exigerRole("admin"),
  campagnesController.modifier,
);
router.put(
  "/:id/fermer",
  authentifier,
  exigerRole("admin"),
  campagnesController.fermer,
);
router.put(
  "/:id/annuler",
  authentifier,
  exigerRole("admin"),
  campagnesController.annuler,
);
// Transmettre les CV sélectionnés à l'entreprise par e-mail.
router.put(
  "/:id/transmettre",
  authentifier,
  exigerRole("admin"),
  transmissionsController.transmettre,
);
// Candidater : multipart (le CV dans « cv » et « message » facultatif).
// gererErreurUpload en DERNIER : il répond aux erreurs du fichier et supprime le fichier si le contrôleur échoue.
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
