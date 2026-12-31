// src/services/coordonnees.js
// La forme d'un numéro de téléphone et d'une adresse e-mail, vérifiée de la même façon partout :
// comptes, import CSV, entreprises, déclaration de stage, envoi des CV.
// On vérifie la forme seulement : on ne peut pas savoir si le numéro ou l'adresse existe vraiment.

// Un « + » facultatif, puis des chiffres, qui peuvent être séparés par des espaces, points, tirets ou parenthèses
const FORME_TELEPHONE = /^\+?[0-9 .()-]+$/;
const CHIFFRES_MINIMUM = 7;
const CHIFFRES_MAXIMUM = 15; // la longueur maximale d'un numéro international

const MESSAGE_TELEPHONE =
  'Le téléphone n\'est pas valide : entre 7 et 15 chiffres, avec un « + » au début si besoin (ex. 77 123 45 67).';

// Une seule adresse, de la forme nom@domaine.extension : ni espace, ni virgule, ni point-virgule
const FORME_EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

// Le téléphone est facultatif partout : absent, null ou vide est accepté
function telephoneInvalide(valeur) {
  if (valeur === undefined || valeur === null) {
    return false;
  }
  if (typeof valeur !== 'string') {
    return true;
  }
  const telephone = valeur.trim();
  if (telephone === '') {
    return false;
  }
  if (!FORME_TELEPHONE.test(telephone)) {
    return true;
  }
  // On retire tout ce qui n'est pas un chiffre, pour les compter
  const nombreDeChiffres = telephone.replace(/[^0-9]/g, '').length;
  return nombreDeChiffres < CHIFFRES_MINIMUM || nombreDeChiffres > CHIFFRES_MAXIMUM;
}

function emailInvalide(valeur) {
  return typeof valeur !== 'string' || !FORME_EMAIL.test(valeur.trim());
}

module.exports = { telephoneInvalide, emailInvalide, MESSAGE_TELEPHONE };
