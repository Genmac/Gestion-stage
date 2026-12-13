// public/js/maitre-stage/donnees.js
// Ce que plusieurs onglets lisent de la même façon : les dossiers des stagiaires, la date du jour, quelques textes.

import { appelerApi } from '../commun/api.js';
import { garderLesElementsDuStage } from '../commun/outils.js';

// Les stages suivis, sans les stages annulés
async function chargerStagesSuivis() {
  const stages = await appelerApi('GET', '/stages');
  return stages.filter(function (stage) {
    return stage.statut !== 'annule';
  });
}

// Le résumé de la convention que donne la liste des stages (statut, dates, sujet), ou null s'il n'y en a pas.
// Le reste (gratification, missions, numéro) est lu à l'ouverture du dossier (stagiaires.js).
function resumerConvention(stage) {
  if (stage.convention_id === null) {
    return null;
  }
  return {
    id: stage.convention_id,
    statut: stage.convention_statut,
    date_debut: stage.convention_date_debut,
    date_fin: stage.convention_date_fin,
    sujet: stage.convention_sujet,
  };
}

// Un dossier = le stage, ses jalons et le résumé de sa convention.
// Deux appels en tout (GET /stages et GET /jalons), quel que soit le nombre de stagiaires.
export async function chargerDossiers() {
  const stages = await chargerStagesSuivis();
  const tousLesJalons = await appelerApi('GET', '/jalons');
  return stages.map(function (stage) {
    return {
      stage: stage,
      jalons: garderLesElementsDuStage(tousLesJalons, stage.id),
      convention: resumerConvention(stage),
    };
  });
}

// Les dossiers des stages en cours : les seuls où l'on dépose l'attestation et où l'on évalue
export function garderStagesEnCours(dossiers) {
  return dossiers.filter(function (dossier) {
    return dossier.stage.statut === 'en_cours';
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

// « Informatique · L3 », ou « Filière non renseignée » (à partir d'une ligne de GET /stages)
export function decrireFiliere(stage) {
  const filiere = stage.etudiant_filiere;
  if (!filiere) {
    return 'Filière non renseignée';
  }
  if (stage.etudiant_niveau) {
    return filiere + ' · ' + stage.etudiant_niveau;
  }
  return filiere;
}

// Le jalon « attestation » d'un dossier, ou null
export function trouverAttestation(dossier) {
  for (const jalon of dossier.jalons) {
    if (jalon.type === 'attestation') {
      return jalon;
    }
  }
  return null;
}

// Un jalon attend-il un dépôt de la part du maître de stage ? (« à faire » ou « à revoir »)
export function attestationADeposer(jalon) {
  return jalon !== null && (jalon.statut === 'a_faire' || jalon.statut === 'a_revoir');
}

// Le dossier d'un stage à partir de son identifiant, ou null
export function trouverDossierParStage(dossiers, stageId) {
  for (const dossier of dossiers) {
    if (dossier.stage.id === stageId) {
      return dossier;
    }
  }
  return null;
}