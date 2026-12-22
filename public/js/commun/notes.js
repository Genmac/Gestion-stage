// public/js/commun/notes.js
// Les deux notes d'un stage, affichées en CARTES, de la même façon dans les pages étudiant, encadrant,
// maître de stage et admin (décidé le 21 décembre : l'ancien affichage, en lignes de texte, se lisait mal).
// - creerCarteNoteStage(noteStage) : la fiche du maître de stage (note, un niveau par critère avec une barre
//   de 5 cases, appréciation, missions réalisées) ;
// - creerCarteResultatJury(noteJury) : la note du jury, sa mention (calculée par le serveur), le titre décerné
//   et l'appréciation.
// Une note pas encore saisie (null) donne une carte « Pas encore saisie ».
// Ces fonctions ne font aucun appel au serveur : elles reçoivent ce que la page a déjà chargé.

import { creerElement, creerIcone, formaterDate } from './outils.js';

// Les niveaux d'un critère, du plus faible au plus fort (mêmes valeurs que le serveur)
const NIVEAUX = ['insuffisant', 'passable', 'assez_bien', 'bien', 'tres_bien'];
const LIBELLES_NIVEAUX = {
  insuffisant: 'Insuffisant',
  passable: 'Passable',
  assez_bien: 'Assez bien',
  bien: 'Bien',
  tres_bien: 'Très bien',
};

// 14.5 → « 14,5 »
function formaterNote(note) {
  return String(note).replace('.', ',');
}

// La couleur de la pastille dit tout de suite si la note est bonne :
// verte à partir de 14, bleue de 10 à 14, rouge en dessous de 10.
// (Les classes sont écrites en entier : Tailwind ne trouve pas une classe fabriquée par morceaux.)
function choisirCouleurPastille(note) {
  if (note >= 14) {
    return 'bg-status-validated-bg text-status-validated-text';
  }
  if (note >= 10) {
    return 'bg-status-in-progress-bg text-status-in-progress-text';
  }
  return 'bg-status-refused-bg text-status-refused-text';
}

// ---------- Les morceaux d'une carte ----------

function creerCarte() {
  return creerElement('div', 'rounded-lg border border-border-subtle bg-surface p-4 flex flex-col gap-4');
}

// Le titre de la carte, avec son icône, et qui l'a remplie (« maître de stage », « jury »)
function creerEnteteCarte(titre, icone, auteur) {
  const entete = creerElement('div', 'flex items-center gap-2');
  entete.appendChild(creerIcone(icone, 'text-headline-sm text-primary-dark'));
  entete.appendChild(creerElement('h4', 'font-headline text-headline-sm text-text-primary', titre));
  entete.appendChild(creerElement('span', 'font-body text-body-sm text-text-secondary', '· ' + auteur));
  return entete;
}

// La note en grand, dans une pastille colorée : « 15,5 / 20 »
function creerPastilleNote(note) {
  const pastille = creerElement('div', 'inline-flex items-baseline gap-1 px-4 py-2 rounded-lg ' + choisirCouleurPastille(note));
  pastille.appendChild(creerElement('span', 'font-display text-display-lg-mobile tabular-nums', formaterNote(note)));
  pastille.appendChild(creerElement('span', 'font-label text-label-lg', '/ 20'));
  return pastille;
}

// Un critère : son nom et son niveau en toutes lettres, puis une barre de 5 cases
// (autant de cases remplies que le rang du niveau : « Bien » = 4 cases sur 5).
function creerLigneCritere(element) {
  const ligne = creerElement('div', 'flex flex-col gap-1');
  const textes = creerElement('div', 'flex items-baseline justify-between gap-3');
  const nom = creerElement('span', 'font-body text-body-sm text-text-primary', element.critere);
  if (element.ajoute) {
    nom.appendChild(creerElement('span', 'ml-1 px-1.5 rounded-full bg-surface-muted font-label text-label-sm text-text-secondary', 'ajouté'));
  }
  textes.appendChild(nom);
  textes.appendChild(creerElement('span', 'shrink-0 font-label text-label-md text-text-primary', LIBELLES_NIVEAUX[element.niveau] || element.niveau));
  ligne.appendChild(textes);

  const barre = creerElement('div', 'flex gap-1');
  barre.setAttribute('aria-hidden', 'true');   // le niveau est déjà écrit en toutes lettres
  const rang = NIVEAUX.indexOf(element.niveau) + 1;
  for (let numero = 1; numero <= NIVEAUX.length; numero++) {
    let couleur = 'bg-border-subtle';
    if (numero <= rang) {
      couleur = 'bg-primary';
    }
    barre.appendChild(creerElement('span', 'h-1.5 flex-1 rounded-full ' + couleur));
  }
  ligne.appendChild(barre);
  return ligne;
}

// L'appréciation, en citation : un trait de couleur à gauche, le texte en italique
function creerCitation(texte) {
  return creerElement('blockquote', 'border-l-4 border-primary pl-3 font-body text-body-md text-text-primary italic whitespace-pre-line', '« ' + texte + ' »');
}

// Un titre court et un texte long dans un encadré gris (missions réalisées).
// whitespace-pre-line : les retours à la ligne écrits par le maître de stage sont gardés.
function creerEncadre(titre, texte) {
  const bloc = creerElement('div', 'flex flex-col gap-1');
  bloc.appendChild(creerElement('p', 'font-label text-label-md text-text-primary', titre));
  bloc.appendChild(creerElement('p', 'p-3 rounded bg-surface-muted font-body text-body-sm text-text-secondary whitespace-pre-line', texte));
  return bloc;
}

// « Saisie par … le … », en petit, séparé du reste par un trait
function creerPiedCarte(texte, nom, date) {
  const pied = creerElement('p', 'pt-3 border-t border-border-subtle flex items-center gap-1.5 font-body text-body-sm text-text-secondary');
  pied.appendChild(creerIcone('edit_note', 'text-label-lg'));
  pied.appendChild(creerElement('span', '', texte + ' par ' + nom + ' le ' + formaterDate(date)));
  return pied;
}

// La carte d'une note pas encore saisie
function creerCarteVide(titre, icone, auteur, texte) {
  const carte = creerCarte();
  carte.appendChild(creerEnteteCarte(titre, icone, auteur));
  const ligne = creerElement('p', 'flex items-center gap-1.5 font-body text-body-sm text-text-secondary');
  ligne.appendChild(creerIcone('hourglass_empty', 'text-label-lg'));
  ligne.appendChild(creerElement('span', '', texte));
  carte.appendChild(ligne);
  return carte;
}

// ---------- Les deux cartes ----------

// noteStage : la note de stage de GET /evaluations/:stageId, ou null tant que le maître de stage ne l'a pas saisie
export function creerCarteNoteStage(noteStage) {
  if (noteStage === null) {
    return creerCarteVide('Note de stage', 'grading', 'maître de stage', 'Pas encore saisie');
  }
  const carte = creerCarte();
  carte.appendChild(creerEnteteCarte('Note de stage', 'grading', 'maître de stage'));
  // La pastille dans son propre bloc : sans lui, la carte (en colonne) l'étirerait sur toute la largeur
  const blocNote = creerElement('div', '');
  blocNote.appendChild(creerPastilleNote(Number(noteStage.note)));
  carte.appendChild(blocNote);

  if (noteStage.niveaux.length > 0) {
    const criteres = creerElement('div', 'flex flex-col gap-3');
    for (const element of noteStage.niveaux) {
      criteres.appendChild(creerLigneCritere(element));
    }
    carte.appendChild(criteres);
  }
  if (noteStage.appreciation) {
    carte.appendChild(creerCitation(noteStage.appreciation));
  }
  if (noteStage.missions_realisees) {
    carte.appendChild(creerEncadre('Missions réalisées', noteStage.missions_realisees));
  }
  carte.appendChild(creerPiedCarte('Saisie', noteStage.saisie_par_nom, noteStage.saisie_le));
  return carte;
}

// noteJury : la note du jury, ou null tant que l'encadrant ne l'a pas saisie (après la soutenance)
export function creerCarteResultatJury(noteJury) {
  if (noteJury === null) {
    return creerCarteVide('Résultat du jury', 'workspace_premium', 'jury', 'Pas encore saisi');
  }
  const carte = creerCarte();
  carte.appendChild(creerEnteteCarte('Résultat du jury', 'workspace_premium', 'jury'));

  const ligneNote = creerElement('div', 'flex flex-wrap items-center gap-3');
  ligneNote.appendChild(creerPastilleNote(Number(noteJury.note)));
  ligneNote.appendChild(creerElement('span', 'px-3 py-1 rounded-full bg-status-validated-bg text-status-validated-text font-label text-label-md', 'Mention ' + noteJury.mention));
  carte.appendChild(ligneNote);

  if (noteJury.titre_decerne) {
    const titre = creerElement('p', 'flex items-center gap-1.5 font-body text-body-md text-text-primary');
    titre.appendChild(creerIcone('school', 'text-headline-sm text-primary-dark'));
    titre.appendChild(creerElement('span', 'font-label text-label-lg', noteJury.titre_decerne));
    carte.appendChild(titre);
  }
  if (noteJury.appreciation) {
    carte.appendChild(creerCitation(noteJury.appreciation));
  }
  carte.appendChild(creerPiedCarte('Saisi', noteJury.saisie_par_nom, noteJury.saisie_le));
  return carte;
}
