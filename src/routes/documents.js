// Les URL des documents et leurs middlewares. Branché dans server.js sous /api/documents.
// Pas d'exigerRole : tous les rôles peuvent télécharger ; c'est la règle d'accès (services/acces.js),
// vérifiée dans le contrôleur, qui protège chaque fichier. Retirer demande en plus d'être la personne qui l'a déposé.

const express = require('express');
const { authentifier } = require('../middleware/authentifier');
const documentsController = require('../controllers/documents');

const router = express.Router();

router.get('/:id', authentifier, documentsController.telecharger);
router.delete('/:id', authentifier, documentsController.retirer);

module.exports = router;
