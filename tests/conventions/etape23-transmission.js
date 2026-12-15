
const fs = require("fs");
const path = require("path");
const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const aide = require("./aide");
const { emailsDesTests } = require("../../src/services/emails");

const CV = {
  octets: Buffer.from("%PDF-1.4\n% CV de test\n"),
  nom: "CV test.pdf",
  typeMime: "application/pdf",
};

async function creerCampagne(titre) {
  const reponse = await aide.appeler(
    "POST",
    "/api/campagnes",
    "adminInformatique",
    {
      type: "offre",
      entreprise_id: 1,
      titre: titre || "Campagne test",
      description: "Test transmission",
      filieres: [],
      niveau: null,
      places: 5,
      date_limite: "2099-12-31",
    },
  );

  aide.verifierSucces(reponse, 201);
  return reponse.json.data;
}

async function ajouterCandidature(campagneId, compte) {
  const reponse = await aide.envoyerFichier(
    `/api/campagnes/${campagneId}/candidatures`,
    compte,
    CV,
    "cv",
    {},
  );

  aide.verifierSucces(reponse, 201);
  return reponse.json.data;
}

async function transmettre(campagneId, ids, compte) {
  return aide.appeler(
    "PUT",
    `/api/campagnes/${campagneId}/transmettre`,
    compte || "adminInformatique",
    { candidature_ids: ids },
  );
}

async function lireStatuts(ids) {
  return aide.interrogerBase(
    `SELECT id, statut, transmise_le
     FROM candidatures
     WHERE id = ANY($1::int[])
     ORDER BY id`,
    [ids],
  );
}

describe("C2 : transmettre les CV à l'entreprise", () => {
  before(async () => {
    aide.reinitialiserBase();
    await aide.demarrerServeur();
    await aide.connecterTous();
  });

  beforeEach(async () => {
    aide.reinitialiserBase();
    emailsDesTests.length = 0;
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "";
  });

  it("transmet plusieurs CV dans un seul e-mail et met les statuts à jour", async () => {
    const campagne = await creerCampagne("Transmission réussie");

    const awa = await ajouterCandidature(campagne.id, "awa");
    const fatou = await ajouterCandidature(campagne.id, "fatou");

    const reponse = await transmettre(campagne.id, [
      awa.id,
      fatou.id,
    ]);

    aide.verifierSucces(reponse, 200);

    assert.equal(reponse.json.data.nombre_transmis, 2);
    assert.equal(emailsDesTests.length, 1);

    const email = emailsDesTests[0];

    assert.deepEqual(email.destinataires, [
      "contact@teranga-digital.sn",
    ]);

    assert.equal(email.piecesJointes.length, 2);
    assert.ok(email.piecesJointes[0].nom.includes("CV -"));
    assert.ok(email.piecesJointes[0].nom.endsWith(".pdf"));

    const lignes = await lireStatuts([awa.id, fatou.id]);

    assert.equal(lignes.length, 2);
    assert.ok(lignes.every((ligne) => ligne.statut === "transmise"));
    assert.ok(lignes.every((ligne) => ligne.transmise_le !== null));

    const notifications = await aide.interrogerBase(
      `SELECT utilisateur_id, message
       FROM notifications
       WHERE utilisateur_id = ANY($1::int[])
       ORDER BY utilisateur_id`,
      [awa.etudiant_id, fatou.etudiant_id],
    );

    assert.equal(notifications.length, 2);
    assert.ok(notifications.every((n) =>
      n.message.includes("transmis à l'entreprise"),
    ));
  });

  it("entreprise sans e-mail : 400, aucun e-mail et aucun changement", async () => {
    const campagne = await creerCampagne("Sans e-mail");

    const candidature = await ajouterCandidature(campagne.id, "awa");

    await aide.interrogerBase(
      "UPDATE entreprises SET email = NULL WHERE id = 1",
    );

    const reponse = await transmettre(campagne.id, [candidature.id]);

    aide.verifierRefus(reponse, 400);
    assert.equal(emailsDesTests.length, 0);

    const lignes = await lireStatuts([candidature.id]);
    assert.equal(lignes[0].statut, "envoyee");
    assert.equal(lignes[0].transmise_le, null);
  });

  it("candidature d'une autre campagne : 400 et aucun changement", async () => {
    const premiere = await creerCampagne("Première campagne");
    const seconde = await creerCampagne("Deuxième campagne");

    const candidature = await ajouterCandidature(premiere.id, "awa");

    const reponse = await transmettre(seconde.id, [candidature.id]);

    aide.verifierRefus(reponse, 400);
    assert.equal(emailsDesTests.length, 0);

    const lignes = await lireStatuts([candidature.id]);
    assert.equal(lignes[0].statut, "envoyee");
  });

  it("candidature déjà transmise : 400 et aucun deuxième e-mail", async () => {
    const campagne = await creerCampagne("Déjà transmise");

    const candidature = await ajouterCandidature(campagne.id, "awa");

    aide.verifierSucces(
      await transmettre(campagne.id, [candidature.id]),
      200,
    );

    emailsDesTests.length = 0;

    const secondeTentative = await transmettre(
      campagne.id,
      [candidature.id],
    );

    aide.verifierRefus(secondeTentative, 400);
    assert.equal(emailsDesTests.length, 0);
  });

  it("plus de 20 CV : 400 avant tout envoi", async () => {
    const campagne = await creerCampagne("Limite CV");

    const ids = Array.from({ length: 21 }, (_, i) => i + 1);

    const reponse = await transmettre(campagne.id, ids);

    aide.verifierRefus(reponse, 400);
    assert.equal(emailsDesTests.length, 0);
  });

  it("un échec d'e-mail renvoie 500 et ne change aucun statut", async () => {
    const campagne = await creerCampagne("E-mail en échec");

    const candidature = await ajouterCandidature(campagne.id, "awa");

    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "1";

    const reponse = await transmettre(campagne.id, [candidature.id]);

    aide.verifierRefus(reponse, 500);
    assert.equal(emailsDesTests.length, 0);

    const lignes = await lireStatuts([candidature.id]);

    assert.equal(lignes[0].statut, "envoyee");
    assert.equal(lignes[0].transmise_le, null);
  });

  it("identifiant de campagne ou liste invalide : 400", async () => {
    aide.verifierRefus(
      await transmettre("abc", [1]),
      400,
    );

    const campagne = await creerCampagne("Liste invalide");

    for (const corps of [
      {},
      { candidature_ids: [] },
      { candidature_ids: "1" },
      { candidature_ids: [0] },
      { candidature_ids: [1.5] },
      { candidature_ids: [1, 1] },
    ]) {
      const reponse = await aide.appeler(
        "PUT",
        `/api/campagnes/${campagne.id}/transmettre`,
        "adminInformatique",
        corps,
      );

      aide.verifierRefus(reponse, 400);
    }

    assert.equal(emailsDesTests.length, 0);
  });

  it("admin d'un autre département : 404 ; étudiant : 403 ; non connecté : 401", async () => {
    const campagne = await creerCampagne("Accès");

    for (const [compte, statut] of [
      ["adminGestion", 404],
      ["awa", 403],
      [null, 401],
    ]) {
      const reponse = await transmettre(
        campagne.id,
        [1],
        compte,
      );

      aide.verifierRefus(reponse, statut);
    }

    assert.equal(emailsDesTests.length, 0);
  });
});
