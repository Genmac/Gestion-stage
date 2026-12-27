// Le haut de la page, toujours visible : « Bonjour », le bandeau d'informations du stage,
// la barre de progression et « Actions à faire ».
// Tout est DÉDUIT de ce que renvoie le serveur (aucune route en plus). La notification n'est jamais
// le seul moyen de savoir qu'il y a quelque chose à faire : c'est la règle de l'équipe.

import {
  creerElement,
  creerIcone,
  viderElement,
  formaterDate,
  decrireLieu,
} from "../commun/outils.js";
import { ouvrirDeclaration } from "./obtenir-stage.js";
import { ouvrirConvention, decrireAttenteConvention } from "./convention.js";
import { ouvrirDepot, ouvrirDepotJalon } from "./depot.js";

const ETAPES = [
  "Stage obtenu",
  "Convention",
  "Stage en cours",
  "Fin de stage",
  "Soutenance",
];

// ---------- La barre de progression ----------

// Renvoie l'index de l'étape actuelle (0 à 4), ou -1 s'il n'y a pas encore de stage
function calculerEtape(ctx) {
  if (ctx.stage === null) {
    return -1;
  }
  if (ctx.stage.statut === "cloture" || ctx.soutenance !== null) {
    return 4;
  }
  if (ctx.stage.statut === "en_cours") {
    // Les dates sont du texte AAAA-MM-JJ : la comparaison de texte est la bonne
    if (ctx.convention !== null && ctx.convention.date_fin < ctx.aujourdhui) {
      return 3;
    }
    return 2;
  }
  if (ctx.convention !== null) {
    return 1;
  }
  return 0;
}

// Une étape = une barre de couleur, puis une icône et son nom.
// Faite : vert et coche ; en cours : bleu et cercle plein ; à venir : gris et cercle vide.
function creerEtape(nom, etat) {
  let classesBarre =
    "h-2 rounded-full bg-surface-muted border border-border-subtle";
  let icone = creerIcone(
    "radio_button_unchecked",
    "text-border-strong text-headline-sm shrink-0",
  );
  let classesNom = "font-label text-label-sm text-text-secondary";

  if (etat === "fait") {
    classesBarre = "h-2 rounded-full bg-status-validated";
    icone = creerIcone(
      "check_circle",
      "text-status-validated text-headline-sm shrink-0",
    );
    classesNom = "font-label text-label-sm text-text-primary";
  }
  if (etat === "courant") {
    classesBarre = "h-2 rounded-full bg-primary shadow-sm";
    icone = creerIcone(
      "radio_button_checked",
      "text-primary-dark text-headline-sm shrink-0",
    );
    classesNom = "font-label text-label-sm text-primary-dark font-semibold";
  }

  // Téléphone : une étape par ligne (icône et nom à gauche, barre à droite).
  // À partir de sm : les 5 étapes côte à côte, la barre au-dessus de l'icône et du nom.
  const bloc = creerElement(
    "div",
    "flex items-center gap-3 sm:flex-col sm:items-stretch sm:gap-2",
  );
  const ligne = creerElement(
    "div",
    "flex items-center gap-1.5 w-40 shrink-0 sm:w-auto",
  );
  ligne.append(icone, creerElement("span", classesNom, nom));
  bloc.append(
    creerElement(
      "div",
      classesBarre + " order-last flex-1 sm:order-first sm:flex-none",
    ),
    ligne,
  );
  return bloc;
}

function afficherProgression(ctx) {
  const etape = calculerEtape(ctx);
  const termine = ctx.stage !== null && ctx.stage.statut === "cloture";

  const conteneur = document.getElementById("progression");
  viderElement(conteneur);
  ETAPES.forEach(function (nom, index) {
    let etat = "a-venir";
    if (termine || index < etape) {
      etat = "fait";
    } else if (index === etape) {
      etat = "courant";
    }
    conteneur.append(creerEtape(nom, etat));
  });

  let texte = "Étape actuelle : Déclarer votre stage";
  let compteur = "Pas encore commencé";
  if (termine) {
    texte = "Stage clôturé";
    compteur = "Terminé";
  } else if (etape >= 0) {
    texte = "Étape actuelle : " + ETAPES[etape];
    compteur = "Étape " + (etape + 1) + " sur " + ETAPES.length;
  }
  document.getElementById("etape-actuelle").textContent = texte;
  document.getElementById("progression-compteur").textContent = compteur;
}

// ---------- Le bandeau d'informations ----------

// Entreprise, période et encadrant : caché tant que l'étudiant n'a pas de stage
function afficherInfos(ctx) {
  const bandeau = document.getElementById("bandeau-infos");
  if (ctx.stage === null) {
    bandeau.classList.add("hidden");
    return;
  }
  bandeau.classList.remove("hidden");

  const entreprise = ctx.stage.entreprise;
  let texteEntreprise = entreprise.raison_sociale;
  const lieu = decrireLieu(entreprise.ville, entreprise.pays);
  if (lieu !== "") {
    texteEntreprise = texteEntreprise + " · " + lieu;
  }
  document.getElementById("info-entreprise").textContent = texteEntreprise;

  // Les dates sont celles de la convention : avant qu'elle les ait, on le dit
  let periode = "Fixée dans la convention";
  if (
    ctx.convention !== null &&
    ctx.convention.date_debut &&
    ctx.convention.date_fin
  ) {
    periode =
      formaterDate(ctx.convention.date_debut) +
      " — " +
      formaterDate(ctx.convention.date_fin);
  }
  document.getElementById("info-periode").textContent = periode;

  let encadrant = "Pas encore affecté";
  if (ctx.stage.encadrant !== null) {
    encadrant = ctx.stage.encadrant.prenom + " " + ctx.stage.encadrant.nom;
  }
  document.getElementById("info-encadrant").textContent = encadrant;
  const origines = {
    individuelle: "Recherche individuelle",
    offre: "Offre d'entreprise",
    envoi_cv: "Envoi de CV",
  };

  let origine = origines[ctx.stage.origine] || "Non renseignée";

  if (ctx.stage.campagne_titre) {
    origine += " · " + ctx.stage.campagne_titre;
  }

  document.getElementById("info-origine").textContent = origine;
}

// ---------- Les actions à faire ----------

function aller(onglet) {
  window.location.hash = onglet;
}

// Pour une convention existante : l'action éventuelle qu'elle attend de l'étudiant
function actionConvention(ctx) {
  const convention = ctx.convention;
  if (convention === null) {
    return {
      titre: "Créer votre convention",
      icone: "note_add",
      detail: ctx.stage.entreprise.raison_sociale,
      bouton: "Créer",
      auClic: function () {
        aller("convention");
        ouvrirConvention();
      },
    };
  }
  if (convention.statut === "brouillon" || convention.statut === "a_corriger") {
    let detail = ctx.stage.entreprise.raison_sociale;
    if (!ctx.stage.maitre_stage.a_un_compte) {
      detail =
        "Vous pouvez la remplir, mais pas encore l'envoyer : l'administration doit d'abord créer le compte de votre maître de stage.";
    }
    if (convention.statut === "a_corriger" && convention.motif) {
      detail = "Correction demandée : " + convention.motif;
    }
    return {
      titre: "Compléter votre convention",
      icone: "edit_document",
      detail: detail,
      bouton: "Compléter",
      auClic: function () {
        aller("convention");
        ouvrirConvention();
      },
    };
  }
  if (convention.statut === "generee") {
    return {
      titre: "Déposer le scan signé",
      icone: "upload_file",
      detail:
        "Convention " +
        convention.numero +
        " : téléchargez le PDF, faites-le signer, scannez-le, puis déposez-le ici.",
      bouton: "Déposer",
      auClic: function () {
        aller("convention");
        ouvrirDepot(
          "Déposer la convention signée",
          "/conventions/" + convention.id + "/scan",
        );
      },
    };
  }
  return null;
}

function actionJalon(jalon) {
  let detail = "Avant le " + formaterDate(jalon.date_limite);
  if (jalon.en_retard) {
    detail = "En retard : date limite le " + formaterDate(jalon.date_limite);
  }
  if (jalon.statut === "a_revoir") {
    detail = "À revoir · " + detail;
  }
  return {
    titre: "Déposer : " + jalon.libelle,
    icone: "upload_file",
    detail: detail,
    bouton: "Déposer",
    auClic: function () {
      ouvrirDepotJalon(jalon);
    },
  };
}

function deduireActions(ctx) {
  const actions = [];

  if (ctx.stage === null) {
    actions.push({
      titre: "Déclarer le stage que vous avez obtenu",
      icone: "assignment_add",
      detail: "Avec votre preuve d'acceptation",
      bouton: "Déclarer mon stage",
      auClic: function () {
        aller("obtenir-stage");
        ouvrirDeclaration();
      },
    });
    return actions;
  }

  if (ctx.stage.statut === "declare") {
    const action = actionConvention(ctx);
    if (action !== null) {
      actions.push(action);
    }
  }

  // L'attestation n'est pas dans la liste : c'est le maître de stage qui la dépose (décidé le 27 décembre).
  // L'étudiant peut toujours la déposer dans « Mon stage » s'il l'a reçue en main propre.
  if (ctx.stage.statut === "en_cours") {
    for (const jalon of ctx.jalons) {
      const aDeposer = jalon.statut === "a_faire" || jalon.statut === "a_revoir";
      if (aDeposer && jalon.type !== "attestation") {
        actions.push(actionJalon(jalon));
      }
    }
  }
  return actions;
}

// Ce que l'étudiant attend de quelqu'un d'autre : sans ces phrases, il croit que rien ne s'est passé
function deduireAttentes(ctx) {
  const attentes = [];
  const attenteConvention = decrireAttenteConvention(ctx);
  if (attenteConvention !== null) {
    attentes.push(attenteConvention);
  }
  if (ctx.stage !== null && ctx.stage.statut === "en_cours") {
    for (const jalon of ctx.jalons) {
      if (jalon.statut === "depose" && jalon.type === "attestation") {
        attentes.push("Attestation déposée. En attente de la validation de l'administration.");
      } else if (jalon.statut === "depose") {
        attentes.push("« " + jalon.libelle + " » déposé. En attente de la relecture de votre encadrant.");
      }
    }
  }
  return attentes;
}

function creerLigneAttente(texte) {
  const ligne = creerElement(
    "div",
    "flex items-start gap-2.5 p-3 rounded bg-status-pending-bg border border-status-pending",
  );
  ligne.append(
    creerIcone(
      "hourglass_top",
      "text-status-pending-text text-headline-sm shrink-0",
    ),
    creerElement("p", "font-body text-body-sm text-status-pending-text", texte),
  );
  return ligne;
}

function creerLigneAction(action, estPrincipale) {
  const ligne = creerElement(
    "div",
    "flex items-center justify-between gap-3 p-3 rounded bg-background border border-border-subtle",
  );
  const gauche = creerElement("div", "flex items-start gap-2.5 min-w-0");
  gauche.append(
    creerIcone(
      action.icone,
      "text-primary-dark text-headline-sm mt-0.5 shrink-0",
    ),
  );
  const texte = creerElement("div", "min-w-0");
  texte.append(
    creerElement(
      "p",
      "font-label text-label-md text-text-primary",
      action.titre,
    ),
  );
  texte.append(
    creerElement(
      "p",
      "font-body text-body-sm text-text-secondary",
      action.detail,
    ),
  );

  let classes =
    "px-3 py-1.5 rounded bg-surface border border-border-strong text-text-primary font-label text-label-sm hover:bg-surface-muted shrink-0";
  if (estPrincipale) {
    classes =
      "px-3 py-1.5 rounded bg-accent text-on-accent font-label text-label-sm hover:bg-accent-dark shrink-0";
  }
  const bouton = creerElement("button", classes, action.bouton);
  bouton.type = "button";
  bouton.addEventListener("click", action.auClic);

  gauche.append(texte);
  ligne.append(gauche, bouton);
  return ligne;
}

function afficherActions(ctx) {
  const actions = deduireActions(ctx);
  document.getElementById("compteur-actions").textContent = String(
    actions.length,
  );

  const attentes = deduireAttentes(ctx);
  const liste = document.getElementById("liste-actions");
  viderElement(liste);
  if (actions.length === 0 && attentes.length > 0) {
    liste.append(
      creerElement(
        "p",
        "font-body text-body-sm text-text-secondary",
        "Rien à faire de votre côté pour le moment.",
      ),
    );
  }
  if (actions.length === 0 && attentes.length === 0) {
    liste.append(
      creerElement(
        "p",
        "font-body text-body-sm text-text-secondary",
        "Rien à faire pour le moment.",
      ),
    );
  }
  actions.forEach(function (action, index) {
    liste.append(creerLigneAction(action, index === 0));
  });
  for (const attente of attentes) {
    liste.append(creerLigneAttente(attente));
  }
}

// ---------- L'ensemble ----------

function afficherSalutation(ctx) {
  document.getElementById("salutation").textContent =
    "Bonjour " + ctx.utilisateur.prenom;

  const morceaux = [];
  if (ctx.stage !== null) {
    const profil = [ctx.stage.etudiant.niveau, ctx.stage.etudiant.filiere]
      .filter(Boolean)
      .join(" ");
    if (profil !== "") {
      morceaux.push(profil);
    }
    morceaux.push("Année universitaire " + ctx.stage.annee_universitaire);
  }
  document.getElementById("sous-salutation").textContent = morceaux.join(" · ");
}

export function afficherHautDePage(ctx) {
  afficherSalutation(ctx);
  afficherInfos(ctx);
  afficherProgression(ctx);
  afficherActions(ctx);
}
