// src/routes/evaluations.js
// Les URL des notes de fin de stage et leurs middlewares. Aucune logique ici.
// Branché dans server.js sous /api/evaluations.
//
// ATTENTION à l'ordre : GET /a-traiter doit rester AVANT GET /:stageId,
// sinon Express prendrait « a-traiter » pour un identifiant de stage.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const evaluationsController = require('../controllers/evaluations');

const router = express.Router();

router.get('/a-traiter', authentifier, exigerRole('maitre_stage', 'encadrant'), evaluationsController.listerATraiter);
router.get('/:stageId', authentifier, evaluationsController.lire);
router.put('/:stageId/note-stage', authentifier, exigerRole('maitre_stage'), evaluationsController.saisirNoteStage);
router.put('/:stageId/note-rapport', authentifier, exigerRole('encadrant'), evaluationsController.saisirNoteRapport);

module.exports = router;