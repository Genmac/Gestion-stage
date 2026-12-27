// public/js/admin/dossier-personnes.js
// Les deux fenêtres du dossier qui changent une personne du stage :
// - l'encadrant : l'admin l'affecte, ou le CHANGE tant que le stage n'est pas clôturé (décidé le 12 décembre) ;
//   l'ancien et le nouvel encadrant sont prévenus par le serveur ;
// - le maître de stage : l'admin rattache au stage un compte de maître de stage de l'entreprise.

import { appelerApi } from '../commun/api.js';
import { ouvrirFenetre, afficherErreur } from '../commun/outils.js';
import { nomComplet, remplirListeDeroulante } from './badges.js';
import { brancherFormulaire } from './formulaires.js';
import { stageDuDossier, rechargerDossier } from './etat-dossier.js';

const champEncadrant = document.getElementById('champ-encadrant');
const champMaitre = document.getElementById('champ-maitre-stage');
const texteMaitre = document.getElementById('texte-maitre-stage');

// dossier : la réponse de GET /stages/:id
export async function ouvrirChoixEncadrant(dossier) {
  ouvrirFenetre('fenetre-encadrant');
  document.getElementById('sous-titre-encadrant').textContent = nomComplet(dossier.etudiant.prenom, dossier.etudiant.nom, '');
  try {
    // Le serveur ne renvoie que les encadrants que cet admin peut voir (ceux de son département)
    const encadrants = await appelerApi('GET', '/utilisateurs?role=encadrant&statut=actif');
    remplirListeDeroulante(champEncadrant, 'Choisir l\'encadrant', encadrants,
      (encadrant) => nomComplet(encadrant.prenom, encadrant.nom, ''), (encadrant) => encadrant.id);
    if (dossier.encadrant !== null) {
      champEncadrant.value = dossier.encadrant.utilisateur_id;
    }
  } catch (err) {
    afficherErreur(document.getElementById('alerte-encadrant'), err.message);
  }
}

brancherFormulaire('encadrant', async function () {
  if (champEncadrant.value === '') {
    throw new Error('Choisissez un encadrant.');
  }
  await appelerApi('PUT', '/stages/' + stageDuDossier() + '/encadrant', { encadrant_id: Number(champEncadrant.value) });
  await rechargerDossier();
});

export async function ouvrirChoixMaitreStage(dossier) {
  ouvrirFenetre('fenetre-maitre-stage');
  document.getElementById('sous-titre-maitre-stage').textContent = dossier.entreprise.raison_sociale;
  texteMaitre.textContent = '';
  if (!dossier.maitre_stage.a_un_compte && dossier.maitre_stage.nom) {
    texteMaitre.textContent = 'Coordonnées saisies par l\'étudiant : ' + dossier.maitre_stage.nom + ' (' + (dossier.maitre_stage.email || 'sans e-mail') + ').';
  }
  try {
    const maitres = await appelerApi('GET', '/entreprises/' + dossier.entreprise.id + '/maitres-stage');
    remplirListeDeroulante(champMaitre, 'Choisir le maître de stage', maitres,
      (maitre) => nomComplet(maitre.prenom, maitre.nom, '') + (maitre.fonction ? ' · ' + maitre.fonction : ''),
      (maitre) => maitre.utilisateur_id);
    if (maitres.length === 0) {
      // On AJOUTE cette phrase : les coordonnées affichées au-dessus servent justement à créer le compte
      texteMaitre.textContent += ' Cette entreprise n\'a pas encore de compte de maître de stage : créez-le avec « Créer son compte », dans le dossier.';
    }
  } catch (err) {
    afficherErreur(document.getElementById('alerte-maitre-stage'), err.message);
  }
}

brancherFormulaire('maitre-stage', async function () {
  if (champMaitre.value === '') {
    throw new Error('Choisissez un maître de stage.');
  }
  await appelerApi('PUT', '/stages/' + stageDuDossier() + '/maitre-stage', { maitre_stage_id: Number(champMaitre.value) });
  await rechargerDossier();
});
