// public/js/encadrant/soutenances.js
// L'onglet « soutenances » : les notes du jury à saisir, puis les soutenances de ses étudiants.
// Un clic sur une soutenance montre son jury et son résultat (décision du 12 décembre).
// L'encadrant marque la soutenance réalisée une fois sa date passée, et peut revenir en arrière en cas d'erreur.
// La note du jury : saisie par l'encadrant après la délibération, une fois la soutenance réalisée,
// avec une appréciation et le titre décerné ; la mention est calculée. Elle se modifie jusqu'à la clôture.
// Routes : GET /evaluations/a-traiter, GET /soutenances, GET /evaluations/:stageId, PUT /evaluations/:stageId/note-jury,
// PUT /soutenances/:id/realiser, PUT /soutenances/:id/annuler-realisation.

import { appelerApi } from '../commun/api.js';
import { creerElement, creerBouton, creerIcone, viderElement, formaterDate, afficherErreur, afficherSucces, cacherMessage, ouvrirFenetre, fermerFenetre } from '../commun/outils.js';
import { creerJurySoutenance, calculerMention } from '../commun/soutenance.js';
import { creerCarteResultatJury } from '../commun/notes.js';
import { creerBadge } from './badges.js';
import { dateDuJourADakar } from './donnees.js';

const alerteListe = document.getElementById('alerte-soutenances');
const listeNotes = document.getElementById('liste-notes-a-saisir');
const messageNotes = document.getElementById('message-notes-a-saisir');
const listeSoutenances = document.getElementById('liste-soutenances');
const messageSoutenances = document.getElementById('message-soutenances');

const formulaireNote = document.getElementById('formulaire-note-jury');
const champNote = document.getElementById('champ-note-jury');
const champTitre = document.getElementById('champ-titre-decerne');
const champAppreciation = document.getElementById('champ-appreciation-jury');
const texteMention = document.getElementById('mention-note-jury');
const boutonEnregistrer = document.getElementById('bouton-enregistrer-note-jury');
const alerteNote = document.getElementById('alerte-note-jury');

const contenuDetail = document.getElementById('contenu-detail-soutenance');
const alerteDetail = document.getElementById('alerte-detail-soutenance');
const boutonDetailSaisir = document.getElementById('bouton-detail-saisir-note');
const boutonMarquerRealisee = document.getElementById('bouton-detail-marquer-realisee');
const boutonRemettrePlanifiee = document.getElementById('bouton-detail-remettre-planifiee');

// Le stage dont la note est ouverte dans la fenêtre
let stageNoteOuvertId = null;
// La soutenance ouverte dans la fenêtre de détail
let soutenanceOuverte = null;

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

function nomEtudiant(ligne) {
  return ligne.etudiant_prenom + ' ' + ligne.etudiant_nom;
}

// ===================== LES NOTES À SAISIR =====================

function creerLigneNoteASaisir(stage) {
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-background transition-colors duration-state-change');
  const gauche = creerElement('div', 'flex items-center gap-4');
  gauche.appendChild(creerBadge('Note à saisir', 'attente'));
  const textes = creerElement('div');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', nomEtudiant(stage) + ' — ' + stage.entreprise + ' · ' + stage.annee_universitaire));
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Soutenance réalisée · fin du stage le ' + formaterDate(stage.date_fin)));
  gauche.appendChild(textes);
  ligne.appendChild(gauche);

  ligne.appendChild(creerBoutonLigne('Saisir la note du jury', 'edit_note', function () {
    ouvrirNoteJury(stage.stage_id, nomEtudiant(stage), stage.entreprise);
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

// ===================== LES SOUTENANCES PASSÉES À CONFIRMER =====================
// Sans cette liste, l'encadrant ne sait pas qu'il doit d'abord marquer la soutenance réalisée :
// « Notes du jury à saisir » reste vide et le dossier est bloqué (test utilisateur du 27 décembre).

function estAConfirmer(soutenance) {
  return soutenance.statut === 'planifiee'
    && soutenance.stage_statut !== 'cloture'
    && soutenance.date <= dateDuJourADakar();
}

async function marquerRealisee(soutenance, bouton) {
  bouton.disabled = true;
  try {
    await appelerApi('PUT', '/soutenances/' + soutenance.id + '/realiser', {});
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    bouton.disabled = false;
    return;
  }
  await chargerSoutenances();
  afficherSucces(alerteListe, 'Soutenance marquée réalisée (' + nomEtudiant(soutenance) + '). Vous pouvez maintenant saisir la note du jury.');
}

function creerLigneAConfirmer(soutenance) {
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4');
  const textes = creerElement('div');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', nomEtudiant(soutenance) + ' — ' + soutenance.entreprise));
  const quand = 'Prévue le ' + formaterDate(soutenance.date) + ' à ' + soutenance.heure_debut + ' · ' + soutenance.salle;
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary tabular-nums', quand));
  ligne.appendChild(textes);
  const bouton = creerBoutonLigne('Marquer réalisée', 'task_alt', function () {
    marquerRealisee(soutenance, bouton);
  });
  ligne.appendChild(bouton);
  return ligne;
}

function afficherSoutenancesAConfirmer(soutenances) {
  const liste = document.getElementById('liste-soutenances-a-confirmer');
  const aConfirmer = soutenances.filter(estAConfirmer);
  document.getElementById('bloc-soutenances-a-confirmer').classList.toggle('hidden', aConfirmer.length === 0);
  viderElement(liste);
  for (const soutenance of aConfirmer) {
    liste.appendChild(creerLigneAConfirmer(soutenance));
  }
}

// ===================== LES SOUTENANCES =====================

// Toute la ligne s'ouvre d'un clic (ou de la touche Entrée), comme les jalons
function creerLigneSoutenance(soutenance) {
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 cursor-pointer hover:bg-background transition-colors duration-state-change');
  ligne.setAttribute('role', 'button');
  ligne.tabIndex = 0;
  const gauche = creerElement('div', 'flex items-center gap-4');
  gauche.appendChild(creerBadgeStatut(soutenance.statut));
  const textes = creerElement('div');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', nomEtudiant(soutenance) + ' — ' + soutenance.entreprise + ' · ' + soutenance.annee_universitaire));
  const quand = formaterDate(soutenance.date) + ' · ' + soutenance.heure_debut + ' – ' + soutenance.heure_fin + ' · ' + soutenance.salle;
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary tabular-nums', quand));
  gauche.appendChild(textes);
  ligne.appendChild(gauche);

  // Ce n'est pas un vrai bouton (toute la ligne est cliquable), mais il en a l'air : un profane sait où cliquer
  const mention = creerElement('span', 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-accent text-on-accent font-label text-label-md');
  mention.appendChild(creerIcone('visibility', 'text-label-lg'));
  mention.appendChild(creerElement('span', '', 'Voir le détail'));
  ligne.appendChild(mention);

  ligne.addEventListener('click', function () {
    ouvrirDetailSoutenance(soutenance);
  });
  ligne.addEventListener('keydown', function (evenement) {
    if (evenement.key === 'Enter') {
      ouvrirDetailSoutenance(soutenance);
    }
  });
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
    afficherSoutenancesAConfirmer(soutenances);
    afficherSoutenances(soutenances);
  } catch (err) {
    afficherErreur(alerteListe, err.message);
  }
}

// ===================== LA FENÊTRE : LE DÉTAIL D'UNE SOUTENANCE =====================

function creerBlocDate(soutenance) {
  const bloc = creerElement('div', 'flex flex-col gap-1');
  const ligneStatut = creerElement('div', 'flex items-center gap-2');
  ligneStatut.appendChild(creerElement('p', 'font-label text-label-md text-text-primary', 'Date et lieu'));
  ligneStatut.appendChild(creerBadgeStatut(soutenance.statut));
  bloc.appendChild(ligneStatut);
  const quand = formaterDate(soutenance.date) + ' · ' + soutenance.heure_debut + ' – ' + soutenance.heure_fin + ' · ' + soutenance.salle;
  bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary tabular-nums', quand));
  return bloc;
}

// Les boutons du bas, selon le statut (le serveur refuse les autres cas de toute façon) :
// - planifiée, date passée ou du jour : « Marquer réalisée » ;
// - réalisée : « Remettre planifiée » (en cas d'erreur) et « Saisir la note du jury » (ou « Modifier le résultat »).
function preparerBoutons(soutenance, noteJury) {
  // Un stage clôturé est figé : le serveur refuserait tout changement (l'admin doit d'abord annuler la clôture).
  // On cache donc les trois boutons, et la fenêtre l'explique (voir creerMessageStageCloture).
  const stageModifiable = soutenance.stage_statut !== 'cloture';
  const datePassee = soutenance.date <= dateDuJourADakar();
  const realisee = soutenance.statut === 'realisee';
  boutonMarquerRealisee.classList.toggle('hidden', !(stageModifiable && soutenance.statut === 'planifiee' && datePassee));
  boutonRemettrePlanifiee.classList.toggle('hidden', !(stageModifiable && realisee));
  boutonDetailSaisir.classList.toggle('hidden', !(stageModifiable && realisee));

  const texte = document.getElementById('bouton-detail-saisir-note-texte');
  if (noteJury === null) {
    texte.textContent = 'Saisir la note du jury';
  } else {
    texte.textContent = 'Modifier le résultat';
  }
}

// Sous le résultat d'un stage clôturé : pourquoi on ne peut plus rien modifier
function creerMessageStageCloture() {
  const message = creerElement('p', 'flex items-center gap-2 font-body text-body-sm text-text-secondary');
  message.append(
    creerIcone('lock', 'text-headline-sm'),
    creerElement('span', '', 'Stage clôturé : pour modifier la soutenance ou le résultat, l\'administration doit d\'abord annuler la clôture.'),
  );
  return message;
}

async function ouvrirDetailSoutenance(soutenance) {
  cacherMessage(alerteListe);
  let evaluation;
  try {
    evaluation = await appelerApi('GET', '/evaluations/' + soutenance.stage_id);
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }
  soutenanceOuverte = soutenance;
  document.getElementById('titre-detail-soutenance').textContent = 'Soutenance — ' + nomEtudiant(soutenance);
  document.getElementById('sous-titre-detail-soutenance').textContent = soutenance.entreprise + ' · ' + soutenance.annee_universitaire;

  viderElement(contenuDetail);
  contenuDetail.appendChild(creerBlocDate(soutenance));
  contenuDetail.appendChild(creerJurySoutenance(soutenance));
  contenuDetail.appendChild(creerCarteResultatJury(evaluation.note_jury));
  if (soutenance.stage_statut === 'cloture') {
    contenuDetail.appendChild(creerMessageStageCloture());
  }
  preparerBoutons(soutenance, evaluation.note_jury);
  ouvrirFenetre('fenetre-detail-soutenance');
}

// Réaliser ou revenir en arrière : on redessine l'onglet, puis la fenêtre avec la soutenance renvoyée par le serveur
async function changerStatutSoutenance(bouton, action) {
  cacherMessage(alerteDetail);
  bouton.disabled = true;
  let soutenance;
  try {
    soutenance = await appelerApi('PUT', '/soutenances/' + soutenanceOuverte.id + '/' + action, {});
  } catch (err) {
    afficherErreur(alerteDetail, err.message);
    bouton.disabled = false;
    return;
  }
  bouton.disabled = false;
  await chargerSoutenances();
  await ouvrirDetailSoutenance(soutenance);
}

boutonMarquerRealisee.addEventListener('click', function () {
  changerStatutSoutenance(boutonMarquerRealisee, 'realiser');
});

boutonRemettrePlanifiee.addEventListener('click', function () {
  changerStatutSoutenance(boutonRemettrePlanifiee, 'annuler-realisation');
});

boutonDetailSaisir.addEventListener('click', function () {
  fermerFenetre('fenetre-detail-soutenance');
  ouvrirNoteJury(soutenanceOuverte.stage_id, nomEtudiant(soutenanceOuverte), soutenanceOuverte.entreprise);
});

// ===================== LA FENÊTRE : LA NOTE DU JURY =====================

function afficherMention() {
  if (champNote.value === '') {
    texteMention.textContent = '—';
    return;
  }
  texteMention.textContent = calculerMention(Number(champNote.value));
}

champNote.addEventListener('input', afficherMention);

// Remplit les champs avec le résultat déjà enregistré
function remplirChampsJury(noteJury) {
  champNote.value = '';
  champTitre.value = '';
  champAppreciation.value = '';
  if (noteJury !== null) {
    champNote.value = String(noteJury.note);
    if (noteJury.titre_decerne !== null) {
      champTitre.value = noteJury.titre_decerne;
    }
    if (noteJury.appreciation !== null) {
      champAppreciation.value = noteJury.appreciation;
    }
  }
  afficherMention();
}

// Ouvre la fenêtre ; si le résultat existe déjà, elle s'ouvre pré-remplie
async function ouvrirNoteJury(stageId, nom, entreprise) {
  cacherMessage(alerteListe);
  let evaluation;
  try {
    evaluation = await appelerApi('GET', '/evaluations/' + stageId);
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }

  stageNoteOuvertId = stageId;
  document.getElementById('titre-note-jury').textContent = 'Note du jury — ' + nom;
  document.getElementById('sous-titre-note-jury').textContent = entreprise + ' · Résultat de la délibération';
  ouvrirFenetre('fenetre-note-jury');
  remplirChampsJury(evaluation.note_jury);
}

// La note part comme un NOMBRE (le serveur refuse le texte « 15 »)
async function enregistrerNote(evenement) {
  evenement.preventDefault();
  cacherMessage(alerteNote);

  if (champNote.value === '') {
    afficherErreur(alerteNote, 'La note est obligatoire.');
    return;
  }
  const corps = {
    note: Number(champNote.value),
    titre_decerne: champTitre.value.trim(),
    appreciation: champAppreciation.value.trim(),
  };

  boutonEnregistrer.disabled = true;
  try {
    await appelerApi('PUT', '/evaluations/' + stageNoteOuvertId + '/note-jury', corps);
  } catch (err) {
    afficherErreur(alerteNote, err.message);
    boutonEnregistrer.disabled = false;
    return;
  }
  boutonEnregistrer.disabled = false;

  fermerFenetre('fenetre-note-jury');
  await chargerSoutenances();
  // Après le rechargement, qui efface l'ancien message
  afficherSucces(alerteListe, 'Note du jury enregistrée. L\'étudiant et le maître de stage la voient. Vous pouvez la modifier jusqu\'à la clôture du stage.');
}

formulaireNote.addEventListener('submit', enregistrerNote);
