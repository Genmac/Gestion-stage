// public/js/admin/soutenances.js
// L'onglet « Soutenances » : les stages prêts à soutenir (rapport final validé), le planning, et le détail
// d'une soutenance. L'admin du département planifie avec le jury (président et rapporteur, des noms sans compte),
// modifie, annule, marque réalisée, remet planifiée, et peut saisir la note du jury à la place de l'encadrant.
// Sur un stage clôturé, rien ne se modifie : il faut d'abord annuler la clôture (dans le dossier du stage).

import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, formaterDate, ouvrirFenetre, fermerFenetre, afficherErreur, cacherMessage } from '../commun/outils.js';
import { creerJurySoutenance } from '../commun/soutenance.js';
import { creerCarteResultatJury } from '../commun/notes.js';
import { creerBadge, creerPetitBouton, creerLigneDeListe, nomComplet, remplirListeDeroulante } from './badges.js';
import { peutEcrire, estDuDepartementChoisi } from './etat.js';
import { demanderConfirmation } from './confirmation.js';
import { brancherFormulaire } from './formulaires.js';
import { ouvrirNoteJury } from './dossier-notes.js';
import { ouvrirDossier } from './dossier.js';

const alerteOnglet = document.getElementById('alerte-soutenances');
const listeAPlanifier = document.getElementById('liste-a-planifier');
const compteurAPlanifier = document.getElementById('compteur-a-planifier');
const listeSoutenances = document.getElementById('liste-soutenances');
const message = document.getElementById('message-soutenances');
const compteur = document.getElementById('compteur-liste-soutenances');
const contenuDetail = document.getElementById('contenu-detail-soutenance');
const actionsDetail = document.getElementById('actions-detail-soutenance');
const alerteDetail = document.getElementById('alerte-detail-soutenance');
const champStage = document.getElementById('champ-stage-soutenance');

let stagesAPlanifier = [];
let soutenanceModifiee = null;   // celle du formulaire (null : nouvelle soutenance)

function dateDuJourADakar() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Dakar' });
}

function nomEtudiant(ligne) {
  return nomComplet(ligne.etudiant_prenom, ligne.etudiant_nom, '');
}

function creerBadgeSoutenance(statut) {
  if (statut === 'realisee') {
    return creerBadge('Réalisée', 'valide');
  }
  if (statut === 'annulee') {
    return creerBadge('Annulée', 'brouillon');
  }
  return creerBadge('Planifiée', 'enCours');
}

// ===================== Les deux listes =====================

function afficherAPlanifier() {
  viderElement(listeAPlanifier);
  compteurAPlanifier.textContent = stagesAPlanifier.length;
  if (stagesAPlanifier.length === 0) {
    listeAPlanifier.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Aucun stage en attente de soutenance.'));
  }
  for (const stage of stagesAPlanifier) {
    const ligne = creerLigneDeListe();
    const texte = creerElement('div', 'flex flex-col gap-0.5');
    texte.append(
      creerElement('span', 'font-label text-label-lg text-text-primary', nomEtudiant(stage)),
      creerElement('span', 'font-body text-body-sm text-text-secondary', stage.entreprise + ' · ' + stage.annee_universitaire + ' · fin du stage le ' + formaterDate(stage.date_fin))
    );
    ligne.appendChild(texte);
    if (peutEcrire()) {
      ligne.appendChild(creerPetitBouton('Planifier', 'event', 'principal', () => ouvrirFormulaire(null, stage.stage_id)));
    }
    listeAPlanifier.appendChild(ligne);
  }
}

function creerLigneSoutenance(soutenance) {
  const ligne = creerLigneDeListe();
  const texte = creerElement('div', 'flex flex-col gap-0.5');
  const haut = creerElement('div', 'flex flex-wrap items-center gap-2');
  haut.append(creerElement('span', 'font-label text-label-lg text-text-primary', nomEtudiant(soutenance)), creerBadgeSoutenance(soutenance.statut));
  texte.append(haut, creerElement('span', 'font-body text-body-sm text-text-secondary',
    formaterDate(soutenance.date) + ' · ' + soutenance.heure_debut + ' – ' + soutenance.heure_fin + ' · ' + soutenance.salle
    + ' · ' + soutenance.annee_universitaire));
  ligne.append(texte, creerPetitBouton('Voir le détail', 'visibility', 'principal', () => ouvrirDetail(soutenance)));
  return ligne;
}

export async function chargerSoutenances() {
  cacherMessage(alerteOnglet);
  try {
    const toutesLesSoutenances = await appelerApi('GET', '/soutenances');
    const soutenances = toutesLesSoutenances.filter(estDuDepartementChoisi);
    const tousLesStagesAPlanifier = await appelerApi('GET', '/soutenances/a-planifier');
    stagesAPlanifier = tousLesStagesAPlanifier.filter(estDuDepartementChoisi);
    afficherAPlanifier();
    viderElement(listeSoutenances);
    compteur.textContent = soutenances.length;
    message.classList.toggle('hidden', soutenances.length > 0);
    for (const soutenance of soutenances) {
      listeSoutenances.appendChild(creerLigneSoutenance(soutenance));
    }
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

// ===================== Le détail d'une soutenance =====================

// Une action du détail : on ferme le détail, on relit la liste
async function agirSurSoutenance(chemin, motif) {
  await appelerApi('PUT', chemin, { motif: motif });
  fermerFenetre('fenetre-detail-soutenance');
  await chargerSoutenances();
}

function ajouterBoutonsPlanifiee(soutenance) {
  const chemin = '/soutenances/' + soutenance.id;
  actionsDetail.appendChild(creerPetitBouton('Annuler la soutenance', 'event_busy', 'danger', function () {
    demanderConfirmation({ titre: 'Annuler la soutenance', texte: 'La salle sera libérée. L\'étudiant, l\'encadrant et le maître de stage sont prévenus.', bouton: 'Annuler la soutenance', motif: 'facultatif' },
      (motif) => agirSurSoutenance(chemin + '/annuler', motif));
  }));
  actionsDetail.appendChild(creerPetitBouton('Modifier', 'edit_calendar', 'secondaire', function () {
    fermerFenetre('fenetre-detail-soutenance');
    ouvrirFormulaire(soutenance, soutenance.stage_id);
  }));
  // On ne marque « réalisée » qu'une soutenance dont la date est arrivée (le serveur vérifie aussi)
  if (soutenance.date <= dateDuJourADakar()) {
    actionsDetail.appendChild(creerPetitBouton('Marquer réalisée', 'task_alt', 'principal', function () {
      demanderConfirmation({ titre: 'Marquer la soutenance réalisée', texte: 'La note du jury pourra ensuite être saisie.', bouton: 'Marquer réalisée', motif: 'aucun' },
        (motif) => agirSurSoutenance(chemin + '/realiser', motif));
    }));
  }
}

function ajouterBoutonsRealisee(soutenance, noteJury) {
  actionsDetail.appendChild(creerPetitBouton('Remettre planifiée', 'undo', 'secondaire', function () {
    demanderConfirmation({ titre: 'Remettre la soutenance planifiée', texte: 'Pour corriger une erreur. La note du jury déjà saisie reste enregistrée.', bouton: 'Remettre planifiée', motif: 'facultatif' },
      (motif) => agirSurSoutenance('/soutenances/' + soutenance.id + '/annuler-realisation', motif));
  }));
  const texte = noteJury === null ? 'Saisir la note du jury' : 'Modifier le résultat';
  actionsDetail.appendChild(creerPetitBouton(texte, 'workspace_premium', 'principal', function () {
    fermerFenetre('fenetre-detail-soutenance');
    ouvrirNoteJury(soutenance.stage_id, noteJury, nomEtudiant(soutenance), chargerSoutenances);
  }));
}

function remplirActions(soutenance, noteJury) {
  viderElement(actionsDetail);
  actionsDetail.appendChild(creerPetitBouton('Voir le dossier', 'folder_open', 'secondaire', function () {
    fermerFenetre('fenetre-detail-soutenance');
    ouvrirDossier(soutenance.stage_id, chargerSoutenances);
  }));
  if (!peutEcrire()) {
    return;
  }
  if (soutenance.stage_statut === 'cloture') {
    actionsDetail.appendChild(creerElement('p', 'w-full font-body text-body-sm text-text-secondary',
      'Stage clôturé : pour modifier la soutenance ou le résultat, annulez d\'abord la clôture dans le dossier du stage.'));
    return;
  }
  if (soutenance.statut === 'planifiee') {
    ajouterBoutonsPlanifiee(soutenance);
  }
  if (soutenance.statut === 'realisee') {
    ajouterBoutonsRealisee(soutenance, noteJury);
  }
}

async function ouvrirDetail(soutenance) {
  cacherMessage(alerteDetail);
  ouvrirFenetre('fenetre-detail-soutenance');
  document.getElementById('sous-titre-detail-soutenance').textContent = nomEtudiant(soutenance) + ' · ' + soutenance.entreprise + ' · ' + soutenance.annee_universitaire;
  viderElement(contenuDetail);
  viderElement(actionsDetail);
  const quand = creerElement('p', 'font-body text-body-md text-text-primary',
    formaterDate(soutenance.date) + ', ' + soutenance.heure_debut + ' – ' + soutenance.heure_fin + ' · ' + soutenance.salle);
  contenuDetail.append(quand, creerJurySoutenance(soutenance));
  try {
    const evaluation = await appelerApi('GET', '/evaluations/' + soutenance.stage_id);
    contenuDetail.appendChild(creerCarteResultatJury(evaluation.note_jury));
    remplirActions(soutenance, evaluation.note_jury);
  } catch (err) {
    afficherErreur(alerteDetail, err.message);
  }
}

// ===================== Planifier ou modifier =====================

// soutenance : celle à modifier, ou null ; stageId : le stage choisi d'avance (ou null)
async function ouvrirFormulaire(soutenance, stageId) {
  soutenanceModifiee = soutenance;
  ouvrirFenetre('fenetre-soutenance');
  document.getElementById('titre-soutenance').textContent = soutenance === null ? 'Planifier une soutenance' : 'Modifier la soutenance';
  remplirListeDeroulante(champStage, 'Choisir le stage', stagesAPlanifier, (stage) => nomEtudiant(stage) + ' · ' + stage.entreprise, (stage) => stage.stage_id);
  if (soutenance !== null) {
    // Le stage d'une soutenance déjà planifiée n'est plus dans « à planifier » : on l'ajoute, et il ne change pas
    const option = creerElement('option', '', nomEtudiant(soutenance) + ' · ' + soutenance.entreprise);
    option.value = soutenance.stage_id;
    champStage.appendChild(option);
  }
  champStage.disabled = soutenance !== null;
  if (stageId !== null) {
    champStage.value = stageId;
  }
  try {
    const salles = await appelerApi('GET', '/salles');
    remplirListeDeroulante(document.getElementById('champ-salle-soutenance'), 'Choisir la salle', salles, (salle) => salle.nom, (salle) => salle.id);
  } catch (err) {
    afficherErreur(document.getElementById('alerte-soutenance'), err.message);
  }
  if (soutenance !== null) {
    document.getElementById('champ-date-soutenance').value = soutenance.date;
    document.getElementById('champ-debut-soutenance').value = soutenance.heure_debut;
    document.getElementById('champ-fin-soutenance').value = soutenance.heure_fin;
    document.getElementById('champ-salle-soutenance').value = soutenance.salle_id;
    document.getElementById('champ-president').value = soutenance.president_nom || '';
    document.getElementById('champ-rapporteur').value = soutenance.rapporteur_nom || '';
  }
}

function lireFormulaire() {
  return {
    date: document.getElementById('champ-date-soutenance').value,
    heure_debut: document.getElementById('champ-debut-soutenance').value,
    heure_fin: document.getElementById('champ-fin-soutenance').value,
    salle_id: Number(document.getElementById('champ-salle-soutenance').value),
    president_nom: document.getElementById('champ-president').value.trim(),
    rapporteur_nom: document.getElementById('champ-rapporteur').value.trim(),
  };
}

brancherFormulaire('soutenance', async function () {
  const corps = lireFormulaire();
  if (soutenanceModifiee !== null) {
    await appelerApi('PUT', '/soutenances/' + soutenanceModifiee.id, corps);
  } else {
    if (champStage.value === '') {
      throw new Error('Choisissez le stage.');
    }
    corps.stage_id = Number(champStage.value);
    await appelerApi('POST', '/soutenances', corps);
  }
  await chargerSoutenances();
});

document.getElementById('bouton-planifier-soutenance').addEventListener('click', () => ouvrirFormulaire(null, null));
