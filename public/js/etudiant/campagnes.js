// L'onglet « Obtenir un stage », partie campagnes :
//   - « Campagnes ouvertes » : une carte par campagne que l'étudiant peut voir et qui accepte encore des candidatures,
//     avec « Candidater » (offre d'entreprise) ou « Déposer mon CV » (envoi de CV) ;
//   - « Mes candidatures » : ses candidatures avec leur statut, et « Retirer » tant que c'est possible.
// Les règles (qui voit quoi, qui peut candidater) sont celles du serveur : la page montre ce qu'il renvoie
// et affiche son message d'erreur s'il refuse. Seule exception : un étudiant qui a un stage pas encore clôturé,
// ou déjà un stage pour l'année de la campagne, ne voit pas le bouton « Candidater » et la page lui dit pourquoi
// (le serveur refuserait de toute façon).
//   GET /api/campagnes · GET /api/candidatures
//   POST /api/campagnes/:id/candidatures (multipart : champ « cv », et « lettre » facultatif pour une offre)
//   PUT /api/candidatures/:id/retirer

import { appelerApi, envoyerFichier } from "../commun/api.js";
import {
  creerElement,
  creerBouton,
  viderElement,
  formaterDate,
  afficherErreur,
  cacherMessage,
  ouvrirFenetre,
  fermerFenetre,
  decrireLieu,
} from "../commun/outils.js";
import {
  creerBadge,
  ecartEnJours,
  formaterEcheance,
  formaterJourMois,
} from "./libelles.js";

const ID_CANDIDATER = "fenetre-candidater";
const ID_RETIRER = "fenetre-retirer-candidature";

const LIBELLES_CANDIDATURE = {
  envoyee: "Candidature envoyée",
  transmise: "CV transmis",
  retenue: "Retenu(e)",
  non_retenue: "Non retenu(e)",
  retiree: "Retirée",
};

const TONS_CANDIDATURE = {
  envoyee: "cours",
  transmise: "cours",
  retenue: "valide",
  non_retenue: "refuse",
  retiree: "brouillon",
};

// Celles qu'on peut encore retirer : le serveur répond 409 pour les autres
const STATUTS_RETIRABLES = ["envoyee", "transmise"];

// Les statuts où la candidature compte encore : l'étudiant ne peut pas en déposer une autre sur cette campagne
const STATUTS_VIVANTS = ["envoyee", "transmise", "retenue", "non_retenue"];

let rafraichirPage = null;
let campagneACandidater = null;
let candidatureARetirer = null;

function element(id) {
  return document.getElementById(id);
}

function zoneErreur(idFenetre) {
  return document.querySelector("#" + idFenetre + ' [role="alert"]');
}

// Pourquoi l'étudiant ne peut-il pas candidater à cette campagne ? Renvoie la phrase à afficher, ou null s'il le peut.
// Mêmes règles que le serveur (décidées le 20 décembre) : un stage à la fois, et un stage par année.
// Le contexte contient tous les stages de l'étudiant.
function raisonDeNePasCandidater(ctx, campagne) {
  const stages = [ctx.stage].concat(ctx.stagesPrecedents).filter(function (stage) {
    return stage !== null;
  });
  const stageDeclare = stages.some(function (stage) {
    return stage.statut === "declare";
  });
  if (stageDeclare) {
    return "Vous avez déjà déclaré un stage : vous pourrez candidater une fois qu'il sera clôturé.";
  }
  const stageEnCours = stages.some(function (stage) {
    return stage.statut === "en_cours";
  });
  if (stageEnCours) {
    return "Vous avez un stage en cours : vous pourrez candidater une fois qu'il sera clôturé.";
  }
  const stageCetteAnnee = stages.some(function (stage) {
    return (
      stage.statut !== "annule" &&
      stage.annee_universitaire === campagne.annee_universitaire
    );
  });
  if (stageCetteAnnee) {
    return "Vous avez déjà un stage en " + campagne.annee_universitaire + " : vous ne pouvez pas candidater.";
  }
  return null;
}

// « Titre — Entreprise » pour une offre ; un envoi de CV n'a pas d'entreprise : le titre seul
function nommerCampagne(titre, entreprise) {
  if (entreprise === null) {
    return titre;
  }
  return titre + " — " + entreprise;
}

// « J-5 (21 décembre) » ; au-delà de 60 jours, « J-266795 » n'apprendrait rien : « Jusqu'au 31 décembre »
function decrireEcheance(dateLimite, aujourdhui) {
  if (ecartEnJours(aujourdhui, dateLimite) > 60) {
    return "Jusqu'au " + formaterJourMois(dateLimite);
  }
  return formaterEcheance(dateLimite, aujourdhui);
}

function decrireCible(campagne) {
  const filieres =
    campagne.filieres.length === 0
      ? "Toutes les filières"
      : campagne.filieres.join(", ");
  const niveau = campagne.niveau === null ? "tous niveaux" : campagne.niveau;
  let texte = filieres + " · " + niveau;
  if (campagne.places !== null) {
    texte +=
      " · " + campagne.places + (campagne.places > 1 ? " places" : " place");
  }
  return texte;
}

// ===================== CAMPAGNES OUVERTES =====================

function creerBadgeType(type) {
  if (type === "envoi_cv") {
    return creerElement(
      "span",
      "px-2.5 py-0.5 rounded-full bg-accent-tint text-accent-dark font-label text-label-sm",
      "Envoi de CV",
    );
  }
  return creerElement(
    "span",
    "px-2.5 py-0.5 rounded-full bg-primary-tint text-primary-dark font-label text-label-sm",
    "Offre d'entreprise",
  );
}

// Le bas de la carte : le statut de ma candidature, ou le bouton, ou la raison pour laquelle il n'y en a pas
function creerBasDeCarte(campagne, ctx) {
  const candidature = campagne.ma_candidature;
  if (candidature !== null && STATUTS_VIVANTS.includes(candidature.statut)) {
    const bas = creerElement("div", "flex flex-col items-start gap-1");
    bas.append(
      creerBadge(
        LIBELLES_CANDIDATURE[candidature.statut],
        TONS_CANDIDATURE[candidature.statut],
      ),
    );
    return bas;
  }
  const raison = raisonDeNePasCandidater(ctx, campagne);
  if (raison !== null) {
    return creerElement("p", "font-body text-body-sm text-text-secondary", raison);
  }
  const depot = campagne.type === "envoi_cv";
  const bouton = creerBouton(
    depot ? "Déposer mon CV" : "Candidater",
    depot ? "upload_file" : "send",
    "justify-center w-full px-4 py-2 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark",
  );
  bouton.addEventListener("click", function () {
    ouvrirCandidature(campagne);
  });
  return bouton;
}

function creerCarteCampagne(campagne, ctx) {
  const carte = creerElement(
    "article",
    "bg-surface rounded-lg border border-border-subtle p-5 shadow-sm flex flex-col justify-between gap-4",
  );
  const contenu = creerElement("div", "flex flex-col gap-2");
  const haut = creerElement("div", "flex items-center justify-between gap-2");
  haut.append(
    creerBadgeType(campagne.type),
    creerElement(
      "span",
      "font-label text-label-sm text-accent-dark tabular-nums",
      decrireEcheance(campagne.date_limite, ctx.aujourdhui),
    ),
  );
  contenu.append(
    haut,
    creerElement(
      "h4",
      "font-headline text-headline-sm text-text-primary",
      campagne.titre,
    ),
    creerElement(
      "p",
      "font-body text-body-sm text-text-secondary",
      [
        campagne.entreprise,
        decrireLieu(campagne.entreprise_ville, campagne.entreprise_pays),
      ]
        .filter(Boolean)
        .join(" · "),
    ),
    creerElement(
      "p",
      "font-body text-body-sm text-text-secondary",
      decrireCible(campagne),
    ),
  );
  if (campagne.description) {
    contenu.appendChild(
      creerElement(
        "p",
        "font-body text-body-sm text-text-primary whitespace-pre-line line-clamp-4",
        campagne.description,
      ),
    );
  }
  carte.append(contenu, creerBasDeCarte(campagne, ctx));
  return carte;
}

function afficherCampagnesOuvertes(campagnes, ctx) {
  const ouvertes = campagnes.filter(function (campagne) {
    return campagne.ouverte_aux_candidatures;
  });
  const liste = element("liste-campagnes-ouvertes");
  viderElement(liste);
  for (const campagne of ouvertes) {
    liste.appendChild(creerCarteCampagne(campagne, ctx));
  }
  element("message-campagnes-ouvertes").classList.toggle(
    "hidden",
    ouvertes.length > 0,
  );
  // La phrase en haut de la section : au moins une campagne ne peut pas recevoir sa candidature à cause du stage
  const bloquees = ouvertes.some(function (campagne) {
    return raisonDeNePasCandidater(ctx, campagne) !== null;
  });
  element("note-campagnes-stage").classList.toggle("hidden", !bloquees);
}

// ===================== MES CANDIDATURES =====================

function creerLigneCandidature(candidature) {
  const ligne = creerElement(
    "article",
    "bg-surface rounded-lg border border-border-subtle p-4 shadow-sm flex flex-wrap items-center justify-between gap-3",
  );
  const texte = creerElement("div", "flex flex-col gap-0.5 min-w-0");
  texte.append(
    creerElement(
      "span",
      "font-label text-label-lg text-text-primary",
      candidature.campagne_titre,
    ),
    creerElement(
      "span",
      "font-body text-body-sm text-text-secondary",
      [candidature.entreprise, "envoyée le " + formaterDate(candidature.created_at)]
        .filter(Boolean)
        .join(" · "),
    ),
  );

  const droite = creerElement("div", "flex flex-wrap items-center gap-2");
  droite.appendChild(
    creerBadge(
      LIBELLES_CANDIDATURE[candidature.statut],
      TONS_CANDIDATURE[candidature.statut],
    ),
  );
  if (candidature.statut === "retenue") {
    const convention = creerBouton(
      "Rédiger ma convention",
      "description",
      "px-3 py-1.5 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark",
    );
    convention.addEventListener("click", function () {
      window.location.hash = "convention";
    });
    droite.appendChild(convention);
  }
  if (STATUTS_RETIRABLES.includes(candidature.statut)) {
    const retirer = creerBouton(
      "Retirer",
      "undo",
      "px-3 py-1.5 rounded bg-surface border border-status-refused-text text-status-refused-text font-label text-label-md hover:bg-status-refused-bg",
    );
    retirer.addEventListener("click", function () {
      ouvrirRetrait(candidature);
    });
    droite.appendChild(retirer);
  }
  ligne.append(texte, droite);
  return ligne;
}

// Celles qui comptent encore d'abord, les retirées en bas (le serveur les envoie des plus récentes aux plus anciennes)
function trierCandidatures(candidatures) {
  const vivantes = candidatures.filter((candidature) =>
    STATUTS_VIVANTS.includes(candidature.statut),
  );
  const autres = candidatures.filter(
    (candidature) => !STATUTS_VIVANTS.includes(candidature.statut),
  );
  return vivantes.concat(autres);
}

function afficherMesCandidatures(candidatures) {
  const liste = element("liste-mes-candidatures");
  viderElement(liste);
  for (const candidature of trierCandidatures(candidatures)) {
    liste.appendChild(creerLigneCandidature(candidature));
  }
  element("message-mes-candidatures").classList.toggle(
    "hidden",
    candidatures.length > 0,
  );
}

// ===================== LA FENÊTRE « CANDIDATER » =====================

function ouvrirCandidature(campagne) {
  campagneACandidater = campagne;
  const depot = campagne.type === "envoi_cv";
  element("candidater-titre").textContent = depot
    ? "Déposer mon CV"
    : "Candidater";
  element("candidater-sous-titre").textContent = nommerCampagne(
    campagne.titre,
    campagne.entreprise,
  );
  element("candidater-envoyer-texte").textContent = depot
    ? "Envoyer mon CV"
    : "Envoyer ma candidature";
  // La lettre de motivation ne sert que pour une offre d'entreprise (un envoi de CV ne vise aucune entreprise)
  element("candidater-bloc-lettre").classList.toggle("hidden", depot);
  element("candidater-nom-fichier").textContent = "Aucun fichier choisi";
  element("candidater-nom-lettre").textContent = "Aucun fichier choisi";
  ouvrirFenetre(ID_CANDIDATER);
}

function estUnPdf(fichier) {
  return fichier.type === "application/pdf" || fichier.name.toLowerCase().endsWith(".pdf");
}

// Renvoie un message d'erreur, ou null si le formulaire est bon (le serveur revérifie tout).
// lettre : undefined si l'étudiant n'en a pas choisi (elle est facultative).
function verifierFormulaire(fichier, lettre) {
  if (fichier === undefined) {
    return "Choisissez votre CV (PDF).";
  }
  if (!estUnPdf(fichier)) {
    return "Le CV doit être un fichier PDF.";
  }
  if (lettre !== undefined && !estUnPdf(lettre)) {
    return "La lettre de motivation doit être un fichier PDF.";
  }
  return null;
}

async function envoyerCandidature(evenement) {
  evenement.preventDefault();
  const zone = zoneErreur(ID_CANDIDATER);
  cacherMessage(zone);

  const fichier = element("candidater-fichier").files[0];
  // La lettre n'est lue que pour une offre : pour un envoi de CV, son bloc est caché et le serveur la refuserait
  let lettre = undefined;
  if (campagneACandidater.type === "offre") {
    lettre = element("candidater-lettre").files[0];
  }
  const erreur = verifierFormulaire(fichier, lettre);
  if (erreur !== null) {
    afficherErreur(zone, erreur);
    return;
  }
  const donnees = new FormData();
  donnees.append("cv", fichier);
  if (lettre !== undefined) {
    donnees.append("lettre", lettre);
  }

  const bouton = element("candidater-envoyer");
  bouton.disabled = true;
  try {
    await envoyerFichier(
      "/campagnes/" + campagneACandidater.id + "/candidatures",
      donnees,
    );
    fermerFenetre(ID_CANDIDATER);
    await rafraichirPage();
  } catch (err) {
    afficherErreur(zone, err.message);
  } finally {
    bouton.disabled = false;
  }
}

// ===================== LA FENÊTRE « RETIRER » =====================

function ouvrirRetrait(candidature) {
  candidatureARetirer = candidature;
  element("retirer-candidature-nom").textContent = nommerCampagne(
    candidature.campagne_titre,
    candidature.entreprise,
  );
  ouvrirFenetre(ID_RETIRER);
}

async function confirmerRetrait(evenement) {
  evenement.preventDefault();
  const zone = zoneErreur(ID_RETIRER);
  cacherMessage(zone);
  const bouton = element("retirer-candidature-confirmer");
  bouton.disabled = true;
  try {
    await appelerApi(
      "PUT",
      "/candidatures/" + candidatureARetirer.id + "/retirer",
      {},
    );
    fermerFenetre(ID_RETIRER);
    await rafraichirPage();
  } catch (err) {
    afficherErreur(zone, err.message);
  } finally {
    bouton.disabled = false;
  }
}

// ===================== L'ONGLET =====================

// Appelée par page.js à chaque affichage de l'onglet « Obtenir un stage »
export async function chargerCampagnes(ctx) {
  const reponses = await Promise.all([
    appelerApi("GET", "/campagnes"),
    appelerApi("GET", "/candidatures"),
  ]);
  afficherCampagnesOuvertes(reponses[0], ctx);
  afficherMesCandidatures(reponses[1]);
}

// À appeler une fois (page.js) : branche les deux fenêtres
export function initialiserCampagnes(rafraichir) {
  rafraichirPage = rafraichir;

  element("formulaire-candidater").addEventListener(
    "submit",
    envoyerCandidature,
  );
  element("candidater-fichier").addEventListener(
    "change",
    function (evenement) {
      const fichier = evenement.target.files[0];
      element("candidater-nom-fichier").textContent =
        fichier === undefined ? "Aucun fichier choisi" : fichier.name;
    },
  );
  element("candidater-lettre").addEventListener("change", function (evenement) {
    const lettre = evenement.target.files[0];
    element("candidater-nom-lettre").textContent =
      lettre === undefined ? "Aucun fichier choisi" : lettre.name;
  });
  element("formulaire-retirer-candidature").addEventListener(
    "submit",
    confirmerRetrait,
  );
}
