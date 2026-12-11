// public/js/encadrant/badges.js
// Les petites pastilles colorées (statut, ancienneté, type) des listes de la page encadrant,
// et les libellés français des statuts.
// Les classes sont écrites EN ENTIER : Tailwind ne garde que celles qu'il voit écrites (voir tailwind.config.js).

import { creerElement } from '../commun/outils.js';

const COULEURS = {
  valide: 'bg-status-validated-bg text-status-validated-text',
  attente: 'bg-status-pending-bg text-status-pending-text',
  refuse: 'bg-status-refused-bg text-status-refused-text',
  brouillon: 'bg-status-draft-bg text-status-draft-text',
  enCours: 'bg-status-in-progress-bg text-status-in-progress-text',
  accent: 'bg-accent-tint text-accent-dark',
};

// couleur : 'valide', 'attente', 'refuse', 'brouillon', 'enCours' ou 'accent'
export function creerBadge(texte, couleur) {
  const classes = 'px-2.5 py-1 rounded-full font-label text-label-sm whitespace-nowrap ' + COULEURS[couleur];
  return creerElement('span', classes, texte);
}

// Le statut d'un stage (les stages annulés ne sont jamais affichés dans cette page)
export function creerBadgeStatutStage(statut) {
  if (statut === 'en_cours') {
    return creerBadge('En cours', 'enCours');
  }
  if (statut === 'cloture') {
    return creerBadge('Clôturé', 'valide');
  }
  return creerBadge('Déclaré', 'brouillon');
}

// Le statut d'un jalon. « en_retard » est calculé par le serveur : il ne concerne que les jalons
// que l'étudiant doit encore (re)déposer, pas ceux qui attendent la décision de l'encadrant.
export function creerBadgeJalon(jalon) {
  const dateDepassee = jalon.en_retard === true;
  if (dateDepassee && jalon.statut === 'a_faire') {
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

export function creerBadgeVisite(statut) {
  if (statut === 'realisee') {
    return creerBadge('Réalisée', 'valide');
  }
  if (statut === 'annulee') {
    return creerBadge('Annulée', 'brouillon');
  }
  return creerBadge('Planifiée', 'enCours');
}

export function libelleMode(mode) {
  if (mode === 'sur_place') {
    return 'Sur place';
  }
  return 'À distance';
}