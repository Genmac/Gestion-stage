// src/routes/indicateurs.js
// Le tableau de bord de l'admin. Branché dans server.js sous /api/indicateurs.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const indicateursController = require('../controllers/indicateurs');

const router = express.Router();

router.get('/', authentifier, exigerRole('admin'), indicateursController.lire);
router.get('/a-traiter', authentifier, exigerRole('admin'), indicateursController.lireATraiter);

module.exports = router;
