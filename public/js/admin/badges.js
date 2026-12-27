// public/js/admin/badges.js
// Les pastilles colorées, les libellés français des statuts et les classes des petits boutons de la page admin.
// Les classes sont écrites EN ENTIER : Tailwind ne garde que celles qu'il voit écrites (voir tailwind.config.js).

import { creerElement, creerBouton } from '../commun/outils.js';

const COULEURS = {
  valide: 'bg-status-validated-bg text-status-validated-text',
  attente: 'bg-status-pending-bg text-status-pending-text',
  refuse: 'bg-status-refused-bg text-status-refused-text',
  brouillon: 'bg-status-draft-bg text-status-draft-text',
  enCours: 'bg-status-in-progress-bg text-status-in-progress-text',
  accent: 'bg-accent-tint text-accent-dark',
};

// Les petits boutons fabriqués par le JavaScript
const CLASSES_BOUTON_PRINCIPAL = 'px-3 py-1.5 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark disabled:opacity-60';
const CLASSES_BOUTON_SECONDAIRE = 'px-3 py-1.5 rounded bg-surface border border-border-strong text-text-primary font-label text-label-md hover:bg-surface-muted disabled:opacity-60';
const CLASSES_BOUTON_DANGER = 'px-3 py-1.5 rounded bg-surface border border-status-refused-text text-status-refused-text font-label text-label-md hover:bg-status-refused-bg disabled:opacity-60';

// genre : 'principal' (terre cuite), 'secondaire' (bordure) ou 'danger' (rouge : annuler, supprimer, refuser)
export function creerPetitBouton(texte, icone, genre, auClic) {
  let classes = CLASSES_BOUTON_PRINCIPAL;
  if (genre === 'secondaire') {
    classes = CLASSES_BOUTON_SECONDAIRE;
  }
  if (genre === 'danger') {
    classes = CLASSES_BOUTON_DANGER;
  }
  const bouton = creerBouton(texte, icone, classes);
  bouton.addEventListener('click', function (evenement) {
    evenement.stopPropagation();   // un bouton dans une ligne cliquable ne doit pas aussi ouvrir la ligne
    auClic(bouton);
  });
  return bouton;
}

// couleur : 'valide', 'attente', 'refuse', 'brouillon', 'enCours' ou 'accent'
export function creerBadge(texte, couleur) {
  const classes = 'px-2.5 py-1 rounded-full font-label text-label-sm whitespace-nowrap ' + COULEURS[couleur];
  return creerElement('span', classes, texte);
}

export const LIBELLES_STATUT_STAGE = {
  declare: 'Déclaré',
  en_cours: 'En cours',
  cloture: 'Clôturé',
  annule: 'Annulé',
};

export function creerBadgeStatutStage(statut) {
  if (statut === 'en_cours') {
    return creerBadge('En cours', 'enCours');
  }
  if (statut === 'cloture') {
    return creerBadge('Clôturé', 'valide');
  }
  if (statut === 'annule') {
    return creerBadge('Annulé', 'refuse');
  }
  return creerBadge('Déclaré', 'brouillon');
}

export const LIBELLES_STATUT_CONVENTION = {
  brouillon: 'Brouillon',
  soumise: 'Soumise',
  a_corriger: 'À corriger',
  confirmee: 'Confirmée par le maître de stage',
  validee_encadrant: 'Validée par l\'encadrant',
  generee: 'Générée (en signature)',
  signee: 'Signée (scan à valider)',
  validee: 'Validée',
  refusee: 'Refusée',
};

// Les conventions qui attendent une action de l'administration
export const STATUTS_CONVENTION_A_TRAITER = ['validee_encadrant', 'signee'];

export function creerBadgeStatutConvention(statut) {
  const texte = LIBELLES_STATUT_CONVENTION[statut] || statut;
  if (statut === 'validee') {
    return creerBadge(texte, 'valide');
  }
  if (statut === 'refusee') {
    return creerBadge(texte, 'refuse');
  }
  if (STATUTS_CONVENTION_A_TRAITER.includes(statut)) {
    return creerBadge(texte, 'accent');
  }
  if (statut === 'brouillon' || statut === 'a_corriger') {
    return creerBadge(texte, 'brouillon');
  }
  return creerBadge(texte, 'attente');
}

// ===================== L'historique, en phrases =====================

const PHRASES_HISTORIQUE = {
  stage: { declare: 'Stage déclaré', en_cours: 'Stage commencé', cloture: 'Stage clôturé', annule: 'Stage annulé' },
  convention: {
    brouillon: 'Convention : brouillon créé',
    soumise: 'Convention envoyée au maître de stage',
    a_corriger: 'Convention à corriger',
    confirmee: 'Convention confirmée par le maître de stage',
    validee_encadrant: 'Convention validée par l\'encadrant',
    generee: 'Convention générée (PDF)',
    signee: 'Convention signée déposée',
    validee: 'Convention signée validée',
    refusee: 'Convention refusée',
  },
  jalon: {
    a_faire: 'Document à déposer',
    depose: 'Document déposé',
    valide: 'Document validé',
    a_revoir: 'Document à revoir',
    supprime: 'Jalon supprimé',
  },
  visite: { planifiee: 'Visite planifiée', realisee: 'Visite réalisée', annulee: 'Visite annulée' },
  soutenance: { planifiee: 'Soutenance planifiée', realisee: 'Soutenance réalisée', annulee: 'Soutenance annulée' },
  evaluation: { saisie: 'Note saisie', modifiee: 'Note modifiée' },
};

// Une ligne de l'historique en français : « Convention envoyée au maître de stage »
// au lieu de « convention : brouillon → soumise ». Le commentaire et l'auteur s'affichent à côté.
export function decrireHistorique(ligne) {
  // Le statut ne change pas : une affectation, un fichier retiré, une date déplacée (le commentaire dit quoi)
  if (ligne.ancien_statut === ligne.nouveau_statut) {
    return 'Dossier modifié';
  }
  // Les retours en arrière : le nouveau statut seul ferait croire à une première fois
  if (ligne.objet === 'convention' && ligne.ancien_statut === 'signee' && ligne.nouveau_statut === 'generee') {
    return 'Scan signé refusé : un nouveau scan est attendu';
  }
  if (ligne.objet === 'stage' && ligne.ancien_statut === 'cloture') {
    return 'Clôture annulée';
  }
  if (ligne.objet === 'stage' && ligne.ancien_statut === 'annule') {
    return 'Stage rouvert';
  }
  if (ligne.objet === 'soutenance' && ligne.ancien_statut === 'realisee') {
    return 'Soutenance remise « planifiée »';
  }
  return PHRASES_HISTORIQUE[ligne.objet][ligne.nouveau_statut] || ligne.nouveau_statut;
}

// Le statut d'un jalon. « en_retard » est calculé par le serveur.
export function creerBadgeJalon(jalon) {
  if (jalon.en_retard === true && jalon.statut === 'a_faire') {
    return creerBadge('En retard', 'refuse');
  }
  if (jalon.statut === 'valide') {
    return creerBadge('Validé', 'valide');
  }
  if (jalon.statut === 'depose') {
    return creerBadge('Déposé', 'accent');
  }
  if (jalon.statut === 'a_revoir') {
    return creerBadge('À revoir', 'attente');
  }
  return creerBadge('À faire', 'brouillon');
}

// « Mamadou Diagne », ou un texte de remplacement si le nom manque
export function nomComplet(prenom, nom, siVide) {
  if (!prenom && !nom) {
    return siVide;
  }
  return [prenom, nom].filter(Boolean).join(' ');
}

// Une ligne de liste : un bloc blanc, le texte à gauche, les boutons à droite
export function creerLigneDeListe() {
  return creerElement('div', 'bg-surface rounded-lg border border-border-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-3');
}

// Remplit une liste déroulante : une première option (valeur vide), puis une option par élément.
// lireTexte et lireValeur disent quoi afficher et quoi envoyer pour chaque élément.
export function remplirListeDeroulante(select, premierTexte, elements, lireTexte, lireValeur) {
  select.replaceChildren();
  const premiere = creerElement('option', '', premierTexte);
  premiere.value = '';
  select.appendChild(premiere);
  for (const element of elements) {
    const option = creerElement('option', '', lireTexte(element));
    option.value = lireValeur(element);
    select.appendChild(option);
  }
}
