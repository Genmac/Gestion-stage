// public/js/admin/compteurs.js
// Les 4 compteurs du haut de la page admin : stages en cours, jalons en retard, stages terminés, taux de placement.
// Ils viennent de GET /api/indicateurs (un seul appel) : à l'ouverture de la page, pour l'année en cours ;
// ensuite, le tableau de bord les met à jour quand on change d'année.

import { parametreDepartement } from './etat.js';
import { appelerApi } from '../commun/api.js';

// indicateurs : la réponse de GET /api/indicateurs
export function afficherCompteurs(indicateurs) {
  document.getElementById('annee-des-compteurs').textContent = 'Chiffres de l\'année universitaire ' + indicateurs.annee;
  document.getElementById('compteur-en-cours').textContent = indicateurs.stages_par_statut.en_cours;
  document.getElementById('compteur-en-retard').textContent = indicateurs.jalons_en_retard.length;
  document.getElementById('compteur-termines').textContent = indicateurs.stages_par_statut.cloture;
  let taux = '–';
  if (indicateurs.placement.taux !== null) {
    taux = indicateurs.placement.taux + ' %';
  }
  document.getElementById('compteur-placement').textContent = taux;
}

export async function chargerCompteurs() {
  try {
    afficherCompteurs(await appelerApi('GET', '/indicateurs?annee=' + parametreDepartement()));
  } catch (err) {
    console.error('Compteurs non chargés', err);
  }
}
