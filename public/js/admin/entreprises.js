// public/js/admin/entreprises.js
// L'onglet « Entreprises ». Les entreprises sont communes à toute l'école (décidé le 12 décembre) :
// tout admin de département valide ou rejette une entreprise proposée par un étudiant,
// crée une entreprise (déjà validée) et corrige ses informations. L'admin « ALL » regarde seulement.
// Doublon : si une entreprise validée porte déjà le même nom, la fenêtre montre son nom et sa ville.

import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, formaterDate, decrireLieu, ouvrirFenetre, fermerFenetre, afficherErreur, cacherMessage } from '../commun/outils.js';
import { creerPetitBouton, creerLigneDeListe, nomComplet } from './badges.js';
import { peutEcrire } from './etat.js';
import { demanderConfirmation } from './confirmation.js';
import { brancherFormulaire } from './formulaires.js';

const alerteOnglet = document.getElementById('alerte-entreprises');
const champRecherche = document.getElementById('recherche-entreprise');
const listeAValider = document.getElementById('liste-entreprises-a-valider');
const listeValidees = document.getElementById('liste-entreprises-validees');
const compteurAValider = document.getElementById('compteur-entreprises-a-valider');
const compteurValidees = document.getElementById('compteur-entreprises-validees');
const blocDoublon = document.getElementById('bloc-doublon-entreprise');
const alerteFenetre = document.getElementById('alerte-entreprise');

let entreprisesAValider = [];
let entreprisesValidees = [];
let entrepriseChoisie = null;   // celle de la fenêtre « Entreprise proposée »
let entrepriseModifiee = null;  // celle du formulaire (null : création)

// ===================== Les deux listes =====================

function creerLigneEntreprise(entreprise, boutons) {
  const ligne = creerLigneDeListe();
  const texte = creerElement('div', 'flex flex-col gap-0.5');
  texte.append(
    creerElement('span', 'font-label text-label-lg text-text-primary', entreprise.raison_sociale),
    creerElement('span', 'font-body text-body-sm text-text-secondary', [entreprise.secteur_activite, decrireLieu(entreprise.ville, entreprise.pays)].filter(Boolean).join(' · '))
  );
  ligne.append(texte, boutons);
  return ligne;
}

function afficherAValider() {
  viderElement(listeAValider);
  compteurAValider.textContent = entreprisesAValider.length;
  if (entreprisesAValider.length === 0) {
    listeAValider.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Aucune entreprise à valider.'));
  }
  for (const entreprise of entreprisesAValider) {
    const bouton = creerPetitBouton('Examiner', 'fact_check', 'principal', () => ouvrirEntrepriseProposee(entreprise));
    listeAValider.appendChild(creerLigneEntreprise(entreprise, bouton));
  }
}

function afficherValidees() {
  viderElement(listeValidees);
  const recherche = champRecherche.value.trim().toLowerCase();
  const visibles = entreprisesValidees.filter((entreprise) => entreprise.raison_sociale.toLowerCase().includes(recherche));
  compteurValidees.textContent = visibles.length;
  for (const entreprise of visibles) {
    const boutons = creerElement('div', 'flex items-center gap-2');
    if (peutEcrire()) {
      boutons.appendChild(creerPetitBouton('Modifier', 'edit', 'secondaire', () => ouvrirFormulaire(entreprise)));
    }
    listeValidees.appendChild(creerLigneEntreprise(entreprise, boutons));
  }
}

export async function chargerEntreprises() {
  cacherMessage(alerteOnglet);
  try {
    entreprisesValidees = await appelerApi('GET', '/entreprises');
    entreprisesAValider = await appelerApi('GET', '/entreprises/a-valider');
    afficherAValider();
    afficherValidees();
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

champRecherche.addEventListener('input', afficherValidees);

// ===================== Examiner une entreprise proposée =====================

function trouverDoublon(entreprise) {
  for (const autre of entreprisesValidees) {
    if (autre.raison_sociale.toLowerCase() === entreprise.raison_sociale.toLowerCase()) {
      return autre;
    }
  }
  return null;
}

function ajouterInformation(zone, nom, valeur) {
  const ligne = creerElement('p', 'font-body text-body-sm text-text-secondary', nom + ' : ');
  ligne.appendChild(creerElement('strong', 'text-text-primary', valeur || '—'));
  zone.appendChild(ligne);
}

function ouvrirEntrepriseProposee(entreprise) {
  entrepriseChoisie = entreprise;
  ouvrirFenetre('fenetre-entreprise');
  document.getElementById('sous-titre-entreprise').textContent = 'Proposée par ' + nomComplet(entreprise.proposee_par_prenom, entreprise.proposee_par_nom, '—') + ' le ' + formaterDate(entreprise.created_at);
  const contenu = document.getElementById('contenu-entreprise');
  viderElement(contenu);
  ajouterInformation(contenu, 'Raison sociale', entreprise.raison_sociale);
  ajouterInformation(contenu, 'Secteur', entreprise.secteur_activite);
  ajouterInformation(contenu, 'Adresse', [entreprise.adresse, decrireLieu(entreprise.ville, entreprise.pays)].filter(Boolean).join(', '));
  ajouterInformation(contenu, 'Contact', [entreprise.email, entreprise.telephone].filter(Boolean).join(' · '));
  const doublon = trouverDoublon(entreprise);
  blocDoublon.classList.toggle('hidden', doublon === null);
  if (doublon !== null) {
    blocDoublon.textContent = 'Attention : une entreprise validée porte déjà ce nom : ' + doublon.raison_sociale + ' (' + decrireLieu(doublon.ville, doublon.pays) + ').';
  }
  const actions = peutEcrire();
  document.getElementById('bouton-valider-entreprise').classList.toggle('hidden', !actions);
  document.getElementById('bouton-rejeter-entreprise').classList.toggle('hidden', !actions);
}

document.getElementById('bouton-valider-entreprise').addEventListener('click', async function () {
  this.disabled = true;
  try {
    await appelerApi('PUT', '/entreprises/' + entrepriseChoisie.id + '/valider', {});
    fermerFenetre('fenetre-entreprise');
    await chargerEntreprises();
  } catch (err) {
    afficherErreur(alerteFenetre, err.message);
  } finally {
    this.disabled = false;
  }
});

document.getElementById('bouton-rejeter-entreprise').addEventListener('click', function () {
  const entreprise = entrepriseChoisie;
  fermerFenetre('fenetre-entreprise');
  demanderConfirmation({ titre: 'Rejeter l\'entreprise', texte: '« ' + entreprise.raison_sociale + ' » ne pourra pas être choisie. L\'étudiant qui l\'a proposée est prévenu.', bouton: 'Rejeter', motif: 'aucun' },
    async function () {
      await appelerApi('PUT', '/entreprises/' + entreprise.id + '/rejeter', {});
      await chargerEntreprises();
    });
});

// ===================== Créer ou modifier une entreprise =====================

const CHAMPS = {
  raison_sociale: 'champ-raison-sociale',
  secteur_activite: 'champ-secteur',
  adresse: 'champ-adresse-entreprise',
  ville: 'champ-ville-entreprise',
  pays: 'champ-pays-entreprise',
  email: 'champ-email-entreprise',
  telephone: 'champ-telephone-entreprise',
};

// entreprise : celle à modifier, ou null pour en créer une
function ouvrirFormulaire(entreprise) {
  entrepriseModifiee = entreprise;
  ouvrirFenetre('fenetre-formulaire-entreprise');
  document.getElementById('titre-formulaire-entreprise').textContent = entreprise === null ? 'Nouvelle entreprise' : 'Modifier l\'entreprise';
  document.getElementById('champ-pays-entreprise').value = 'Sénégal';
  if (entreprise !== null) {
    for (const nom of Object.keys(CHAMPS)) {
      document.getElementById(CHAMPS[nom]).value = entreprise[nom] || '';
    }
  }
}

function lireFormulaire() {
  const corps = {};
  for (const nom of Object.keys(CHAMPS)) {
    corps[nom] = document.getElementById(CHAMPS[nom]).value.trim();
  }
  return corps;
}

brancherFormulaire('formulaire-entreprise', async function () {
  if (entrepriseModifiee === null) {
    await appelerApi('POST', '/entreprises', lireFormulaire());
  } else {
    await appelerApi('PUT', '/entreprises/' + entrepriseModifiee.id, lireFormulaire());
  }
  await chargerEntreprises();
});

document.getElementById('bouton-nouvelle-entreprise').addEventListener('click', () => ouvrirFormulaire(null));
