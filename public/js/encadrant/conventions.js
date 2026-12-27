// public/js/encadrant/conventions.js
// L'onglet « conventions » : les conventions confirmées par le maître de stage, que l'encadrant valide
// ou renvoie en correction (avec un motif obligatoire). « Refuser » n'existe pas ici : seul l'admin refuse.
// Routes : GET /conventions/a-traiter, GET /conventions/:id, POST /conventions/:id/valider, POST /conventions/:id/corriger.

import { appelerApi } from '../commun/api.js';
import { creerElement, creerBouton, viderElement, formaterDate, afficherErreur, afficherSucces, cacherMessage, ouvrirFenetre, fermerFenetre, raccourcirListe } from '../commun/outils.js';
import { creerBadge } from './badges.js';

const listeConventions = document.getElementById('liste-conventions');
const messageVide = document.getElementById('message-conventions');
const alerteListe = document.getElementById('alerte-liste-conventions');
const alerteFenetre = document.getElementById('alerte-convention');
const champMotif = document.getElementById('champ-motif-convention');
const boutonValider = document.getElementById('bouton-valider-convention');
const boutonCorriger = document.getElementById('bouton-corriger-convention');

// La convention actuellement ouverte dans la fenêtre
let conventionOuverteId = null;

// ===================== PETITES FONCTIONS D'AFFICHAGE =====================

// Nombre de jours entiers depuis une date (un TIMESTAMP du serveur)
function joursDepuis(texteDateHeure) {
  const millisecondesParJour = 24 * 60 * 60 * 1000;
  const jours = Math.floor((Date.now() - new Date(texteDateHeure).getTime()) / millisecondesParJour);
  if (jours < 0) {
    return 0;
  }
  return jours;
}

// Plus la convention attend, plus la pastille est alarmante
function creerBadgeAnciennete(texteDateHeure) {
  const jours = joursDepuis(texteDateHeure);
  if (jours === 0) {
    return creerBadge('Aujourd\'hui', 'enCours');
  }
  let texte = 'Il y a ' + jours + ' jours';
  if (jours === 1) {
    texte = 'Il y a 1 jour';
  }
  if (jours >= 5) {
    return creerBadge(texte, 'refuse');
  }
  if (jours >= 2) {
    return creerBadge(texte, 'attente');
  }
  return creerBadge(texte, 'enCours');
}

// « Awa Diop » à partir de { prenom, nom }, ou '' si la personne n'existe pas (maître de stage sans compte)
function nomComplet(personne) {
  if (personne === null || personne === undefined) {
    return '';
  }
  let nom = personne.nom || '';
  if (personne.prenom) {
    nom = personne.prenom + ' ' + nom;
  }
  return nom;
}

// Les statuts d'une convention, en français (colonne nouveau_statut de l'historique).
// Exportés : le dossier de l'étudiant (etudiants.js) les affiche aussi.
export const LIBELLES_STATUTS = {
  brouillon: 'Brouillon',
  soumise: 'Soumise',
  confirmee: 'Confirmée par le maître de stage',
  validee_encadrant: 'Validée par l\'encadrant',
  generee: 'Générée',
  signee: 'Signée, scan déposé',
  validee: 'Validée',
  a_corriger: 'À corriger',
  refusee: 'Refusée',
};

export function formaterGratification(montant) {
  // Vide : pas encore renseignée ; 0 : il n'y en a pas
  if (montant === null || montant === undefined) {
    return 'Non renseignée';
  }
  if (montant === 0) {
    return 'Aucune gratification';
  }
  return montant.toLocaleString('fr-FR') + ' FCFA';
}

// ===================== LA LISTE =====================

function creerLigneConvention(convention) {
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-background transition-colors duration-state-change');

  const gauche = creerElement('div', 'flex items-center gap-4');
  gauche.appendChild(creerBadgeAnciennete(convention.created_at));
  const textes = creerElement('div');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', convention.etudiant_prenom + ' ' + convention.etudiant_nom + ' — ' + convention.entreprise + ' · ' + convention.annee_universitaire));
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Convention à valider'));
  gauche.appendChild(textes);
  ligne.appendChild(gauche);

  const bouton = creerBouton('Ouvrir', 'visibility', 'px-4 py-2 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark');
  bouton.addEventListener('click', function () {
    ouvrirConvention(convention.id);
  });
  ligne.appendChild(bouton);
  return ligne;
}

function afficherListe(conventions) {
  viderElement(listeConventions);
  document.getElementById('compteur-conventions').textContent = String(conventions.length);
  if (conventions.length === 0) {
    messageVide.classList.remove('hidden');
    return;
  }
  messageVide.classList.add('hidden');
  for (const convention of conventions) {
    listeConventions.appendChild(creerLigneConvention(convention));
  }
}

// Appelée à chaque affichage de l'onglet
export async function chargerConventions() {
  cacherMessage(alerteListe);
  try {
    const conventions = await appelerApi('GET', '/conventions/a-traiter');
    afficherListe(conventions);
  } catch (err) {
    afficherErreur(alerteListe, err.message);
  }
}

// Appelée à l'ouverture de la page : le compteur du haut est visible quel que soit l'onglet
export async function chargerCompteurConventions() {
  try {
    const conventions = await appelerApi('GET', '/conventions/a-traiter');
    document.getElementById('compteur-conventions').textContent = String(conventions.length);
  } catch (err) {
    console.error('Compteur des conventions non chargé', err);
  }
}

// ===================== LA FENÊTRE =====================

function remplirFenetre(convention) {
  document.getElementById('convention-etudiant').textContent = nomComplet(convention.etudiant);
  document.getElementById('convention-entreprise').textContent = convention.entreprise.raison_sociale;
  let maitreStage = nomComplet(convention.maitre_stage);
  if (maitreStage === '') {
    maitreStage = 'Pas encore de compte';
  }
  document.getElementById('convention-maitre-stage').textContent = maitreStage;
  document.getElementById('convention-dates').textContent = formaterDate(convention.date_debut) + ' — ' + formaterDate(convention.date_fin);
  document.getElementById('convention-gratification').textContent = formaterGratification(convention.gratification);
  document.getElementById('convention-sujet').textContent = convention.sujet;
  document.getElementById('convention-missions').textContent = convention.missions;
}

// L'historique de la convention : les lignes « convention » de l'historique du stage, une par changement de statut
function afficherHistorique(lignes) {
  const conteneur = document.getElementById('convention-historique');
  viderElement(conteneur);
  const lignesConvention = lignes.filter(function (ligne) {
    return ligne.objet === 'convention';
  });
  if (lignesConvention.length === 0) {
    conteneur.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Aucun historique.'));
    return;
  }
  for (const ligne of lignesConvention) {
    let texte = LIBELLES_STATUTS[ligne.nouveau_statut] + ' · ' + formaterDate(ligne.fait_le);
    if (ligne.fait_par_nom) {
      texte = texte + ' · ' + ligne.fait_par_prenom + ' ' + ligne.fait_par_nom;
    }
    if (ligne.commentaire) {
      texte = texte + ' — ' + ligne.commentaire;
    }
    conteneur.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', texte));
  }
  raccourcirListe(conteneur, 5, 'Voir tout l\'historique');
}

async function ouvrirConvention(conventionId) {
  cacherMessage(alerteListe);
  let convention;
  let historique;
  try {
    convention = await appelerApi('GET', '/conventions/' + conventionId);
    historique = await appelerApi('GET', '/stages/' + convention.stage_id + '/historique');
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }
  conventionOuverteId = conventionId;
  remplirFenetre(convention);
  afficherHistorique(historique);
  ouvrirFenetre('fenetre-valider-convention');
}

// Valider, ou demander une correction (motif obligatoire : le serveur le vérifie aussi)
async function decider(action) {
  cacherMessage(alerteFenetre);

  let corps;
  if (action === 'corriger') {
    const motif = champMotif.value.trim();
    if (motif === '') {
      afficherErreur(alerteFenetre, 'Le motif est obligatoire pour demander une correction.');
      return;
    }
    corps = { motif: motif };
  }

  // Boutons grisés pendant l'envoi : un double clic n'envoie pas deux décisions
  boutonValider.disabled = true;
  boutonCorriger.disabled = true;
  try {
    await appelerApi('POST', '/conventions/' + conventionOuverteId + '/' + action, corps);
  } catch (err) {
    afficherErreur(alerteFenetre, err.message);
    boutonValider.disabled = false;
    boutonCorriger.disabled = false;
    return;
  }
  boutonValider.disabled = false;
  boutonCorriger.disabled = false;

  fermerFenetre('fenetre-valider-convention');
  await chargerConventions();
  if (action === 'valider') {
    afficherSucces(alerteListe, 'Convention validée. L\'administration prépare maintenant le PDF à faire signer.');
  } else {
    afficherSucces(alerteListe, 'Demande de correction envoyée à l\'étudiant.');
  }
}

boutonValider.addEventListener('click', function () {
  decider('valider');
});
boutonCorriger.addEventListener('click', function () {
  decider('corriger');
});