// public/js/commun/soutenance.js
// Le jury d'une soutenance, affiché de la même façon dans les pages étudiant, encadrant et admin
// (décision du 12 décembre), et le calcul de la mention pendant la saisie.
// Le jury : une liste de membres saisie par l'admin (des noms, sans compte ; leur nombre n'est pas fixe depuis
// le 27 décembre), plus l'encadrant et le maître de stage du stage.
// Le résultat du jury s'affiche avec creerCarteResultatJury (commun/notes.js, depuis le 21 décembre).
// Ces fonctions ne font aucun appel au serveur : elles reçoivent ce que la page a déjà chargé.

import { creerElement } from './outils.js';

// Les qualités possibles d'un membre du jury (les mêmes que sur le serveur, controllers/soutenances.js)
export const LIBELLES_QUALITE_JURY = {
  president: 'Président',
  rapporteur: 'Rapporteur',
  examinateur: 'Examinateur',
  superviseur: 'Superviseur',
  invite: 'Invité',
};

// Une ligne « Rôle : valeur », la valeur en gras
function creerLigneInformation(nom, valeur) {
  const ligne = creerElement('p', 'font-body text-body-sm text-text-secondary', nom + ' : ');
  ligne.appendChild(creerElement('strong', 'text-text-primary', valeur));
  return ligne;
}

// Ajoute une ligne par membre qui a cette qualité
function ajouterMembres(bloc, jury, qualite) {
  for (const membre of jury) {
    if (membre.qualite === qualite) {
      bloc.appendChild(creerLigneInformation(LIBELLES_QUALITE_JURY[qualite], membre.nom));
    }
  }
}

// Toujours dans le même ordre, quel que soit l'ordre de saisie. Les invités sont affichés à part.
export function creerJurySoutenance(soutenance) {
  const bloc = creerElement('div', 'flex flex-col gap-1');
  bloc.appendChild(creerElement('p', 'font-label text-label-md text-text-primary', 'Jury'));
  ajouterMembres(bloc, soutenance.jury, 'president');
  ajouterMembres(bloc, soutenance.jury, 'rapporteur');
  ajouterMembres(bloc, soutenance.jury, 'examinateur');
  ajouterMembres(bloc, soutenance.jury, 'superviseur');
  bloc.appendChild(creerLigneInformation('Encadrant', soutenance.encadrant_nom || 'Pas encore affecté'));
  bloc.appendChild(creerLigneInformation('Maître de stage', soutenance.maitre_stage_nom || 'Non renseigné'));

  const aDesInvites = soutenance.jury.some((membre) => membre.qualite === 'invite');
  if (aDesInvites) {
    bloc.appendChild(creerElement('p', 'pt-2 font-label text-label-md text-text-primary', 'Invités'));
    ajouterMembres(bloc, soutenance.jury, 'invite');
  }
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
