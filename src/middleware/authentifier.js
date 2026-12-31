// src/middleware/authentifier.js
// authentifier : vérifie le jeton, recharge l'utilisateur en base et le range dans req.utilisateur.
// exigerRole   : laisse passer seulement certains rôles.
// L'admin « ALL » (toute l'école) CONSULTE seulement, sauf pour les comptes : la règle est ici, dans authentifier,
// pour qu'aucune route ne puisse l'oublier (décidé le 12 décembre).
// Ordre sur une route protégée : authentifier, puis exigerRole(...) si besoin.

const jwt = require('jsonwebtoken');
const authService = require('../services/auth');
const { jetonVaAvecLeMotDePasse } = require('../services/jetons');
const { limiterEcritures, limiterDepots } = require('./limites');

// Les seules parties de l'API où l'admin « ALL » peut écrire : son propre compte (mot de passe),
// ses notifications (marquer lues), la gestion des comptes, qu'il garde entière,
// et les salles de soutenance, communes à toute l'école (décidé le 12 décembre).
const ECRITURES_PERMISES_ADMIN_TOUS = ['/api/auth', '/api/notifications', '/api/utilisateurs', '/api/salles'];

// GET lit, les autres méthodes (POST, PUT, DELETE) écrivent
function estUneEcriture(req) {
  return req.method !== 'GET';
}

function estAdminTous(utilisateur) {
  return utilisateur.role === 'admin' && utilisateur.departement === 'ALL';
}

function repondreNonAuthentifie(res, message) {
  return res.status(401).json({ success: false, error: { code: 'NON_AUTHENTIFIE', message: message } });
}

async function authentifier(req, res, next) {
  try {
    // Le front envoie l'en-tête :  Authorization: Bearer <jeton>
    const entete = req.headers.authorization;
    if (!entete || !entete.startsWith('Bearer ')) {
      return repondreNonAuthentifie(res, 'Vous devez être connecté.');
    }
    const jeton = entete.slice('Bearer '.length);

    // jwt.verify vérifie la signature et la date d'expiration.
    let contenuJeton;
    try {
      contenuJeton = jwt.verify(jeton, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch (err) {
      return repondreNonAuthentifie(res, 'Session expirée ou invalide. Reconnectez-vous.');
    }

    // On relit le compte À CHAQUE requête : un compte désactivé ou modifié
    // est pris en compte tout de suite, sans attendre l'expiration du jeton
    const utilisateur = await authService.trouverUtilisateurParId(contenuJeton.id);
    if (!utilisateur) {
      return repondreNonAuthentifie(res, 'Ce compte n\'existe plus.');
    }
    // Le mot de passe a changé depuis que ce jeton a été donné : il ne marche plus (voir services/jetons.js)
    const motDePasseHache = await authService.trouverMotDePasse(utilisateur.id);
    if (!jetonVaAvecLeMotDePasse(contenuJeton, motDePasseHache)) {
      return repondreNonAuthentifie(res, 'Session expirée ou invalide. Reconnectez-vous.');
    }
    // 401 : le front déconnecte l'utilisateur sur un 401
    if (utilisateur.statut === 'desactive') {
      return repondreNonAuthentifie(res, 'Votre compte est désactivé. Contactez l\'administration.');
    }

    req.utilisateur = utilisateur;

    // Première connexion : tant que le mot de passe donné par l'admin n'est pas changé,
    // seules les routes de son propre compte (/api/auth/...) restent ouvertes
    if (utilisateur.premiere_connexion && req.baseUrl !== '/api/auth') {
      return res.status(403).json({ success: false, error: { code: 'ACCES_REFUSE', message: 'Vous devez d\'abord changer votre mot de passe.' } });
    }

    // req.baseUrl est le début de l'adresse sous lequel la route est branchée (ex. '/api/stages')
    if (estAdminTous(utilisateur) && estUneEcriture(req) && !ECRITURES_PERMISES_ADMIN_TOUS.includes(req.baseUrl)) {
      return res.status(403).json({ success: false, error: { code: 'ACCES_REFUSE', message: 'L\'administration générale consulte seulement : cette action revient à l\'administration du département.' } });
    }

    // Les deux limites, l'une après l'autre ; si tout va bien, la seconde appelle next (la suite de la route)
    limiterEcritures(req, res, function (err) {
      if (err) {
        return next(err);
      }
      limiterDepots(req, res, next);
    });
  } catch (err) {
    next(err);
  }
}

// Utilisation dans une route : exigerRole('admin')  ou  exigerRole('encadrant', 'admin')
// C'est la seule fonction du projet qui fabrique une fonction : Express attend un middleware
// (req, res, next), et c'est la façon la plus courte de lui donner la liste des rôles autorisés.
function exigerRole(...rolesAutorises) {
  return function verifierRole(req, res, next) {
    if (!rolesAutorises.includes(req.utilisateur.role)) {
      return res.status(403).json({ success: false, error: { code: 'ACCES_REFUSE', message: 'Vous n\'avez pas accès à cette action.' } });
    }
    next();
  };
}

module.exports = {
  authentifier,
  exigerRole,
};
