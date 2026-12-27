// public/js/maitre-stage/conventions.js
// L'onglet « conventions » et la fenêtre « Confirmer la convention ».
// Le maître de stage vérifie les informations saisies par l'étudiant, puis confirme, ou demande une correction.
// Routes : GET /conventions/a-traiter, GET /conventions/:id, POST /conventions/:id/confirmer, POST /conventions/:id/corriger.
// La case « Je confirme l'exactitude de ces informations » est une aide dans la page : le serveur ne la contrôle pas.

import { appelerApi } from '../commun/api.js';
import { creerElement, creerBouton, viderElement, formaterDate, decrireLieu, afficherErreur, afficherSucces, cacherMessage, ouvrirFenetre, fermerFenetre } from '../commun/outils.js';
import { creerBadge, afficherCompteurOnglet } from './badges.js';

const listeConventions = document.getElementById('liste-conventions');
const messageVide = document.getElementById('message-conventions');
const alerteListe = document.getElementById('alerte-liste-conventions');
const alerteFenetre = document.getElementById('alerte-convention');
const caseConfirmation = document.getElementById('case-confirmation');
const zoneMotif = document.getElementById('zone-motif-correction');
const champMotif = document.getElementById('champ-motif-correction');
const boutonConfirmer = document.getElementById('bouton-confirmer-convention');
const boutonCorriger = document.getElementById('bouton-corriger-convention');

// La convention ouverte dans la fenêtre, et ce qu'il faut recharger après une décision
let conventionOuverteId = null;
let apresDecision = null;

// ===================== PETITES FONCTIONS D'AFFICHAGE =====================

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

// Exportée : le tiroir « Dossier stagiaire » (stagiaires.js) l'affiche aussi
export function formaterGratification(montant) {
  // Vide : pas encore renseignée ; 0 : il n'y en a pas
  if (montant === null || montant === undefined) {
    return 'Non renseignée';
  }
  if (montant === 0) {
    return 'Aucune gratification';
  }
  return montant.toLocaleString('fr-FR') + ' FCFA / mois';
}

// ===================== LA LISTE =====================

function creerLigneConvention(convention) {
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-background transition-colors duration-state-change');
  const gauche = creerElement('div', 'flex items-center gap-4');
  gauche.appendChild(creerBadge('À confirmer', 'attente'));
  const textes = creerElement('div');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', convention.etudiant_prenom + ' ' + convention.etudiant_nom + ' — ' + convention.entreprise + ' · ' + convention.annee_universitaire));
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Convention soumise, en attente de votre confirmation'));
  gauche.appendChild(textes);
  ligne.appendChild(gauche);

  const bouton = creerBouton('Ouvrir', 'visibility', 'px-4 py-2 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark');
  bouton.addEventListener('click', function () {
    ouvrirConvention(convention.id, chargerConventions);
  });
  ligne.appendChild(bouton);
  return ligne;
}

// Appelée à chaque affichage de l'onglet
export async function chargerConventions() {
  cacherMessage(alerteListe);
  let conventions;
  try {
    conventions = await appelerApi('GET', '/conventions/a-traiter');
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }
  afficherCompteurOnglet('compteur-onglet-conventions', conventions.length);
  viderElement(listeConventions);
  if (conventions.length === 0) {
    messageVide.classList.remove('hidden');
    return;
  }
  messageVide.classList.add('hidden');
  for (const convention of conventions) {
    listeConventions.appendChild(creerLigneConvention(convention));
  }
}

// ===================== LA FENÊTRE =====================

function remplirFenetre(convention) {
  const etudiant = convention.etudiant;
  let stagiaire = nomComplet(etudiant);
  if (etudiant.filiere) {
    stagiaire = stagiaire + ' (' + etudiant.filiere + ')';
  }
  document.getElementById('sous-titre-confirmer-convention').textContent = nomComplet(etudiant) + ' · Polytech Diamniadio';
  document.getElementById('convention-etudiant').textContent = stagiaire;
  let entreprise = convention.entreprise.raison_sociale;
  const lieu = decrireLieu(convention.entreprise.ville, convention.entreprise.pays);
  if (lieu !== '') {
    entreprise = entreprise + ' — ' + lieu;
  }
  document.getElementById('convention-entreprise').textContent = entreprise;
  document.getElementById('convention-dates').textContent = formaterDate(convention.date_debut) + ' — ' + formaterDate(convention.date_fin);
  document.getElementById('convention-gratification').textContent = formaterGratification(convention.gratification);
  document.getElementById('convention-sujet').textContent = convention.sujet;
  document.getElementById('convention-missions').textContent = convention.missions;
}

// Deux façons d'ouvrir la fenêtre :
// - « confirmer » (convention soumise) : la case, « Confirmer » et « Demander une correction » ;
// - « corriger » (convention déjà confirmée, pas encore validée par l'encadrant, décision du 12 décembre) :
//   seulement le motif et « Demander une correction ».
function preparerFenetre(facon) {
  const pourCorriger = facon === 'corriger';
  let titre = 'Confirmer la convention';
  if (pourCorriger) {
    titre = 'Renvoyer la convention en correction';
  }
  document.getElementById('titre-confirmer-convention').textContent = titre;
  document.getElementById('texte-correction-convention').classList.toggle('hidden', !pourCorriger);
  document.getElementById('zone-case-confirmation').classList.toggle('hidden', pourCorriger);
  boutonConfirmer.classList.toggle('hidden', pourCorriger);
  zoneMotif.classList.toggle('hidden', !pourCorriger);
}

// apresSucces : la fonction qui redessine l'onglet d'où la fenêtre a été ouverte
// facon : 'confirmer' (par défaut) ou 'corriger'
export async function ouvrirConvention(conventionId, apresSucces, facon = 'confirmer') {
  cacherMessage(alerteListe);
  let convention;
  try {
    convention = await appelerApi('GET', '/conventions/' + conventionId);
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }
  conventionOuverteId = conventionId;
  apresDecision = apresSucces;
  remplirFenetre(convention);

  // Fenêtre propre : « Confirmer » grisé tant que la case n'est pas cochée
  caseConfirmation.checked = false;
  boutonConfirmer.disabled = true;
  preparerFenetre(facon);
  ouvrirFenetre('fenetre-confirmer-convention');
  if (facon === 'corriger') {
    champMotif.focus();
  }
}

function verrouillerBoutons(verrouille) {
  boutonConfirmer.disabled = verrouille || !caseConfirmation.checked;
  boutonCorriger.disabled = verrouille;
}

// Dire ce qui s'est passé et qui agit ensuite. La fenêtre s'ouvre depuis deux onglets :
// le message va dans celui qui est affiché.
// convention : celle renvoyée par le serveur après la décision (elle dit si un encadrant est affecté).
function annoncerDecision(action, convention) {
  let zone = alerteListe;
  if (document.getElementById('onglet-conventions').classList.contains('hidden')) {
    zone = document.getElementById('alerte-stagiaires');
  }
  if (action === 'confirmer' && convention.encadrant === null) {
    afficherSucces(zone, 'Convention confirmée. L\'école doit maintenant affecter un encadrant, qui la validera : vous n\'avez plus rien à faire pour l\'instant.');
  } else if (action === 'confirmer') {
    afficherSucces(zone, 'Convention confirmée. L\'encadrant de l\'école doit maintenant la valider : vous n\'avez plus rien à faire pour l\'instant.');
  } else {
    afficherSucces(zone, 'Demande de correction envoyée. L\'étudiant corrige sa convention, puis elle revient vers vous.');
  }
}

async function envoyerDecision(action, corps) {
  cacherMessage(alerteFenetre);
  verrouillerBoutons(true);
  let convention;
  try {
    convention = await appelerApi('POST', '/conventions/' + conventionOuverteId + '/' + action, corps);
  } catch (err) {
    afficherErreur(alerteFenetre, err.message);
    verrouillerBoutons(false);
    return;
  }
  verrouillerBoutons(false);
  fermerFenetre('fenetre-confirmer-convention');
  await apresDecision();
  annoncerDecision(action, convention);
}

caseConfirmation.addEventListener('change', function () {
  boutonConfirmer.disabled = !caseConfirmation.checked;
});

boutonConfirmer.addEventListener('click', function () {
  envoyerDecision('confirmer');
});

// Le premier clic sur « Demander une correction » fait apparaître le champ du motif ; l'envoi exige un motif non vide
boutonCorriger.addEventListener('click', function () {
  if (zoneMotif.classList.contains('hidden')) {
    zoneMotif.classList.remove('hidden');
    champMotif.focus();
    return;
  }
  const motif = champMotif.value.trim();
  if (motif === '') {
    afficherErreur(alerteFenetre, 'Le motif est obligatoire pour demander une correction.');
    return;
  }
  envoyerDecision('corriger', { motif: motif });
});