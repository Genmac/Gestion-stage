// src/routes/soutenances.js
// Les URL des soutenances et leurs middlewares. Aucune logique ici.
// Branché dans server.js sous /api/soutenances.
//
// ATTENTION à l'ordre : GET /a-planifier doit rester AVANT toute route en /:id,
// sinon Express prendrait « a-planifier » pour un identifiant.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const soutenancesController = require('../controllers/soutenances');

const router = express.Router();

// Lecture : tous les rôles, chacun voit les siennes (le contrôleur choisit la bonne liste)
router.get('/', authentifier, soutenancesController.lister);
router.get('/a-planifier', authentifier, exigerRole('admin'), soutenancesController.listerAPlanifier);

// Écriture : admin seulement (la portée par département est vérifiée dans le contrôleur)
router.post('/', authentifier, exigerRole('admin'), soutenancesController.planifier);
router.put('/:id', authentifier, exigerRole('admin'), soutenancesController.modifier);
router.put('/:id/annuler', authentifier, exigerRole('admin'), soutenancesController.annuler);
// L'encadrant du stage peut aussi marquer la soutenance réalisée, et revenir en arrière (décision du 12 décembre) ;
// trouverStageAccessible, dans le contrôleur, limite l'encadrant aux stages de ses étudiants.
router.put('/:id/realiser', authentifier, exigerRole('admin', 'encadrant'), soutenancesController.realiser);
router.put('/:id/annuler-realisation', authentifier, exigerRole('admin', 'encadrant'), soutenancesController.annulerRealisation);

module.exports = router;