// public/js/encadrant/page.js
// Le point d'entrée de encadrant.html. Trois appels dans cet ordre (garde, en-tête, onglets),
// puis le contenu de chaque onglet, qui est dans son propre fichier (js/encadrant/<onglet>.js).

import { verifierRolePage } from '../commun/garde.js';
import { afficherEntete } from '../commun/entete.js';
import { activerOnglets } from '../commun/onglets.js';
import { chargerEtudiants } from './etudiants.js';
import { chargerConventions, chargerCompteurConventions } from './conventions.js';
import { chargerSuivi } from './suivi.js';
import { chargerSoutenances } from './soutenances.js';
import { chargerCompteurs } from './compteurs.js';

const utilisateur = verifierRolePage('encadrant');
afficherEntete(utilisateur);
activerOnglets(chargerOnglet);

// Les compteurs du haut sont visibles quel que soit l'onglet : on les charge dès l'ouverture de la page.
chargerCompteurConventions();
chargerCompteurs();

// Appelée par onglets.js chaque fois qu'un onglet s'affiche : on remplit cet onglet.
async function chargerOnglet(nom) {
  if (nom === 'etudiants') {
    await chargerEtudiants();
  }
  if (nom === 'conventions') {
    await chargerConventions();
  }
  if (nom === 'suivi') {
    await chargerSuivi();
  }
  if (nom === 'soutenances') {
    await chargerSoutenances();
  }
}