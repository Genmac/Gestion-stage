// src/routes/salles.js
// La liste des salles (pour le formulaire de planification). Une seule route, réservée aux admins.
// Branché dans server.js sous /api/salles. La logique est dans controllers/soutenances.js.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const soutenancesController = require('../controllers/soutenances');

const router = express.Router();

router.get('/', authentifier, exigerRole('admin'), soutenancesController.listerSalles);

module.exports = router;