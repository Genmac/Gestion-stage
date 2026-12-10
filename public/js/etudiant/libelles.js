// Les textes français des statuts, les pastilles colorées (badges) et quelques petites fonctions de date.
// Les classes Tailwind sont écrites EN ENTIER (jamais fabriquées par morceaux) : sinon Tailwind ne les garde pas.

import { creerElement, viderElement } from "../commun/outils.js";

// ---------- Textes des statuts ----------

export const LIBELLES_STAGE = {
  declare: "Déclaré",
  en_cours: "En cours",
  cloture: "Clôturé",
  annule: "Annulé",
};

export const LIBELLES_CONVENTION = {
  brouillon: "Brouillon",
  soumise: "Soumise",
  confirmee: "Confirmée",
  validee_encadrant: "Validée par l'encadrant",
  generee: "Générée",
  signee: "Signée",
  validee: "Validée",
  a_corriger: "À corriger",
  refusee: "Refusée",
};

// Une ligne de l'historique de la convention, à la forme « ce qui s'est passé »
export const LIBELLES_HISTORIQUE_CONVENTION = {
  brouillon: "Brouillon créé",
  soumise: "Soumise",
  confirmee: "Confirmée par le maître de stage",
  validee_encadrant: "Validée par l'encadrant",
  generee: "Convention générée",
  signee: "Scan signé déposé",
  validee: "Validée",
  a_corriger: "Correction demandée",
  refusee: "Refusée",
};

export const LIBELLES_JALON = {
  a_faire: "À faire",
  depose: "Déposé",
  valide: "Validé",
  a_revoir: "À revoir",
};

export const LIBELLES_VISITE = {
  planifiee: "Planifiée",
  realisee: "Réalisée",
  annulee: "Annulée",
};

export const LIBELLES_MODE_VISITE = {
  sur_place: "Sur place",
  a_distance: "À distance",
};

export const LIBELLES_NIVEAU = {
  insuffisant: "Insuffisant",
  passable: "Passable",
  assez_bien: "Assez bien",
  bien: "Bien",
  tres_bien: "Très bien",
};

// ---------- Couleurs des pastilles ----------
// valide = vert, attente = jaune, cours = bleu, brouillon = gris, refuse = rouge

const CLASSES_BADGE = {
  valide:
    "px-2.5 py-0.5 rounded-full bg-status-validated-bg text-status-validated-text font-label text-label-sm",
  attente:
    "px-2.5 py-0.5 rounded-full bg-status-pending-bg text-status-pending-text font-label text-label-sm",
  cours:
    "px-2.5 py-0.5 rounded-full bg-status-in-progress-bg text-status-in-progress-text font-label text-label-sm",
  brouillon:
    "px-2.5 py-0.5 rounded-full bg-status-draft-bg text-status-draft-text font-label text-label-sm",
  refuse:
    "px-2.5 py-0.5 rounded-full bg-status-refused-bg text-status-refused-text font-label text-label-sm",
};

export const TONS_STAGE = {
  declare: "attente",
  en_cours: "cours",
  cloture: "valide",
  annule: "refuse",
};

export const TONS_CONVENTION = {
  brouillon: "brouillon",
  soumise: "attente",
  confirmee: "cours",
  validee_encadrant: "cours",
  generee: "cours",
  signee: "attente",
  validee: "valide",
  a_corriger: "attente",
  refusee: "refuse",
};

export const TONS_JALON = {
  a_faire: "brouillon",
  depose: "cours",
  valide: "valide",
  a_revoir: "refuse",
};

export const TONS_VISITE = {
  planifiee: "cours",
  realisee: "valide",
  annulee: "brouillon",
};

export function creerBadge(texte, ton) {
  return creerElement("span", CLASSES_BADGE[ton], texte);
}

// Remplace le contenu d'un conteneur par une seule pastille
export function remplacerBadge(conteneur, texte, ton) {
  viderElement(conteneur);
  conteneur.append(creerBadge(texte, ton));
}

// ---------- Dates ----------
// Les colonnes DATE arrivent en texte « AAAA-MM-JJ » : on les compare comme du texte, sans new Date()
// sur la colonne. Pour compter des jours, on passe par Date.UTC (pas de décalage d'heure d'été ou de fuseau).

const MOIS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

// La date du jour à Dakar, au format AAAA-MM-JJ (la locale « en-CA » écrit les dates ainsi)
export function dateDuJour() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Dakar" });
}

function enJours(dateTexte) {
  const morceaux = dateTexte.slice(0, 10).split("-");
  return (
    Date.UTC(
      Number(morceaux[0]),
      Number(morceaux[1]) - 1,
      Number(morceaux[2]),
    ) / 86400000
  );
}

// Nombre de jours entre deux dates AAAA-MM-JJ (positif si « vers » est après « depuis »)
export function ecartEnJours(depuis, vers) {
  return Math.round(enJours(vers) - enJours(depuis));
}

// '2026-05-10' → '10 mai'
export function formaterJourMois(dateTexte) {
  const morceaux = dateTexte.slice(0, 10).split("-");
  return Number(morceaux[2]) + " " + MOIS[Number(morceaux[1]) - 1];
}

// 'J-5 (10 mai)', « Aujourd'hui (10 mai) » ou « En retard de 3 j (10 mai) »
export function formaterEcheance(dateLimite, aujourdhui) {
  const ecart = ecartEnJours(aujourdhui, dateLimite);
  const jour = formaterJourMois(dateLimite);
  if (ecart > 0) {
    return "J-" + ecart + " (" + jour + ")";
  }
  if (ecart === 0) {
    return "Aujourd'hui (" + jour + ")";
  }
  return "En retard de " + -ecart + " j (" + jour + ")";
}

// ---------- Nombres ----------

// 14.5 → '14,5'
export function formaterNote(note) {
  return String(note).replace(".", ",");
}

export function formaterMontant(montant) {
  return Number(montant).toLocaleString("fr-FR") + " FCFA";
}
