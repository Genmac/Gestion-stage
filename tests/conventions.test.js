
// tests/conventions.test.js
// Le fichier à lancer : node --test tests/conventions.test.js
//
// Il démarre le serveur, connecte les comptes du seed,
// puis déroule les étapes dans l'ordre.
//
// Chaque étape remet la base à zéro avant ses tests.
// Pour ajouter une étape : créer le fichier correspondant
// dans tests/conventions/ et ajouter UNE ligne require.

// Les e-mails ne partent pas pendant les tests.
// Cette variable doit être définie avant de charger le serveur.
process.env.NODE_ENV = "test";

const { before, after } = require("node:test");
const aide = require("./conventions/aide");

// Démarrage commun du serveur.
before(async () => {
  aide.reinitialiserBase();

  await aide.demarrerServeur();

  await aide.connecterTous();
});

// Arrêt commun du serveur.
after(async () => {
  await aide.arreterServeur();
});

// ===================== ÉTAPES EXISTANTES =====================

require("./conventions/etape2-lecture");
require("./conventions/etape3-a-traiter");
require("./conventions/etape4-etudiant");
require("./conventions/etape5-circuit");
require("./conventions/etape6-refus-generation");
require("./conventions/etape7-pdf");
require("./conventions/etape8-scan");
require("./conventions/etape10-criteres");
require("./conventions/etape11-evaluations");
require("./conventions/etape12-soutenances");
require("./conventions/etape13-cloture");
require("./conventions/etape14-listes");
require("./conventions/etape15-admin");
require("./conventions/etape16-indicateurs");
require("./conventions/etape17-stages-annules");
require("./conventions/etape18-rappels");
require("./conventions/etape19-deploiement");
require("./conventions/etape20-emails");
require("./conventions/etape21-campagnes");
require("./conventions/etape22-candidatures");

// ===================== B6 : RETENIR / NE PAS RETENIR =====================

require("./conventions/etape23-retenir");

// ===================== C2 : TRANSMISSION DES CV =====================

require("./conventions/etape24-transmission");

// ===================== C3 : INTERFACE DE TRANSMISSION =====================

require("./conventions/etape25-interface-transmission");

// ===================== C4 : ANNONCE AUX ÉTUDIANTS =====================

require("./conventions/etape26-annonce-campagne");

// ===================== C5 : ORIGINE DES STAGES =====================

require("./conventions/etape27-origine-stage");

// ===================== 20 DÉCEMBRE : ANNÉE CHOISIE ET UN STAGE À LA FOIS =====================

require("./conventions/etape28-annees");

// ===================== 21 DÉCEMBRE : SUPPRIMER UN STAGE DÉCLARÉ PAR ERREUR =====================

require("./conventions/etape29-supprimer-declaration");

// ===================== 27 DÉCEMBRE : MODIFIER OU SUPPRIMER UN JALON AJOUTÉ =====================

require("./conventions/etape30-modifier-jalon");

// ===================== 27 DÉCEMBRE : ENVOYER DES CV PAR E-MAIL =====================

require("./conventions/etape31-envoi-cv");

// ===================== 27 DÉCEMBRE : LE MODÈLE DES E-MAILS =====================

require("./conventions/etape32-modele-email");

// ===================== 27 DÉCEMBRE : LES CORRECTIONS DU TEST UTILISATEUR =====================

require("./conventions/etape33-test-utilisateur");

// ===================== 31 DÉCEMBRE : LE NIVEAU D'UN ÉTUDIANT =====================

require("./conventions/etape34-niveau-etudiant");

// ===================== 31 DÉCEMBRE : LES TÉLÉPHONES ET LES E-MAILS =====================

require("./conventions/etape35-coordonnees");

// ===================== 31 DÉCEMBRE : LES AUTRES CHAMPS DES FORMULAIRES =====================

require("./conventions/etape36-champs-formulaires");

// ===================== 31 DÉCEMBRE : LES ATTAQUES POSSIBLES =====================

require("./conventions/etape37-attaques");
