// public/js/encadrant/compteurs.js
// Les compteurs du haut de la page (la carte « Conventions à valider » est tenue par conventions.js).
//   Étudiants encadrés : les stages non annulés
//   Rapports à relire  : GET /jalons/a-traiter
//   Visites à planifier : les stages en cours, pas encore finis, qui n'ont ni visite planifiée ni visite réalisée
//                         (GET /visites : toutes les visites en un seul appel)

import { appelerApi } from '../commun/api.js';
import { garderLesElementsDuStage } from '../commun/outils.js';
import { chargerStagesSuivis, dateDuJourADakar } from './donnees.js';

function afficherCompteur(id, nombre) {
  document.getElementById(id).textContent = String(nombre);
}

// Un stage a-t-il une visite planifiée ou réalisée ?
function aUneVisite(visites) {
  for (const visite of visites) {
    if (visite.statut === 'planifiee' || visite.statut === 'realisee') {
      return true;
    }
  }
  return false;
}

// Un stage reste « en cours » jusqu'à sa clôture, même quand sa période est finie : il n'y a alors plus rien à visiter.
// Exportée : l'onglet « Suivi » montre QUELS étudiants attendent une visite
export function attendUneVisite(stage, visites) {
  const periodeFinie = stage.convention_date_fin < dateDuJourADakar();
  return stage.statut === 'en_cours' && !periodeFinie && !aUneVisite(visites);
}

async function compterVisitesAPlanifier(stages) {
  const toutesLesVisites = await appelerApi('GET', '/visites');
  let nombre = 0;
  for (const stage of stages) {
    if (attendUneVisite(stage, garderLesElementsDuStage(toutesLesVisites, stage.id))) {
      nombre = nombre + 1;
    }
  }
  return nombre;
}

// Chaque compteur est indépendant : une erreur sur l'un ne vide pas les autres
export async function chargerCompteurs() {
  try {
    const stages = await chargerStagesSuivis();
    afficherCompteur('compteur-etudiants', stages.length);
    afficherCompteur('compteur-visites', await compterVisitesAPlanifier(stages));
  } catch (err) {
    console.error('Compteurs des étudiants et des visites non chargés', err);
  }
  try {
    const jalons = await appelerApi('GET', '/jalons/a-traiter');
    afficherCompteur('compteur-rapports', jalons.length);
  } catch (err) {
    console.error('Compteur des rapports non chargé', err);
  }
}