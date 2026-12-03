// src/routes/auth.js
// Les URL de l'authentification et leurs middlewares. Branché dans server.js sous /api/auth
// (authentifier compte sur ce préfixe pour laisser passer la première connexion).

const express = require('express');
const rateLimit = require('express-rate-limit');
const { authentifier } = require('../middleware/authentifier');
const authController = require('../controllers/auth');

const router = express.Router();

// Limite d'essais de connexion : 10 ÉCHECS par quart d'heure et par adresse IP.
// Les connexions réussies ne comptent pas.
const limiteConnexion = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',   // indique au client quand réessayer (en-tête RateLimit)
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'TROP_DE_TENTATIVES', message: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.' },
  },
});

router.post('/connexion', limiteConnexion, authController.connexion);
router.get('/profil', authentifier, authController.profil);
router.put('/mot-de-passe', authentifier, authController.changerMotDePasse);

module.exports = router;
