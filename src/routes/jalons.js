// Les URL des jalons et leurs middlewares. Branché dans server.js sous /api/jalons.
// (GET /api/stages/:id/jalons et POST /api/stages/:id/jalons sont dans routes/stages.js, comme /historique.)
// Chaque route : authentifier d'abord, puis exigerRole, puis le contrôleur, qui vérifie « la bonne personne » et le statut.

const express = require("express");
const { authentifier, exigerRole } = require("../middleware/authentifier");
const {
  upload,
  validerContenuFichier,
  gererErreurUpload,
} = require("../middleware/upload");
const jalonsController = require("../controllers/jalons");

const router = express.Router();

// GET /a-traiter AVANT toute route en /:id, sinon Express prendrait « a-traiter » pour un identifiant
router.get(
  "/a-traiter",
  authentifier,
  exigerRole("encadrant", "admin"),
  jalonsController.listerATraiter,
);

router.put(
  "/:id/date-limite",
  authentifier,
  exigerRole("encadrant"),
  jalonsController.changerDateLimite,
);

// Dépôt : multipart (le fichier dans le champ « fichier »).
// gererErreurUpload en DERNIER : il répond aux erreurs du fichier et supprime le fichier si le contrôleur échoue.
router.post(
  "/:id/depot",
  authentifier,
  exigerRole("etudiant", "maitre_stage"),
  upload.single("fichier"),
  validerContenuFichier,
  jalonsController.deposer,
  gererErreurUpload,
);

router.put(
  "/:id/valider",
  authentifier,
  exigerRole("encadrant", "admin"),
  jalonsController.valider,
);
router.put(
  "/:id/a-revoir",
  authentifier,
  exigerRole("encadrant", "admin"),
  jalonsController.aRevoir,
);

module.exports = router;
