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