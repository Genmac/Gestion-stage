// src/middleware/limites.js
// Les limites d'un utilisateur connecté, contre un script qui envoie des centaines de demandes.
// Appelées par authentifier : aucune route ne peut les oublier.
// On compte par COMPTE, pas par adresse IP : tout le Wi-Fi de l'école partage la même adresse.

const { rateLimit } = require('express-rate-limit');

const UNE_MINUTE = 60 * 1000;
const ECRITURES_PAR_MINUTE = 120; // personne ne clique deux fois par seconde pendant une minute
const DEPOTS_PAR_HEURE = 30;

function lireIdUtilisateur(req) {
  return String(req.utilisateur.id);
}

// Les tests envoient des centaines de demandes avec le même compte : pas de limite pour eux,
// sauf pour le test qui vérifie justement ces limites.
function limitesDesactivees() {
  return process.env.NODE_ENV === 'test' && process.env.LIMITES_POUR_LES_TESTS !== '1';
}

function fabriquerMessage(texte) {
  return { success: false, error: { code: 'TROP_DE_TENTATIVES', message: texte } };
}

// Lire (GET) n'est pas limité ici
const limiterEcritures = rateLimit({
  windowMs: UNE_MINUTE,
  limit: ECRITURES_PAR_MINUTE,
  keyGenerator: lireIdUtilisateur,
  skip: (req) => limitesDesactivees() || req.method === 'GET',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: fabriquerMessage('Trop d\'actions en peu de temps. Attendez une minute.'),
});

// Les dépôts de fichiers remplissent le disque : limite plus basse, sauf pour l'admin, qui dépose pour les autres
const limiterDepots = rateLimit({
  windowMs: 60 * UNE_MINUTE,
  limit: DEPOTS_PAR_HEURE,
  keyGenerator: lireIdUtilisateur,
  skip: (req) => limitesDesactivees() || req.utilisateur.role === 'admin' || !req.is('multipart/form-data'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: fabriquerMessage('Trop de fichiers déposés. Réessayez dans une heure.'),
});

module.exports = { limiterEcritures, limiterDepots };
