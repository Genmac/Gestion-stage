// public/js/maitre-stage/badges.js
// Les petites pastilles colorées des listes de la page maître de stage.
// Les classes sont écrites EN ENTIER : Tailwind ne garde que celles qu'il voit écrites (voir tailwind.config.js).

import { creerElement } from '../commun/outils.js';

const COULEURS = {
  valide: 'bg-status-validated-bg text-status-validated-text',
  attente: 'bg-status-pending-bg text-status-pending-text',
  refuse: 'bg-status-refused-bg text-status-refused-text',
  brouillon: 'bg-status-draft-bg text-status-draft-text',
  enCours: 'bg-status-in-progress-bg text-status-in-progress-text',
};

// couleur : 'valide', 'attente', 'refuse', 'brouillon' ou 'enCours'
export function creerBadge(texte, couleur) {
  const classes = 'px-2.5 py-0.5 rounded-full font-label text-label-sm whitespace-nowrap ' + COULEURS[couleur];
  return creerElement('span', classes, texte);
}

// Le statut d'un stagiaire sur sa carte : celui du stage, et pour un stage « déclaré », celui de la convention
export function creerBadgeStagiaire(stage) {
  if (stage.statut === 'en_cours') {
    return creerBadge('En cours', 'enCours');
  }
  if (stage.statut === 'cloture') {
    return creerBadge('Clôturé', 'valide');
  }
  if (stage.convention_statut === 'soumise') {
    return creerBadge('À confirmer', 'attente');
  }
  return creerBadge('Convention en cours', 'brouillon');
}

export function libelleMode(mode) {
  if (mode === 'sur_place') {
    return 'Sur place';
  }
  return 'À distance';
}
// Le statut d'un jalon dans le dossier (mêmes pastilles que la page encadrant)
export function creerBadgeJalon(jalon) {
  if (jalon.en_retard === true && jalon.statut === 'a_faire') {
    return creerBadge('En retard', 'refuse');
  }
  if (jalon.statut === 'valide') {
    return creerBadge('Validé', 'valide');
  }
  if (jalon.statut === 'depose') {
    return creerBadge('Déposé', 'enCours');
  }
  if (jalon.statut === 'a_revoir') {
    return creerBadge('À revoir', 'attente');
  }
  return creerBadge('À faire', 'brouillon');
}

// Le statut d'une visite dans le dossier (mêmes pastilles que la page encadrant)
export function creerBadgeVisite(statut) {
  if (statut === 'realisee') {
    return creerBadge('Réalisée', 'valide');
  }
  if (statut === 'annulee') {
    return creerBadge('Annulée', 'brouillon');
  }
  return creerBadge('Planifiée', 'enCours');
}

// Le nombre affiché sur un onglet (« Mes stagiaires 3 ») : caché quand il vaut 0
export function afficherCompteurOnglet(id, nombre) {
  const compteur = document.getElementById(id);
  compteur.textContent = String(nombre);
  compteur.classList.toggle('hidden', nombre === 0);
}
