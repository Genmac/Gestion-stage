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
router.get('/:id/pdf', authentifier, conventionsController.telechargerPdf);

// Partie de l'étudiant
router.post('/', authentifier, exigerRole('etudiant'), conventionsController.creer);
router.put('/:id', authentifier, exigerRole('etudiant'), conventionsController.modifier);
router.post('/:id/soumettre', authentifier, exigerRole('etudiant'), conventionsController.soumettre);

// Le circuit des validateurs
router.post('/:id/confirmer', authentifier, exigerRole('maitre_stage'), conventionsController.confirmer);
router.post('/:id/valider', authentifier, exigerRole('encadrant'), conventionsController.valider);
router.post('/:id/corriger', authentifier, exigerRole('maitre_stage', 'encadrant', 'admin'), conventionsController.corriger);

// La partie de l'admin
router.post('/:id/refuser', authentifier, exigerRole('admin'), conventionsController.refuser);
router.post('/:id/generer', authentifier, exigerRole('admin'), conventionsController.generer);

module.exports = router;