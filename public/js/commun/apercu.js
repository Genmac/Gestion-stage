// public/js/commun/apercu.js
// La fenêtre « Aperçu d'un document » : un clic sur un jalon déposé montre son fichier sans le télécharger.
// Elle est fabriquée ici, une seule fois, et ajoutée à la fin de la page : aucune page n'a de HTML à copier.
// Les fichiers acceptés par le serveur sont des PDF et des images : le navigateur sait afficher les deux.
// Le fichier est lu AVEC le jeton (lireFichier), puis montré par une adresse locale « blob: »
// (un <iframe src="/api/documents/12"> n'enverrait pas le jeton : le serveur répondrait 401).

import { lireFichier, telechargerFichier } from "./api.js";
import {
  creerElement,
  creerIcone,
  creerBouton,
  viderElement,
  ouvrirFenetre,
} from "./outils.js";

const ID_FENETRE = "fenetre-apercu";

// L'adresse locale du fichier affiché : on la libère avant d'en créer une autre (sinon la mémoire se remplit)
let adresseAffichee = null;

// Le cadre de la fenêtre : un en-tête (nom du fichier, Télécharger, croix) et une zone pour le contenu.
// La croix porte data-fermer-fenetre : le socle (outils.js) la ferme, comme la touche Échap.
function fabriquerFenetre() {
  const fenetre = creerElement(
    "div",
    "hidden fixed inset-0 z-50 flex items-center justify-center bg-text-primary/50 p-4",
  );
  fenetre.id = ID_FENETRE;

  const boite = creerElement(
    "div",
    "bg-surface rounded-lg border border-border-subtle shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden",
  );
  boite.setAttribute("role", "dialog");
  boite.setAttribute("aria-modal", "true");
  boite.setAttribute("aria-labelledby", "titre-apercu");

  const entete = creerElement(
    "header",
    "px-6 py-3 border-b border-border-subtle flex items-center justify-between gap-4",
  );
  const titre = creerElement(
    "h2",
    "font-headline text-headline-sm text-text-primary truncate",
  );
  titre.id = "titre-apercu";
  const actions = creerElement("div", "flex items-center gap-2 shrink-0");
  const telecharger = creerBouton(
    "Télécharger",
    "download",
    "px-3 py-1.5 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark",
  );
  telecharger.id = "apercu-telecharger";
  const fermer = creerElement(
    "button",
    "w-8 h-8 rounded-full inline-flex items-center justify-center text-text-secondary hover:bg-surface-muted",
  );
  fermer.type = "button";
  fermer.setAttribute("data-fermer-fenetre", "");
  fermer.setAttribute("aria-label", "Fermer");
  fermer.appendChild(creerIcone("close", "text-headline-sm"));
  actions.append(telecharger, fermer);
  entete.append(titre, actions);

  const contenu = creerElement(
    "div",
    "flex-1 min-h-0 bg-background flex items-center justify-center",
  );
  contenu.id = "apercu-contenu";

  boite.append(entete, contenu);
  fenetre.appendChild(boite);
  document.body.appendChild(fenetre);
  return fenetre;
}

function trouverOuFabriquerFenetre() {
  const fenetre = document.getElementById(ID_FENETRE);
  if (fenetre !== null) {
    return fenetre;
  }
  return fabriquerFenetre();
}

function afficherTexte(zone, texte, classes) {
  viderElement(zone);
  zone.appendChild(
    creerElement(
      "p",
      "px-6 font-body text-body-md text-center " + classes,
      texte,
    ),
  );
}

// Un PDF dans un cadre (le lecteur PDF du navigateur), une image telle quelle
function afficherFichier(zone, fichier, nomFichier) {
  if (adresseAffichee !== null) {
    URL.revokeObjectURL(adresseAffichee);
  }
  adresseAffichee = URL.createObjectURL(fichier);
  viderElement(zone);

  if (fichier.type === "application/pdf") {
    const cadre = creerElement("iframe", "w-full h-full border-0 bg-surface");
    cadre.src = adresseAffichee;
    cadre.title = "Aperçu de " + nomFichier;
    zone.appendChild(cadre);
    return;
  }
  if (fichier.type.startsWith("image/")) {
    const image = creerElement("img", "max-w-full max-h-full object-contain");
    image.src = adresseAffichee;
    image.alt = nomFichier;
    zone.appendChild(image);
    return;
  }
  afficherTexte(
    zone,
    "Ce type de fichier ne peut pas être affiché ici. Utilisez « Télécharger ».",
    "text-text-secondary",
  );
}
// ouvrirApercuDeChemin('/candidatures/5/cv', 'CV.pdf') : l'aperçu d'un fichier qui n'est pas dans « documents »

export async function ouvrirApercuDeChemin(chemin, nomFichier) {
  trouverOuFabriquerFenetre();
  document.getElementById("titre-apercu").textContent = nomFichier;
  // onclick (et non addEventListener) : on REMPLACE l'action du bouton à chaque ouverture, sans l'empiler
  document.getElementById("apercu-telecharger").onclick = async function () {
    await telechargerFichier(chemin, nomFichier);
  };

  const zone = document.getElementById("apercu-contenu");
  afficherTexte(zone, "Chargement du document…", "text-text-secondary");
  ouvrirFenetre(ID_FENETRE);

  try {
    const fichier = await lireFichier(chemin);
    afficherFichier(zone, fichier, nomFichier);
  } catch (err) {
    afficherTexte(zone, err.message, "text-status-refused-text");
  }
}

// ouvrirApercu(12, 'rapport.pdf') : l'aperçu d'un document (table « documents »)
export async function ouvrirApercu(documentId, nomFichier) {
  await ouvrirApercuDeChemin("/documents/" + documentId, nomFichier);
}

// Le dernier fichier déposé sur un jalon (c'est celui que l'encadrant relit), ou null s'il n'y en a pas
export function dernierDocumentDuJalon(jalon) {
  if (!jalon.documents || jalon.documents.length === 0) {
    return null;
  }
  return jalon.documents[jalon.documents.length - 1];
}

// Rend une ligne de jalon cliquable : clic ou touche Entrée → aperçu de son dernier fichier.
// zoneMention : l'élément de la ligne où écrire « Voir le document » (pour qu'on devine qu'on peut cliquer).
// Un bouton DANS la ligne (Déposer, Modifier la date) doit appeler evenement.stopPropagation() dans son clic.
export function rendreLigneCliquable(ligne, fichier, zoneMention) {
  ligne.classList.add(
    "cursor-pointer",
    "hover:border-primary",
    "hover:bg-primary-tint/30",
    "transition-colors",
  );
  ligne.setAttribute("role", "button");
  ligne.tabIndex = 0; // la touche Tab peut s'y arrêter
  ligne.title = "Voir " + fichier.nom_original;

  const mention = creerElement(
    "span",
    "inline-flex items-center gap-1 font-label text-label-sm text-primary-dark",
  );
  mention.append(
    creerIcone("visibility", "text-label-lg"),
    creerElement("span", "", "Voir le document"),
  );
  zoneMention.appendChild(mention);

  ligne.addEventListener("click", function () {
    ouvrirApercu(fichier.id, fichier.nom_original);
  });
  ligne.addEventListener("keydown", function (evenement) {
    if (evenement.key === "Enter") {
      ouvrirApercu(fichier.id, fichier.nom_original);
    }
  });
}
