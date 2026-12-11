// public/js/maitre-stage/donnees.js
// Ce que plusieurs onglets lisent de la même façon : les dossiers des stagiaires, la date du jour, quelques textes.

import { appelerApi } from '../commun/api.js';

// Les stages suivis, sans les stages annulés
async function chargerStagesSuivis() {
  const stages = await appelerApi('GET', '/stages');
  return stages.filter(function (stage) {
    return stage.statut !== 'annule';
  });
}

// Un dossier = le stage, son détail (filière, documents), ses jalons et sa convention (dates, sujet, missions).
// Le maître de stage a peu de stagiaires : trois appels par stage restent légers.
async function chargerDossier(stage) {
  const detail = await appelerApi('GET', '/stages/' + stage.id);
  const jalons = await appelerApi('GET', '/stages/' + stage.id + '/jalons');
  let convention = null;
  if (detail.convention !== null) {
    convention = await appelerApi('GET', '/conventions/' + detail.convention.id);
  }
  return { stage: stage, detail: detail, jalons: jalons, convention: convention };
}

export async function chargerDossiers() {
  const stages = await chargerStagesSuivis();
  return Promise.all(stages.map(chargerDossier));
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

// « Informatique · L3 », ou « Filière non renseignée »
export function decrireFiliere(detail) {
  const filiere = detail.etudiant.filiere;
  if (!filiere) {
    return 'Filière non renseignée';
  }
  if (detail.etudiant.niveau) {
    return filiere + ' · ' + detail.etudiant.niveau;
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