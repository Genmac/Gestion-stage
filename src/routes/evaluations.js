// src/routes/evaluations.js
// Les URL des notes de fin de stage et leurs middlewares. Aucune logique ici.
// Branché dans server.js sous /api/evaluations.
//
// ATTENTION à l'ordre : GET / et GET /a-traiter doivent rester AVANT GET /:stageId,
// sinon Express prendrait « a-traiter » pour un identifiant de stage.
// GET / : toutes les notes des stages que l'utilisateur peut voir (chaque rôle ne reçoit que les siennes).

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const evaluationsController = require('../controllers/evaluations');

const router = express.Router();

router.get('/', authentifier, evaluationsController.listerToutes);
router.get('/a-traiter', authentifier, exigerRole('maitre_stage', 'encadrant'), evaluationsController.listerATraiter);
router.get('/:stageId', authentifier, evaluationsController.lire);
router.put('/:stageId/note-stage', authentifier, exigerRole('maitre_stage', 'admin'), evaluationsController.saisirNoteStage);
router.put('/:stageId/note-jury', authentifier, exigerRole('encadrant', 'admin'), evaluationsController.saisirNoteJury);

module.exports = router;