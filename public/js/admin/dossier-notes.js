// public/js/admin/dossier-notes.js
// Les notes dans le tiroir du dossier, et les deux fenêtres de saisie.
// L'admin du département peut saisir ou corriger la note de stage (à la place du maître de stage)
// et la note du jury (à la place de l'encadrant) : décidé le 12 décembre. La fiche garde le nom de qui l'a saisie.
// La fenêtre de la note du jury sert aussi à l'onglet « Soutenances » (ouvrirNoteJury).

import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, formaterDate, ouvrirFenetre } from '../commun/outils.js';
import { creerResultatJury, calculerMention } from '../commun/soutenance.js';
import { creerPetitBouton } from './badges.js';
import { peutEcrire } from './etat.js';
import { brancherFormulaire } from './formulaires.js';

const zoneNotes = document.getElementById('dossier-notes');
const zoneNiveaux = document.getElementById('niveaux-note-stage');
const champNoteJury = document.getElementById('champ-note-jury');
const texteMention = document.getElementById('mention-note-jury');

// Les niveaux d'un critère, dans l'ordre (mêmes valeurs que le serveur)
const NIVEAUX = ['insuffisant', 'passable', 'assez_bien', 'bien', 'tres_bien'];
const LIBELLES_NIVEAUX = {
  insuffisant: 'Insuffisant',
  passable: 'Passable',
  assez_bien: 'Assez bien',
  bien: 'Bien',
  tres_bien: 'Très bien',
};

// Le stage dont on saisit la note, et quoi faire après l'enregistrement
let stageIdNote = null;
let apresNote = null;

function formaterNote(note) {
  return String(note).replace('.', ',') + ' / 20';
}

// ===================== L'affichage dans le dossier =====================

function creerResumeNoteStage(noteStage) {
  const bloc = creerElement('div', 'flex flex-col gap-1');
  bloc.appendChild(creerElement('p', 'font-label text-label-md text-text-primary', 'Note de stage (maître de stage)'));
  if (noteStage === null) {
    bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Pas encore saisie'));
    return bloc;
  }
  bloc.appendChild(creerElement('p', 'font-headline text-headline-sm text-text-primary tabular-nums', formaterNote(noteStage.note)));
  for (const element of noteStage.niveaux) {
    bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary',
      element.critere + ' : ' + (LIBELLES_NIVEAUX[element.niveau] || element.niveau)));
  }
  if (noteStage.missions_realisees) {
    bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-primary whitespace-pre-line', 'Missions réalisées : ' + noteStage.missions_realisees));
  }
  if (noteStage.appreciation) {
    bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', '« ' + noteStage.appreciation + ' »'));
  }
  bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary',
    'Saisie par ' + noteStage.saisie_par_nom + ' le ' + formaterDate(noteStage.saisie_le)));
  return bloc;
}

// evaluation : la réponse de GET /evaluations/:stageId ; apres : redessiner le dossier
// enCours : les notes ne se saisissent que sur un stage en cours (jamais déclaré, annulé ou clôturé),
// comme le vérifie le serveur ; sinon on les montre sans bouton.
export function afficherNotes(stageId, evaluation, nomEtudiant, enCours, apres) {
  viderElement(zoneNotes);
  zoneNotes.appendChild(creerResumeNoteStage(evaluation.note_stage));
  zoneNotes.appendChild(creerResultatJury(evaluation.note_jury));
  if (!peutEcrire() || !enCours) {
    return;
  }
  const boutons = creerElement('div', 'flex flex-wrap items-center gap-2');
  const texteStage = evaluation.note_stage === null ? 'Saisir la note de stage' : 'Modifier la note de stage';
  boutons.appendChild(creerPetitBouton(texteStage, 'grading', 'secondaire', function () {
    ouvrirNoteStage(stageId, evaluation, nomEtudiant, apres);
  }));
  const texteJury = evaluation.note_jury === null ? 'Saisir la note du jury' : 'Modifier le résultat';
  boutons.appendChild(creerPetitBouton(texteJury, 'workspace_premium', 'secondaire', function () {
    ouvrirNoteJury(stageId, evaluation.note_jury, nomEtudiant, apres);
  }));
  zoneNotes.appendChild(boutons);
}

// ===================== La fenêtre « Note de stage » =====================

// Une ligne de la fiche : le critère et une liste des niveaux
function creerLigneNiveau(critere, niveauActuel, ajoute) {
  const ligne = creerElement('div', 'flex flex-wrap items-center justify-between gap-2');
  ligne.dataset.critere = critere;
  const texte = ajoute ? critere + ' (ajouté par le maître de stage)' : critere;
  ligne.appendChild(creerElement('span', 'font-body text-body-md text-text-primary', texte));
  const liste = creerElement('select', 'px-3 py-2 rounded border border-border-strong font-body text-body-sm');
  liste.required = true;
  liste.appendChild(creerElement('option', '', 'Choisir'));
  liste.firstChild.value = '';
  for (const niveau of NIVEAUX) {
    const option = creerElement('option', '', LIBELLES_NIVEAUX[niveau]);
    option.value = niveau;
    liste.appendChild(option);
  }
  liste.value = niveauActuel || '';
  ligne.appendChild(liste);
  return ligne;
}

// Le niveau déjà donné à un critère, ou null
function trouverNiveau(noteStage, critere) {
  if (noteStage === null) {
    return null;
  }
  for (const element of noteStage.niveaux) {
    if (element.critere === critere) {
      return element.niveau;
    }
  }
  return null;
}

function remplirNiveaux(evaluation) {
  viderElement(zoneNiveaux);
  for (const critere of evaluation.criteres) {
    zoneNiveaux.appendChild(creerLigneNiveau(critere.libelle, trouverNiveau(evaluation.note_stage, critere.libelle), false));
  }
  // Les critères que le maître de stage a ajoutés à cette fiche restent sur la fiche
  if (evaluation.note_stage !== null) {
    for (const element of evaluation.note_stage.niveaux) {
      if (element.ajoute) {
        zoneNiveaux.appendChild(creerLigneNiveau(element.critere, element.niveau, true));
      }
    }
  }
}

function ouvrirNoteStage(stageId, evaluation, nomEtudiant, apres) {
  stageIdNote = stageId;
  apresNote = apres;
  ouvrirFenetre('fenetre-note-stage');
  document.getElementById('sous-titre-note-stage').textContent = nomEtudiant + ' · à la place du maître de stage';
  remplirNiveaux(evaluation);
  const noteStage = evaluation.note_stage;
  if (noteStage !== null) {
    document.getElementById('champ-note-stage').value = noteStage.note;
    document.getElementById('champ-missions-realisees').value = noteStage.missions_realisees || '';
    document.getElementById('champ-appreciation-stage').value = noteStage.appreciation || '';
  }
}

function lireNiveaux() {
  const niveaux = [];
  for (const ligne of zoneNiveaux.children) {
    niveaux.push({ critere: ligne.dataset.critere, niveau: ligne.querySelector('select').value });
  }
  return niveaux;
}

brancherFormulaire('note-stage', async function () {
  await appelerApi('PUT', '/evaluations/' + stageIdNote + '/note-stage', {
    note: Number(document.getElementById('champ-note-stage').value),
    niveaux: lireNiveaux(),
    missions_realisees: document.getElementById('champ-missions-realisees').value.trim(),
    appreciation: document.getElementById('champ-appreciation-stage').value.trim(),
  });
  await apresNote();
});

// ===================== La fenêtre « Note du jury » =====================

// noteJury : la note déjà saisie, ou null
export function ouvrirNoteJury(stageId, noteJury, nomEtudiant, apres) {
  stageIdNote = stageId;
  apresNote = apres;
  ouvrirFenetre('fenetre-note-jury');
  document.getElementById('sous-titre-note-jury').textContent = nomEtudiant + ' · à la place de l\'encadrant';
  texteMention.textContent = '—';
  if (noteJury !== null) {
    champNoteJury.value = noteJury.note;
    texteMention.textContent = calculerMention(Number(noteJury.note));
    document.getElementById('champ-titre-decerne').value = noteJury.titre_decerne || '';
    document.getElementById('champ-appreciation-jury').value = noteJury.appreciation || '';
  }
}

// La mention s'affiche pendant la saisie (le serveur la calcule de la même façon)
champNoteJury.addEventListener('input', function () {
  if (champNoteJury.value === '') {
    texteMention.textContent = '—';
    return;
  }
  texteMention.textContent = calculerMention(Number(champNoteJury.value));
});

brancherFormulaire('note-jury', async function () {
  await appelerApi('PUT', '/evaluations/' + stageIdNote + '/note-jury', {
    note: Number(champNoteJury.value),
    titre_decerne: document.getElementById('champ-titre-decerne').value.trim(),
    appreciation: document.getElementById('champ-appreciation-jury').value.trim(),
  });
  await apresNote();
});
