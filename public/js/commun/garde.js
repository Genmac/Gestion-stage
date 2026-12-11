// public/js/commun/garde.js
// Vérifie, au chargement d'une page, que la personne connectée a le droit d'y être.
// Ce n'est PAS la sécurité : n'importe qui peut modifier le JavaScript de son navigateur.
// La vraie protection est sur le serveur (authentifier, exigerRole, règle d'accès).
// La garde évite seulement d'afficher une page vide ou pleine d'erreurs à la mauvaise personne.

import { lireJeton, lireUtilisateur } from './session.js';

// Change de page, puis arrête le script de la page en cours.
// Pourquoi lever une erreur : changer window.location ne stoppe pas le JavaScript, la suite de page.js
// continuerait avec un utilisateur absent. L'erreur arrête tout ; le navigateur change de page juste après.
function redirigerEtArreter(page) {
  window.location.href = page;
  throw new Error('Redirection vers ' + page);
}

// À appeler en premier dans page.js : verifierRolePage('etudiant').
// Renvoie l'utilisateur connecté si tout va bien ; sinon, redirige et le script s'arrête.
export function verifierRolePage(roleAttendu) {
  const utilisateur = lireUtilisateur();
  if (lireJeton() === null || utilisateur === null) {
    redirigerEtArreter('login.html');
  }

  // Le serveur bloque tout tant que le mot de passe provisoire n'est pas changé (403) : on y va directement
  if (utilisateur.premiere_connexion === true) {
    redirigerEtArreter('changer-mot-de-passe.html');
  }

  if (utilisateur.role !== roleAttendu) {
    redirigerEtArreter('login.html');
  }

  rechargerSiPageReaffichee();
  return utilisateur;
}

// Après une déconnexion, le bouton « Précédent » peut réafficher la page telle qu'elle était,
// depuis la mémoire du navigateur, SANS relancer le JavaScript : la vérification ci-dessus ne repasserait pas.
// On recharge donc la page : le script repart du début, et la garde renvoie à la connexion s'il n'y a plus de session.
function rechargerSiPageReaffichee() {
  window.addEventListener('pageshow', function (evenement) {
    // persisted vaut true seulement quand la page vient de cette mémoire (pas lors d'un chargement normal)
    if (evenement.persisted) {
      window.location.reload();
    }
  });
}

// La page de chaque rôle : sert à la connexion et au changement de mot de passe pour savoir où aller
export function pageDuRole(role) {
  if (role === 'etudiant') {
    return 'etudiant.html';
  }
  if (role === 'encadrant') {
    return 'encadrant.html';
  }
  if (role === 'maitre_stage') {
    return 'maitre-stage.html';
  }
  if (role === 'admin') {
    return 'admin.html';
  }
  return 'login.html';
}
