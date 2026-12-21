// public/js/admin/campagne-transmission.js
// La transmission des CV, dans le détail d'une campagne (offre d'entreprise ou envoi de CV).
// Décidé le 20 décembre : la plateforme n'envoie plus les CV par e-mail (un e-mail automatique serait trop générique).
// L'admin télécharge les CV (et les lettres de motivation, pour une offre), les envoie lui-même depuis sa messagerie,
// puis coche ceux qu'il a envoyés et clique « Marquer comme transmis » : leur statut passe à « CV transmis »
// et les étudiants sont prévenus.
//   GET /api/candidatures/:id/cv · GET /api/candidatures/:id/lettre · PUT /api/campagnes/:id/transmettre { candidature_ids }

import { appelerApi, telechargerFichier } from "../commun/api.js";
import {
  creerElement,
  viderElement,
  afficherErreur,
  afficherSucces,
} from "../commun/outils.js";
import { creerPetitBouton, nomComplet } from "./badges.js";
import { peutEcrire } from "./etat.js";

// Cette alerte appartient au détail de campagne et reste présente
// même lorsque le détail est redessiné après une transmission.
const message = document.getElementById("alerte-detail-campagne");

// Le texte d'aide, selon le type de campagne
function decrireMarche(campagne) {
  let destinataire = "aux entreprises de votre choix";
  if (campagne.type === "offre") {
    destinataire = "à " + campagne.entreprise;
  }
  return (
    "Téléchargez les CV (et les lettres de motivation) et envoyez-les vous-même " +
    destinataire +
    " depuis votre messagerie. Cochez ensuite ceux que vous avez envoyés, puis cliquez « Marquer comme transmis » : les étudiants sont prévenus."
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

// Affiche la zone de transmission dans le détail d'une campagne.
export function afficherTransmission(zone, campagne, candidatures, recharger) {
  viderElement(zone);

  // L'administration générale consulte sans pouvoir effectuer d'action.
  if (!peutEcrire()) {
    return;
  }

  // Seules les candidatures encore au statut « envoyee » peuvent être marquées comme transmises.
  const aTransmettre = candidatures.filter(
    (candidature) => candidature.statut === "envoyee",
  );
  if (aTransmettre.length === 0) {
    return;
  }

  const section = creerElement(
    "section",
    "flex flex-col gap-3 border-t border-border-subtle pt-5",
  );
  section.append(
    creerElement(
      "h3",
      "font-headline text-headline-sm text-text-primary",
      "Transmission des CV",
    ),
    creerElement(
      "p",
      "font-body text-body-sm text-text-secondary",
      decrireMarche(campagne),
    ),
  );

  const selection = new Set();
  const compteur = creerElement(
    "p",
    "font-label text-label-md text-text-secondary",
    "0 CV coché",
  );
  const boutonMarquer = creerPetitBouton(
    "Marquer comme transmis",
    "mark_email_read",
    "principal",
    marquerSelection,
  );
  boutonMarquer.disabled = true;

  function mettreAJour() {
    compteur.textContent = selection.size + (selection.size > 1 ? " CV cochés" : " CV coché");
    boutonMarquer.disabled = selection.size === 0;
  }

  const liste = creerElement("div", "flex flex-col gap-2");
  for (const candidature of aTransmettre) {
    liste.appendChild(creerLigne(candidature, selection, mettreAJour));
  }

  async function marquerSelection(bouton) {
    if (selection.size === 0) {
      return;
    }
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
    // Le détail est redessiné : cette section disparaît ou se raccourcit
    await recharger();
    afficherSucces(message, resultat.nombre_transmis + " CV marqué(s) comme transmis. Les étudiants sont prévenus.");
  }

  section.append(liste, compteur, boutonMarquer);
  zone.appendChild(section);
}
