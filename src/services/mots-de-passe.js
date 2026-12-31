// src/services/mots-de-passe.js
// Les mots de passe provisoires (comptes créés par un admin, import, premier admin de l'installation)
// et leur empreinte bcrypt : on ne garde jamais un mot de passe en clair dans la base.

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const COUT_BCRYPT = 10;
const LONGUEUR_MINIMALE = 8;
const OCTETS_MAXIMUM = 72; // bcrypt ignore ce qui dépasse 72 octets

// Les mots de passe qu'on essaie en premier pour entrer dans le compte de quelqu'un
const MOTS_DE_PASSE_COURANTS = [
  'password1', 'password12', 'password123', 'password1234', 'motdepasse1', 'motdepasse123', 'azerty12', 'azerty123',
  'azerty1234', 'azertyuiop1', 'qwerty12', 'qwerty123', 'qwerty1234', '123456789a', '12345678a', 'a12345678', 'a123456789',
  'abcd1234', 'abc12345', 'abcdef123', 'admin123', 'admin1234', 'bonjour1', 'bonjour123', 'senegal1', 'senegal123',
  'dakar123', 'dakar1234', 'etudiant1', 'etudiant123', 'polytech1', 'polytech123', 'passer123', 'passer1234', 'iloveyou1',
];

// Un mot de passe choisi par une personne (décidé le 31 décembre). Message d'erreur, ou null.
function verifierNouveauMotDePasse(motDePasse) {
  if (typeof motDePasse !== 'string' || motDePasse.length < LONGUEUR_MINIMALE) {
    return 'Le nouveau mot de passe doit contenir au moins 8 caractères.';
  }
  if (Buffer.byteLength(motDePasse) > OCTETS_MAXIMUM) {
    return 'Le nouveau mot de passe est trop long (72 caractères au maximum).';
  }
  if (!/\p{L}/u.test(motDePasse) || !/[0-9]/.test(motDePasse)) {
    return 'Le nouveau mot de passe doit contenir au moins une lettre et un chiffre.';
  }
  if (MOTS_DE_PASSE_COURANTS.includes(motDePasse.toLowerCase())) {
    return 'Ce mot de passe est trop courant : choisissez-en un autre.';
  }
  return null;
}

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

module.exports = { genererMotDePasseProvisoire, calculerEmpreinte, verifierNouveauMotDePasse };
