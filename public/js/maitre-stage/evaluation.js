// public/js/maitre-stage/evaluation.js
// L'onglet « evaluation » : l'attestation (voir attestation.js), la liste des évaluations,
// et la fenêtre d'évaluation : un niveau par critère, les missions réalisées, une note sur 20 et une appréciation.
// Les critères du département viennent du SERVEUR (un département peut en avoir 6, un autre aucun), pas du HTML.
// Le maître de stage peut ajouter ses propres critères, pour cette fiche seulement (décision du 12 décembre).
// Routes : GET /evaluations (toutes les notes, pour la liste), GET /evaluations/:stageId (la fiche, à son ouverture),
// PUT /evaluations/:stageId/note-stage.

import { appelerApi } from '../commun/api.js';
import { creerElement, creerBouton, creerIcone, viderElement, garderLesElementsDuStage, formaterDate, afficherErreur, cacherMessage, ouvrirFenetre, fermerFenetre } from '../commun/outils.js';
import { creerBadge } from './badges.js';
import { chargerDossiers, garderStagesEnCours, dateDuJourADakar, nomEtudiantDuStage, decrireFiliere } from './donnees.js';
import { afficherAttestations } from './attestation.js';

const NIVEAUX = ['insuffisant', 'passable', 'assez_bien', 'bien', 'tres_bien'];
const LIBELLES_NIVEAUX = {
  insuffisant: 'Insuffisant',
  passable: 'Passable',
  assez_bien: 'Assez bien',
  bien: 'Bien',
  tres_bien: 'Très bien',
};
// Même limite que le serveur
const NOMBRE_MAXIMAL_CRITERES_AJOUTES = 10;

const alerteOnglet = document.getElementById('alerte-evaluation');
const listeEvaluations = document.getElementById('liste-evaluations');
const messageEvaluations = document.getElementById('message-evaluations');

const formulaire = document.getElementById('formulaire-evaluation');
const alerteFenetre = document.getElementById('alerte-evaluation-fenetre');
const zoneCriteres = document.getElementById('zone-criteres');
const corpsCriteres = document.getElementById('corps-criteres');
const boutonAjouterCritere = document.getElementById('bouton-ajouter-critere');
const champMissions = document.getElementById('champ-missions-realisees');
const champNote = document.getElementById('champ-note-stage');
const champAppreciation = document.getElementById('champ-appreciation-stage');
const boutonEnregistrer = document.getElementById('bouton-enregistrer-evaluation');

// Ce que la fenêtre ouverte a besoin de se rappeler
let stageOuvertId = null;
let apresEnregistrement = null;
// Chaque ligne reçoit un numéro, pour que ses 5 boutons radio aient un « name » à elle
let numeroDeLigne = 0;

// ===================== LA FENÊTRE : LES LIGNES DE CRITÈRES =====================

// Les 5 cases d'une ligne (un seul « name » par ligne : on ne peut cocher qu'un niveau)
function ajouterCasesNiveaux(ligne, nomDuCritere, niveauActuel) {
  numeroDeLigne = numeroDeLigne + 1;
  for (const niveau of NIVEAUX) {
    const cellule = creerElement('td', 'px-2 py-3 text-center');
    const radio = creerElement('input', 'text-primary');
    radio.type = 'radio';
    radio.name = 'critere-' + numeroDeLigne;
    radio.value = niveau;
    radio.setAttribute('aria-label', nomDuCritere + ' : ' + LIBELLES_NIVEAUX[niveau]);
    if (niveau === niveauActuel) {
      radio.checked = true;
    }
    cellule.appendChild(radio);
    ligne.appendChild(cellule);
  }
}

// Un critère du département : son nom ne se modifie pas
function creerLigneCritere(libelle, niveauActuel) {
  const ligne = creerElement('tr');
  ligne.dataset.libelle = libelle;
  ligne.appendChild(creerElement('td', 'px-4 py-3 font-medium', libelle));
  ajouterCasesNiveaux(ligne, libelle, niveauActuel);
  ligne.appendChild(creerElement('td'));
  return ligne;
}

// Un critère ajouté par le maître de stage : il écrit son nom, et peut retirer la ligne
function creerLigneCritereAjoute(libelle, niveauActuel) {
  const ligne = creerElement('tr', 'bg-background');
  ligne.dataset.ajoute = 'oui';

  const celluleNom = creerElement('td', 'px-4 py-2');
  const champ = creerElement('input', 'w-full min-w-40 px-2.5 py-1.5 rounded border border-border-strong font-body text-body-sm');
  champ.type = 'text';
  champ.maxLength = 100;
  champ.placeholder = 'Nom du critère';
  champ.setAttribute('aria-label', 'Nom du critère ajouté');
  champ.value = libelle;
  celluleNom.appendChild(champ);
  ligne.appendChild(celluleNom);

  ajouterCasesNiveaux(ligne, 'Critère ajouté', niveauActuel);

  const celluleRetirer = creerElement('td', 'px-2 py-2 text-center');
  const boutonRetirer = creerElement('button', 'w-8 h-8 rounded-full inline-flex items-center justify-center text-status-refused-text hover:bg-status-refused-bg');
  boutonRetirer.type = 'button';
  boutonRetirer.setAttribute('aria-label', 'Retirer ce critère');
  boutonRetirer.appendChild(creerIcone('delete', 'text-headline-sm'));
  boutonRetirer.addEventListener('click', function () {
    ligne.remove();
    mettreAJourZoneCriteres();
  });
  celluleRetirer.appendChild(boutonRetirer);
  ligne.appendChild(celluleRetirer);
  return ligne;
}

// Le tableau est caché s'il n'a aucune ligne ; le bouton « Ajouter » est grisé à 10 critères ajoutés
function mettreAJourZoneCriteres() {
  const nombreDeLignes = corpsCriteres.querySelectorAll('tr').length;
  const nombreAjoutes = corpsCriteres.querySelectorAll('tr[data-ajoute="oui"]').length;
  zoneCriteres.classList.toggle('hidden', nombreDeLignes === 0);
  boutonAjouterCritere.disabled = nombreAjoutes >= NOMBRE_MAXIMAL_CRITERES_AJOUTES;
}

boutonAjouterCritere.addEventListener('click', function () {
  const ligne = creerLigneCritereAjoute('', null);
  corpsCriteres.appendChild(ligne);
  mettreAJourZoneCriteres();
  ligne.querySelector('input[type="text"]').focus();
});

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

// D'abord les critères du département, puis ceux que le maître de stage avait ajoutés
function remplirCriteres(criteres, noteStage) {
  viderElement(corpsCriteres);
  for (const critere of criteres) {
    corpsCriteres.appendChild(creerLigneCritere(critere.libelle, trouverNiveau(noteStage, critere.libelle)));
  }
  if (noteStage !== null) {
    for (const element of noteStage.niveaux) {
      if (element.ajoute) {
        corpsCriteres.appendChild(creerLigneCritereAjoute(element.critere, element.niveau));
      }
    }
  }
  mettreAJourZoneCriteres();
}

// ===================== LA FENÊTRE : OUVRIR ET ENREGISTRER =====================

// Remplit les champs avec la note déjà enregistrée (elle se modifie jusqu'à la clôture)
function remplirChamps(noteStage) {
  champNote.value = '';
  champAppreciation.value = '';
  champMissions.value = '';
  if (noteStage === null) {
    return;
  }
  champNote.value = String(noteStage.note);
  if (noteStage.appreciation !== null) {
    champAppreciation.value = noteStage.appreciation;
  }
  if (noteStage.missions_realisees !== null) {
    champMissions.value = noteStage.missions_realisees;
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
  apresEnregistrement = apresSucces;

  document.getElementById('titre-evaluation').textContent = 'Évaluation du stagiaire — ' + nomEtudiant;
  document.getElementById('sous-titre-evaluation').textContent = 'Polytech Diamniadio · ' + filiere;
  ouvrirFenetre('fenetre-evaluation-stage');
  remplirCriteres(evaluation.criteres, evaluation.note_stage);
  remplirChamps(evaluation.note_stage);
}

// Le nom du critère d'une ligne : fixé pour ceux du département, écrit pour ceux ajoutés
function lireNomDuCritere(ligne) {
  if (ligne.dataset.ajoute === 'oui') {
    return ligne.querySelector('input[type="text"]').value.trim();
  }
  return ligne.dataset.libelle;
}

// Lit un niveau par ligne. Renvoie { erreur } si une ligne est incomplète, sinon { niveaux }.
function lireNiveaux() {
  const niveaux = [];
  for (const ligne of corpsCriteres.querySelectorAll('tr')) {
    const nom = lireNomDuCritere(ligne);
    if (nom === '') {
      return { erreur: 'Donnez un nom à chaque critère ajouté, ou retirez la ligne.' };
    }
    const choisi = ligne.querySelector('input[type="radio"]:checked');
    if (choisi === null) {
      return { erreur: 'Choisissez un niveau pour « ' + nom + ' ».' };
    }
    niveaux.push({ critere: nom, niveau: choisi.value });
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
    missions_realisees: champMissions.value.trim(),
    niveaux: lecture.niveaux,
  };
  // La note est visible dès l'enregistrement (décidé le 7 décembre) : le maître de stage doit le savoir avant
  if (!window.confirm('L\'étudiant verra cette note tout de suite, même si son stage n\'est pas terminé. Enregistrer ?')) {
    return;
  }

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

// La ligne d'un stagiaire : sa note de stage et, après la délibération, le résultat du jury (dont il est membre)
function creerLigneEvaluation(dossier, evaluation) {
  const noteStage = evaluation.note_stage;
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-background transition-colors duration-state-change');
  const nom = nomEtudiantDuStage(dossier.stage);
  const gauche = creerElement('div', 'flex items-center gap-4');
  const textes = creerElement('div', 'flex flex-col gap-0.5');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', nom + ' — ' + dossier.stage.entreprise_raison_sociale));

  let libelleBouton = 'Évaluer';
  let iconeBouton = 'grade';
  // Pendant le stage, rien ne presse : on peut noter, mais la note n'est attendue qu'à la fin
  const stageFini = dossier.convention !== null && dossier.convention.date_fin <= dateDuJourADakar();
  if (noteStage === null && stageFini) {
    gauche.appendChild(creerBadge('À saisir', 'attente'));
  } else if (noteStage === null) {
    gauche.appendChild(creerBadge('En fin de stage', 'brouillon'));
    textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Fin du stage le ' + formaterDate(dossier.convention.date_fin)));
  } else {
    gauche.appendChild(creerBadge('Saisie', 'valide'));
    libelleBouton = 'Modifier';
    iconeBouton = 'edit';
    const note = String(noteStage.note).replace('.', ',');
    textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Note : ' + note + '/20 · enregistrée le ' + formaterDate(noteStage.saisie_le)));
  }
  if (evaluation.note_jury !== null) {
    const noteJury = String(evaluation.note_jury.note).replace('.', ',');
    textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Note du jury : ' + noteJury + '/20 · mention ' + evaluation.note_jury.mention));
  }
  gauche.appendChild(textes);
  ligne.appendChild(gauche);

  const bouton = creerBouton(libelleBouton, iconeBouton, 'px-4 py-2 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark');
  bouton.addEventListener('click', function () {
    ouvrirEvaluation(dossier.stage.id, nom, decrireFiliere(dossier.stage), chargerEvaluation);
  });
  ligne.appendChild(bouton);
  return ligne;
}

// Les deux notes d'un stage, trouvées dans la liste de toutes les notes : { note_stage, note_jury },
// chacune à null si elle n'est pas encore saisie (la même forme que GET /evaluations/:stageId)
function notesDuStage(toutesLesNotes, stageId) {
  const notes = { note_stage: null, note_jury: null };
  for (const note of garderLesElementsDuStage(toutesLesNotes, stageId)) {
    if (note.type === 'stage') {
      notes.note_stage = note;
    } else {
      notes.note_jury = note;
    }
  }
  return notes;
}

// Les notes de chaque stage en cours, en un seul appel (GET /evaluations), dans l'ordre des dossiers
async function chargerNotes(dossiers) {
  const toutesLesNotes = await appelerApi('GET', '/evaluations');
  return dossiers.map(function (dossier) {
    return notesDuStage(toutesLesNotes, dossier.stage.id);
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