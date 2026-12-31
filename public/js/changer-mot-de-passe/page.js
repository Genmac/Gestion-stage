// public/js/changer-mot-de-passe/page.js
// Changer son mot de passe. À la première connexion, c'est obligatoire : le serveur refuse tout le reste (403)
// tant que ce n'est pas fait. Après le changement, on relit le profil et on va vers la page du rôle.

import { appelerApi } from '../commun/api.js';
import { lireJeton, lireUtilisateur, enregistrerJeton, enregistrerUtilisateur, deconnecter } from '../commun/session.js';
import { pageDuRole } from '../commun/garde.js';
import { afficherErreur, afficherSucces, cacherMessage } from '../commun/outils.js';

const formulaire = document.getElementById('formulaire-mot-de-passe');
const champAncien = document.getElementById('champ-ancien');
const champNouveau = document.getElementById('champ-nouveau');
const champConfirmation = document.getElementById('champ-confirmation');
const boutonEnregistrer = document.getElementById('bouton-enregistrer');
const zoneMessage = document.getElementById('zone-message');

// Pas connecté : rien à faire ici. (Pas de verifierRolePage : cette page est ouverte à tous les rôles,
// et elle doit justement s'ouvrir quand premiere_connexion est vrai.)
const utilisateur = lireUtilisateur();
if (lireJeton() === null || utilisateur === null) {
  window.location.href = 'login.html';
  throw new Error('Redirection vers login.html');
}

function preparerPage() {
  const explication = document.getElementById('texte-explication');
  if (utilisateur.premiere_connexion === true) {
    explication.textContent = 'Première connexion : choisissez votre propre mot de passe pour continuer.';
    return;
  }
  explication.textContent = 'Saisissez votre mot de passe actuel, puis le nouveau.';
  const lienRetour = document.getElementById('lien-retour');
  lienRetour.href = pageDuRole(utilisateur.role);
  lienRetour.classList.remove('hidden');
}

// Les vérifications que le navigateur peut faire seul ; le serveur refait les siennes (longueur, ancien correct)
function verifierSaisie() {
  if (champAncien.value === '' || champNouveau.value === '') {
    return 'Remplissez tous les champs.';
  }
  if (champNouveau.value !== champConfirmation.value) {
    return 'La confirmation ne correspond pas au nouveau mot de passe.';
  }
  return null;
}

async function enregistrer(evenement) {
  evenement.preventDefault();
  cacherMessage(zoneMessage);

  const erreurSaisie = verifierSaisie();
  if (erreurSaisie !== null) {
    afficherErreur(zoneMessage, erreurSaisie);
    return;
  }

  boutonEnregistrer.disabled = true;
  try {
    const reponse = await appelerApi('PUT', '/auth/mot-de-passe', {
      ancien_mot_de_passe: champAncien.value,
      nouveau_mot_de_passe: champNouveau.value,
    });
    enregistrerJeton(reponse.jeton);
  } catch (err) {
    afficherErreur(zoneMessage, err.message);
    boutonEnregistrer.disabled = false;
    return;
  }

  // Le profil à jour (premiere_connexion est maintenant faux) : sans lui, la garde renverrait ici
  let profil;
  try {
    profil = await appelerApi('GET', '/auth/profil');
  } catch (err) {
    // Le mot de passe est bien changé ; on repasse simplement par la connexion
    deconnecter();
    return;
  }
  enregistrerUtilisateur(profil);
  formulaire.reset();
  afficherSucces(zoneMessage, 'Mot de passe modifié. Redirection vers votre espace…');
  setTimeout(function () {
    window.location.href = pageDuRole(profil.role);
  }, 1500);
}

preparerPage();
formulaire.addEventListener('submit', enregistrer);
document.getElementById('bouton-deconnexion').addEventListener('click', deconnecter);
