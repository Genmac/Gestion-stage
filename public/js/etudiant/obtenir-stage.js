// L'onglet « Obtenir un stage » et ses trois fenêtres :
//   - « Déclarer mon stage »        (maquette declarer_stage)       → POST /api/stages (multipart)
//   - « Proposer une entreprise »   (maquette proposer_entreprise)  → POST /api/entreprises
//   - « Entreprises » (tiroir à droite, avec recherche)             → GET /api/entreprises?recherche=…
// Les campagnes et « Mes candidatures » de cet onglet sont dans campagnes.js.

import {
  appelerApi,
  envoyerFichier,
  telechargerFichier,
} from "../commun/api.js";
import {
  creerElement,
  viderElement,
  formaterDate,
  afficherErreur,
  afficherSucces,
  cacherMessage,
  ouvrirFenetre,
  fermerFenetre,
  decrireLieu,
  listerAnneesPossibles,
} from "../commun/outils.js";
import {
  LIBELLES_STAGE,
  TONS_STAGE,
  remplacerBadge,
  dateDuJour,
} from "./libelles.js";
import { lireContexte, peutDeclarerUnStage } from "./contexte.js";

const ID_DECLARER = "fenetre-declarer-stage";
const ID_PROPOSER = "fenetre-proposer-entreprise";
const ID_ENTREPRISES = "fenetre-entreprises";
const ID_SUPPRIMER = "fenetre-supprimer-stage";

// Les statuts de convention qui permettent encore de supprimer un stage déclaré par erreur
// (mêmes règles que le serveur, décidées le 21 décembre) : le maître de stage n'a pas encore confirmé.
const STATUTS_CONVENTION_AVANT_CONFIRMATION = ["brouillon", "soumise", "a_corriger"];

let rafraichirPage = null;
let entreprisesValidees = []; // la liste du serveur
let entreprisesProposees = []; // celles que l'étudiant vient de proposer (statut « à valider », absentes de la liste du serveur)
let entrepriseDesMaitres = null; // l'entreprise dont on a chargé les maîtres de stage

function element(id) {
  return document.getElementById(id);
}

function zoneErreur(idFenetre) {
  return document.querySelector("#" + idFenetre + ' [role="alert"]');
}

function creerOption(valeur, texte) {
  const option = creerElement("option", "", texte);
  option.value = valeur;
  return option;
}

// ===================== DÉCLARER MON STAGE =====================

function libelleEntreprise(entreprise) {
  let libelle = entreprise.raison_sociale;
  const lieu = decrireLieu(entreprise.ville, entreprise.pays);
  if (lieu !== "") {
    libelle += " — " + lieu;
  }
  if (entreprise.statut === "a_valider") {
    libelle += " (à valider)";
  }
  return libelle;
}

function toutesLesEntreprises() {
  const ids = entreprisesValidees.map(function (entreprise) {
    return entreprise.id;
  });
  const enPlus = entreprisesProposees.filter(function (entreprise) {
    return !ids.includes(entreprise.id);
  });
  return entreprisesValidees.concat(enPlus);
}

// Remplit la liste déroulante selon le texte de recherche. idASelectionner : une entreprise à choisir d'office.
function remplirListeEntreprises(idASelectionner) {
  const select = element("declarer-entreprise");
  let precedent = select.value;
  if (idASelectionner !== null) {
    precedent = String(idASelectionner);
  }
  const filtre = element("declarer-recherche").value.trim().toLowerCase();

  viderElement(select);
  select.append(creerOption("", "Choisir une entreprise"));
  for (const entreprise of toutesLesEntreprises()) {
    if (
      filtre === "" ||
      entreprise.raison_sociale.toLowerCase().includes(filtre)
    ) {
      select.append(
        creerOption(String(entreprise.id), libelleEntreprise(entreprise)),
      );
    }
  }

  // Une seule option (« Choisir une entreprise ») : la recherche ne donne rien
  element("declarer-aucune-entreprise").classList.toggle(
    "hidden",
    filtre === "" || select.options.length > 1,
  );

  select.value = precedent;
  if (select.selectedIndex === -1) {
    select.selectedIndex = 0;
  }
  chargerMaitresStage();
}

// Les maîtres de stage qui ont un compte dans l'entreprise choisie
async function chargerMaitresStage() {
  const entrepriseId = element("declarer-entreprise").value;
  if (entrepriseId === entrepriseDesMaitres) {
    return;
  }
  entrepriseDesMaitres = entrepriseId;

  let maitres = [];
  if (entrepriseId !== "") {
    try {
      maitres = await appelerApi(
        "GET",
        "/entreprises/" + entrepriseId + "/maitres-stage",
      );
    } catch (err) {
      maitres = [];
    }
  }
  // Si l'étudiant a changé d'entreprise pendant l'attente, cette réponse est périmée
  if (entrepriseId !== entrepriseDesMaitres) {
    return;
  }
  remplirMaitresStage(maitres, entrepriseId !== "");
}

function remplirMaitresStage(maitres, uneEntrepriseEstChoisie) {
  const select = element("declarer-maitre");
  viderElement(select);
  for (const maitre of maitres) {
    let libelle = maitre.prenom + " " + maitre.nom;
    if (maitre.fonction) {
      libelle += " — " + maitre.fonction;
    }
    select.append(creerOption(String(maitre.utilisateur_id), libelle));
  }

  const aDesComptes = maitres.length > 0;
  element("declarer-choix-compte").disabled = !aDesComptes;
  element("declarer-aucun-maitre").classList.toggle(
    "hidden",
    aDesComptes || !uneEntrepriseEstChoisie,
  );
  if (aDesComptes) {
    element("declarer-choix-compte").checked = true;
  } else {
    element("declarer-choix-sans-compte").checked = true;
  }
  afficherBlocMaitreStage();
}

// Montre soit la liste des comptes, soit les champs nom / e-mail / téléphone
function afficherBlocMaitreStage() {
  const avecCompte = element("declarer-choix-compte").checked;
  element("declarer-bloc-compte").classList.toggle("hidden", !avecCompte);
  element("declarer-bloc-sans-compte").classList.toggle("hidden", avecCompte);
}

// La liste des années, sans valeur choisie d'office : l'étudiant doit choisir (le serveur l'exige)
function remplirListeAnnees() {
  const select = element("declarer-annee");
  viderElement(select);
  select.append(creerOption("", "Choisir l'année"));
  for (const annee of listerAnneesPossibles()) {
    select.append(creerOption(annee, annee));
  }
}

export async function ouvrirDeclaration() {
  remplirListeAnnees();
  element("declarer-date").max = dateDuJour(); // pas dans le futur (le serveur le vérifie aussi)
  element("declarer-recherche").value = "";
  element("declarer-nom-fichier").textContent = "PDF ou image, 10 Mo max";
  entrepriseDesMaitres = null;
  ouvrirFenetre(ID_DECLARER);
  try {
    entreprisesValidees = await appelerApi("GET", "/entreprises");
    remplirListeEntreprises(null);
  } catch (err) {
    afficherErreur(zoneErreur(ID_DECLARER), err.message);
  }
}

// Lit et vérifie le formulaire. Renvoie { erreur } ou { donnees } (un FormData prêt à envoyer).
function lireFormulaireDeclaration() {
  const anneeUniversitaire = element("declarer-annee").value;
  const entrepriseId = element("declarer-entreprise").value;
  const poste = element("declarer-poste").value.trim();
  const dateAcceptation = element("declarer-date").value;
  const fichier = element("declarer-fichier").files[0];
  const avecCompte = element("declarer-choix-compte").checked;

  if (entrepriseId === "") {
    return { erreur: "Choisissez l'entreprise." };
  }
  if (anneeUniversitaire === "") {
    return { erreur: "Choisissez l'année universitaire du stage." };
  }
  if (poste === "" || poste.length > 150) {
    return { erreur: "Le poste est obligatoire (150 caractères au plus)." };
  }
  if (dateAcceptation === "") {
    return { erreur: "La date d'acceptation est obligatoire." };
  }
  if (dateAcceptation > dateDuJour()) {
    return { erreur: "La date d'acceptation ne peut pas être dans le futur." };
  }
  if (fichier === undefined) {
    return { erreur: "La preuve d'acceptation est obligatoire." };
  }

  const donnees = new FormData();
  donnees.append("annee_universitaire", anneeUniversitaire);
  donnees.append("entreprise_id", entrepriseId);
  donnees.append("poste", poste);
  donnees.append("date_acceptation", dateAcceptation);
  donnees.append("fichier", fichier);

  if (avecCompte) {
    donnees.append("maitre_stage_id", element("declarer-maitre").value);
    return { donnees: donnees };
  }

  const nom = element("declarer-ms-nom").value.trim();
  const email = element("declarer-ms-email").value.trim();
  const telephone = element("declarer-ms-telephone").value.trim();
  if (nom === "" || email === "") {
    return { erreur: "Indiquez le nom et l'e-mail de votre maître de stage." };
  }
  donnees.append("ms_nom", nom);
  donnees.append("ms_email", email);
  if (telephone !== "") {
    donnees.append("ms_telephone", telephone);
  }
  return { donnees: donnees };
}

async function envoyerDeclaration(evenement) {
  evenement.preventDefault();
  const zone = zoneErreur(ID_DECLARER);
  cacherMessage(zone);

  const lecture = lireFormulaireDeclaration();
  if (lecture.erreur !== undefined) {
    afficherErreur(zone, lecture.erreur);
    return;
  }

  const bouton = element("declarer-envoyer");
  bouton.disabled = true;
  try {
    await envoyerFichier("/stages", lecture.donnees);
    fermerFenetre(ID_DECLARER);
    await rafraichirPage();
  } catch (err) {
    afficherErreur(zone, err.message);
  } finally {
    bouton.disabled = false;
  }
}

// ===================== PROPOSER UNE ENTREPRISE =====================

function lireFormulairePropositon() {
  const corps = {
    raison_sociale: element("proposer-nom").value.trim(),
    secteur_activite: element("proposer-secteur").value.trim(),
  };
  // Les champs facultatifs ne sont envoyés que s'ils sont remplis
  const facultatifs = [
    ["adresse", "proposer-adresse"],
    ["ville", "proposer-ville"],
    ["pays", "proposer-pays"],
    ["email", "proposer-email"],
    ["telephone", "proposer-telephone"],
  ];
  for (const [champ, idElement] of facultatifs) {
    const valeur = element(idElement).value.trim();
    if (valeur !== "") {
      corps[champ] = valeur;
    }
  }
  return corps;
}

// Le message affiché dans la fenêtre « Déclarer » une fois l'entreprise proposée
function messageApresProposition(resultat) {
  let message =
    "Entreprise « " +
    resultat.entreprise.raison_sociale +
    " » proposée : l'administration doit la valider, mais vous pouvez déjà déclarer votre stage.";
  if (resultat.entreprisesSimilaires.length > 0) {
    const noms = resultat.entreprisesSimilaires.map(function (entreprise) {
      return entreprise.raison_sociale;
    });
    message +=
      " Attention, une entreprise au nom similaire existe déjà : " +
      noms.join(", ") +
      ".";
  }
  return message;
}

async function envoyerProposition(evenement) {
  evenement.preventDefault();
  const zone = zoneErreur(ID_PROPOSER);
  cacherMessage(zone);

  const corps = lireFormulairePropositon();
  if (corps.raison_sociale === "" || corps.secteur_activite === "") {
    afficherErreur(zone, "Le nom et le secteur d'activité sont obligatoires.");
    return;
  }

  const bouton = element("proposer-envoyer");
  bouton.disabled = true;
  try {
    // La proposition est acceptée même s'il existe un doublon : le serveur renvoie alors la liste des noms proches
    const resultat = await appelerApi("POST", "/entreprises", corps);
    const nouvelle = resultat.entreprise;
    entreprisesProposees.push({
      id: nouvelle.id,
      raison_sociale: nouvelle.raison_sociale,
      ville: nouvelle.ville,
      pays: nouvelle.pays,
      statut: "a_valider",
    });
    fermerFenetre(ID_PROPOSER);

    // On revient dans « Déclarer mon stage » avec la nouvelle entreprise choisie
    element("declarer-recherche").value = "";
    remplirListeEntreprises(nouvelle.id);
    afficherSucces(zoneErreur(ID_DECLARER), messageApresProposition(resultat));
  } catch (err) {
    afficherErreur(zone, err.message);
  } finally {
    bouton.disabled = false;
  }
}

// ===================== LE TIROIR « ENTREPRISES » =====================

function creerCarteEntreprise(entreprise) {
  const carte = creerElement(
    "div",
    "p-4 rounded-lg border border-border-subtle bg-background",
  );
  carte.append(
    creerElement(
      "p",
      "font-label text-label-lg text-text-primary",
      entreprise.raison_sociale,
    ),
  );
  const details = [
    entreprise.secteur_activite,
    decrireLieu(entreprise.ville, entreprise.pays),
  ]
    .filter(Boolean)
    .join(" · ");
  if (details !== "") {
    carte.append(
      creerElement("p", "font-body text-body-sm text-text-secondary", details),
    );
  }
  return carte;
}

async function chargerListeEntreprises(recherche) {
  const liste = element("entreprises-liste");
  let chemin = "/entreprises";
  if (recherche !== "") {
    chemin += "?recherche=" + encodeURIComponent(recherche);
  }
  try {
    const entreprises = await appelerApi("GET", chemin);
    viderElement(liste);
    if (entreprises.length === 0) {
      liste.append(
        creerElement(
          "p",
          "font-body text-body-sm text-text-secondary",
          "Aucune entreprise trouvée.",
        ),
      );
    }
    for (const entreprise of entreprises) {
      liste.append(creerCarteEntreprise(entreprise));
    }
  } catch (err) {
    afficherErreur(zoneErreur(ID_ENTREPRISES), err.message);
  }
}

function ouvrirEntreprises() {
  cacherMessage(zoneErreur(ID_ENTREPRISES));
  ouvrirFenetre(ID_ENTREPRISES);
  chargerListeEntreprises("");
}

// ===================== SUPPRIMER UN STAGE DÉCLARÉ PAR ERREUR =====================

// Le bouton ne s'affiche que si le serveur l'accepterait : stage encore déclaré, déclaré par l'étudiant
// lui-même (pas créé par l'école après une campagne), convention absente ou pas encore confirmée.
function peutSupprimerLeStage(ctx) {
  if (ctx.stage.statut !== "declare" || ctx.stage.origine !== "individuelle") {
    return false;
  }
  if (ctx.convention === null) {
    return true;
  }
  return STATUTS_CONVENTION_AVANT_CONFIRMATION.includes(ctx.convention.statut);
}

function ouvrirSuppression() {
  const stage = lireContexte().stage;
  element("supprimer-stage-nom").textContent =
    stage.entreprise.raison_sociale + " — " + stage.poste + " (" + stage.annee_universitaire + ")";
  ouvrirFenetre(ID_SUPPRIMER);
}

async function confirmerSuppression(evenement) {
  evenement.preventDefault();
  const zone = zoneErreur(ID_SUPPRIMER);
  cacherMessage(zone);
  const bouton = element("supprimer-stage-confirmer");
  bouton.disabled = true;
  try {
    await appelerApi("DELETE", "/stages/" + lireContexte().stage.id + "/declaration");
    fermerFenetre(ID_SUPPRIMER);
    await rafraichirPage();
    afficherSucces(element("message-page"), "Le stage a été supprimé. Vous pouvez en déclarer un autre.");
  } catch (err) {
    afficherErreur(zone, err.message);
  } finally {
    bouton.disabled = false;
  }
}

// ===================== L'ONGLET =====================

// Affiche la carte du stage affiché (s'il y en a un), et la carte « Déclarer » si l'étudiant peut en déclarer un :
// les deux à la fois quand son stage est clôturé (il peut alors en déclarer un nouveau).
export function chargerObtenirStage(ctx) {
  const stage = ctx.stage;
  element("carte-declarer").classList.toggle("hidden", !peutDeclarerUnStage(ctx));
  element("carte-stage-declare").classList.toggle("hidden", stage === null);
  if (stage === null) {
    element("bouton-declarer-texte").textContent = "Déclarer mon stage";
    return;
  }
  element("bouton-declarer-texte").textContent = "Déclarer un nouveau stage";

  element("stage-declare-titre").textContent =
    stage.entreprise.raison_sociale + " — " + stage.poste;
  element("stage-declare-date").textContent =
    "Accepté le " +
    formaterDate(stage.date_acceptation) +
    " · " +
    stage.annee_universitaire;
  remplacerBadge(
    element("stage-declare-statut"),
    LIBELLES_STAGE[stage.statut],
    TONS_STAGE[stage.statut],
  );

  const preuve = stage.documents.find(function (doc) {
    return doc.type === "preuve_acceptation";
  });
  element("stage-declare-preuve").classList.toggle(
    "hidden",
    preuve === undefined,
  );
  element("bouton-supprimer-stage").classList.toggle(
    "hidden",
    !peutSupprimerLeStage(ctx),
  );

  let texteBouton = "Créer ma convention";
  if (ctx.convention !== null) {
    texteBouton = "Voir ma convention";
  }
  // Seulement le texte : l'icône du bouton reste
  element("bouton-creer-convention-texte").textContent = texteBouton;
}

// À appeler une fois (page.js) : branche les boutons et les formulaires
export function initialiserObtenirStage(rafraichir) {
  rafraichirPage = rafraichir;

  element("bouton-declarer").addEventListener("click", ouvrirDeclaration);
  element("bouton-voir-entreprises").addEventListener(
    "click",
    ouvrirEntreprises,
  );
  element("bouton-creer-convention").addEventListener("click", function () {
    window.location.hash = "convention";
  });

  // La preuve d'acceptation se télécharge avec le jeton : jamais un simple lien
  element("stage-declare-preuve").addEventListener("click", async function () {
    const stage = lireContexte().stage;
    const preuve = stage.documents.find(function (doc) {
      return doc.type === "preuve_acceptation";
    });
    try {
      await telechargerFichier("/documents/" + preuve.id, preuve.nom_original);
    } catch (err) {
      afficherErreur(element("message-page"), err.message);
    }
  });

  // Fenêtre « Supprimer ce stage » (stage déclaré par erreur)
  element("bouton-supprimer-stage").addEventListener("click", ouvrirSuppression);
  element("formulaire-supprimer-stage").addEventListener("submit", confirmerSuppression);

  // Fenêtre « Déclarer »
  element("formulaire-declarer").addEventListener("submit", envoyerDeclaration);
  element("declarer-recherche").addEventListener("input", function () {
    remplirListeEntreprises(null);
  });
  element("declarer-entreprise").addEventListener(
    "change",
    chargerMaitresStage,
  );
  element("declarer-choix-compte").addEventListener(
    "change",
    afficherBlocMaitreStage,
  );
  element("declarer-choix-sans-compte").addEventListener(
    "change",
    afficherBlocMaitreStage,
  );
  element("declarer-fichier").addEventListener("change", function (evenement) {
    const fichier = evenement.target.files[0];
    if (fichier === undefined) {
      element("declarer-nom-fichier").textContent = "PDF ou image, 10 Mo max";
    } else {
      element("declarer-nom-fichier").textContent = fichier.name;
    }
  });
  element("declarer-proposer").addEventListener("click", function () {
    ouvrirFenetre(ID_PROPOSER);
  });

  // Fenêtre « Proposer une entreprise »
  element("formulaire-proposer").addEventListener("submit", envoyerProposition);

  // Tiroir « Entreprises » : la recherche attend 300 ms après la dernière frappe
  let minuterie = null;
  element("entreprises-recherche").addEventListener(
    "input",
    function (evenement) {
      clearTimeout(minuterie);
      const texte = evenement.target.value.trim();
      minuterie = setTimeout(function () {
        chargerListeEntreprises(texte);
      }, 300);
    },
  );
  element("formulaire-entreprises").addEventListener(
    "submit",
    function (evenement) {
      evenement.preventDefault();
    },
  );
}
