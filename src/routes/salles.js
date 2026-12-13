// src/routes/salles.js
// Les salles de soutenance : la liste (formulaire de planification) et leur gestion, réservées aux admins.
// L'admin « ALL » ne fait que lire : authentifier refuse ses écritures.
// Branché dans server.js sous /api/salles.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const sallesController = require('../controllers/salles');

const router = express.Router();

router.get('/', authentifier, exigerRole('admin'), sallesController.lister);
router.post('/', authentifier, exigerRole('admin'), sallesController.creer);
router.put('/:id', authentifier, exigerRole('admin'), sallesController.renommer);
router.delete('/:id', authentifier, exigerRole('admin'), sallesController.supprimer);

module.exports = router;
