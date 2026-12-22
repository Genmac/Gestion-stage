// public/js/commun/soutenance.js
// Le jury d'une soutenance, affiché de la même façon dans les pages étudiant, encadrant et admin
// (décision du 12 décembre), et le calcul de la mention pendant la saisie.
// Le jury : un président et un rapporteur (des noms, sans compte), plus l'encadrant et le maître de stage du stage.
// Le résultat du jury s'affiche avec creerCarteResultatJury (commun/notes.js, depuis le 21 décembre).
// Ces fonctions ne font aucun appel au serveur : elles reçoivent ce que la page a déjà chargé.

import { creerElement } from './outils.js';

// Une ligne « Rôle : valeur », la valeur en gras
function creerLigneInformation(nom, valeur) {
  const ligne = creerElement('p', 'font-body text-body-sm text-text-secondary', nom + ' : ');
  ligne.appendChild(creerElement('strong', 'text-text-primary', valeur));
  return ligne;
}

// Les quatre membres du jury. Une soutenance planifiée avant le 12 décembre n'a pas de président : on l'écrit.
export function creerJurySoutenance(soutenance) {
  const bloc = creerElement('div', 'flex flex-col gap-1');
  bloc.appendChild(creerElement('p', 'font-label text-label-md text-text-primary', 'Jury'));
  bloc.appendChild(creerLigneInformation('Président', soutenance.president_nom || 'Non renseigné'));
  bloc.appendChild(creerLigneInformation('Rapporteur', soutenance.rapporteur_nom || 'Non renseigné'));
  bloc.appendChild(creerLigneInformation('Encadrant', soutenance.encadrant_nom || 'Pas encore affecté'));
  bloc.appendChild(creerLigneInformation('Maître de stage', soutenance.maitre_stage_nom || 'Non renseigné'));
  return bloc;
}

// Utilisée par les pages encadrant et admin. Même barème que le serveur (controllers/evaluations.js) : ici, seulement pour l'afficher pendant la saisie
export function calculerMention(note) {
  if (note >= 18) {
    return 'Excellent';
  }
  if (note >= 16) {
    return 'Très bien';
  }
  if (note >= 14) {
    return 'Bien';
  }
  if (note >= 12) {
    return 'Assez bien';
  }
  if (note >= 10) {
    return 'Passable';
  }
  return 'Ajourné';
}
