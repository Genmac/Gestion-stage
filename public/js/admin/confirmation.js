// public/js/admin/confirmation.js
// Une seule fenêtre de confirmation pour toute la page admin (annuler un stage, clôturer, retirer un fichier,
// supprimer un critère…). Chaque onglet l'ouvre avec demanderConfirmation, en donnant le texte et l'action à faire.

import { ouvrirFenetre, fermerFenetre, afficherErreur } from '../commun/outils.js';

const titre = document.getElementById('titre-confirmation');
const texte = document.getElementById('texte-confirmation');
const blocMotif = document.getElementById('bloc-motif-confirmation');
const etiquetteMotif = document.getElementById('etiquette-motif-confirmation');
const champMotif = document.getElementById('champ-motif-confirmation');
const blocDate = document.getElementById('bloc-date-confirmation');
const champDate = document.getElementById('champ-date-confirmation');
const alerte = document.getElementById('alerte-confirmation');
const bouton = document.getElementById('bouton-confirmation');
const texteBouton = document.getElementById('bouton-confirmation-texte');

// Ce qu'il faut faire quand l'admin confirme, et si le motif est obligatoire
let actionEnAttente = null;
let motifObligatoire = false;
let dateDemandee = false;

// options : { titre, texte, bouton, motif } ; motif vaut 'aucun', 'facultatif' ou 'obligatoire'.
// dateMinimale (facultatif) : 'AAAA-MM-JJ' pour demander aussi une nouvelle date limite ; absent : pas de date.
// action : une fonction async qui reçoit le motif ('' s'il n'y en a pas) et la date. Si elle lève une erreur,
// son message s'affiche dans la fenêtre, qui reste ouverte.
export function demanderConfirmation(options, action) {
  titre.textContent = options.titre;
  texte.textContent = options.texte;
  texteBouton.textContent = options.bouton;
  motifObligatoire = options.motif === 'obligatoire';
  blocMotif.classList.toggle('hidden', options.motif === 'aucun');
  etiquetteMotif.textContent = motifObligatoire ? 'Motif (obligatoire)' : 'Motif (facultatif)';
  dateDemandee = Boolean(options.dateMinimale);
  blocDate.classList.toggle('hidden', !dateDemandee);
  champDate.min = options.dateMinimale || '';
  actionEnAttente = action;
  ouvrirFenetre('fenetre-confirmation');
}

document.getElementById('formulaire-confirmation').addEventListener('submit', async function (evenement) {
  evenement.preventDefault();
  const motif = champMotif.value.trim();
  if (motifObligatoire && motif === '') {
    afficherErreur(alerte, 'Le motif est obligatoire.');
    return;
  }
  if (dateDemandee && champDate.value === '') {
    afficherErreur(alerte, 'La nouvelle date limite est obligatoire.');
    return;
  }
  bouton.disabled = true;
  try {
    await actionEnAttente(motif, champDate.value);
    fermerFenetre('fenetre-confirmation');
  } catch (err) {
    afficherErreur(alerte, err.message);
  } finally {
    bouton.disabled = false;
  }
});
