// public/js/modele/page.js
// Le point d'entrée de modele-page.html : l'exemple à copier pour public/js/<role>/page.js.
// Une page de rôle fait toujours ces trois appels, dans cet ordre, puis branche ses boutons.
// Le contenu de chaque onglet est dans son propre fichier (js/<role>/<onglet>.js), importé ici.

import { verifierRolePage } from '../commun/garde.js';
import { afficherEntete } from '../commun/entete.js';
import { activerOnglets } from '../commun/onglets.js';
import { ouvrirFenetre, fermerFenetre, afficherErreur, cacherMessage } from '../commun/outils.js';

const utilisateur = verifierRolePage('etudiant');   // À CHANGER : le rôle de la page
afficherEntete(utilisateur);
activerOnglets(chargerOnglet);

// Appelée par onglets.js chaque fois qu'un onglet s'affiche : on remplit cet onglet.
// Dans une vraie page : if (nom === 'convention') { await chargerConvention(); } etc.
async function chargerOnglet(nom) {
  console.log('Onglet affiché : ' + nom);
}

// Exemple de fenêtre : un bouton l'ouvre, l'envoi du formulaire la ferme si tout va bien
document.getElementById('bouton-ouvrir-exemple').addEventListener('click', function () {
  ouvrirFenetre('fenetre-exemple');
});

document.getElementById('formulaire-exemple').addEventListener('submit', function (evenement) {
  evenement.preventDefault();
  const zoneErreur = document.querySelector('#fenetre-exemple [role="alert"]');
  cacherMessage(zoneErreur);
  const champ = document.querySelector('#formulaire-exemple input[name="champ"]');
  if (champ.value.trim() === '') {
    afficherErreur(zoneErreur, 'Le champ est obligatoire.');
    return;
  }
  // Dans une vraie page : try { await appelerApi(...) } catch (err) { afficherErreur(zoneErreur, err.message); return; }
  fermerFenetre('fenetre-exemple');
});
