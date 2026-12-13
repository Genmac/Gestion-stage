// Les URL des entreprises et leurs middlewares. Branché dans server.js sous /api/entreprises.
// Chaque route : authentifier d'abord, puis exigerRole si besoin, puis le contrôleur.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const entreprisesController = require('../controllers/entreprises');

const router = express.Router();

// GET /a-valider doit être écrit AVANT les routes en /:id,
// sinon Express prendrait « a-valider » pour un identifiant
router.get(
  '/a-valider',
  authentifier,
  exigerRole('admin'),
  entreprisesController.listerAValider,
);

router.get('/', authentifier, entreprisesController.lister);
router.post(
  '/',
  authentifier,
  exigerRole('etudiant', 'admin'),
  entreprisesController.proposer,
);

router.put(
  '/:id',
  authentifier,
  exigerRole('admin'),
  entreprisesController.modifier,
);

router.put(
  '/:id/valider',
  authentifier,
  exigerRole('admin'),
  entreprisesController.valider,
);
router.put(
  '/:id/rejeter',
  authentifier,
  exigerRole('admin'),
  entreprisesController.rejeter,
);
router.get(
  '/:id/maitres-stage',
  authentifier,
  exigerRole('etudiant', 'admin'),
  entreprisesController.listerMaitresStage,
);

module.exports = router;
