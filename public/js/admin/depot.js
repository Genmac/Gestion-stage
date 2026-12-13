// public/js/admin/depot.js
// La fenêtre « Déposer un fichier » : l'admin dépose à la place de quelqu'un, sur un jalon
// (POST /jalons/:id/depot) ou le scan signé d'une convention (POST /conventions/:id/scan).

import { envoyerFichier } from '../commun/api.js';
import { ouvrirFenetre, fermerFenetre, afficherErreur } from '../commun/outils.js';

const nomDepot = document.getElementById('nom-depot');
const champFichier = document.getElementById('champ-fichier-depot');
const alerte = document.getElementById('alerte-depot');
const bouton = document.getElementById('bouton-depot');

// Où envoyer le fichier, et quoi faire ensuite (redessiner le dossier, par exemple)
let cheminEnAttente = null;
let apresDepot = null;

// ouvrirDepot('Rapport intermédiaire', '/jalons/4/depot', async () => { … })
export function ouvrirDepot(nom, chemin, apres) {
  nomDepot.textContent = nom;
  cheminEnAttente = chemin;
  apresDepot = apres;
  ouvrirFenetre('fenetre-depot');
}

document.getElementById('formulaire-depot').addEventListener('submit', async function (evenement) {
  evenement.preventDefault();
  if (champFichier.files.length === 0) {
    afficherErreur(alerte, 'Choisissez un fichier.');
    return;
  }
  const donnees = new FormData();
  donnees.append('fichier', champFichier.files[0]);
  bouton.disabled = true;
  try {
    await envoyerFichier(cheminEnAttente, donnees);
    fermerFenetre('fenetre-depot');
    await apresDepot();
  } catch (err) {
    afficherErreur(alerte, err.message);
  } finally {
    bouton.disabled = false;
  }
});
