// public/js/maitre-stage/evaluation.js
// L'onglet « evaluation » : l'attestation (voir attestation.js), la liste des évaluations,
// et la fenêtre d'évaluation : un niveau par critère, une note sur 20 et une appréciation.
// Les critères viennent du SERVEUR (un département peut en avoir 4, un autre aucun), pas du HTML.
// Routes : GET /evaluations/:stageId, PUT /evaluations/:stageId/note-stage.

import { appelerApi } from '../commun/api.js';
import { creerElement, creerBouton, viderElement, formaterDate, afficherErreur, cacherMessage, ouvrirFenetre, fermerFenetre } from '../commun/outils.js';
import { creerBadge } from './badges.js';
import { chargerDossiers, garderStagesEnCours, nomEtudiantDuStage, decrireFiliere } from './donnees.js';
import { afficherAttestations } from './attestation.js';

const NIVEAUX = ['insuffisant', 'passable', 'assez_bien', 'bien', 'tres_bien'];
const LIBELLES_NIVEAUX = {
  insuffisant: 'Insuffisant',
  passable: 'Passable',
  assez_bien: 'Assez bien',
  bien: 'Bien',
  tres_bien: 'Très bien',
};

const alerteOnglet = document.getElementById('alerte-evaluation');
const listeEvaluations = document.getElementById('liste-evaluations');
const messageEvaluations = document.getElementById('message-evaluations');

const formulaire = document.getElementById('formulaire-evaluation');
const alerteFenetre = document.getElementById('alerte-evaluation-fenetre');
const zoneCriteres = document.getElementById('zone-criteres');
const corpsCriteres = document.getElementById('corps-criteres');
const champNote = document.getElementById('champ-note-stage');
const champAppreciation = document.getElementById('champ-appreciation-stage');
const boutonEnregistrer = document.getElementById('bouton-enregistrer-evaluation');

// Ce que la fenêtre ouverte a besoin de se rappeler
let stageOuvertId = null;
let criteresOuverts = [];
let apresEnregistrement = null;

// ===================== LA FENÊTRE =====================

// Une ligne du tableau : le critère et ses 5 boutons radio (un seul « name » par critère)
function creerLigneCritere(critere, indice, niveauActuel) {
  const ligne = creerElement('tr');
  ligne.appendChild(creerElement('td', 'px-4 py-3 font-medium', critere.libelle));
  for (const niveau of NIVEAUX) {
    const cellule = creerElement('td', 'px-2 py-3 text-center');
    const radio = creerElement('input', 'text-primary');
    radio.type = 'radio';
    radio.name = 'critere-' + indice;
    radio.value = niveau;
    radio.setAttribute('aria-label', critere.libelle + ' : ' + LIBELLES_NIVEAUX[niveau]);
    if (niveau === niveauActuel) {
      radio.checked = true;
    }
    cellule.appendChild(radio);
    ligne.appendChild(cellule);
  }
  return ligne;
}

// Le niveau déjà enregistré pour un critère (les libellés sont recopiés dans la note), ou null
function trouverNiveau(noteStage, libelle) {
  if (noteStage === null) {
    return null;
  }
  for (const element of noteStage.niveaux) {
    if (element.critere === libelle) {
      return element.niveau;
    }
  }
  return null;
}

// Pas de critère (département Gestion, par exemple) : le tableau est caché, la note et l'appréciation suffisent
function remplirCriteres(criteres, noteStage) {
  viderElement(corpsCriteres);
  if (criteres.length === 0) {
    zoneCriteres.classList.add('hidden');
    return;
  }
  zoneCriteres.classList.remove('hidden');
  for (let i = 0; i < criteres.length; i = i + 1) {
    corpsCriteres.appendChild(creerLigneCritere(criteres[i], i, trouverNiveau(noteStage, criteres[i].libelle)));
  }
}

// apresSucces : la fonction qui redessine l'onglet d'où la fenêtre a été ouverte
export async function ouvrirEvaluation(stageId, nomEtudiant, filiere, apresSucces) {
  cacherMessage(alerteOnglet);
  let evaluation;
  try {
    evaluation = await appelerApi('GET', '/evaluations/' + stageId);
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
    return;
  }
  stageOuvertId = stageId;
  criteresOuverts = evaluation.criteres;
  apresEnregistrement = apresSucces;

  document.getElementById('titre-evaluation').textContent = 'Évaluation du stagiaire — ' + nomEtudiant;
  document.getElementById('sous-titre-evaluation').textContent = 'Polytech Diamniadio · ' + filiere;
  remplirCriteres(evaluation.criteres, evaluation.note_stage);

  // Fenêtre pré-remplie si une note existe déjà (elle se modifie jusqu'à la clôture)
  ouvrirFenetre('fenetre-evaluation-stage');
  champNote.value = '';
  champAppreciation.value = '';
  if (evaluation.note_stage !== null) {
    champNote.value = String(evaluation.note_stage.note);
    if (evaluation.note_stage.appreciation !== null) {
      champAppreciation.value = evaluation.note_stage.appreciation;
    }
  }
}

// Lit un niveau par critère. Renvoie { erreur } si un critère n'a pas de niveau, sinon { niveaux }.
function lireNiveaux() {
  const niveaux = [];
  for (let i = 0; i < criteresOuverts.length; i = i + 1) {
    const choisi = formulaire.querySelector('input[name="critere-' + i + '"]:checked');
    if (choisi === null) {
      return { erreur: 'Choisissez un niveau pour « ' + criteresOuverts[i].libelle + ' ».' };
    }
    niveaux.push({ critere: criteresOuverts[i].libelle, niveau: choisi.value });
  }
  return { niveaux: niveaux };
}

// La note part comme un NOMBRE (le serveur refuse le texte « 15 »)
formulaire.addEventListener('submit', async function (evenement) {
  evenement.preventDefault();
  cacherMessage(alerteFenetre);

  const lecture = lireNiveaux();
  if (lecture.erreur) {
    afficherErreur(alerteFenetre, lecture.erreur);
    return;
  }
  if (champNote.value === '') {
    afficherErreur(alerteFenetre, 'La note est obligatoire.');
    return;
  }
  const corps = {
    note: Number(champNote.value),
    appreciation: champAppreciation.value.trim(),
    niveaux: lecture.niveaux,
  };

  boutonEnregistrer.disabled = true;
  try {
    await appelerApi('PUT', '/evaluations/' + stageOuvertId + '/note-stage', corps);
  } catch (err) {
    afficherErreur(alerteFenetre, err.message);
    boutonEnregistrer.disabled = false;
    return;
  }
  boutonEnregistrer.disabled = false;
  fermerFenetre('fenetre-evaluation-stage');
  await apresEnregistrement();
});

// ===================== LA LISTE DES ÉVALUATIONS =====================

function creerLigneEvaluation(dossier, noteStage) {
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-background transition-colors duration-state-change');
  const nom = nomEtudiantDuStage(dossier.stage);
  const gauche = creerElement('div', 'flex items-center gap-4');
  const textes = creerElement('div', 'flex flex-col gap-0.5');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', nom + ' — ' + dossier.stage.entreprise_raison_sociale));

  let libelleBouton = 'Évaluer';
  let iconeBouton = 'grade';
  if (noteStage === null) {
    gauche.appendChild(creerBadge('À saisir', 'attente'));
  } else {
    gauche.appendChild(creerBadge('Saisie', 'valide'));
    libelleBouton = 'Modifier';
    iconeBouton = 'edit';
    const note = String(noteStage.note).replace('.', ',');
    textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Note : ' + note + '/20 · enregistrée le ' + formaterDate(noteStage.saisie_le)));
  }
  gauche.appendChild(textes);
  ligne.appendChild(gauche);

  const bouton = creerBouton(libelleBouton, iconeBouton, 'px-4 py-2 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark');
  bouton.addEventListener('click', function () {
    ouvrirEvaluation(dossier.stage.id, nom, decrireFiliere(dossier.detail), chargerEvaluation);
  });
  ligne.appendChild(bouton);
  return ligne;
}

// La note de stage de chaque stage en cours (un appel par stage)
async function chargerNotes(dossiers) {
  const evaluations = await Promise.all(dossiers.map(function (dossier) {
    return appelerApi('GET', '/evaluations/' + dossier.stage.id);
  }));
  return evaluations.map(function (evaluation) {
    return evaluation.note_stage;
  });
}

// Appelée à chaque affichage de l'onglet (et après un dépôt ou une évaluation)
export async function chargerEvaluation() {
  cacherMessage(alerteOnglet);
  let dossiers;
  let notes;
  try {
    dossiers = await chargerDossiers();
    notes = await chargerNotes(garderStagesEnCours(dossiers));
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
    return;
  }

  afficherAttestations(dossiers, chargerEvaluation);

  const enCours = garderStagesEnCours(dossiers);
  viderElement(listeEvaluations);
  if (enCours.length === 0) {
    messageEvaluations.classList.remove('hidden');
    return;
  }
  messageEvaluations.classList.add('hidden');
  for (let i = 0; i < enCours.length; i = i + 1) {
    listeEvaluations.appendChild(creerLigneEvaluation(enCours[i], notes[i]));
  }
}