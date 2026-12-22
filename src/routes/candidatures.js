// Les URL des candidatures et leurs middlewares. Aucune logique ici.
// Branché dans server.js sous /api/candidatures. Déposer une candidature (POST) est dans routes/campagnes.js :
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
router.get(
  "/:id/lettre",
  authentifier,
  exigerRole("etudiant", "admin"),
  candidaturesController.telechargerLettre,
);
router.put(
  "/:id/retirer",
  authentifier,
  exigerRole("etudiant"),
  candidaturesController.retirer,
);

// Décider : admin du département seulement (authentifier refuse déjà l'écriture à l'administration générale)
router.put(
  "/:id/retenir",
  authentifier,
  exigerRole("admin"),
  candidaturesController.retenir,
);
router.put(
  "/:id/ne-pas-retenir",
  authentifier,
  exigerRole("admin"),
  candidaturesController.nePasRetenir,
);

module.exports = router;
