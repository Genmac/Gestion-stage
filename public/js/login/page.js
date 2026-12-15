// public/js/login/page.js
// La page de connexion : envoie l'email et le mot de passe, garde la session, puis va vers la page du rôle
// (ou vers le changement de mot de passe à la première connexion).

import { appelerApi } from "../commun/api.js";
import {
  enregistrerSession,
  lireJeton,
  lireUtilisateur,
} from "../commun/session.js";
import { pageDuRole } from "../commun/garde.js";
import {
  afficherErreur,
  afficherSucces,
  cacherMessage,
  ouvrirFenetre,
} from "../commun/outils.js";

const formulaire = document.getElementById("formulaire-connexion");
const champEmail = document.getElementById("champ-email");
const champMotDePasse = document.getElementById("champ-mot-de-passe");
const boutonConnexion = document.getElementById("bouton-connexion");
const zoneErreur = document.getElementById("zone-erreur-connexion");
const champEmailOublie = document.getElementById("champ-email-oublie");
const boutonEnvoyerLien = document.getElementById("bouton-envoyer-lien");
const zoneMessageOubli = document.getElementById("zone-message-oubli");
// Où aller une fois connecté
function pageApresConnexion(utilisateur) {
  if (utilisateur.premiere_connexion === true) {
    return "changer-mot-de-passe.html";
  }
  return pageDuRole(utilisateur.role);
}

// « Mot de passe oublié » : le serveur répond toujours le même message, que l'adresse ait un compte ou non
async function envoyerLienDeReinitialisation() {
  cacherMessage(zoneMessageOubli);
  const email = champEmailOublie.value.trim();
  if (email === "" || !email.includes("@")) {
    afficherErreur(zoneMessageOubli, "Saisissez votre adresse e-mail.");
    return;
  }
  boutonEnvoyerLien.disabled = true; // un double clic n'envoie pas deux e-mails
  try {
    const reponse = await appelerApi("POST", "/auth/mot-de-passe-oublie", {
      email: email,
    });
    afficherSucces(zoneMessageOubli, reponse.message);
  } catch (err) {
    afficherErreur(zoneMessageOubli, err.message);
  }
  boutonEnvoyerLien.disabled = false;
}

// Déjà connecté (retour sur login.html) : on va directement à sa page.
// Si le jeton a expiré, la page du rôle recevra un 401 et reviendra ici, session effacée : pas de boucle.
function allerAuBonEndroitSiDejaConnecte() {
  const utilisateur = lireUtilisateur();
  if (lireJeton() !== null && utilisateur !== null) {
    window.location.href = pageApresConnexion(utilisateur);
  }
}

async function seConnecter(evenement) {
  evenement.preventDefault(); // sinon le navigateur rechargerait la page en envoyant le formulaire
  cacherMessage(zoneErreur);

  const email = champEmail.value.trim();
  const motDePasse = champMotDePasse.value;
  if (email === "" || motDePasse === "") {
    afficherErreur(
      zoneErreur,
      "Saisissez votre adresse e-mail et votre mot de passe.",
    );
    return;
  }

  // Bouton grisé pendant l'envoi : un double clic n'envoie pas deux connexions
  boutonConnexion.disabled = true;
  try {
    const reponse = await appelerApi("POST", "/auth/connexion", {
      email: email,
      mot_de_passe: motDePasse,
    });
    enregistrerSession(reponse.jeton, reponse.utilisateur);
    window.location.href = pageApresConnexion(reponse.utilisateur);
  } catch (err) {
    // Mauvais identifiants (401), compte désactivé (403), trop d'essais (429), serveur injoignable
    afficherErreur(zoneErreur, err.message);
    champMotDePasse.value = "";
    boutonConnexion.disabled = false;
  }
}

// L'œil : montre ou cache le mot de passe saisi
function basculerAffichageMotDePasse() {
  const icone = document.querySelector("#bouton-afficher-mot-de-passe span");
  if (champMotDePasse.type === "password") {
    champMotDePasse.type = "text";
    icone.textContent = "visibility_off";
  } else {
    champMotDePasse.type = "password";
    icone.textContent = "visibility";
  }
}

allerAuBonEndroitSiDejaConnecte();
formulaire.addEventListener("submit", seConnecter);
document
  .getElementById("bouton-afficher-mot-de-passe")
  .addEventListener("click", basculerAffichageMotDePasse);
document
  .getElementById("bouton-mot-de-passe-oublie")
  .addEventListener("click", function () {
    cacherMessage(zoneMessageOubli);
    champEmailOublie.value = champEmail.value.trim();
    ouvrirFenetre("fenetre-mot-de-passe-oublie");
  });

boutonEnvoyerLien.addEventListener("click", envoyerLienDeReinitialisation);
