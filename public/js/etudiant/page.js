// Le point d'entrée de etudiant.html. Il fait toujours les mêmes choses :
//   1. vérifier le rôle, afficher l'en-tête, activer les onglets (les 3 appels du socle de A) ;
//   2. brancher UNE fois les boutons et formulaires de chaque onglet (initialiser…) ;
//   3. à chaque affichage d'onglet : charger le contexte (stage, convention, jalons…), remplir le haut de page,
//      puis remplir l'onglet demandé.
// Le contenu de chaque onglet est dans son propre fichier (js/etudiant/<onglet>.js).

import { verifierRolePage } from "../commun/garde.js";
import { afficherEntete } from "../commun/entete.js";
import { activerOnglets } from "../commun/onglets.js";
import { afficherErreur, cacherMessage } from "../commun/outils.js";

import { chargerContexte } from "./contexte.js";
import { afficherHautDePage } from "./haut-de-page.js";
import { chargerVueEnsemble } from "./vue-ensemble.js";
import {
  chargerObtenirStage,
  initialiserObtenirStage,
} from "./obtenir-stage.js";
import { chargerConvention, initialiserConvention } from "./convention.js";
import { chargerCampagnes, initialiserCampagnes } from "./campagnes.js";
import { chargerMonStage, initialiserMonStage } from "./mon-stage.js";
import { chargerFinDeStage } from "./fin-de-stage.js";
import { initialiserDepot } from "./depot.js";

const utilisateur = verifierRolePage("etudiant"); // pas le bon rôle → retour à login.html
afficherEntete(utilisateur);

let ongletAffiche = null;
let numeroDeChargement = 0;

// Recharge l'onglet affiché (après un dépôt, une déclaration, une soumission…)
async function rafraichir() {
  await chargerOnglet(ongletAffiche);
}

async function remplirOnglet(nom, ctx) {
  if (nom === "vue-ensemble") {
    await chargerVueEnsemble(ctx);
  } else if (nom === "obtenir-stage") {
    chargerObtenirStage(ctx);
    await chargerCampagnes(ctx);
  } else if (nom === "convention") {
    chargerConvention(ctx);
  } else if (nom === "mon-stage") {
    await chargerMonStage(ctx);
  } else if (nom === "fin-de-stage") {
    await chargerFinDeStage(ctx);
  }
}

// Appelée par onglets.js à chaque fois qu'un onglet s'affiche
async function chargerOnglet(nom) {
  ongletAffiche = nom;
  numeroDeChargement += 1;
  const monNumero = numeroDeChargement;

  const zoneMessage = document.getElementById("message-page");
  cacherMessage(zoneMessage);
  try {
    const ctx = await chargerContexte();
    // Si l'étudiant a changé d'onglet pendant l'attente, ce chargement est périmé : on ne dessine rien
    if (monNumero !== numeroDeChargement) {
      return;
    }
    afficherHautDePage(ctx);
    await remplirOnglet(nom, ctx);
  } catch (err) {
    afficherErreur(zoneMessage, err.message);
  }
}

initialiserDepot(rafraichir);
initialiserObtenirStage(rafraichir);
initialiserCampagnes(rafraichir);
initialiserConvention(rafraichir);
initialiserMonStage(rafraichir);
activerOnglets(chargerOnglet);
