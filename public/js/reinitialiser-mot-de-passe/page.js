// Choisir un nouveau mot de passe avec le lien reçu par e-mail. Le jeton est dans l'adresse, après « # » :
// (reinitialiser-mot-de-passe.html#jeton=…). Cette page est ouverte sans connexion : pas de garde de rôle.

import { appelerApi } from "../commun/api.js";
import {
  afficherErreur,
  afficherSucces,
  cacherMessage,
} from "../commun/outils.js";

const formulaire = document.getElementById("formulaire-mot-de-passe");
const champNouveau = document.getElementById("champ-nouveau");
const champConfirmation = document.getElementById("champ-confirmation");
const boutonEnregistrer = document.getElementById("bouton-enregistrer");
const zoneMessage = document.getElementById("zone-message");

// Le jeton de l'adresse. On l'efface ensuite de la barre d'adresse : il ne reste pas dans l'historique
// ni dans une capture d'écran, et il est gardé ici, en mémoire, jusqu'à l'envoi.
function lireJetonDeLAdresse() {
  const jeton = new URLSearchParams(window.location.hash.slice(1)).get("jeton");
  history.replaceState(null, "", window.location.pathname);
  return jeton;
}

const jeton = lireJetonDeLAdresse();

// Les vérifications que le navigateur peut faire seul ; le serveur refait les siennes
function verifierSaisie() {
  if (champNouveau.value.length < 8) {
    return "Le mot de passe doit contenir au moins 8 caractères.";
  }
  if (champNouveau.value !== champConfirmation.value) {
    return "La confirmation ne correspond pas au nouveau mot de passe.";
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

  boutonEnregistrer.disabled = true; // un double clic n'envoie pas deux fois la demande
  try {
    await appelerApi("POST", "/auth/reinitialiser-mot-de-passe", {
      jeton: jeton,
      nouveau_mot_de_passe: champNouveau.value,
    });
  } catch (err) {
    // Lien expiré, déjà utilisé, mot de passe trop court… : le message du serveur est en français
    afficherErreur(zoneMessage, err.message);
    boutonEnregistrer.disabled = false;
    return;
  }
  formulaire.reset();
  afficherSucces(
    zoneMessage,
    "Mot de passe modifié. Redirection vers la connexion…",
  );
  setTimeout(function () {
    window.location.href = "login.html";
  }, 1500);
}

if (jeton === null || jeton === "") {
  // Page ouverte sans lien (ou lien coupé) : rien à faire ici
  boutonEnregistrer.disabled = true;
  afficherErreur(
    zoneMessage,
    "Ce lien n'est pas complet. Ouvrez le lien de l'e-mail en entier, ou refaites une demande depuis la page de connexion.",
  );
} else {
  formulaire.addEventListener("submit", enregistrer);
}
