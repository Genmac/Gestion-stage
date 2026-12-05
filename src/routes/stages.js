// Les URL des stages et leurs middlewares. Branché dans server.js sous /api/stages.
// Chaque route : authentifier d'abord (il remplit req.utilisateur), puis le contrôleur.
// Lecture : pas d'exigerRole, tous les rôles lisent leurs stages ; c'est la règle d'accès (services/acces.js),
// vérifiée dans le contrôleur, qui protège chaque dossier.
// Écriture : exigerRole limite aux rôles autorisés, puis le contrôleur vérifie « la bonne personne » et le statut.

const express = require("express");
const { authentifier, exigerRole } = require("../middleware/authentifier");
const stagesController = require("../controllers/stages");

const router = express.Router();

router.get("/", authentifier, stagesController.lister);
router.get("/:id", authentifier, stagesController.detail);
router.get("/:id/historique", authentifier, stagesController.historique);

router.put(
  "/:id/encadrant",
  authentifier,
  exigerRole("admin"),
  stagesController.affecterEncadrant,
);
router.put(
  "/:id/maitre-stage",
  authentifier,
  exigerRole("admin"),
  stagesController.rattacherMaitreStage,
);
router.put(
  "/:id/annuler",
  authentifier,
  exigerRole("etudiant", "admin"),
  stagesController.annuler,
);

module.exports = router;
