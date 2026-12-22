// public/js/commun/entete.js
// Remplit l'en-tête commun aux 4 pages (copié de modele-page.html) : nom et rôle de l'utilisateur,
// cloche des notifications, menu avec la déconnexion. Les pages n'écrivent rien dans l'en-tête.

import { appelerApi } from "./api.js";
import { deconnecter, enregistrerUtilisateur } from "./session.js";
import { creerElement, viderElement, formaterDateHeure } from "./outils.js";

function nomDuRole(role) {
  if (role === "etudiant") {
    return "Étudiant";
  }
  if (role === "encadrant") {
    return "Encadrant";
  }
  if (role === "maitre_stage") {
    return "Maître de stage";
  }
  return "Administration";
}

// « Étudiant · Informatique », « Administration · toute l'école », « Maître de stage » (pas de département)
function sousTitre(utilisateur) {
  const role = nomDuRole(utilisateur.role);
  if (!utilisateur.departement) {
    return role;
  }
  if (utilisateur.departement === "ALL") {
    return role + " · toute l'école";
  }
  return role + " · " + utilisateur.departement;
}

function afficherIdentite(utilisateur) {
  document.getElementById("entete-initiales").textContent =
    utilisateur.prenom.charAt(0) + utilisateur.nom.charAt(0);
  document.getElementById("entete-nom").textContent =
    utilisateur.prenom + " " + utilisateur.nom;
  document.getElementById("entete-sous-titre").textContent =
    sousTitre(utilisateur);
}

// Le profil complet (avec le département) : la connexion ne le donne pas.
// Cet appel vérifie aussi la session : un jeton expiré renvoie aussitôt à la connexion (api.js).
async function rafraichirProfil() {
  try {
    const profil = await appelerApi("GET", "/auth/profil");
    enregistrerUtilisateur(profil);
    afficherIdentite(profil);
  } catch (err) {
    console.error("Profil non chargé", err);
  }
}

// ---------- Notifications ----------

// Un lien de notification ressemble à « etudiant.html#convention ». On refuse tout autre forme
// (une adresse externe, « javascript:… ») : on ne suit pas un lien qu'on ne reconnaît pas.
function lienEstSur(lien) {
  return typeof lien === "string" && /^[a-z-]+\.html(#[a-z-]+)?$/.test(lien);
}

// Clic sur une notification : on la marque comme lue, puis on suit son lien
async function ouvrirNotification(notification) {
  try {
    if (!notification.lu) {
      await appelerApi("PUT", "/notifications/" + notification.id + "/lue");
    }
  } catch (err) {
    console.error("Notification non marquée comme lue", err);
  }
  if (lienEstSur(notification.lien)) {
    window.location.href = notification.lien;
  }
  // Même page, autre onglet : seul le # change, la page ne se recharge pas. On remet la cloche à jour.
  await chargerNotifications();
  document
    .getElementById("entete-panneau-notifications")
    .classList.add("hidden");
}

function creerLigneNotification(notification) {
  let classes = "w-full text-left px-4 py-3 hover:bg-surface-muted";
  if (!notification.lu) {
    classes =
      "w-full text-left px-4 py-3 bg-primary-tint/40 hover:bg-primary-tint";
  }
  const ligne = creerElement("button", classes);
  ligne.type = "button";
  let classesMessage = "font-body text-body-sm text-text-primary";
  if (!notification.lu) {
    classesMessage = "font-body text-body-sm text-text-primary font-medium";
  }
  ligne.appendChild(creerElement("p", classesMessage, notification.message));
  ligne.appendChild(
    creerElement(
      "p",
      "font-body text-body-sm text-text-secondary",
      formaterDateHeure(notification.created_at),
    ),
  );
  ligne.addEventListener("click", function () {
    ouvrirNotification(notification);
  });
  return ligne;
}

function afficherCompteur(nonLues) {
  const compteur = document.getElementById("entete-compteur");
  if (nonLues === 0) {
    compteur.classList.add("hidden");
    return;
  }
  // Au-delà de 99, le nombre ne tiendrait plus dans la pastille
  if (nonLues > 99) {
    compteur.textContent = "99+";
  } else {
    compteur.textContent = String(nonLues);
  }
  compteur.classList.remove("hidden");
}

// Relit les notifications sur le serveur et redessine la cloche et la liste
export async function chargerNotifications() {
  let reponse;
  try {
    reponse = await appelerApi("GET", "/notifications");
  } catch (err) {
    console.error("Notifications non chargées", err);
    return;
  }
  afficherCompteur(reponse.non_lues);

  const liste = document.getElementById("entete-liste-notifications");
  viderElement(liste);
  if (reponse.notifications.length === 0) {
    liste.appendChild(
      creerElement(
        "p",
        "px-4 py-6 text-center font-body text-body-sm text-text-secondary",
        "Aucune notification.",
      ),
    );
    return;
  }
  for (const notification of reponse.notifications) {
    liste.appendChild(creerLigneNotification(notification));
  }
}

async function toutMarquerCommeLu() {
  try {
    await appelerApi("PUT", "/notifications/lues");
  } catch (err) {
    console.error("Notifications non marquées comme lues", err);
  }
  await chargerNotifications();
}

// ---------- Panneaux (cloche et menu) ----------

// Un clic sur le bouton ouvre ou ferme son panneau ; un clic ailleurs dans la page le ferme
function brancherPanneau(idBouton, idPanneau) {
  const bouton = document.getElementById(idBouton);
  const panneau = document.getElementById(idPanneau);
  bouton.addEventListener("click", function () {
    panneau.classList.toggle("hidden");
  });
  document.addEventListener("click", function (evenement) {
    if (
      !bouton.contains(evenement.target) &&
      !panneau.contains(evenement.target)
    ) {
      panneau.classList.add("hidden");
    }
  });
}

// ---------- Le logo : actualiser la page ----------

// Un clic sur le logo « Polytech Diamniadio » (ou Entrée / Espace quand il a le focus) recharge la page.
// L'onglet affiché est gardé : il est dans l'adresse, après le « # ».
// L'en-tête est dans le HTML des quatre pages : on le rend cliquable ici, une seule fois pour toutes.
function actualiserLaPage() {
  window.location.reload();
}

function brancherActualisationParLeLogo() {
  const logo = document.querySelector(
    'header img[src="images/embleme-uam.png"]',
  );
  if (logo === null) {
    return;
  }
  const zone = logo.parentElement;
  zone.classList.add("cursor-pointer");
  zone.setAttribute("role", "button");
  zone.setAttribute("tabindex", "0");
  zone.setAttribute("title", "Actualiser la page");
  zone.setAttribute("aria-label", "Actualiser la page");
  zone.addEventListener("click", actualiserLaPage);
  zone.addEventListener("keydown", function (evenement) {
    if (evenement.key === "Enter" || evenement.key === " ") {
      evenement.preventDefault();
      actualiserLaPage();
    }
  });
}

// À appeler dans page.js juste après verifierRolePage : afficherEntete(utilisateur)
export function afficherEntete(utilisateur) {
  afficherIdentite(utilisateur);
  brancherActualisationParLeLogo();
  brancherPanneau("entete-cloche", "entete-panneau-notifications");
  brancherPanneau("entete-menu-bouton", "entete-menu");
  document
    .getElementById("entete-tout-lire")
    .addEventListener("click", toutMarquerCommeLu);
  document
    .getElementById("entete-deconnexion")
    .addEventListener("click", deconnecter);

  rafraichirProfil();
  chargerNotifications();
}
