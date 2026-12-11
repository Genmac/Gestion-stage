// public/js/commun/api.js
// LE seul fichier qui parle au serveur (pas de fetch ailleurs).
// Il ajoute le jeton, lit le format de réponse { success, data } / { success, error },
// et renvoie à la connexion quand la session n'est plus valable (401).
// En cas d'erreur, les fonctions LÈVENT une erreur avec err.code ('CONFLIT'…) et err.message
// (le message français du serveur, à afficher tel quel) : la page l'attrape avec try / catch.

import { lireJeton, deconnecter } from './session.js';

// Fabrique une erreur qui porte un code, comme celles du serveur
function creerErreur(code, message) {
  const erreur = new Error(message);
  erreur.code = code;
  return erreur;
}

// L'en-tête Authorization, si quelqu'un est connecté
function creerEnTetes() {
  const enTetes = {};
  const jeton = lireJeton();
  if (jeton !== null) {
    enTetes.Authorization = 'Bearer ' + jeton;
  }
  return enTetes;
}

// Envoie la requête ; si le serveur est injoignable (arrêté, pas de réseau), fetch lève une erreur
async function envoyer(chemin, options) {
  try {
    return await fetch('/api' + chemin, options);
  } catch (err) {
    throw creerErreur('RESEAU', 'Impossible de joindre le serveur. Vérifiez votre connexion.');
  }
}

// Lit une réponse JSON du serveur et renvoie « data », ou lève l'erreur du serveur
async function lireReponse(reponse) {
  let contenu;
  try {
    contenu = await reponse.json();
  } catch (err) {
    // Pas du JSON : le serveur a planté avant de répondre dans notre format
    throw creerErreur('ERREUR_SERVEUR', 'Le serveur a rencontré un problème. Réessayez plus tard.');
  }

  // 401 : le jeton a expiré, le compte a été désactivé, ou on s'est déconnecté dans un autre onglet.
  // On retourne à la connexion, SAUF sur la page de connexion elle-même : là, 401 veut dire
  // « mauvais mot de passe », et on laisse l'erreur remonter pour que la page affiche le message.
  const surPageDeConnexion = window.location.pathname.endsWith('/login.html');
  if (reponse.status === 401 && !surPageDeConnexion) {
    deconnecter();
  }

  if (contenu.success !== true) {
    throw creerErreur(contenu.error.code, contenu.error.message);
  }
  return contenu.data;
}

// Appel JSON : appelerApi('GET', '/stages') ou appelerApi('PUT', '/jalons/4/a-revoir', { commentaire })
export async function appelerApi(methode, chemin, corps) {
  const options = { method: methode, headers: creerEnTetes() };
  if (corps !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(corps);
  }
  const reponse = await envoyer(chemin, options);
  return lireReponse(reponse);
}

// Dépôt d'un fichier (multipart) : le FormData contient le fichier dans le champ « fichier ».
// Pas de Content-Type écrit à la main : le navigateur le met lui-même, avec la « boundary » qui sépare les parties.
export async function envoyerFichier(chemin, donnees) {
  const options = { method: 'POST', headers: creerEnTetes(), body: donnees };
  const reponse = await envoyer(chemin, options);
  return lireReponse(reponse);
}

// Téléchargement avec le jeton. Un simple lien <a href> n'enverrait pas le jeton : le serveur répondrait 401.
// On reçoit le fichier, on crée un lien temporaire vers lui et on « clique » dessus.
export async function telechargerFichier(chemin, nomFichier) {
  const reponse = await envoyer(chemin, { method: 'GET', headers: creerEnTetes() });
  if (!reponse.ok) {
    // En cas d'erreur, le serveur répond en JSON : lireReponse lève l'erreur avec son message
    await lireReponse(reponse);
    return;
  }

  const fichier = await reponse.blob();
  const adresse = URL.createObjectURL(fichier);
  const lien = document.createElement('a');
  lien.href = adresse;
  lien.download = nomFichier;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  URL.revokeObjectURL(adresse);
}
