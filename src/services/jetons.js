// src/services/jetons.js
// Le jeton de connexion : le fabriquer, et vérifier qu'il va avec le mot de passe ACTUEL du compte.
// Le jeton contient l'id du compte et une « marque » calculée à partir du mot de passe haché. Quand le mot de
// passe change, la marque change : les jetons déjà donnés ne marchent plus. Quelqu'un qui avait ouvert
// la session d'un autre est donc déconnecté dès que la personne change son mot de passe.

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// 16 caractères d'une empreinte SHA-256 du mot de passe DÉJÀ haché : on ne peut pas remonter au mot de passe
function calculerMarque(motDePasseHache) {
  return crypto.createHash('sha256').update(motDePasseHache).digest('hex').slice(0, 16);
}

function fabriquerJeton(utilisateurId, motDePasseHache) {
  return jwt.sign({ id: utilisateurId, marque: calculerMarque(motDePasseHache) }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  });
}

function jetonVaAvecLeMotDePasse(contenuJeton, motDePasseHache) {
  return contenuJeton.marque === calculerMarque(motDePasseHache);
}

module.exports = { fabriquerJeton, jetonVaAvecLeMotDePasse };
