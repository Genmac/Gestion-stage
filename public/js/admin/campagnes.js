// L'onglet « Campagnes » : une carte par campagne (offre d'entreprise ou envoi de CV), le formulaire
// « Nouvelle campagne / Modifier », et la fenêtre de détail avec les candidatures (voir le CV, retenir, ne pas retenir).
// Retenir crée le stage de l'étudiant (côté serveur, en une transaction) : la page montre seulement le résultat.
// Décidé le 20 décembre : une offre a une entreprise, un envoi de CV n'en a pas (l'école envoie les CV elle-même) ;
// type, entreprise et année se modifient toujours ; une campagne fermée se rouvre ; annuler = supprimer.
// L'admin « ALL » regarde seulement : les boutons d'action ne sont pas fabriqués (peutEcrire).

import { appelerApi } from "../commun/api.js";
import { ouvrirApercuDeChemin } from "../commun/apercu.js";
import {
  creerElement,
  viderElement,
  formaterDate,
  afficherErreur,
  cacherMessage,
  ouvrirFenetre,
  fermerFenetre,
  listerAnneesPossibles,
} from "../commun/outils.js";
import {
  creerBadge,
  creerPetitBouton,
  creerLigneDeListe,
  nomComplet,
  remplirListeDeroulante,
} from "./badges.js";
import { peutEcrire, estDuDepartementChoisi } from "./etat.js";
import { demanderConfirmation } from "./confirmation.js";
import { brancherFormulaire } from "./formulaires.js";
//Import du module chargé de l'interface de transmission des CV.
import { afficherTransmission } from "./campagne-transmission.js";

const liste = document.getElementById("liste-campagnes");
const message = document.getElementById("message-campagnes");
const compteur = document.getElementById("compteur-liste-campagnes");
const alerteOnglet = document.getElementById("alerte-campagnes");
const filtreType = document.getElementById("filtre-type-campagne");
const filtreStatut = document.getElementById("filtre-statut-campagne");

const titreDetail = document.getElementById("titre-detail-campagne");
const sousTitreDetail = document.getElementById("sous-titre-detail-campagne");
const contenuDetail = document.getElementById("contenu-detail-campagne");
const actionsDetail = document.getElementById("actions-detail-campagne");
const alerteDetail = document.getElementById("alerte-detail-campagne");
const listeCandidatures = document.getElementById(
  "liste-candidatures-campagne",
);
const compteurCandidatures = document.getElementById(
  "compteur-candidatures-campagne",
);
//Récuperation de la zone HTML qui acceuillera l'interface de séléction et de transmission
const zoneTransmission = document.getElementById(
  "zone-transmission-campagne",
);

let campagnes = []; // la liste reçue du serveur (les filtres s'appliquent dessus, sans nouvel appel)
let campagneOuverte = null; // la campagne de la fenêtre de détail, avec ses candidatures
let campagneModifiee = null; // celle du formulaire (null : nouvelle campagne)
let candidatureARetenir = null; // celle de la fenêtre « Retenir »

// ===================== Petites fonctions d'affichage =====================

function dateDuJourADakar() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Dakar" });
}

// « J-6 », « Dernier jour », « Dépassée de 2 j » : seulement pour une campagne ouverte.
// Au-delà de 60 jours, « J-266795 » n'apprendrait rien : on renvoie null et la date seule suffit.
function decrireDelai(dateLimite) {
  const ecart =
    (Date.parse(dateLimite.slice(0, 10)) - Date.parse(dateDuJourADakar())) /
    86400000;
  if (ecart > 60) {
    return null;
  }
  if (ecart > 0) {
    return { texte: "J-" + ecart, urgent: ecart <= 3 };
  }
  if (ecart === 0) {
    return { texte: "Dernier jour", urgent: true };
  }
  return { texte: "Dépassée de " + -ecart + " j", urgent: true };
}

function creerBadgeType(type) {
  if (type === "envoi_cv") {
    return creerBadge("Envoi de CV", "enCours");
  }
  return creerBadge("Offre d'entreprise", "accent");
}

function creerBadgeStatutCampagne(campagne) {
  if (campagne.statut === "fermee") {
    return creerBadge("Fermée", "brouillon");
  }
  if (!campagne.ouverte_aux_candidatures) {
    return creerBadge("Date limite passée", "attente");
  }
  return creerBadge("Ouverte", "valide");
}

// « 4 retenus pour 3 places » : en orange si on a retenu plus que de places (les places sont indicatives)
// retenus : le nombre de candidatures retenues (la liste le donne dans nombre_retenues, le détail se compte lui-même)
function creerResumeRetenus(campagne, retenus) {
  let texte = retenus + (retenus > 1 ? " retenus" : " retenu");
  if (campagne.places !== null) {
    texte =
      texte +
      " pour " +
      campagne.places +
      (campagne.places > 1 ? " places" : " place");
  }
  if (campagne.places !== null && retenus > campagne.places) {
    return creerBadge(texte, "attente");
  }
  return creerElement(
    "span",
    "font-body text-body-sm text-text-secondary",
    texte,
  );
}

function decrireCible(campagne) {
  const filieres =
    campagne.filieres.length === 0
      ? "Toutes les filières"
      : campagne.filieres.join(", ");
  const niveau =
    campagne.niveau === null ? "tous les niveaux" : campagne.niveau;
  return filieres + " · " + niveau;
}

// La date limite, avec « J-6 » à côté tant que la campagne accepte des candidatures
function creerLigneDateLimite(campagne) {
  const ligne = creerElement(
    "span",
    "inline-flex flex-wrap items-center gap-2",
  );
  ligne.appendChild(
    creerElement(
      "span",
      "",
      "Date limite : " + formaterDate(campagne.date_limite),
    ),
  );
  if (campagne.statut === "ouverte") {
    const delai = decrireDelai(campagne.date_limite);
    if (delai !== null) {
      ligne.appendChild(
        creerBadge(delai.texte, delai.urgent ? "attente" : "brouillon"),
      );
    }
  }
  return ligne;
}

// « Teranga Digital » pour une offre ; un envoi de CV n'a pas d'entreprise
function decrireEntreprise(campagne) {
  if (campagne.entreprise === null) {
    return "Sans entreprise : l'école envoie les CV elle-même";
  }
  return campagne.entreprise;
}

// ===================== La liste =====================

function creerCarteCampagne(campagne) {
  const carte = creerElement(
    "article",
    "bg-surface rounded-lg border border-border-subtle p-5 shadow-sm flex flex-col gap-3",
  );
  const haut = creerElement(
    "div",
    "flex flex-wrap items-center justify-between gap-2",
  );
  haut.append(
    creerBadgeType(campagne.type),
    creerBadgeStatutCampagne(campagne),
  );

  const identite = creerElement("div", "flex flex-col gap-0.5 min-w-0");
  identite.append(
    creerElement(
      "span",
      "font-headline text-headline-sm text-text-primary",
      campagne.titre,
    ),
    creerElement(
      "span",
      "font-body text-body-sm text-text-secondary",
      decrireEntreprise(campagne),
    ),
  );

  const details = creerElement(
    "div",
    "flex flex-col gap-1 font-body text-body-sm text-text-secondary",
  );
  details.append(
    creerElement("span", "", decrireCible(campagne)),
    creerLigneDateLimite(campagne),
  );

  const bas = creerElement(
    "div",
    "mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border-subtle",
  );
  const chiffres = creerElement("div", "flex flex-wrap items-center gap-2");
  chiffres.appendChild(
    creerElement(
      "span",
      "font-body text-body-sm text-text-secondary",
      campagne.nombre_candidatures +
        (campagne.nombre_candidatures > 1 ? " candidatures" : " candidature") +
        " ·",
    ),
  );
  chiffres.appendChild(creerResumeRetenus(campagne, campagne.nombre_retenues));
  bas.append(
    chiffres,
    creerPetitBouton("Voir le détail", "visibility", "principal", function () {
      ouvrirDetail(campagne.id);
    }),
  );

  carte.append(haut, identite, details, bas);
  return carte;
}

function passeLesFiltres(campagne) {
  if (!estDuDepartementChoisi(campagne)) {
    return false;
  }
  if (filtreType.value !== "" && campagne.type !== filtreType.value) {
    return false;
  }
  if (filtreStatut.value !== "" && campagne.statut !== filtreStatut.value) {
    return false;
  }
  return true;
}

function afficherCartes() {
  const visibles = campagnes.filter(passeLesFiltres);
  viderElement(liste);
  compteur.textContent = visibles.length;
  message.classList.toggle("hidden", visibles.length > 0);
  for (const campagne of visibles) {
    liste.appendChild(creerCarteCampagne(campagne));
  }
}

// À l'ouverture de l'onglet, après une action, et quand le filtre « Département » de l'administration générale change
export async function chargerCampagnes() {
  cacherMessage(alerteOnglet);
  try {
    campagnes = await appelerApi("GET", "/campagnes");
    afficherCartes();
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

filtreType.addEventListener("change", afficherCartes);
filtreStatut.addEventListener("change", afficherCartes);

// ===================== Le détail : les informations et les actions =====================

function creerInformation(titre, valeur) {
  const bloc = creerElement("div", "flex flex-col gap-0.5");
  bloc.append(
    creerElement(
      "span",
      "font-label text-label-sm text-text-secondary uppercase",
      titre,
    ),
    creerElement("span", "font-body text-body-md text-text-primary", valeur),
  );
  return bloc;
}

function afficherInformations(campagne) {
  viderElement(contenuDetail);
  const badges = creerElement("div", "flex flex-wrap items-center gap-2");
  badges.append(
    creerBadgeType(campagne.type),
    creerBadgeStatutCampagne(campagne),
    creerResumeRetenus(
      campagne,
      campagne.candidatures.filter(
        (candidature) => candidature.statut === "retenue",
      ).length,
    ),
  );
  contenuDetail.appendChild(badges);
  if (campagne.description) {
    contenuDetail.appendChild(
      creerElement(
        "p",
        "font-body text-body-md text-text-primary whitespace-pre-line",
        campagne.description,
      ),
    );
  }
  const grille = creerElement("div", "grid grid-cols-1 sm:grid-cols-2 gap-3");
  const lieu = [campagne.entreprise_ville, campagne.entreprise_pays]
    .filter(Boolean)
    .join(", ");
  if (campagne.entreprise !== null) {
    grille.append(
      creerInformation(
        "Entreprise",
        campagne.entreprise + (lieu !== "" ? " (" + lieu + ")" : ""),
      ),
      creerInformation(
        "E-mail de l'entreprise",
        campagne.entreprise_email || "non renseigné",
      ),
    );
  } else {
    grille.append(creerInformation("Entreprise", decrireEntreprise(campagne)));
  }
  grille.append(
    creerInformation("Étudiants visés", decrireCible(campagne)),
    creerInformation(
      "Places (indicatif)",
      campagne.places === null ? "non précisé" : String(campagne.places),
    ),
    creerInformation("Date limite", formaterDate(campagne.date_limite)),
    creerInformation("Année universitaire", campagne.annee_universitaire),
  );
  contenuDetail.appendChild(grille);
}

// Annuler supprime la campagne : le serveur le refuse dès qu'un CV a été transmis ou qu'une candidature a été décidée.
// On ne montre le bouton que si c'est encore possible.
function peutEtreAnnulee(campagne) {
  return campagne.candidatures.every(function (candidature) {
    return candidature.statut === "envoyee" || candidature.statut === "retiree";
  });
}

function creerBoutonFermer(campagne) {
  return creerPetitBouton("Fermer", "lock", "secondaire", function () {
    demanderConfirmation(
      {
        titre: "Fermer la campagne",
        texte:
          "Les étudiants ne pourront plus candidater. Vous pourrez encore décider des candidatures reçues, et rouvrir la campagne plus tard.",
        bouton: "Fermer la campagne",
        motif: "aucun",
      },
      async function () {
        await appelerApi("PUT", "/campagnes/" + campagne.id + "/fermer", {});
        await rechargerDetail();
      },
    );
  });
}

function creerBoutonAnnuler(campagne) {
  return creerPetitBouton("Annuler la campagne", "delete", "danger", function () {
    demanderConfirmation(
      {
        titre: "Annuler la campagne",
        texte:
          "La campagne et ses candidatures sont supprimées, avec les CV déposés. Les étudiants qui ont candidaté sont prévenus. Cette action ne se défait pas.",
        bouton: "Annuler la campagne",
        motif: "facultatif",
      },
      async function (motif) {
        await appelerApi("PUT", "/campagnes/" + campagne.id + "/annuler", {
          motif: motif,
        });
        // La campagne n'existe plus : on ferme son détail et on relit la liste
        fermerFenetre("fenetre-detail-campagne");
        await chargerCampagnes();
      },
    );
  });
}

// Modifier toujours ; Fermer si elle est ouverte, Rouvrir si elle est fermée ; Annuler tant que rien n'est transmis ni décidé
function afficherActions(campagne) {
  viderElement(actionsDetail);
  if (!peutEcrire()) {
    return;
  }
  actionsDetail.appendChild(
    creerPetitBouton("Modifier", "edit", "secondaire", function () {
      ouvrirFormulaire(campagne);
    }),
  );
  if (campagne.statut === "ouverte") {
    actionsDetail.appendChild(creerBoutonFermer(campagne));
  } else {
    actionsDetail.appendChild(
      creerPetitBouton("Rouvrir", "lock_open", "secondaire", function () {
        ouvrirReouverture(campagne);
      }),
    );
  }
  if (peutEtreAnnulee(campagne)) {
    actionsDetail.appendChild(creerBoutonAnnuler(campagne));
  }
}

// ===================== Rouvrir une campagne fermée =====================

const champDateReouverture = document.getElementById("champ-date-rouvrir-campagne");

// La date proposée : l'ancienne si elle n'est pas passée, sinon rien (l'admin doit en choisir une)
function ouvrirReouverture(campagne) {
  const aujourdhui = dateDuJourADakar();
  const ancienneDate = campagne.date_limite.slice(0, 10);
  document.getElementById("sous-titre-rouvrir-campagne").textContent = campagne.titre;
  ouvrirFenetre("fenetre-rouvrir-campagne");
  champDateReouverture.min = aujourdhui;
  if (ancienneDate >= aujourdhui) {
    champDateReouverture.value = ancienneDate;
  }
}

brancherFormulaire("rouvrir-campagne", async function () {
  await appelerApi("PUT", "/campagnes/" + campagneOuverte.id + "/rouvrir", {
    date_limite: champDateReouverture.value,
  });
  await rechargerDetail();
});

// ===================== Le détail : les candidatures =====================

const LIBELLES_STATUT_CANDIDATURE = {
  envoyee: "Candidature envoyée",
  transmise: "CV transmis",
  retenue: "Retenu(e)",
  non_retenue: "Non retenu(e)",
  retiree: "Retirée",
};

const COULEURS_STATUT_CANDIDATURE = {
  envoyee: "attente",
  transmise: "enCours",
  retenue: "valide",
  non_retenue: "refuse",
  retiree: "brouillon",
};

// Celles qui attendent une décision en premier, les retirées en bas
const ORDRE_STATUT_CANDIDATURE = [
  "envoyee",
  "transmise",
  "retenue",
  "non_retenue",
  "retiree",
];

function trierCandidatures(candidatures) {
  return candidatures.slice().sort(function (a, b) {
    return (
      ORDRE_STATUT_CANDIDATURE.indexOf(a.statut) -
      ORDRE_STATUT_CANDIDATURE.indexOf(b.statut)
    );
  });
}

function estEnAttenteDeDecision(candidature) {
  return candidature.statut === "envoyee" || candidature.statut === "transmise";
}

function creerLigneCandidature(candidature, campagne) {
  const ligne = creerLigneDeListe();
  const texte = creerElement("div", "flex flex-col gap-1 min-w-0");
  const nom = creerElement("div", "flex flex-wrap items-center gap-2");
  nom.append(
    creerElement(
      "span",
      "font-label text-label-lg text-text-primary",
      nomComplet(
        candidature.etudiant_prenom,
        candidature.etudiant_nom,
        "Étudiant",
      ),
    ),
    creerBadge(
      LIBELLES_STATUT_CANDIDATURE[candidature.statut],
      COULEURS_STATUT_CANDIDATURE[candidature.statut],
    ),
  );
  texte.append(
    nom,
    creerElement(
      "span",
      "font-body text-body-sm text-text-secondary",
      [candidature.code_permanent, candidature.filiere, candidature.niveau]
        .filter(Boolean)
        .join(" · ") +
        " · candidature du " +
        formaterDate(candidature.created_at),
    ),
  );
  if (candidature.statut === "retenue" && candidature.stage_id !== null) {
    texte.appendChild(
      creerElement(
        "span",
        "font-body text-body-sm text-status-validated-text",
        "Son stage est créé (onglet Stages).",
      ),
    );
  }

  const boutons = creerElement("div", "flex flex-wrap items-center gap-2");
  boutons.appendChild(
    creerPetitBouton("Voir le CV", "description", "secondaire", function () {
      ouvrirApercuDeChemin(
        "/candidatures/" + candidature.id + "/cv",
        candidature.cv_nom_original,
      );
    }),
  );
  // La lettre de motivation est facultative (offre seulement) : le bouton n'existe que si elle a été déposée
  if (candidature.lettre_nom_original !== null) {
    boutons.appendChild(
      creerPetitBouton("Voir la lettre", "draft", "secondaire", function () {
        ouvrirApercuDeChemin(
          "/candidatures/" + candidature.id + "/lettre",
          candidature.lettre_nom_original,
        );
      }),
    );
  }
  if (peutEcrire() && estEnAttenteDeDecision(candidature)) {
    boutons.appendChild(
      creerPetitBouton("Ne pas retenir", "person_off", "danger", function () {
        demanderNePasRetenir(candidature);
      }),
    );
    boutons.appendChild(
      creerPetitBouton("Retenir", "how_to_reg", "principal", function () {
        ouvrirRetenir(candidature);
      }),
    );
  }
  ligne.append(texte, boutons);
  return ligne;
}

function afficherCandidatures(campagne) {
  viderElement(listeCandidatures);
  compteurCandidatures.textContent = campagne.candidatures.length;
  if (campagne.candidatures.length === 0) {
    listeCandidatures.appendChild(
      creerElement(
        "p",
        "font-body text-body-sm text-text-secondary",
        "Aucune candidature pour le moment.",
      ),
    );
  }
  for (const candidature of trierCandidatures(campagne.candidatures)) {
    listeCandidatures.appendChild(creerLigneCandidature(candidature, campagne));
  }
}

function afficherDetail(campagne) {
  campagneOuverte = campagne;
  titreDetail.textContent = campagne.titre;
  sousTitreDetail.textContent = decrireEntreprise(campagne);
  afficherInformations(campagne);
  afficherActions(campagne);
  afficherCandidatures(campagne);

  // C3 : afficher la zone de transmission des CV.
  afficherTransmission(
    zoneTransmission,
    campagne,
    campagne.candidatures,
    rechargerDetail,
  );
}

async function ouvrirDetail(campagneId) {
  cacherMessage(alerteDetail);
  try {
    afficherDetail(await appelerApi("GET", "/campagnes/" + campagneId));
    ouvrirFenetre("fenetre-detail-campagne");
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

// Relit la campagne et redessine le détail, puis la liste derrière (les nombres ont pu changer).
// C'est la fonction « recharger » que C reçoit.
async function rechargerDetail() {
  afficherDetail(await appelerApi("GET", "/campagnes/" + campagneOuverte.id));
  await chargerCampagnes();
}

// ===================== Retenir / ne pas retenir =====================

const champPoste = document.getElementById("champ-poste-retenir");
const sousTitreRetenir = document.getElementById("sous-titre-retenir");
const blocEntrepriseRetenir = document.getElementById("bloc-entreprise-retenir");
const champEntrepriseRetenir = document.getElementById("champ-entreprise-retenir");

// Pour un envoi de CV, l'admin choisit l'entreprise qui a retenu l'étudiant (décidé le 20 décembre).
// Pour une offre, c'est l'entreprise de la campagne : pas de liste.
async function ouvrirRetenir(candidature) {
  candidatureARetenir = candidature;
  const envoiDeCv = campagneOuverte.type === "envoi_cv";
  sousTitreRetenir.textContent =
    nomComplet(candidature.etudiant_prenom, candidature.etudiant_nom, "Étudiant") +
    " · " +
    decrireEntreprise(campagneOuverte);
  blocEntrepriseRetenir.classList.toggle("hidden", !envoiDeCv);
  ouvrirFenetre("fenetre-retenir");
  champPoste.value = campagneOuverte.titre;
  if (!envoiDeCv) {
    return;
  }
  try {
    const entreprises = await appelerApi("GET", "/entreprises");
    remplirListeDeroulante(
      champEntrepriseRetenir,
      "Choisir l'entreprise",
      entreprises,
      (entreprise) => entreprise.raison_sociale + (entreprise.ville ? " · " + entreprise.ville : ""),
      (entreprise) => String(entreprise.id),
    );
  } catch (err) {
    afficherErreur(document.getElementById("alerte-retenir"), err.message);
  }
}

// Le corps envoyé : le poste s'il est rempli, et l'entreprise pour un envoi de CV
function lireRetenir() {
  const corps = {};
  const poste = champPoste.value.trim();
  if (poste !== "") {
    corps.poste = poste;
  }
  if (campagneOuverte.type === "envoi_cv") {
    if (champEntrepriseRetenir.value === "") {
      throw new Error("Choisissez l'entreprise qui accueille l'étudiant.");
    }
    corps.entreprise_id = Number(champEntrepriseRetenir.value);
  }
  return corps;
}

brancherFormulaire("retenir", async function () {
  await appelerApi(
    "PUT",
    "/candidatures/" + candidatureARetenir.id + "/retenir",
    lireRetenir(),
  );
  await rechargerDetail();
});

function demanderNePasRetenir(candidature) {
  demanderConfirmation(
    {
      titre: "Ne pas retenir",
      texte:
        nomComplet(
          candidature.etudiant_prenom,
          candidature.etudiant_nom,
          "Cet étudiant",
        ) +
        " sera prévenu(e) que sa candidature n'est pas retenue. Cette décision ne se défait pas.",
      bouton: "Ne pas retenir",
      motif: "aucun",
    },
    async function () {
      await appelerApi(
        "PUT",
        "/candidatures/" + candidature.id + "/ne-pas-retenir",
        {},
      );
      await rechargerDetail();
    },
  );
}

// ===================== Le formulaire : nouvelle campagne / modifier =====================

const titreFormulaire = document.getElementById("titre-campagne");
const sousTitreFormulaire = document.getElementById("sous-titre-campagne");
const texteBoutonFormulaire = document.getElementById("bouton-campagne-texte");
const aideType = document.getElementById("aide-type-campagne");
const champType = document.getElementById("champ-type-campagne");
const champEntreprise = document.getElementById("champ-entreprise-campagne");
const blocEntreprise = document.getElementById("bloc-entreprise-campagne");
const champAnnee = document.getElementById("champ-annee-campagne");
const champTitre = document.getElementById("champ-titre-campagne");
const champDescription = document.getElementById("champ-description-campagne");
const groupeFilieres = document.getElementById("groupe-filieres-campagne");
const champNiveau = document.getElementById("champ-niveau-campagne");
const champPlaces = document.getElementById("champ-places-campagne");
const champDateLimite = document.getElementById("champ-date-limite-campagne");

// Une case à cocher par filière qui existe chez les étudiants du département
function remplirFilieres(filieres, cochees) {
  viderElement(groupeFilieres);
  if (filieres.length === 0) {
    groupeFilieres.appendChild(
      creerElement(
        "span",
        "font-body text-body-sm text-text-secondary",
        "Aucune filière dans ce département.",
      ),
    );
  }
  for (const filiere of filieres) {
    const etiquette = creerElement(
      "label",
      "inline-flex items-center gap-2 font-body text-body-md text-text-primary",
    );
    const case_ = document.createElement("input");
    case_.type = "checkbox";
    case_.value = filiere;
    case_.checked = cochees.includes(filiere);
    etiquette.append(case_, creerElement("span", "", filiere));
    groupeFilieres.appendChild(etiquette);
  }
}

function lireFilieresCochees() {
  const cochees = [];
  for (const case_ of groupeFilieres.querySelectorAll(
    'input[type="checkbox"]:checked',
  )) {
    cochees.push(case_.value);
  }
  return cochees;
}

// Une offre a une entreprise ; un envoi de CV n'en a pas : on cache la liste et on explique
function afficherChampEntreprise() {
  const envoiDeCv = champType.value === "envoi_cv";
  blocEntreprise.classList.toggle("hidden", envoiDeCv);
  if (envoiDeCv) {
    aideType.textContent =
      "Envoi de CV : vous collectez les CV d'une filière, puis vous les envoyez vous-même aux entreprises de votre choix (sur la plateforme ou non).";
  } else {
    aideType.textContent =
      "Offre d'entreprise : les étudiants candidatent à l'offre de cette entreprise.";
  }
}

champType.addEventListener("change", afficherChampEntreprise);

// Les textes du formulaire : nouvelle campagne ou modification (le type, l'entreprise et l'année se modifient toujours)
function preparerTextes(campagne) {
  const enModification = campagne !== null;
  titreFormulaire.textContent = enModification
    ? "Modifier la campagne"
    : "Nouvelle campagne";
  sousTitreFormulaire.textContent = enModification ? campagne.titre : "";
  texteBoutonFormulaire.textContent = enModification
    ? "Enregistrer"
    : "Publier la campagne";
}

// La date limite ne peut pas être dans le passé, sauf si c'est déjà celle de la campagne qu'on modifie
function reglerDateMinimale(campagne) {
  const aujourdhui = dateDuJourADakar();
  const dateActuelle =
    campagne === null ? null : campagne.date_limite.slice(0, 10);
  champDateLimite.min =
    dateActuelle !== null && dateActuelle < aujourdhui
      ? dateActuelle
      : aujourdhui;
}

// Ouvre le formulaire vide (campagne = null) ou rempli avec la campagne à modifier
async function ouvrirFormulaire(campagne) {
  cacherMessage(alerteOnglet);
  try {
    const entreprises = await appelerApi("GET", "/entreprises");
    const valeurs = await appelerApi("GET", "/campagnes/filieres");
    campagneModifiee = campagne;
    remplirListeDeroulante(
      champEntreprise,
      "Choisir une entreprise",
      entreprises,
      (entreprise) =>
        entreprise.raison_sociale +
        (entreprise.ville ? " · " + entreprise.ville : ""),
      (entreprise) => String(entreprise.id),
    );
    remplirListeDeroulante(
      champNiveau,
      "Tous les niveaux",
      valeurs.niveaux,
      (niveau) => niveau,
      (niveau) => niveau,
    );
    remplirFilieres(
      valeurs.filieres,
      campagne === null ? [] : campagne.filieres,
    );
    remplirListeAnnees(campagne);
    preparerTextes(campagne);
    reglerDateMinimale(campagne);
    ouvrirFenetre("fenetre-campagne");
    remplirChamps(campagne);
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

// L'année précédente ou celle en cours, sans valeur par défaut pour une nouvelle campagne (décidé le 20 décembre).
// En modification, l'année de la campagne reste dans la liste, même si elle est plus ancienne.
function remplirListeAnnees(campagne) {
  const annees = listerAnneesPossibles();
  if (campagne !== null && !annees.includes(campagne.annee_universitaire)) {
    annees.unshift(campagne.annee_universitaire);
  }
  remplirListeDeroulante(champAnnee, "Choisir l'année", annees, (annee) => annee, (annee) => annee);
}

function remplirChamps(campagne) {
  if (campagne === null) {
    champType.value = "offre";
    afficherChampEntreprise();
    return;
  }
  champType.value = campagne.type;
  afficherChampEntreprise();
  champEntreprise.value = campagne.entreprise_id === null ? "" : String(campagne.entreprise_id);
  champAnnee.value = campagne.annee_universitaire;
  champTitre.value = campagne.titre;
  champDescription.value = campagne.description || "";
  champNiveau.value = campagne.niveau === null ? "" : campagne.niveau;
  champPlaces.value = campagne.places === null ? "" : String(campagne.places);
  champDateLimite.value = campagne.date_limite.slice(0, 10);
}

// Les champs de la création et de la modification (les mêmes, depuis le 20 décembre).
// Lève une erreur si le type ou l'année manque (le serveur revérifie tout).
function lireChamps() {
  if (champAnnee.value === "") {
    throw new Error("Choisissez l'année universitaire de la campagne.");
  }
  let entrepriseId = null;
  if (champType.value === "offre") {
    if (champEntreprise.value === "") {
      throw new Error("Choisissez l'entreprise de l'offre.");
    }
    entrepriseId = Number(champEntreprise.value);
  }
  return {
    type: champType.value,
    entreprise_id: entrepriseId,
    annee_universitaire: champAnnee.value,
    titre: champTitre.value.trim(),
    description: champDescription.value.trim(),
    filieres: lireFilieresCochees(),
    niveau: champNiveau.value === "" ? null : champNiveau.value,
    places: champPlaces.value === "" ? null : Number(champPlaces.value),
    date_limite: champDateLimite.value,
  };
}

document
  .getElementById("bouton-nouvelle-campagne")
  .addEventListener("click", function () {
    ouvrirFormulaire(null);
  });

brancherFormulaire("campagne", async function () {
  const champs = lireChamps();
  if (campagneModifiee === null) {
    const creee = await appelerApi("POST", "/campagnes", champs);
    await chargerCampagnes();
    ouvrirDetail(creee.id);
    return;
  }
  await appelerApi("PUT", "/campagnes/" + campagneModifiee.id, champs);
  await rechargerDetail();
});
