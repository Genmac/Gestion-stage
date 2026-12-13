// src/services/pages.js
// Les listes longues de l'admin (comptes, stages) sont découpées en pages de 50 (décidé le 12 décembre) :
// avec 3 500 comptes, tout envoyer d'un coup serait lent, surtout sur un téléphone.
// Ici : lire le numéro de page demandé, et le filtre « Département » de l'administration générale.

const departementsService = require('./departements');

const ELEMENTS_PAR_PAGE = 50;

// ?page=3 → 3. Renvoie { page } ou { message } (erreur 400). Sans numéro : la page 1.
function lireNumeroDePage(texte) {
  if (texte === undefined || texte === '') {
    return { page: 1 };
  }
  const page = Number(texte);
  if (!Number.isInteger(page) || page <= 0) {
    return { message: 'Le numéro de page doit être un nombre entier positif.' };
  }
  return { page: page };
}

// Le premier élément à sauter en SQL (OFFSET) : page 1 → 0, page 2 → 50…
function calculerDecalage(page) {
  return (page - 1) * ELEMENTS_PAR_PAGE;
}

// Le filtre « Département » (?departement_id=2). Un admin de département voit toujours le sien :
// pour lui, le paramètre est ignoré. L'administration générale : null (toute l'école) ou le département choisi.
// Renvoie { departementId } ou { message } (erreur 400).
async function choisirDepartementDuFiltre(utilisateur, texte) {
  if (utilisateur.departement !== 'ALL') {
    return { departementId: utilisateur.departement_id };
  }
  if (texte === undefined || texte === '') {
    return { departementId: null };
  }
  const departementId = Number(texte);
  if (!Number.isInteger(departementId) || departementId <= 0) {
    return { message: 'Le département choisi n\'est pas valide.' };
  }
  const departement = await departementsService.trouverDepartement(departementId);
  if (departement === null || departement.nom === 'ALL') {
    return { message: 'Ce département n\'existe pas.' };
  }
  return { departementId: departementId };
}

module.exports = { ELEMENTS_PAR_PAGE, lireNumeroDePage, calculerDecalage, choisirDepartementDuFiltre };
