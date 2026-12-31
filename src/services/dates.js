// Petites fonctions de dates partagées par le suivi (jalons, visites).
// Les colonnes DATE arrivent de la base en texte 'AAAA-MM-JJ' (voir config/db.js) :
// on les compare comme des textes, jamais avec new Date().

// La date du jour au format AAAA-MM-JJ
function dateDuJour() {
  const aujourdHui = new Date();
  const annee = aujourdHui.getFullYear();
  const mois = String(aujourdHui.getMonth() + 1).padStart(2, "0");
  const jour = String(aujourdHui.getDate()).padStart(2, "0");
  return `${annee}-${mois}-${jour}`;
}

// Une date à plus de 5 ans d'aujourd'hui est une faute de frappe (2206 au lieu de 2026) : décidé le 31 décembre.
const ANNEES_MAXIMUM = 5;

// « 2026-12-31 » décalée de 5 ans : « 2031-12-31 ». Deux dates AAAA-MM-JJ se comparent comme des textes.
function decalerAnnees(date, nombre) {
  return String(Number(date.slice(0, 4)) + nombre) + date.slice(4);
}

function dateTropLointaine(texte) {
  return texte > decalerAnnees(dateDuJour(), ANNEES_MAXIMUM);
}

function dateTropAncienne(texte) {
  return texte < decalerAnnees(dateDuJour(), -ANNEES_MAXIMUM);
}

// Renvoie un message d'erreur, ou null si le texte est une vraie date AAAA-MM-JJ, dans moins de 5 ans.
// « nom » est le début de la phrase : « La date limite », « La date de la visite »…
function verifierDate(texte, nom) {
  if (typeof texte !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(texte.trim())) {
    return `${nom} est obligatoire, au format AAAA-MM-JJ.`;
  }
  const propre = texte.trim();
  const annee = Number(propre.slice(0, 4));
  const mois = Number(propre.slice(5, 7));
  const jour = Number(propre.slice(8, 10));
  // JavaScript accepte le 31 février et le transforme en 3 mars : si la date a « glissé », elle n'existe pas
  const date = new Date(annee, mois - 1, jour);
  if (
    date.getFullYear() !== annee ||
    date.getMonth() !== mois - 1 ||
    date.getDate() !== jour
  ) {
    return `${nom} n'existe pas.`;
  }
  if (dateTropLointaine(propre)) {
    return `${nom} est trop lointaine (plus de 5 ans) : vérifiez l'année.`;
  }
  return null;
}

// '2026-12-07' → '07/12/2026', pour les messages des notifications
function formaterDate(texte) {
  return `${texte.slice(8, 10)}/${texte.slice(5, 7)}/${texte.slice(0, 4)}`;
}

// L'année universitaire va de septembre à août : décembre 2026 → '2026-2027', mars 2027 → '2026-2027'.
function calculerAnneeUniversitaire(date) {
  const annee = date.getFullYear();
  // getMonth() renvoie 0 pour janvier et 8 pour septembre
  if (date.getMonth() >= 8) {
    return `${annee}-${annee + 1}`;
  }
  return `${annee - 1}-${annee}`;
}

// Les années universitaires qu'on peut choisir (décidé le 20 décembre) : la précédente et celle en cours.
// Exemple : le 20 décembre 2026, ['2025-2026', '2026-2027'].
function listerAnneesUniversitairesPossibles(date) {
  const anneeEnCours = calculerAnneeUniversitaire(date);
  const premiereAnnee = Number(anneeEnCours.slice(0, 4));
  const anneePrecedente = `${premiereAnnee - 1}-${premiereAnnee}`;
  return [anneePrecedente, anneeEnCours];
}

module.exports = {
  dateTropLointaine,
  dateTropAncienne,
  dateDuJour,
  verifierDate,
  formaterDate,
  calculerAnneeUniversitaire,
  listerAnneesUniversitairesPossibles,
};
