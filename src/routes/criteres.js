// src/routes/criteres.js
// Les URL des critères d'évaluation et leurs middlewares. Aucune logique ici.
// Branché dans server.js sous /api/criteres. Toutes les routes sont réservées aux admins.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const criteresController = require('../controllers/criteres');

const router = express.Router();

router.get('/', authentifier, exigerRole('admin'), criteresController.lister);
router.post('/', authentifier, exigerRole('admin'), criteresController.creer);
router.put('/:id', authentifier, exigerRole('admin'), criteresController.modifier);
router.delete('/:id', authentifier, exigerRole('admin'), criteresController.supprimer);

module.exports = router;