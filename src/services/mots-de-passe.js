// src/services/mots-de-passe.js
// Les mots de passe provisoires (comptes créés par un admin, import, premier admin de l'installation)
// et leur empreinte bcrypt : on ne garde jamais un mot de passe en clair dans la base.

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const COUT_BCRYPT = 10;

// 10 caractères tirés au hasard avec crypto (fait pour la sécurité, contrairement à Math.random).
// Sans les caractères qu'on confond à la lecture (0 / O, 1 / l / I).
function genererMotDePasseProvisoire() {
  const caracteres = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let motDePasse = '';
  for (let i = 0; i < 10; i++) {
    motDePasse += caracteres[crypto.randomInt(caracteres.length)];
  }
  return motDePasse;
}

async function calculerEmpreinte(motDePasse) {
  return bcrypt.hash(motDePasse, COUT_BCRYPT);
}

module.exports = { genererMotDePasseProvisoire, calculerEmpreinte };
