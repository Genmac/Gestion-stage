// public/js/commun/soutenance.js
// Le jury d'une soutenance et le résultat du jury, affichés de la même façon dans les pages
// étudiant, encadrant et maître de stage (décision du 12 décembre).
// Le jury : un président et un rapporteur (des noms, sans compte), plus l'encadrant et le maître de stage du stage.
// Le résultat : la note du jury, sa mention (calculée par le serveur), le titre décerné et l'appréciation.
// Ces fonctions ne font aucun appel au serveur : elles reçoivent ce que la page a déjà chargé.

import { creerElement, formaterDate } from './outils.js';

// 14.5 → « 14,5 »
function formaterNoteSur20(note) {
  return String(note).replace('.', ',') + ' / 20';
}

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

// Le résultat du jury, ou « pas encore saisi » (noteJury vaut null tant que l'encadrant ne l'a pas saisie)
export function creerResultatJury(noteJury) {
  const bloc = creerElement('div', 'flex flex-col gap-1');
  bloc.appendChild(creerElement('p', 'font-label text-label-md text-text-primary', 'Résultat du jury'));
  if (noteJury === null) {
    bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Pas encore saisi'));
    return bloc;
  }

  const ligneNote = creerElement('p', 'flex flex-wrap items-baseline gap-2');
  ligneNote.appendChild(creerElement('span', 'font-headline text-headline-sm text-text-primary tabular-nums', formaterNoteSur20(noteJury.note)));
  ligneNote.appendChild(creerElement('span', 'px-2 py-0.5 rounded-full bg-status-validated-bg text-status-validated-text font-label text-label-sm', 'Mention ' + noteJury.mention));
  bloc.appendChild(ligneNote);

  if (noteJury.titre_decerne) {
    bloc.appendChild(creerLigneInformation('Titre décerné', noteJury.titre_decerne));
  }
  if (noteJury.appreciation) {
    bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', '« ' + noteJury.appreciation + ' »'));
  }
  bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Saisi par ' + noteJury.saisie_par_nom + ' le ' + formaterDate(noteJury.saisie_le)));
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
