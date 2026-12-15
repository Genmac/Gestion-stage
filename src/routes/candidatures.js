// Les URL des candidatures et leurs middlewares. Aucune logique ici.
// Branché dans server.js sous /api/candidatures. Déposer un CV (POST) est dans routes/campagnes.js :
// l'adresse est celle de la campagne (/api/campagnes/:id/candidatures).

const express = require("express");
const { authentifier, exigerRole } = require("../middleware/authentifier");
const candidaturesController = require("../controllers/candidatures");

const router = express.Router();

router.get(
  "/",
  authentifier,
  exigerRole("etudiant"),
  candidaturesController.lister,
);
router.get(
  "/:id/cv",
  authentifier,
  exigerRole("etudiant", "admin"),
  candidaturesController.telechargerCv,
);
router.put(
  "/:id/retirer",
  authentifier,
  exigerRole("etudiant"),
  candidaturesController.retirer,
);

module.exports = router;
