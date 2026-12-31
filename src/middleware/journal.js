// src/middleware/journal.js
// Note chaque requête reçue par l'API, grâce à Morgan. Exemple de ligne :
// 2026-12-31T15:02:11.482Z PUT /api/conventions/12/valider 409 18.204 ms utilisateur=2 ip=41.82.10.5
// Morgan écrit la ligne quand la réponse est partie : on connaît alors le code, la durée et l'utilisateur.

const morgan = require('morgan');
const { noterRequete } = require('../services/journal');

// L'adresse sans ce qui suit le « ? » : une recherche peut contenir le nom d'un étudiant
morgan.token('adresse', (req) => req.originalUrl.split('?')[0]);

// Rempli par authentifier ; « - » si la personne n'est pas connectée (page de connexion, jeton expiré)
morgan.token('utilisateur', (req) => {
  if (!req.utilisateur) {
    return '-';
  }
  return String(req.utilisateur.id);
});

const FORMAT = ':date[iso] :method :adresse :status :response-time ms utilisateur=:utilisateur ip=:remote-addr';

// Par défaut, Morgan écrit dans la console : « stream » lui donne notre fonction à la place
const journaliserRequetes = morgan(FORMAT, { stream: { write: noterRequete } });

module.exports = journaliserRequetes;
