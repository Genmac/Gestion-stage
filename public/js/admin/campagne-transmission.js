
// public/js/admin/campagne-transmission.js
// C3 : interface admin de transmission des CV à l'entreprise.

import { appelerApi } from "../commun/api.js";
import {
  creerElement,
  viderElement,
  afficherErreur,
  afficherSucces,
} from "../commun/outils.js";
import { creerPetitBouton } from "./badges.js";
import { peutEcrire } from "./etat.js";

const NOMBRE_MAX_CV = 20;

// Affiche la zone de transmission dans le détail d'une campagne.
export function afficherTransmission(
  zone,
  campagne,
  candidatures,
  recharger,
) {
  viderElement(zone);

  // Pas de transmission pour les autres types ou les campagnes annulées.
  if (
    campagne.type !== "envoi_cv" ||
    campagne.statut === "annulee"
  ) {
    return;
  }

  // L'administration générale consulte sans pouvoir effectuer d'action.
  if (!peutEcrire()) {
    return;
  }

  // Seules les candidatures encore au statut « envoyee » sont transmissibles.
  const candidaturesEnAttente = candidatures.filter(
    (candidature) => candidature.statut === "envoyee",
  );

  // Ne rien afficher s'il n'y a aucune candidature à transmettre.
  if (candidaturesEnAttente.length === 0) {
    return;
  }

  const section = creerElement(
    "section",
    "flex flex-col gap-3 border-t border-border-subtle pt-5",
  );

  section.appendChild(
    creerElement(
      "h3",
      "font-headline text-headline-sm text-text-primary",
      "Transmission des CV à l'entreprise",
    ),
  );

  section.appendChild(
    creerElement(
      "p",
      "font-body text-body-sm text-text-secondary",
      "Sélectionnez les candidatures à transmettre. Les CV sélectionnés seront envoyés ensemble dans un seul e-mail.",
    ),
  );

  // Zone commune aux messages d'erreur et de succès.
  const message = creerElement(
    "p",
    "hidden rounded border p-3 font-body text-body-sm",
  );

  const liste = creerElement("div", "flex flex-col gap-2");
  const selection = new Set();

  const compteur = creerElement(
    "p",
    "font-label text-label-md text-text-secondary",
    "0 / " + NOMBRE_MAX_CV + " CV sélectionné(s)",
  );

  const boutonEnvoyer = creerPetitBouton(
    "Envoyer à l'entreprise",
    "send",
    "principal",
    envoyerSelection,
  );

  boutonEnvoyer.disabled = true;

  function mettreAJourSelection() {
    compteur.textContent =
      selection.size +
      " / " +
      NOMBRE_MAX_CV +
      " CV sélectionné(s)";

    boutonEnvoyer.disabled =
      selection.size === 0 ||
      selection.size > NOMBRE_MAX_CV;

    for (const case_ of liste.querySelectorAll(
      'input[type="checkbox"]',
    )) {
      case_.disabled =
        !case_.checked &&
        selection.size >= NOMBRE_MAX_CV;
    }
  }

  // Crée une ligne sélectionnable pour chaque candidature en attente.
  for (const candidature of candidaturesEnAttente) {
    const ligne = creerElement(
      "label",
      "flex items-center gap-3 rounded border border-border-subtle bg-surface p-3 cursor-pointer",
    );

    const case_ = document.createElement("input");
    case_.type = "checkbox";
    case_.value = String(candidature.id);
    case_.className = "h-4 w-4 shrink-0 accent-primary";

    const informations = creerElement(
      "div",
      "flex flex-col gap-0.5 min-w-0",
    );

    const nom = [
      candidature.etudiant_prenom,
      candidature.etudiant_nom,
    ]
      .filter(Boolean)
      .join(" ");

    informations.append(
      creerElement(
        "span",
        "font-label text-label-md text-text-primary",
        nom || "Étudiant",
      ),
      creerElement(
        "span",
        "font-body text-body-sm text-text-secondary",
        [
          candidature.filiere || "Filière non renseignée",
          candidature.niveau || "Niveau non renseigné",
          candidature.matricule || "Matricule non renseigné",
        ].join(" · "),
      ),
    );

    ligne.append(case_, informations);
    liste.appendChild(ligne);

    case_.addEventListener("change", function () {
      if (case_.checked) {
        selection.add(candidature.id);
      } else {
        selection.delete(candidature.id);
      }

      mettreAJourSelection();
    });
  }

  // Envoie toutes les candidatures sélectionnées en un seul appel API.
  async function envoyerSelection(bouton) {
    if (selection.size === 0 || bouton.disabled) {
      return;
    }

    const ids = Array.from(selection);

    bouton.disabled = true;
    bouton.querySelector("span:last-child").textContent =
      "Envoi en cours…";

    message.classList.add("hidden");

    try {
      const resultat = await appelerApi(
        "PUT",
        "/campagnes/" + campagne.id + "/transmettre",
        {
          candidature_ids: ids,
        },
      );

      afficherSucces(
        message,
        resultat.nombre_transmis +
          " CV transmis avec succès à l'entreprise.",
      );

      // Le rechargement récupère les nouveaux statuts depuis le serveur.
      await recharger();
    } catch (err) {
      afficherErreur(
        message,
        err.message ||
          "Une erreur est survenue pendant la transmission.",
      );

      bouton.querySelector("span:last-child").textContent =
        "Envoyer à l'entreprise";

      mettreAJourSelection();
    }
  }

  section.append(
    compteur,
    liste,
    boutonEnvoyer,
    message,
  );

  zone.appendChild(section);
}
