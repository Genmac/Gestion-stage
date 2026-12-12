// public/js/encadrant/soutenances.js
// L'onglet « soutenances » : les notes de rapport à saisir, puis les soutenances de ses étudiants (consultation).
// La note de rapport, c'est une note sur 20 et une appréciation, rien d'autre. Elle se modifie jusqu'à la clôture.
// Routes : GET /evaluations/a-traiter, GET /soutenances, GET /evaluations/:stageId, PUT /evaluations/:stageId/note-rapport.

import { appelerApi } from '../commun/api.js';
import { creerElement, creerBouton, viderElement, formaterDate, afficherErreur, cacherMessage, ouvrirFenetre, fermerFenetre } from '../commun/outils.js';
import { creerBadge } from './badges.js';

const alerteListe = document.getElementById('alerte-soutenances');
const listeNotes = document.getElementById('liste-notes-a-saisir');
const messageNotes = document.getElementById('message-notes-a-saisir');
const listeSoutenances = document.getElementById('liste-soutenances');
const messageSoutenances = document.getElementById('message-soutenances');

const formulaireNote = document.getElementById('formulaire-note-rapport');
const champNote = document.getElementById('champ-note-rapport');
const champAppreciation = document.getElementById('champ-appreciation-rapport');
const boutonEnregistrer = document.getElementById('bouton-enregistrer-note-rapport');
const alerteNote = document.getElementById('alerte-note-rapport');

// Le stage dont la note est ouverte dans la fenêtre
let stageNoteOuvertId = null;

// ===================== PETITES FONCTIONS D'AFFICHAGE =====================

function creerBoutonLigne(texte, icone, auClic) {
  const bouton = creerBouton(texte, icone, 'px-4 py-2 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark');
  bouton.addEventListener('click', auClic);
  return bouton;
}

// La pastille de statut d'une soutenance
function creerBadgeStatut(statut) {
  if (statut === 'realisee') {
    return creerBadge('Réalisée', 'valide');
  }
  if (statut === 'annulee') {
    return creerBadge('Annulée', 'brouillon');
  }
  return creerBadge('Planifiée', 'enCours');
}

// ===================== LES NOTES À SAISIR =====================

function creerLigneNoteASaisir(stage) {
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-background transition-colors duration-state-change');
  const gauche = creerElement('div', 'flex items-center gap-4');
  gauche.appendChild(creerBadge('Note à saisir', 'attente'));
  const textes = creerElement('div');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', stage.etudiant_prenom + ' ' + stage.etudiant_nom + ' — ' + stage.entreprise));
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Fin du stage le ' + formaterDate(stage.date_fin)));
  gauche.appendChild(textes);
  ligne.appendChild(gauche);

  ligne.appendChild(creerBoutonLigne('Saisir la note', 'edit_note', function () {
    ouvrirNoteRapport(stage.stage_id, stage.etudiant_prenom + ' ' + stage.etudiant_nom, stage.entreprise);
  }));
  return ligne;
}

function afficherNotesASaisir(stages) {
  viderElement(listeNotes);
  if (stages.length === 0) {
    messageNotes.classList.remove('hidden');
    return;
  }
  messageNotes.classList.add('hidden');
  for (const stage of stages) {
    listeNotes.appendChild(creerLigneNoteASaisir(stage));
  }
}

// ===================== LES SOUTENANCES =====================

function creerLigneSoutenance(soutenance) {
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-background transition-colors duration-state-change');
  const gauche = creerElement('div', 'flex items-center gap-4');
  gauche.appendChild(creerBadgeStatut(soutenance.statut));
  const textes = creerElement('div');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', soutenance.etudiant_prenom + ' ' + soutenance.etudiant_nom + ' — ' + soutenance.entreprise));
  const quand = formaterDate(soutenance.date) + ' · ' + soutenance.heure_debut + ' – ' + soutenance.heure_fin + ' · ' + soutenance.salle;
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary tabular-nums', quand));
  gauche.appendChild(textes);
  ligne.appendChild(gauche);

  // Une soutenance annulée n'a plus de raison d'être notée : pas de bouton
  if (soutenance.statut !== 'annulee') {
    ligne.appendChild(creerBoutonLigne('Note de rapport', 'grading', function () {
      ouvrirNoteRapport(soutenance.stage_id, soutenance.etudiant_prenom + ' ' + soutenance.etudiant_nom, soutenance.entreprise);
    }));
  }
  return ligne;
}

function afficherSoutenances(soutenances) {
  viderElement(listeSoutenances);
  if (soutenances.length === 0) {
    messageSoutenances.classList.remove('hidden');
    return;
  }
  messageSoutenances.classList.add('hidden');
  for (const soutenance of soutenances) {
    listeSoutenances.appendChild(creerLigneSoutenance(soutenance));
  }
}

// Appelée à chaque affichage de l'onglet
export async function chargerSoutenances() {
  cacherMessage(alerteListe);
  try {
    const stages = await appelerApi('GET', '/evaluations/a-traiter');
    afficherNotesASaisir(stages);
    const soutenances = await appelerApi('GET', '/soutenances');
    afficherSoutenances(soutenances);
  } catch (err) {
    afficherErreur(alerteListe, err.message);
  }
}

// ===================== LA FENÊTRE : LA NOTE DE RAPPORT =====================

// Ouvre la fenêtre ; si la note existe déjà, elle s'ouvre pré-remplie
async function ouvrirNoteRapport(stageId, nomEtudiant, entreprise) {
  cacherMessage(alerteListe);
  let evaluation;
  try {
    evaluation = await appelerApi('GET', '/evaluations/' + stageId);
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }

  stageNoteOuvertId = stageId;
  document.getElementById('titre-note-rapport').textContent = 'Note de rapport — ' + nomEtudiant;
  document.getElementById('sous-titre-note-rapport').textContent = entreprise + ' · Évaluation encadrant';

  // ouvrirFenetre met le curseur dans le premier champ : on remplit d'abord, ou après, sans importance ici
  ouvrirFenetre('fenetre-note-rapport');
  if (evaluation.note_rapport !== null) {
    champNote.value = String(evaluation.note_rapport.note);
    if (evaluation.note_rapport.appreciation !== null) {
      champAppreciation.value = evaluation.note_rapport.appreciation;
    }
  }
}

// La note part comme un NOMBRE (le serveur refuse le texte « 15 »)
async function enregistrerNote(evenement) {
  evenement.preventDefault();
  cacherMessage(alerteNote);

  if (champNote.value === '') {
    afficherErreur(alerteNote, 'La note est obligatoire.');
    return;
  }
  const corps = { note: Number(champNote.value), appreciation: champAppreciation.value.trim() };

  boutonEnregistrer.disabled = true;
  try {
    await appelerApi('PUT', '/evaluations/' + stageNoteOuvertId + '/note-rapport', corps);
  } catch (err) {
    afficherErreur(alerteNote, err.message);
    boutonEnregistrer.disabled = false;
    return;
  }
  boutonEnregistrer.disabled = false;

  fermerFenetre('fenetre-note-rapport');
  await chargerSoutenances();
}

formulaireNote.addEventListener('submit', enregistrerNote);