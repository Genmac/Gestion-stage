
// tests/conventions.test.js
// Le fichier à lancer :  node --test tests/conventions.test.js
// Il démarre le serveur, connecte les comptes du seed, puis déroule les étapes dans l'ordre.
// Chaque étape remet la base à zéro avant ses tests.
// Pour ajouter une étape : créer tests/conventions/etapeN-....js et ajouter UNE ligne require ci-dessous.

// Les e-mails ne partent pas pendant les tests : à poser AVANT de charger le serveur (voir src/services/emails.js).
process.env.NODE_ENV = "test";
const { before, after } = require("node:test");
const aide = require("./conventions/aide");

before(async () => {
  aide.reinitialiserBase();
  await aide.demarrerServeur();
  await aide.connecterTous();
});

after(async () => {
  await aide.arreterServeur();
});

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
require("./conventions/etape23-transmission");
