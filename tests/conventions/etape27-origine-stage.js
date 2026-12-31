
// tests/conventions/etape27-origine-stage.js
// C5 : origine du stage dans les listes, les dossiers et les conventions.

const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");

const aide = require("./aide");
const campagnesService = require("../../src/services/campagnes");

const TITRE_CAMPAGNE = "Campagne de test C5 origine";
const FILIERE = "Ingénierie informatique";

let campagneId;

async function creerCampagneTest() {
  return campagnesService.creerCampagne(
    {
      type: "offre",
      departementId: 2,
      entrepriseId: 1,
      titre: TITRE_CAMPAGNE,
      description: "Campagne de test C5.",
      niveau: "L3",
      places: 3,
      dateLimite: aide.dateDansDesAnnees(2, "12-31"),
      anneeUniversitaire: "2026-2027",
      filieres: [FILIERE],
    },
    11,
  );
}

async function definirOrigineStage(stageId, origine, idCampagne = null) {
  await aide.interrogerBase(
    `UPDATE stages
     SET origine = $1, campagne_id = $2
     WHERE id = $3`,
    [origine, idCampagne, stageId],
  );
}

async function verifierOrigineConvention(compte, conventionId) {
  const reponse = await aide.appeler(
    "GET",
    "/api/conventions/a-traiter",
    compte,
  );

  aide.verifierSucces(reponse, 200);

  const convention = reponse.json.data.find(
    (ligne) => ligne.id === conventionId,
  );

  assert.ok(
    convention,
    `La convention ${conventionId} doit être présente pour ${compte}.`,
  );

  assert.equal(convention.origine, "offre");
  assert.equal(convention.campagne_titre, TITRE_CAMPAGNE);
}

describe("C5 : origine du stage", () => {
  before(async () => {
    aide.reinitialiserBase();
    campagneId = await creerCampagneTest();
  });

  describe("API des stages", () => {
    it("retourne les trois origines possibles dans le dossier d'un stage", async () => {
      const origines = ["individuelle", "offre", "envoi_cv"];

      for (const origine of origines) {
        await definirOrigineStage(
          9,
          origine,
          origine === "individuelle" ? null : campagneId,
        );

        const reponse = await aide.appeler(
          "GET",
          "/api/stages/9",
          "cheikh",
        );

        aide.verifierSucces(reponse, 200);

        assert.equal(
          reponse.json.data.origine,
          origine,
          `L'origine du stage doit être ${origine}.`,
        );
      }
    });

    it("retourne le titre de la campagne associée au stage", async () => {
      await definirOrigineStage(9, "offre", campagneId);

      const reponse = await aide.appeler(
        "GET",
        "/api/stages/9",
        "cheikh",
      );

      aide.verifierSucces(reponse, 200);
      assert.equal(reponse.json.data.origine, "offre");
      assert.equal(reponse.json.data.campagne_titre, TITRE_CAMPAGNE);
    });

    it("conserve un titre de campagne nul pour un stage individuel", async () => {
      await definirOrigineStage(9, "individuelle", null);

      const reponse = await aide.appeler(
        "GET",
        "/api/stages/9",
        "cheikh",
      );

      aide.verifierSucces(reponse, 200);
      assert.equal(reponse.json.data.origine, "individuelle");
      assert.equal(reponse.json.data.campagne_titre, null);
    });

    it("retourne l'origine et le titre de campagne dans la liste des stages", async () => {
      await definirOrigineStage(9, "offre", campagneId);

      const reponse = await aide.appeler(
        "GET",
        "/api/stages",
        "lamine",
      );

      aide.verifierSucces(reponse, 200);

      const stage = reponse.json.data.find((ligne) => ligne.id === 9);

      assert.ok(stage, "Le stage 9 doit être présent dans la liste.");
      assert.equal(stage.origine, "offre");
      assert.equal(stage.campagne_titre, TITRE_CAMPAGNE);
    });
  });

  describe("Listes des conventions à traiter", () => {
    before(async () => {
      await aide.interrogerBase(
        `UPDATE stages
         SET origine = 'offre', campagne_id = $1
         WHERE id IN (
           SELECT stage_id
           FROM conventions
           WHERE id = ANY($2::int[])
         )`,
        [campagneId, [2, 4, 5, 7]],
      );
    });

    it("retourne l'origine pour le maître de stage", async () => {
      await verifierOrigineConvention("babacar", 2);
    });

    it("retourne l'origine pour l'encadrant", async () => {
      await verifierOrigineConvention("mamadou", 4);
    });

    it("retourne l'origine pour l'administrateur de département", async () => {
      await verifierOrigineConvention("adminGestion", 5);
      await verifierOrigineConvention("adminInformatique", 7);
    });

    it("retourne l'origine pour l'administrateur général", async () => {
      const reponse = await aide.appeler(
        "GET",
        "/api/conventions/a-traiter",
        "adminTous",
      );

      aide.verifierSucces(reponse, 200);

      for (const conventionId of [5, 7]) {
        const convention = reponse.json.data.find(
          (ligne) => ligne.id === conventionId,
        );

        assert.ok(
          convention,
          `La convention ${conventionId} doit être présente.`,
        );

        assert.equal(convention.origine, "offre");
        assert.equal(convention.campagne_titre, TITRE_CAMPAGNE);
      }
    });
  });
});
