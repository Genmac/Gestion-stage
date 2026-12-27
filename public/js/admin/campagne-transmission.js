// public/js/admin/campagne-transmission.js
// La transmission des CV, dans le détail d'une campagne (offre d'entreprise ou envoi de CV).
// L'admin coche des CV, puis deux possibilités :
//   « Envoyer par e-mail » (décidé le 27 décembre) : la plateforme envoie l'e-mail (fenêtre de campagne-envoi-cv.js) ;
//   « Marquer comme transmis » (décidé le 20 décembre) : il a téléchargé les CV et les a envoyés lui-même.
// Dans les deux cas le statut passe à « CV transmis » et les étudiants sont prévenus.
// Un CV déjà transmis peut être renvoyé par e-mail, à une autre entreprise.
//   GET /api/candidatures/:id/cv · GET /api/candidatures/:id/lettre · PUT /api/campagnes/:id/transmettre { candidature_ids }

import { appelerApi, telechargerFichier } from "../commun/api.js";
import {
  creerElement,
  viderElement,
  afficherErreur,
  afficherSucces,
} from "../commun/outils.js";
import { creerBadge, creerPetitBouton, nomComplet } from "./badges.js";
import { peutEcrire } from "./etat.js";
import {
  TAILLE_MAXIMALE_ENVOI,
  calculerTaille,
  formaterTaille,
  ouvrirEnvoiCv,
  afficherEnvois,
} from "./campagne-envoi-cv.js";

// Cette alerte appartient au détail de campagne et reste présente
// même lorsque le détail est redessiné après une transmission.
const message = document.getElementById("alerte-detail-campagne");

// Le texte d'aide, selon le type de campagne
function decrireMarche(campagne) {
  let destinataire = "à une entreprise de votre choix";
  if (campagne.type === "offre") {
    destinataire = "à " + campagne.entreprise;
  }
  return (
    "Cochez des CV, puis « Envoyer par e-mail » pour les envoyer " +
    destinataire +
    " (les lettres de motivation sont jointes). Si vous les avez envoyés vous-même hors plateforme, cliquez « Marquer comme transmis ». Les étudiants sont prévenus."
  );
}

// Une ligne : la case à cocher, le nom de l'étudiant, et les boutons pour télécharger son CV et sa lettre
function creerLigne(candidature, selection, mettreAJour) {
  const ligne = creerElement(
    "div",
    "flex flex-wrap items-center justify-between gap-3 rounded border border-border-subtle bg-surface p-3",
  );
  const etiquette = creerElement(
    "label",
    "flex items-center gap-3 min-w-0 cursor-pointer",
  );
  const case_ = document.createElement("input");
  case_.type = "checkbox";
  case_.className = "h-4 w-4 shrink-0 accent-primary";
  case_.addEventListener("change", function () {
    if (case_.checked) {
      selection.add(candidature.id);
    } else {
      selection.delete(candidature.id);
    }
    mettreAJour();
  });

  const informations = creerElement("div", "flex flex-col gap-0.5 min-w-0");
  informations.append(
    creerElement(
      "span",
      "font-label text-label-md text-text-primary",
      nomComplet(candidature.etudiant_prenom, candidature.etudiant_nom, "Étudiant"),
    ),
    creerElement(
      "span",
      "font-body text-body-sm text-text-secondary",
      [candidature.filiere, candidature.niveau, candidature.code_permanent]
        .filter(Boolean)
        .join(" · "),
    ),
  );
  etiquette.append(case_, informations);
  if (candidature.statut === "transmise") {
    etiquette.appendChild(creerBadge("Déjà transmis", "enCours"));
  }

  // Un lien <a href> n'enverrait pas le jeton : on passe par telechargerFichier
  const telecharger = creerPetitBouton("Télécharger le CV", "download", "secondaire", async function () {
    try {
      await telechargerFichier("/candidatures/" + candidature.id + "/cv", candidature.cv_nom_original);
    } catch (err) {
      afficherErreur(message, err.message);
    }
  });

  const boutons = creerElement("div", "flex flex-wrap items-center gap-2");
  boutons.appendChild(telecharger);
  if (candidature.lettre_nom_original !== null) {
    boutons.appendChild(
      creerPetitBouton("Télécharger la lettre", "download", "secondaire", async function () {
        try {
          await telechargerFichier("/candidatures/" + candidature.id + "/lettre", candidature.lettre_nom_original);
        } catch (err) {
          afficherErreur(message, err.message);
        }
      }),
    );
  }

  ligne.append(etiquette, boutons);
  return ligne;
}

// Affiche la zone de transmission dans le détail d'une campagne, puis les e-mails déjà envoyés.
export function afficherTransmission(zone, campagne, candidatures, recharger) {
  viderElement(zone);
  // L'administration générale consulte sans pouvoir effectuer d'action : elle voit seulement les e-mails envoyés
  if (peutEcrire()) {
    afficherSelection(zone, campagne, candidatures, recharger);
  }
  afficherEnvois(zone, campagne.envois);
}

// Les CV à cocher et les deux boutons
function afficherSelection(zone, campagne, candidatures, recharger) {
  // Une candidature décidée ou retirée ne s'envoie plus
  const aProposer = candidatures.filter(
    (candidature) => candidature.statut === "envoyee" || candidature.statut === "transmise",
  );
  if (aProposer.length === 0) {
    return;
  }

  const section = creerElement(
    "section",
    "flex flex-col gap-3 border-t border-border-subtle pt-5",
  );
  section.append(
    creerElement("h3", "font-headline text-headline-sm text-text-primary", "Transmission des CV"),
    creerElement("p", "font-body text-body-sm text-text-secondary", decrireMarche(campagne)),
  );

  const selection = new Set();
  const compteur = creerElement("p", "font-label text-label-md text-text-secondary", "0 CV coché");
  const alerteTaille = creerElement("p", "hidden font-body text-body-sm text-status-refused-text");
  const boutonEnvoyer = creerPetitBouton("Envoyer par e-mail", "send", "principal", ouvrirEnvoi);
  const boutonMarquer = creerPetitBouton("Marquer comme transmis", "mark_email_read", "secondaire", marquerSelection);

  function listerCochees() {
    return aProposer.filter((candidature) => selection.has(candidature.id));
  }

  // Après chaque case cochée : le nombre, la taille totale, et les boutons possibles
  function mettreAJour() {
    const cochees = listerCochees();
    const taille = calculerTaille(cochees);
    const tropLourd = taille > TAILLE_MAXIMALE_ENVOI;
    const dejaTransmise = cochees.some((candidature) => candidature.statut === "transmise");

    compteur.textContent =
      cochees.length + (cochees.length > 1 ? " CV cochés" : " CV coché") +
      (cochees.length > 0 ? " · " + formaterTaille(taille) : "");
    alerteTaille.textContent =
      "Trop lourd pour un e-mail (18 Mo au maximum). Envoyez les CV en plusieurs fois, ou téléchargez-les, envoyez-les hors plateforme, puis revenez cliquer sur « Marquer comme transmis ».";
    alerteTaille.classList.toggle("hidden", !tropLourd);
    boutonEnvoyer.disabled = cochees.length === 0 || tropLourd;
    // Un CV déjà transmis n'a plus à être marqué
    boutonMarquer.disabled = cochees.length === 0 || dejaTransmise;
  }

  function ouvrirEnvoi() {
    message.classList.add("hidden");
    const cochees = listerCochees();
    ouvrirEnvoiCv(campagne, cochees, async function () {
      await recharger();
      afficherSucces(message, "E-mail envoyé avec " + cochees.length + " CV. Vous en recevez une copie.");
    });
  }

  async function marquerSelection(bouton) {
    bouton.disabled = true;
    message.classList.add("hidden");
    let resultat;
    try {
      resultat = await appelerApi("PUT", "/campagnes/" + campagne.id + "/transmettre", {
        candidature_ids: Array.from(selection),
      });
    } catch (err) {
      afficherErreur(message, err.message);
      bouton.disabled = false;
      return;
    }
    // Le détail est redessiné : les CV marqués portent maintenant le badge « Déjà transmis »
    await recharger();
    afficherSucces(message, resultat.nombre_transmis + " CV marqué(s) comme transmis. Les étudiants sont prévenus.");
  }

  const liste = creerElement("div", "flex flex-col gap-2");
  for (const candidature of aProposer) {
    liste.appendChild(creerLigne(candidature, selection, mettreAJour));
  }
  const boutons = creerElement("div", "flex flex-wrap items-center gap-2");
  boutons.append(boutonEnvoyer, boutonMarquer);
  mettreAJour();

  section.append(liste, compteur, alerteTaille, boutons);
  zone.appendChild(section);
}
