// src/services/textes.js
// Deux vérifications simples pour refuser un texte qui n'a pas de sens (« 12345 », « @@@ »…).
// La longueur et le caractère obligatoire sont vérifiés à part, dans chaque contrôleur.
// \p{L} veut dire « une lettre, dans n'importe quel alphabet, avec ou sans accent » ; il faut le « u » à la fin.

const CONTIENT_UNE_LETTRE = /\p{L}/u;

// Des lettres, des accents (\p{M}), et la ponctuation d'un nom : « N'Diaye », « Jean-Paul », « Pr A. Ndoye », « Fall (RH) »
const FORME_NOM_DE_PERSONNE = /^[\p{L}\p{M} .,'’()-]+$/u;

// Pour un nom, un prénom, un membre du jury : pas de chiffre ni de symbole
function nomDePersonneInvalide(texte) {
  return !FORME_NOM_DE_PERSONNE.test(texte.trim()) || !CONTIENT_UNE_LETTRE.test(texte);
}

// Pour un poste, une ville, une filière… : les chiffres sont permis (« Paris 15 »), mais pas un texte sans aucune lettre.
// Un champ facultatif vide ou absent n'est pas une erreur.
function texteSansLettre(texte) {
  if (typeof texte !== 'string' || texte.trim() === '') {
    return false;
  }
  return !CONTIENT_UNE_LETTRE.test(texte);
}

module.exports = { nomDePersonneInvalide, texteSansLettre };
