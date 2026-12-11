// public/js/maitre-stage/page.js
// Le point d'entrée de maitre-stage.html. Trois appels dans cet ordre (garde, en-tête, onglets),
// puis le contenu de chaque onglet, qui est dans son propre fichier (js/maitre-stage/<onglet>.js).

import { verifierRolePage } from '../commun/garde.js';
import { afficherEntete } from '../commun/entete.js';
import { activerOnglets } from '../commun/onglets.js';
import { chargerStagiaires } from './stagiaires.js';
import { chargerConventions } from './conventions.js';
import { chargerEvaluation } from './evaluation.js';

const utilisateur = verifierRolePage('maitre_stage');
afficherEntete(utilisateur);
activerOnglets(chargerOnglet);

// Appelée par onglets.js chaque fois qu'un onglet s'affiche : on remplit cet onglet.
async function chargerOnglet(nom) {
  if (nom === 'stagiaires') {
    await chargerStagiaires();
  }
  if (nom === 'conventions') {
    await chargerConventions();
  }
  if (nom === 'evaluation') {
    await chargerEvaluation();
  }
}