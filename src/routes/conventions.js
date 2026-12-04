// src/routes/conventions.js
// Les URL des conventions et leurs middlewares. Aucune logique ici.
// Branché dans server.js sous /api/conventions.
//
// ATTENTION à l'ordre : GET /a-traiter doit rester AVANT GET /:id,
// sinon Express prendrait « a-traiter » pour un identifiant.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const conventionsController = require('../controllers/conventions');

const router = express.Router();

// Lectures
router.get('/a-traiter', authentifier, exigerRole('maitre_stage', 'encadrant', 'admin'), conventionsController.listerATraiter);
router.get('/:id', authentifier, conventionsController.lire);

// Partie de l'étudiant
router.post('/', authentifier, exigerRole('etudiant'), conventionsController.creer);
router.put('/:id', authentifier, exigerRole('etudiant'), conventionsController.modifier);
router.post('/:id/soumettre', authentifier, exigerRole('etudiant'), conventionsController.soumettre);

module.exports = router;