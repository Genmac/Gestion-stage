// Les URL des visites et leurs middlewares. Branché dans server.js sous /api/visites.
// (GET /api/stages/:id/visites et POST /api/stages/:id/visites sont dans routes/stages.js, comme /historique.)

const express = require("express");
const { authentifier, exigerRole } = require("../middleware/authentifier");
const visitesController = require("../controllers/visites");

const router = express.Router();

router.put(
  "/:id/realiser",
  authentifier,
  exigerRole("encadrant"),
  visitesController.realiser,
);
router.put(
  "/:id/annuler",
  authentifier,
  exigerRole("encadrant"),
  visitesController.annuler,
);

module.exports = router;
