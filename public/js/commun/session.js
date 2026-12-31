// public/js/commun/session.js
// Garde la session dans le navigateur (localStorage) : le jeton et l'utilisateur connecté.
// localStorage survit à la fermeture de l'onglet ; le jeton expire de toute façon côté serveur (JWT_EXPIRES_IN).
// L'utilisateur gardé ici sert seulement à l'affichage (nom, rôle) : le serveur relit le vrai à chaque requête.

const CLE_JETON = 'jeton';
const CLE_UTILISATEUR = 'utilisateur';

// Après une connexion réussie
export function enregistrerSession(jeton, utilisateur) {
  localStorage.setItem(CLE_JETON, jeton);
  localStorage.setItem(CLE_UTILISATEUR, JSON.stringify(utilisateur));
}

// Après un changement de mot de passe : le serveur refuse l'ancien jeton et en donne un nouveau
export function enregistrerJeton(jeton) {
  localStorage.setItem(CLE_JETON, jeton);
}

// Après un changement de mot de passe, par exemple : on met à jour l'utilisateur sans toucher au jeton
export function enregistrerUtilisateur(utilisateur) {
  localStorage.setItem(CLE_UTILISATEUR, JSON.stringify(utilisateur));
}

// Renvoie le jeton, ou null si personne n'est connecté
export function lireJeton() {
  return localStorage.getItem(CLE_JETON);
}

// Renvoie l'utilisateur gardé, ou null
export function lireUtilisateur() {
  const texte = localStorage.getItem(CLE_UTILISATEUR);
  if (texte === null) {
    return null;
  }
  // Un contenu abîmé (modifié à la main dans le navigateur) ne doit pas bloquer la page : on repart de zéro
  try {
    return JSON.parse(texte);
  } catch (err) {
    effacerSession();
    return null;
  }
}

export function effacerSession() {
  localStorage.removeItem(CLE_JETON);
  localStorage.removeItem(CLE_UTILISATEUR);
}

// Bouton « Se déconnecter », jeton expiré : on oublie tout et on retourne à la connexion
export function deconnecter() {
  effacerSession();
  window.location.href = 'login.html';
}
