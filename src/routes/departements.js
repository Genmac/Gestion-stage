// src/routes/departements.js
// La liste des départements, réservée aux admins. Branché dans server.js sous /api/departements.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const departementsController = require('../controllers/departements');

const router = express.Router();

router.get('/', authentifier, exigerRole('admin'), departementsController.lister);

module.exports = router;
