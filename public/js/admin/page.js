// public/js/admin/page.js
// Le point d'entrée de admin.html. Garde, en-tête, puis : l'admin est-il l'administration générale (« ALL ») ?
// Si oui, la page passe en lecture seule (décidé le 12 décembre) : bandeau, et boutons d'action cachés
// (classe « ecriture » dans le HTML, peutEcrire() dans le JavaScript), sauf la gestion des comptes et des salles.
// Ensuite les onglets : le contenu de chacun est dans son propre fichier (js/admin/<onglet>.js).

import { verifierRolePage } from "../commun/garde.js";
import { afficherEntete } from "../commun/entete.js";
import { activerOnglets } from "../commun/onglets.js";
import { appelerApi } from "../commun/api.js";
import { definirLectureSeule, definirDepartementFiltre } from "./etat.js";
import { chargerCompteurs } from "./compteurs.js";
import { chargerTableauDeBord } from "./tableau-de-bord.js";
import { chargerConventions } from "./conventions.js";
import { chargerStages } from "./stages.js";
import { chargerEntreprises } from "./entreprises.js";
import { chargerUtilisateurs } from "./utilisateurs.js";
import { chargerSoutenances } from "./soutenances.js";
import { chargerCriteres } from "./criteres.js";
import { chargerCampagnes } from "./campagnes.js";

// Branche la fenêtre « Importer des étudiants (CSV) » de l'onglet Utilisateurs
import "./import-etudiants.js";

// Appelée par onglets.js chaque fois qu'un onglet s'affiche : on remplit cet onglet.

async function chargerOnglet(nom) {
  if (nom === "tableau-de-bord") {
    await chargerTableauDeBord();
  }
  if (nom === "conventions") {
    await chargerConventions();
  }
  if (nom === "stages") {
    await chargerStages();
  }
  if (nom === "entreprises") {
    await chargerEntreprises();
  }
  if (nom === "utilisateurs") {
    await chargerUtilisateurs();
  }
  if (nom === "soutenances") {
    await chargerSoutenances();
  }
  if (nom === "criteres") {
    await chargerCriteres();
  }
  if (nom === "campagnes") {
    await chargerCampagnes();
  }
}

// Le nom de l'onglet affiché (sa section n'est pas cachée)
function lireOngletAffiche() {
  const section = document.querySelector('section[id^="onglet-"]:not(.hidden)');
  if (section === null) {
    return "tableau-de-bord";
  }
  return section.id.slice("onglet-".length);
}

// Le filtre « Département » de l'administration générale : la liste des départements (sans « ALL »),
// puis, à chaque choix, on recharge les compteurs et l'onglet affiché (les listes sont filtrées par le JS de l'onglet).
async function activerFiltreDepartement() {
  const filtre = document.getElementById("filtre-departement");
  const departements = await appelerApi("GET", "/departements");
  for (const departement of departements) {
    if (departement.nom === "ALL") {
      continue;
    }
    const option = document.createElement("option");
    option.value = String(departement.id);
    option.textContent = departement.nom;
    filtre.appendChild(option);
  }
  filtre.addEventListener("change", async function () {
    definirDepartementFiltre(filtre.value);
    chargerCompteurs();
    await chargerOnglet(lireOngletAffiche());
  });
}

// La session ne contient pas le département : on relit le profil (« ALL » pour l'administration générale)
async function appliquerLectureSeule() {
  const profil = await appelerApi("GET", "/auth/profil");
  if (profil.departement !== "ALL") {
    return;
  }
  definirLectureSeule(true);
  document.getElementById("bandeau-lecture-seule").classList.remove("hidden");
  for (const element of document.querySelectorAll(".ecriture")) {
    element.classList.add("hidden");
  }
  // Les critères sont propres à chaque département : l'admin « ALL » n'y voit que les salles
  document.getElementById("bloc-criteres").classList.add("hidden");
  document.getElementById("nom-onglet-criteres").textContent = "Salles";
  await activerFiltreDepartement();
}

async function demarrer() {
  const utilisateur = verifierRolePage("admin");
  afficherEntete(utilisateur);
  // AVANT les onglets : le premier onglet affiché doit déjà savoir s'il peut montrer des boutons
  await appliquerLectureSeule();
  activerOnglets(chargerOnglet);
  chargerCompteurs();
}

demarrer();
