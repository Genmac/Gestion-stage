// Les URL des campagnes et leurs middlewares. Aucune logique ici.
// Branché dans server.js sous /api/campagnes.
//
// ATTENTION à l'ordre : GET /filieres doit rester AVANT toute route en /:id,
// sinon Express prendrait « filieres » pour un identifiant.
// Pour l'instant, seuls les admins y accèdent (la lecture des étudiants arrive avec la candidature, issue B5).

const express = require("express");
const { authentifier, exigerRole } = require("../middleware/authentifier");
const campagnesController = require("../controllers/campagnes");

const router = express.Router();

// Lecture : admins (l'administration générale voit toutes les campagnes)
router.get("/", authentifier, exigerRole("admin"), campagnesController.lister);
router.get(
  "/filieres",
  authentifier,
  exigerRole("admin"),
  campagnesController.listerFilieres,
);
router.get(
  "/:id",
  authentifier,
  exigerRole("admin"),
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

module.exports = router;
