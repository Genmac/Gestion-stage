// public/js/encadrant/donnees.js
// Ce que plusieurs onglets lisent de la même façon : les stages de l'encadrant, et la date du jour.

import { appelerApi } from '../commun/api.js';

// Les stages encadrés, sans les stages annulés (ils ne comptent plus : décidé dans la fiche de l'encadrant)
export async function chargerStagesSuivis() {
  const stages = await appelerApi('GET', '/stages');
  return stages.filter(function (stage) {
    return stage.statut !== 'annule';
  });
}

// La date d'aujourd'hui à Dakar, au format AAAA-MM-JJ (« en-CA » écrit les dates dans cet ordre).
// Deux dates écrites AAAA-MM-JJ se comparent comme des textes.
export function dateDuJourADakar() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Dakar' });
}

export function nomEtudiantDuStage(stage) {
  return stage.etudiant_prenom + ' ' + stage.etudiant_nom;
}