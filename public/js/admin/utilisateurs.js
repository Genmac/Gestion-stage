// public/js/admin/utilisateurs.js
// L'onglet « Utilisateurs » : la liste des comptes que cet admin gère, et les actions sur un compte
// (créer, modifier, changer le rôle, activer ou désactiver, réinitialiser le mot de passe).
// L'admin « ALL » garde la gestion des comptes (décidé le 12 décembre) : cet onglet reste actif pour lui.
// Les règles sont côté serveur (services/utilisateurs.js) : un admin de département gère ses étudiants et encadrants
// et tous les maîtres de stage ; il crée un admin de son département mais ne le gère pas ensuite ;
// seul l'admin « ALL » choisit le département et donne le rôle admin à un compte existant.

import { appelerApi } from "../commun/api.js";
import { lireUtilisateur } from "../commun/session.js";
import {
  creerElement,
  viderElement,
  ouvrirFenetre,
  afficherErreur,
  afficherSucces,
  cacherMessage,
} from "../commun/outils.js";
import {
  creerBadge,
  creerPetitBouton,
  creerLigneDeListe,
  nomComplet,
  remplirListeDeroulante,
} from "./badges.js";
import { estAdministrationGenerale, lireDepartementFiltre } from "./etat.js";
import { afficherPagination } from "./pagination.js";
import { demanderConfirmation } from "./confirmation.js";
import { brancherFormulaire } from "./formulaires.js";
import { rechargerDossier } from "./etat-dossier.js";

const liste = document.getElementById("liste-utilisateurs");
const message = document.getElementById("message-utilisateurs");
const compteur = document.getElementById("compteur-liste-utilisateurs");
const alerteOnglet = document.getElementById("alerte-utilisateurs");
const champRecherche = document.getElementById("recherche-utilisateur");
const filtreRole = document.getElementById("filtre-role");
const filtreStatut = document.getElementById("filtre-statut-compte");
const zonePagination = document.getElementById("pagination-utilisateurs");

let pageAffichee = 1; // la liste est découpée en pages de 50 par le serveur

// Les niveaux proposés à la création d'un étudiant (modifie cette liste si l'école en a d'autres)
const NIVEAUX_ETUDIANT = ["L1", "L2", "L3", "M1", "M2"];

const LIBELLES_ROLE = {
  etudiant: "Étudiant",
  encadrant: "Encadrant",
  maitre_stage: "Maître de stage",
  admin: "Administrateur",
};

let compteModifie = null; // le compte du formulaire (null : création)
let stageARattacher = null; // le stage du maître de stage à créer (bouton « Créer son compte » d'un dossier), sinon null
let compteDuRole = null; // le compte de la fenêtre « Changer le rôle »
let departements = []; // pour l'admin « ALL » seulement
let entreprises = [];
let filieresProposees = []; // les filières des étudiants actifs du département (liste déroulante de la fenêtre)
let numeroDeChargementDesFilieres = 0; // pour ignorer une réponse arrivée trop tard

// ===================== La liste =====================

// Un compte actif que personne n'a encore averti : jamais connecté, et aucun e-mail d'accès envoyé (comptes importés)
function accesJamaisEnvoyes(compte) {
  return (
    compte.statut === "actif" &&
    compte.acces_envoyes_le === null &&
    compte.derniere_connexion === null
  );
}

function creerBoutonsCompte(compte) {
  const boutons = creerElement("div", "flex flex-wrap items-center gap-2");
  // On ne se désactive pas soi-même, on ne change pas son propre rôle (le serveur refuse aussi)
  if (compte.id === lireUtilisateur().id) {
    boutons.appendChild(
      creerElement(
        "span",
        "font-body text-body-sm text-text-secondary",
        "Votre compte",
      ),
    );
    return boutons;
  }
  boutons.appendChild(
    creerPetitBouton("Modifier", "edit", "secondaire", () =>
      ouvrirFormulaire(compte),
    ),
  );
  boutons.appendChild(
    creerPetitBouton("Rôle", "swap_horiz", "secondaire", () =>
      ouvrirChangementRole(compte),
    ),
  );
  boutons.appendChild(
    creerPetitBouton("Mot de passe", "key", "secondaire", () =>
      confirmerReinitialisation(compte),
    ),
  );

  if (accesJamaisEnvoyes(compte)) {
    boutons.appendChild(
      creerPetitBouton("Envoyer les accès", "mail", "principal", () =>
        confirmerEnvoiDesAcces(compte),
      ),
    );
  }
  if (compte.statut === "actif") {
    boutons.appendChild(
      creerPetitBouton("Désactiver", "block", "danger", () =>
        confirmerActivation(compte, "desactiver"),
      ),
    );
  } else {
    boutons.appendChild(
      creerPetitBouton("Activer", "check_circle", "principal", () =>
        confirmerActivation(compte, "activer"),
      ),
    );
  }
  return boutons;
}

function creerLigneCompte(compte) {
  const ligne = creerLigneDeListe();
  const texte = creerElement("div", "flex flex-col gap-1");
  const haut = creerElement("div", "flex flex-wrap items-center gap-2");
  haut.appendChild(
    creerElement(
      "span",
      "font-label text-label-lg text-text-primary",
      nomComplet(compte.prenom, compte.nom, ""),
    ),
  );
  haut.appendChild(
    creerBadge(LIBELLES_ROLE[compte.role] || compte.role, "enCours"),
  );
  if (compte.statut === "desactive") {
    haut.appendChild(creerBadge("Désactivé", "refuse"));
  }

  if (accesJamaisEnvoyes(compte)) {
    haut.appendChild(creerBadge("Accès non envoyés", "attente"));
  }
  const details = [
    compte.email,
    compte.departement,
    compte.code_permanent,
    compte.entreprise,
  ]
    .filter(Boolean)
    .join(" · ");
  texte.append(
    haut,
    creerElement("span", "font-body text-body-sm text-text-secondary", details),
  );
  ligne.append(texte, creerBoutonsCompte(compte));
  return ligne;
}

// L'adresse de la liste, avec les filtres choisis (le serveur filtre)
// Le département choisi dans le bandeau de l'administration générale est appliqué par le serveur
function construireChemin(page) {
  const parametres = new URLSearchParams();
  parametres.append("page", String(page));
  if (filtreRole.value !== "") {
    parametres.append("role", filtreRole.value);
  }
  if (filtreStatut.value !== "") {
    parametres.append("statut", filtreStatut.value);
  }
  if (champRecherche.value.trim() !== "") {
    parametres.append("recherche", champRecherche.value.trim());
  }
  if (lireDepartementFiltre() !== "") {
    parametres.append("departement_id", lireDepartementFiltre());
  }
  return "/utilisateurs?" + parametres.toString();
}

// Une page de comptes (50 au plus) ; le compteur montre le total, toutes pages comprises
async function chargerPage(page) {
  cacherMessage(alerteOnglet);
  try {
    const reponse = await appelerApi("GET", construireChemin(page));
    // La page demandée n'existe plus (un filtre a changé, un élément a disparu) : on revient à la première
    if (reponse.comptes.length === 0 && reponse.page > 1) {
      await chargerPage(1);
      return;
    }
    pageAffichee = reponse.page;
    viderElement(liste);
    compteur.textContent = reponse.total;
    message.classList.toggle("hidden", reponse.total > 0);
    for (const compte of reponse.comptes) {
      liste.appendChild(creerLigneCompte(compte));
    }
    afficherPagination(zonePagination, reponse, chargerPage);
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

// Après une action sur un compte : on reste sur la même page
export async function chargerUtilisateurs() {
  await chargerPage(pageAffichee);
}

// Un filtre change : on repart de la première page
function rechargerDepuisLaPremierePage() {
  chargerPage(1);
}

// La recherche part 300 ms après la dernière touche, pour ne pas appeler le serveur à chaque lettre
let minuterieRecherche = null;
champRecherche.addEventListener("input", function () {
  clearTimeout(minuterieRecherche);
  minuterieRecherche = setTimeout(rechargerDepuisLaPremierePage, 300);
});
filtreRole.addEventListener("change", rechargerDepuisLaPremierePage);
filtreStatut.addEventListener("change", rechargerDepuisLaPremierePage);

// ===================== Activer, désactiver, mot de passe =====================

function confirmerActivation(compte, action) {
  const desactiver = action === "desactiver";
  demanderConfirmation(
    {
      titre: desactiver ? "Désactiver le compte" : "Activer le compte",
      texte:
        nomComplet(compte.prenom, compte.nom, "") +
        (desactiver
          ? " ne pourra plus se connecter."
          : " pourra de nouveau se connecter."),
      bouton: desactiver ? "Désactiver" : "Activer",
      motif: "aucun",
    },
    async function () {
      await appelerApi("PUT", "/utilisateurs/" + compte.id + "/" + action, {});
      await chargerUtilisateurs();
    },
  );
}

// Le mot de passe provisoire n'est montré qu'UNE fois, même si l'e-mail est parti : si l'e-mail n'arrive pas,
// l'admin le transmet lui-même. accesEnvoyes : true si le serveur a envoyé l'e-mail des accès.
// precision : une phrase à ajouter à la fin ("" s'il n'y a rien à ajouter).
function montrerMotDePasse(compte, motDePasse, accesEnvoyes, precision) {
  const personne =
    nomComplet(compte.prenom, compte.nom, "") + " (" + compte.email + ")";
  let texte =
    "Un e-mail avec ce mot de passe a été envoyé à " +
    personne +
    ". Gardez-le seulement au cas où l'e-mail n'arriverait pas : il ne sera plus affiché.";
  if (!accesEnvoyes) {
    texte =
      "L'e-mail n'a pas pu partir : transmettez ce mot de passe à " +
      personne +
      ". Il ne sera plus affiché : à la première connexion, la personne en choisira un nouveau.";
  }
  document.getElementById("texte-mot-de-passe").textContent = texte + precision;
  document.getElementById("valeur-mot-de-passe").textContent = motDePasse;
  ouvrirFenetre("fenetre-mot-de-passe");
}

function confirmerReinitialisation(compte) {
  demanderConfirmation(
    {
      titre: "Réinitialiser le mot de passe",
      texte:
        "Un nouveau mot de passe provisoire sera créé pour " +
        nomComplet(compte.prenom, compte.nom, "") +
        ". L'ancien ne marchera plus.",
      bouton: "Réinitialiser",
      motif: "aucun",
    },
    async function () {
      const resultat = await appelerApi(
        "PUT",
        "/utilisateurs/" + compte.id + "/mot-de-passe",
        {},
      );
      montrerMotDePasse(
        compte,
        resultat.mot_de_passe_provisoire,
        resultat.acces_envoyes,
        "",
      );
    },
  );
}

// ===================== Envoyer les accès par e-mail =====================

// Un compte : le serveur crée un nouveau mot de passe provisoire et l'envoie par e-mail
function confirmerEnvoiDesAcces(compte) {
  demanderConfirmation(
    {
      titre: "Envoyer les accès",
      texte:
        "Un nouveau mot de passe provisoire sera créé pour " +
        nomComplet(compte.prenom, compte.nom, "") +
        " et envoyé à " +
        compte.email +
        ".",
      bouton: "Envoyer",
      motif: "aucun",
    },
    async function () {
      const resultat = await appelerApi(
        "PUT",
        "/utilisateurs/" + compte.id + "/envoyer-acces",
        {},
      );
      await chargerUtilisateurs();
      if (resultat.acces_envoyes) {
        afficherSucces(alerteOnglet, "Accès envoyés à " + compte.email + ".");
      } else {
        afficherErreur(
          alerteOnglet,
          "L'e-mail n'a pas pu partir. Utilisez « Mot de passe » : il s'affiche, et vous le transmettez vous-même.",
        );
      }
    },
  );
}

// Les comptes importés : 200 au plus par clic (le serveur limite), « restants » dit combien il en reste
function confirmerEnvoiAuxComptesImportes() {
  demanderConfirmation(
    {
      titre: "Envoyer les accès aux comptes importés",
      texte:
        "Chaque compte actif qui ne s'est jamais connecté et n'a jamais reçu ses accès recevra un nouveau mot de passe provisoire par e-mail. 200 comptes au plus par clic : cliquez de nouveau s'il en reste.",
      bouton: "Envoyer",
      motif: "aucun",
    },
    async function () {
      const resultat = await appelerApi(
        "POST",
        "/utilisateurs/envoyer-acces-importes",
        {},
      );
      await chargerUtilisateurs();
      let texte = resultat.envoyes + " envoyé(s)";
      if (resultat.echecs > 0) {
        texte += ", " + resultat.echecs + " échec(s)";
      }
      texte += ", " + resultat.restants + " restant(s)";
      if (resultat.restants > 0) {
        texte += " : cliquez de nouveau.";
      } else {
        texte += ".";
      }
      if (resultat.echecs > 0) {
        afficherErreur(alerteOnglet, texte);
      } else {
        afficherSucces(alerteOnglet, texte);
      }
    },
  );
}

document
  .getElementById("bouton-envoyer-acces-importes")
  .addEventListener("click", confirmerEnvoiAuxComptesImportes);

// ===================== Les listes des formulaires =====================

async function chargerListesDesFormulaires() {
  if (entreprises.length === 0) {
    entreprises = await appelerApi("GET", "/entreprises");
  }
  if (estAdministrationGenerale() && departements.length === 0) {
    departements = await appelerApi("GET", "/departements");
  }
}

// Les départements proposés : « ALL » seulement pour un compte admin
function remplirDepartements(select, role) {
  const proposes = departements.filter(
    (departement) => departement.nom !== "ALL" || role === "admin",
  );
  remplirListeDeroulante(
    select,
    "Choisir le département",
    proposes,
    (departement) => departement.nom,
    (departement) => departement.id,
  );
}

function remplirEntreprises(select) {
  remplirListeDeroulante(
    select,
    "Choisir l'entreprise",
    entreprises,
    (entreprise) => entreprise.raison_sociale,
    (entreprise) => entreprise.id,
  );
}

// ===================== Créer ou modifier un compte =====================

const blocDepartement = document.getElementById("bloc-departement-utilisateur");
const champDepartement = document.getElementById(
  "champ-departement-utilisateur",
);
const zoneRoles = document.getElementById("choix-roles");
const sousTitreFormulaire = document.getElementById("sous-titre-utilisateur");

function roleChoisi() {
  const caseCochee = zoneRoles.querySelector("input:checked");
  return caseCochee === null ? "" : caseCochee.value;
}

// ----- La filière d'un étudiant : une liste déroulante -----
// La liste vient du serveur : les filières des étudiants actifs du département (GET /api/campagnes/filieres).
// « Autre filière… » ouvre un champ de texte : sans lui, on ne pourrait pas créer le premier étudiant d'une nouvelle filière.
const VALEUR_AUTRE_FILIERE = "__autre__";
const champFiliere = document.getElementById("champ-filiere");
const champFiliereAutre = document.getElementById("champ-filiere-autre");

// Le champ de texte « Autre filière… » n'est visible que si cette option est choisie
function afficherChampFiliereAutre() {
  champFiliereAutre.classList.toggle(
    "hidden",
    champFiliere.value !== VALEUR_AUTRE_FILIERE,
  );
}

// Remplit la liste. filiereASelectionner : celle à choisir d'office (modification d'un compte), "" sinon.
function remplirFilieres(filiereASelectionner) {
  const filieres = filieresProposees.slice();
  // Un compte désactivé peut avoir une filière que plus aucun étudiant actif n'a : on la propose quand même
  if (filiereASelectionner !== "" && !filieres.includes(filiereASelectionner)) {
    filieres.push(filiereASelectionner);
    filieres.sort((a, b) => a.localeCompare(b, "fr"));
  }
  remplirListeDeroulante(
    champFiliere,
    "Choisir la filière",
    filieres,
    (filiere) => filiere,
    (filiere) => filiere,
  );
  const autre = creerElement("option", "", "Autre filière…");
  autre.value = VALEUR_AUTRE_FILIERE;
  champFiliere.appendChild(autre);
  champFiliere.value = filiereASelectionner;
  champFiliereAutre.value = "";
  afficherChampFiliereAutre();
}

// Les filières du département : celui de l'admin, ou celui que l'admin « ALL » a choisi (aucun choix : rien à proposer)
async function lireFilieresDuDepartement() {
  if (!estAdministrationGenerale()) {
    const valeurs = await appelerApi("GET", "/campagnes/filieres");
    return valeurs.filieres;
  }
  if (champDepartement.value === "") {
    return [];
  }
  const valeurs = await appelerApi(
    "GET",
    "/campagnes/filieres?departement_id=" + champDepartement.value,
  );
  return valeurs.filieres;
}

async function chargerFilieres(filiereASelectionner) {
  numeroDeChargementDesFilieres += 1;
  const monNumero = numeroDeChargementDesFilieres;
  let filieres = [];
  try {
    filieres = await lireFilieresDuDepartement();
  } catch (err) {
    // Sans la liste, « Autre filière… » permet quand même de taper la filière
    console.error("Filières non chargées", err);
  }
  if (monNumero !== numeroDeChargementDesFilieres) {
    return;
  }
  filieresProposees = filieres;
  remplirFilieres(filiereASelectionner);
}

// La filière choisie dans la liste, ou celle écrite dans « Autre filière… »
function lireFiliere() {
  if (champFiliere.value === VALEUR_AUTRE_FILIERE) {
    return lireTexte("champ-filiere-autre");
  }
  return champFiliere.value.trim();
}

champFiliere.addEventListener("change", afficherChampFiliereAutre);
// L'admin « ALL » change de département : les filières proposées changent
champDepartement.addEventListener("change", () => chargerFilieres(""));

// Montre le profil du rôle choisi (code permanent pour un étudiant, entreprise pour un maître de stage…)
function afficherProfil() {
  const role = roleChoisi();
  document
    .getElementById("profil-etudiant")
    .classList.toggle("hidden", role !== "etudiant");
  document
    .getElementById("profil-encadrant")
    .classList.toggle("hidden", role !== "encadrant");
  document
    .getElementById("profil-maitre-stage")
    .classList.toggle("hidden", role !== "maitre_stage");
  const montrerDepartement =
    estAdministrationGenerale() && role !== "" && role !== "maitre_stage";
  blocDepartement.classList.toggle("hidden", !montrerDepartement);
  if (montrerDepartement) {
    const valeur = champDepartement.value;
    remplirDepartements(champDepartement, role);
    champDepartement.value = valeur;
  }
}

// Une case à cocher ronde par rôle. Quand on modifie un compte, le rôle ne change pas ici (fenêtre « Rôle »).
function remplirRoles(roleActuel) {
  viderElement(zoneRoles);
  for (const role of Object.keys(LIBELLES_ROLE)) {
    const etiquette = creerElement(
      "label",
      "inline-flex items-center gap-2 font-body text-body-md text-text-primary",
    );
    const caseRole = creerElement("input", "");
    caseRole.type = "radio";
    caseRole.name = "role-utilisateur";
    caseRole.value = role;
    caseRole.checked = role === roleActuel;
    caseRole.disabled = roleActuel !== "" && role !== roleActuel;
    caseRole.addEventListener("change", afficherProfil);
    etiquette.append(caseRole, creerElement("span", "", LIBELLES_ROLE[role]));
    zoneRoles.appendChild(etiquette);
  }
}

// La liste des niveaux. Si le compte a un niveau qui n'est pas dans la liste (ancien compte, import), on le garde
function remplirNiveaux(niveauActuel) {
  const niveaux = NIVEAUX_ETUDIANT.slice();
  if (niveauActuel && !niveaux.includes(niveauActuel)) {
    niveaux.push(niveauActuel);
  }
  remplirListeDeroulante(
    document.getElementById("champ-niveau"),
    "Choisir le niveau",
    niveaux,
    (niveau) => niveau,
    (niveau) => niveau,
  );
}

function remplirChamps(compte) {
  document.getElementById("champ-nom-utilisateur").value = compte.nom;
  document.getElementById("champ-prenom-utilisateur").value = compte.prenom;
  document.getElementById("champ-email-utilisateur").value = compte.email;
  document.getElementById("champ-telephone-utilisateur").value =
    compte.telephone || "";
  document.getElementById("champ-code-permanent").value = compte.code_permanent || "";
  document.getElementById("champ-niveau").value = compte.niveau || "";
  document.getElementById("champ-specialite").value = compte.specialite || "";
  document.getElementById("champ-entreprise-utilisateur").value =
    compte.entreprise_id || "";
  document.getElementById("champ-fonction").value = compte.fonction || "";
  champDepartement.value = compte.departement_id || "";
}

// compte : celui à modifier, ou null pour en créer un
async function ouvrirFormulaire(compte) {
  compteModifie = compte;
  stageARattacher = null;
  sousTitreFormulaire.textContent = "";
  ouvrirFenetre("fenetre-utilisateur");
  document.getElementById("titre-utilisateur").textContent =
    compte === null ? "Nouvel utilisateur" : "Modifier le compte";
  try {
    await chargerListesDesFormulaires();
  } catch (err) {
    afficherErreur(document.getElementById("alerte-utilisateur"), err.message);
  }
  remplirEntreprises(document.getElementById("champ-entreprise-utilisateur"));
  remplirNiveaux(compte === null ? "" : compte.niveau);
  remplirRoles(compte === null ? "" : compte.role);
  if (estAdministrationGenerale()) {
    remplirDepartements(
      champDepartement,
      compte === null ? "admin" : compte.role,
    );
  }
  if (compte !== null) {
    remplirChamps(compte);
  }
  afficherProfil();
  chargerFilieres(compte === null ? "" : compte.filiere || "");
}

// L'étudiant saisit le nom complet dans un seul champ : on propose le dernier mot comme nom de famille
// (« Mame Diarra Fall » : prénom « Mame Diarra », nom « Fall »). L'admin vérifie avant d'enregistrer.
function separerNomComplet(texte) {
  const mots = (texte || "").trim().split(/\s+/);
  const nom = mots.pop();
  return { prenom: mots.join(" "), nom: nom };
}

// Depuis un dossier de stage : le même formulaire, rempli avec les coordonnées saisies par l'étudiant.
// dossier : la réponse de GET /stages/:id
export async function ouvrirCreationMaitreStage(dossier) {
  // On relit les entreprises : celle du stage vient peut-être d'être validée
  entreprises = [];
  await ouvrirFormulaire(null);
  const identite = separerNomComplet(dossier.maitre_stage.nom);
  remplirRoles("maitre_stage");
  remplirChamps({
    nom: identite.nom,
    prenom: identite.prenom,
    email: dossier.maitre_stage.email || "",
    telephone: dossier.maitre_stage.telephone,
    fonction: dossier.maitre_stage.fonction,
    entreprise_id: dossier.entreprise.id,
  });
  afficherProfil();
  sousTitreFormulaire.textContent =
    "Coordonnées saisies par l'étudiant : vérifiez surtout le prénom et le nom. Le compte sera rattaché au stage.";
  stageARattacher = dossier.id;
}

// Rattache au stage le compte qui vient d'être créé. Le compte existe déjà : si le rattachement échoue, on ne lève
// pas d'erreur (l'admin enregistrerait une deuxième fois), on renvoie une phrase à afficher avec le mot de passe.
async function rattacherNouveauCompte(stageId, compte) {
  try {
    await appelerApi("PUT", "/stages/" + stageId + "/maitre-stage", {
      maitre_stage_id: compte.id,
    });
  } catch (err) {
    return (
      " Attention, le compte n'a pas été rattaché au stage : " +
      err.message +
      " Utilisez « Rattacher un compte » dans le dossier."
    );
  }
  try {
    await rechargerDossier();
  } catch (err) {
    return " Le compte est rattaché au stage. Fermez puis rouvrez le dossier pour le voir à jour.";
  }
  return " Le compte est rattaché au stage.";
}

function lireTexte(id) {
  return document.getElementById(id).value.trim();
}

function lireFormulaire() {
  const corps = {
    nom: lireTexte("champ-nom-utilisateur"),
    prenom: lireTexte("champ-prenom-utilisateur"),
    email: lireTexte("champ-email-utilisateur"),
    telephone: lireTexte("champ-telephone-utilisateur"),
    role: roleChoisi(),
    code_permanent: lireTexte("champ-code-permanent"),
    filiere: lireFiliere(),
    niveau: lireTexte("champ-niveau"),
    specialite: lireTexte("champ-specialite"),
    fonction: lireTexte("champ-fonction"),
  };
  const entrepriseId = document.getElementById(
    "champ-entreprise-utilisateur",
  ).value;
  if (entrepriseId !== "") {
    corps.entreprise_id = Number(entrepriseId);
  }
  if (estAdministrationGenerale() && champDepartement.value !== "") {
    corps.departement_id = Number(champDepartement.value);
  }
  return corps;
}

brancherFormulaire("utilisateur", async function () {
  const corps = lireFormulaire();
  if (corps.role === "") {
    throw new Error("Choisissez le rôle du compte.");
  }
  if (corps.role === "etudiant" && corps.filiere === "") {
    throw new Error(
      champFiliere.value === VALEUR_AUTRE_FILIERE
        ? "Saisissez le nom de la nouvelle filière."
        : "Choisissez la filière de l'étudiant.",
    );
  }

  if (compteModifie !== null) {
    await appelerApi("PUT", "/utilisateurs/" + compteModifie.id, corps);
    await chargerUtilisateurs();
    return;
  }
  const resultat = await appelerApi("POST", "/utilisateurs", corps);
  await chargerUtilisateurs();
  let precision = "";
  if (stageARattacher !== null) {
    precision = await rattacherNouveauCompte(
      stageARattacher,
      resultat.utilisateur,
    );
  }
  montrerMotDePasse(
    resultat.utilisateur,
    resultat.mot_de_passe_provisoire,
    resultat.acces_envoyes,
    precision,
  );
});
document
  .getElementById("bouton-nouvel-utilisateur")
  .addEventListener("click", () => ouvrirFormulaire(null));

// ===================== Changer le rôle =====================

const champNouveauRole = document.getElementById("champ-nouveau-role");
const champRoleDepartement = document.getElementById("champ-role-departement");

// Les champs que le nouveau rôle demande au serveur
function afficherChampsDuRole() {
  const role = champNouveauRole.value;
  document
    .getElementById("bloc-role-code-permanent")
    .classList.toggle("hidden", role !== "etudiant");
  document
    .getElementById("bloc-role-entreprise")
    .classList.toggle("hidden", role !== "maitre_stage");
  const montrerDepartement =
    estAdministrationGenerale() && role !== "" && role !== "maitre_stage";
  document
    .getElementById("bloc-role-departement")
    .classList.toggle("hidden", !montrerDepartement);
  if (montrerDepartement) {
    remplirDepartements(champRoleDepartement, role);
  }
}

async function ouvrirChangementRole(compte) {
  compteDuRole = compte;
  ouvrirFenetre("fenetre-role");
  document.getElementById("sous-titre-role").textContent =
    nomComplet(compte.prenom, compte.nom, "") +
    " · " +
    LIBELLES_ROLE[compte.role];
  // Seul l'admin « ALL » donne le rôle admin à un compte existant (le serveur refuse sinon)
  const roles = Object.keys(LIBELLES_ROLE).filter(
    (role) =>
      role !== compte.role && (role !== "admin" || estAdministrationGenerale()),
  );
  remplirListeDeroulante(
    champNouveauRole,
    "Choisir le rôle",
    roles,
    (role) => LIBELLES_ROLE[role],
    (role) => role,
  );
  try {
    await chargerListesDesFormulaires();
  } catch (err) {
    afficherErreur(document.getElementById("alerte-role"), err.message);
  }
  remplirEntreprises(document.getElementById("champ-role-entreprise"));
  afficherChampsDuRole();
}

champNouveauRole.addEventListener("change", afficherChampsDuRole);

brancherFormulaire("role", async function () {
  const corps = {
    role: champNouveauRole.value,
    code_permanent: document.getElementById("champ-role-code-permanent").value.trim(),
  };
  if (corps.role === "") {
    throw new Error("Choisissez le nouveau rôle.");
  }
  const entrepriseId = document.getElementById("champ-role-entreprise").value;
  if (entrepriseId !== "") {
    corps.entreprise_id = Number(entrepriseId);
  }
  if (champRoleDepartement.value !== "") {
    corps.departement_id = Number(champRoleDepartement.value);
  }
  await appelerApi("PUT", "/utilisateurs/" + compteDuRole.id + "/role", corps);
  await chargerUtilisateurs();
});
