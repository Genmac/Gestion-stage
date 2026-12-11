// La fenêtre « Déposer un document » (maquette deposer_document), réutilisée pour tous les dépôts de l'étudiant.
// Elle s'ouvre DEPUIS un jalon ou depuis la convention : c'est eux qui disent quoi déposer et vers quelle route.
//   - un jalon (rapport, attestation, « autre »)  → POST /api/jalons/:id/depot
//   - la convention signée (statut « generee »)    → POST /api/conventions/:id/scan

import { envoyerFichier } from '../commun/api.js';
import {
  afficherErreur,
  afficherSucces,
  cacherMessage,
  ouvrirFenetre,
  fermerFenetre,
} from '../commun/outils.js';

const ID_FENETRE = 'fenetre-deposer-document';
const TEXTE_AUCUN_FICHIER = 'Aucun fichier choisi';

let cheminDepot = null; // la route du serveur, fixée à l'ouverture
let rafraichirPage = null;

function element(id) {
  return document.getElementById(id);
}

// Ouvre la fenêtre. titre : « Déposer : Rapport intermédiaire » ; chemin : '/jalons/4/depot' (sans /api)
export function ouvrirDepot(titre, chemin) {
  cheminDepot = chemin;
  element('depot-titre').textContent = titre;
  element('depot-nom-fichier').textContent = TEXTE_AUCUN_FICHIER;
  ouvrirFenetre(ID_FENETRE);
}

// Raccourci pour un jalon
export function ouvrirDepotJalon(jalon) {
  ouvrirDepot('Déposer : ' + jalon.libelle, '/jalons/' + jalon.id + '/depot');
}

async function envoyerLeFichier(evenement) {
  evenement.preventDefault();
  const zoneMessage = document.querySelector(
    '#' + ID_FENETRE + ' [role="alert"]',
  );
  cacherMessage(zoneMessage);

  const champ = element('depot-fichier');
  if (champ.files.length === 0) {
    afficherErreur(zoneMessage, 'Choisissez un fichier à déposer.');
    return;
  }

  const donnees = new FormData();
  donnees.append('fichier', champ.files[0]);

  // Pas de barre de progression avec envoyerFichier : on affiche seulement « Envoi en cours… »
  const bouton = element('depot-envoyer');
  bouton.disabled = true;
  afficherSucces(zoneMessage, 'Envoi en cours…');
  try {
    await envoyerFichier(cheminDepot, donnees);
    fermerFenetre(ID_FENETRE);
    await rafraichirPage();
  } catch (err) {
    afficherErreur(zoneMessage, err.message);
  } finally {
    bouton.disabled = false;
  }
}

// À appeler une fois (page.js). rafraichir : recharge l'onglet affiché après un dépôt réussi.
export function initialiserDepot(rafraichir) {
  rafraichirPage = rafraichir;

  element('depot-fichier').addEventListener('change', function (evenement) {
    const fichier = evenement.target.files[0];
    if (fichier === undefined) {
      element('depot-nom-fichier').textContent = TEXTE_AUCUN_FICHIER;
    } else {
      element('depot-nom-fichier').textContent = fichier.name;
    }
  });

  element('formulaire-depot').addEventListener('submit', envoyerLeFichier);
}
