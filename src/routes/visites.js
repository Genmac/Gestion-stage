// Les URL des visites et leurs middlewares. Branché dans server.js sous /api/visites.
// (GET /api/stages/:id/visites et POST /api/stages/:id/visites sont dans routes/stages.js, comme /historique.)

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const visitesController = require('../controllers/visites');

const router = express.Router();

// GET / (chemin fixe, avant les routes en /:id) : toutes les visites des stages que l'utilisateur peut voir
router.get('/', authentifier, visitesController.listerToutes);

router.put(
  '/:id/realiser',
  authentifier,
  exigerRole('encadrant', 'admin'),
  visitesController.realiser,
);
router.put(
  '/:id/annuler',
  authentifier,
  exigerRole('encadrant', 'admin'),
  visitesController.annuler,
);

module.exports = router;
