// public/js/admin/import-etudiants.js
// « Importer des étudiants (CSV) » dans l'onglet Utilisateurs (décidé le 12 décembre).
// Le navigateur lit le fichier et l'envoie en texte ; le serveur vérifie toutes les lignes :
// s'il y a une erreur, rien n'est créé et on affiche la liste « Ligne 12 : … ».
// L'administration générale choisit le département des étudiants ; un admin de département importe dans le sien.

import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, ouvrirFenetre, fermerFenetre, afficherErreur, afficherSucces } from '../commun/outils.js';
import { remplirListeDeroulante } from './badges.js';
import { estAdministrationGenerale } from './etat.js';
import { chargerUtilisateurs } from './utilisateurs.js';

const alerte = document.getElementById('alerte-import-csv');
const listeErreurs = document.getElementById('erreurs-import-csv');
const blocDepartement = document.getElementById('bloc-departement-import');
const champDepartement = document.getElementById('champ-departement-import');
const champFichier = document.getElementById('champ-fichier-import');
const bouton = document.getElementById('bouton-import-csv');
const alerteOnglet = document.getElementById('alerte-utilisateurs');

function afficherErreursDesLignes(details) {
  viderElement(listeErreurs);
  for (const texte of details) {
    listeErreurs.appendChild(creerElement('li', '', texte));
  }
  listeErreurs.classList.remove('hidden');
}

function cacherErreursDesLignes() {
  viderElement(listeErreurs);
  listeErreurs.classList.add('hidden');
}

async function ouvrirImport() {
  cacherErreursDesLignes();
  ouvrirFenetre('fenetre-import-csv');
  if (!estAdministrationGenerale()) {
    return;
  }
  blocDepartement.classList.remove('hidden');
  try {
    const departements = await appelerApi('GET', '/departements');
    const choix = departements.filter((departement) => departement.nom !== 'ALL');
    remplirListeDeroulante(champDepartement, 'Choisir le département', choix, (departement) => departement.nom, (departement) => departement.id);
  } catch (err) {
    afficherErreur(alerte, err.message);
  }
}

document.getElementById('bouton-importer-csv').addEventListener('click', ouvrirImport);

document.getElementById('formulaire-import-csv').addEventListener('submit', async function (evenement) {
  evenement.preventDefault();
  cacherErreursDesLignes();
  const fichier = champFichier.files[0];
  if (!fichier) {
    afficherErreur(alerte, 'Choisissez un fichier CSV.');
    return;
  }
  const corps = { contenu: await fichier.text() };
  if (estAdministrationGenerale()) {
    corps.departement_id = champDepartement.value;
  }
  bouton.disabled = true;
  try {
    const resultat = await appelerApi('POST', '/utilisateurs/import', corps);
    fermerFenetre('fenetre-import-csv');
    await chargerUtilisateurs();
    afficherSucces(alerteOnglet, resultat.crees + ' compte(s) étudiant créé(s). Cliquez sur « Envoyer les accès aux comptes importés » pour qu\'ils reçoivent leur mot de passe.');
  } catch (err) {
    afficherErreur(alerte, err.message);
    if (err.details) {
      afficherErreursDesLignes(err.details);
    }
  } finally {
    bouton.disabled = false;
  }
});
