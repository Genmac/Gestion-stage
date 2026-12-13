// public/js/admin/etat.js
// Ce que la page admin doit savoir partout : l'admin connecté est-il l'administration générale (« ALL ») ?
// L'admin « ALL » consulte seulement (décidé le 12 décembre) : les onglets ne lui montrent aucun bouton d'action,
// sauf dans « Utilisateurs » (il gère les comptes). La vraie règle est côté serveur (authentifier répond 403).

let lectureSeule = false;

export function definirLectureSeule(valeur) {
  lectureSeule = valeur;
}

// À appeler avant de fabriquer un bouton qui modifie un dossier
export function peutEcrire() {
  return lectureSeule === false;
}

// L'admin « ALL » (administration générale) : c'est le même admin qui consulte seulement.
// Il garde la gestion des comptes, et lui seul choisit le département d'un compte.
export function estAdministrationGenerale() {
  return lectureSeule === true;
}

// ===================== Le filtre « Département » (administration générale seulement) =====================
// '' = tous les départements ; sinon l'identifiant choisi, en texte ('2').
// Un admin de département ne voit déjà que le sien : pour lui, le filtre reste vide et caché.

let departementFiltre = '';

export function definirDepartementFiltre(valeur) {
  departementFiltre = valeur;
}

export function lireDepartementFiltre() {
  return departementFiltre;
}

// Pour filtrer une liste reçue du serveur (stages, conventions, soutenances…) : l'élément a un departement_id
export function estDuDepartementChoisi(element) {
  return departementFiltre === '' || String(element.departement_id) === departementFiltre;
}

// La suite d'une adresse /indicateurs : '' ou '&departement_id=2'
export function parametreDepartement() {
  if (departementFiltre === '') {
    return '';
  }
  return '&departement_id=' + encodeURIComponent(departementFiltre);
}
