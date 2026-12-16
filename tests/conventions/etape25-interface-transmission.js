
// tests/conventions/etape25-interface-transmission.js
// Étape 25 : interface admin de transmission des CV (C3).
//
// Ces tests vérifient le contrat d'intégration entre le module C3,
// la page admin et l'API C2.
// Les interactions réelles seront vérifiées dans le navigateur.

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const RACINE = path.resolve(__dirname, "../..");

function lireFichier(chemin) {
  return fs.readFileSync(
    path.join(RACINE, chemin),
    "utf8",
  );
}

describe("C3 : interface admin de transmission des CV", () => {
  const moduleTransmission = lireFichier(
    "public/js/admin/campagne-transmission.js",
  );

  const pageCampagnes = lireFichier(
    "public/js/admin/campagnes.js",
  );

  const pageAdmin = lireFichier(
    "public/admin.html",
  );

  it("expose afficherTransmission et utilise le détail de campagne", () => {
    assert.match(
      moduleTransmission,
      /export function afficherTransmission\s*\(/,
    );

    assert.match(
      pageCampagnes,
      /import\s*\{\s*afficherTransmission\s*\}\s*from\s*["']\.\/campagne-transmission\.js["']/,
    );

    assert.match(
      pageCampagnes,
      /afficherTransmission\s*\(\s*zoneTransmission\s*,\s*campagne\s*,\s*campagne\.candidatures\s*,\s*rechargerDetail\s*,?\s*\)/s,
    );
  });

  it("utilise la zone HTML déjà prévue dans le détail de campagne", () => {
    assert.match(
      pageAdmin,
      /id=["']zone-transmission-campagne["']/,
    );

    assert.match(
      pageCampagnes,
      /getElementById\s*\(\s*["']zone-transmission-campagne["']\s*,?\s*\)/,
    );
  });

  it("réserve l'interface aux campagnes de type envoi_cv", () => {
    assert.match(
      moduleTransmission,
      /campagne\.type\s*!==\s*["']envoi_cv["']/,
    );
  });

  it("ne propose que les candidatures au statut envoyee", () => {
    assert.match(
      moduleTransmission,
      /candidature\.statut\s*===\s*["']envoyee["']/,
    );
  });

  it("respecte la limite de 20 CV", () => {
    assert.match(
      moduleTransmission,
      /const NOMBRE_MAX_CV\s*=\s*20/,
    );

    assert.match(
      moduleTransmission,
      /selection\.size\s*>=\s*NOMBRE_MAX_CV/,
    );
  });

  it("utilise le mode lecture seule de l'administration générale", () => {
    assert.match(
      moduleTransmission,
      /import\s*\{\s*peutEcrire\s*\}\s*from\s*["']\.\/etat\.js["']/,
    );

    assert.match(
      moduleTransmission,
      /if\s*\(\s*!peutEcrire\(\)\s*\)/,
    );
  });

  it("laisse le serveur vérifier l'adresse e-mail de l'entreprise", () => {
    assert.match(
      moduleTransmission,
      /appelerApi\s*\(\s*["']PUT["']/,
    );

    assert.match(
      moduleTransmission,
      /catch\s*\(\s*err\s*\)/,
    );

    assert.match(
      moduleTransmission,
      /afficherErreur\s*\(\s*message\s*,\s*err\.message/s,
    );
  });

  it("appelle la route C2 avec les identifiants sélectionnés", () => {
    assert.match(
      moduleTransmission,
      /appelerApi\s*\(\s*["']PUT["']\s*,\s*["']\/campagnes\/["']\s*\+\s*campagne\.id\s*\+\s*["']\/transmettre["']/s,
    );

    assert.match(
      moduleTransmission,
      /candidature_ids\s*:\s*ids/,
    );
  });

  it("affiche le nombre transmis et recharge le détail après succès", () => {
    assert.match(
      moduleTransmission,
      /resultat\.nombre_transmis/,
    );

    assert.match(
      moduleTransmission,
      /await\s+recharger\(\)/,
    );
  });

  it("ne crée pas l'interface pour une campagne annulée", () => {
    assert.match(
      moduleTransmission,
      /campagne\.statut\s*===\s*["']annulee["']/,
    );
  });

  it("affiche la filière et le niveau de chaque étudiant", () => {
    assert.match(
      moduleTransmission,
      /candidature\.filiere/,
    );

    assert.match(
      moduleTransmission,
      /candidature\.niveau/,
    );
  });

  it("utilise les fonctions communes pour les messages", () => {
    assert.match(
      moduleTransmission,
      /afficherErreur/,
    );

    assert.match(
      moduleTransmission,
      /afficherSucces/,
    );
  });
});
