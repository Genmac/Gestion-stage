// src/routes/utilisateurs.js
// Les URL de la gestion des comptes. Branché dans server.js sous /api/utilisateurs.
// Toutes réservées aux admins ; la portée (quel admin gère quel compte) est vérifiée dans le contrôleur.

const express = require("express");
const { authentifier, exigerRole } = require("../middleware/authentifier");
const utilisateursController = require("../controllers/utilisateurs");
const importController = require("../controllers/import-etudiants");
const accesController = require("../controllers/acces-comptes");

const router = express.Router();

router.get(
  "/",
  authentifier,
  exigerRole("admin"),
  utilisateursController.lister,
);
router.post(
  "/",
  authentifier,
  exigerRole("admin"),
  utilisateursController.creer,
);
// Chemin fixe AVANT les chemins en /:id
router.post(
  "/import",
  authentifier,
  exigerRole("admin"),
  importController.importer,
);
router.post(
  "/envoyer-acces-importes",
  authentifier,
  exigerRole("admin"),
  accesController.envoyerAccesImportes,
);
router.get(
  "/:id",
  authentifier,
  exigerRole("admin"),
  utilisateursController.detail,
);
router.put(
  "/:id",
  authentifier,
  exigerRole("admin"),
  utilisateursController.modifier,
);
router.put(
  "/:id/role",
  authentifier,
  exigerRole("admin"),
  utilisateursController.changerRole,
);
router.put(
  "/:id/activer",
  authentifier,
  exigerRole("admin"),
  utilisateursController.activer,
);
router.put(
  "/:id/desactiver",
  authentifier,
  exigerRole("admin"),
  utilisateursController.desactiver,
);
router.put(
  "/:id/mot-de-passe",
  authentifier,
  exigerRole("admin"),
  utilisateursController.reinitialiserMotDePasse,
);
router.put(
  "/:id/envoyer-acces",
  authentifier,
  exigerRole("admin"),
  accesController.envoyerAcces,
);

module.exports = router;
