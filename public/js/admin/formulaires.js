// public/js/admin/formulaires.js
// Le travail commun de toutes les petites fenêtres à formulaire de la page admin :
// au clic sur « Enregistrer », griser le bouton (contre le double clic), faire l'action,
// fermer la fenêtre si tout va bien, sinon afficher le message d'erreur du serveur dans la fenêtre.

import { fermerFenetre, afficherErreur } from '../commun/outils.js';

// nom : le nom de la fenêtre ('jalon' pour fenetre-jalon, formulaire-jalon, bouton-jalon, alerte-jalon).
// action : une fonction async ; elle peut lever une erreur avec un message pour l'utilisateur.
export function brancherFormulaire(nom, action) {
  const bouton = document.getElementById('bouton-' + nom);
  const alerte = document.getElementById('alerte-' + nom);
  document.getElementById('formulaire-' + nom).addEventListener('submit', async function (evenement) {
    evenement.preventDefault();
    bouton.disabled = true;
    try {
      await action();
      fermerFenetre('fenetre-' + nom);
    } catch (err) {
      afficherErreur(alerte, err.message);
    } finally {
      bouton.disabled = false;
    }
  });
}
