
const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const aide = require("./aide");
const {
  emailsDesTests,
} = require("../../src/services/emails");

const CV = {
  octets: Buffer.from("%PDF-1.4\n% CV de test\n"),
  nom: "CV test.pdf",
  typeMime: "application/pdf",
};

// Crée une campagne de type envoi_cv.
async function creerCampagne(titre) {
  const reponse = await aide.appeler(
    "POST",
    "/api/campagnes",
    "adminInformatique",
    {
      type: "envoi_cv",
      entreprise_id: 1,
      titre: titre || "Campagne test transmission",
      description: "Test de transmission des CV.",
      filieres: [],
      niveau: null,
      places: 5,
      date_limite: "2099-12-31",
    },
  );

  aide.verifierSucces(reponse, 201);

  return reponse.json.data;
}

// Dépose un CV et crée une candidature.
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

// Transmet une liste de candidatures.

async function transmettre(campagneId, ids, compte) {
  return aide.appeler(
    "PUT",
    `/api/campagnes/${campagneId}/transmettre`,
    compte === undefined ? "adminInformatique" : compte,
    {
      candidature_ids: ids,
    },
  );
}


// Lit les statuts des candidatures.
async function lireStatuts(ids) {
  return aide.interrogerBase(
    `SELECT id, etudiant_id, statut, transmise_le
     FROM candidatures
     WHERE id = ANY($1::int[])
     ORDER BY id`,
    [ids],
  );
}

// Chaque test repart d'une base propre.
// Le serveur et les connexions sont déjà gérés par conventions.test.js.
describe("C2 : transmettre les CV à l'entreprise", () => {
  before(() => {
    aide.reinitialiserBase();
  });

  beforeEach(() => {
    aide.reinitialiserBase();

    emailsDesTests.length = 0;

    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "";
  });

  it("transmet plusieurs CV dans un seul e-mail et met les statuts à jour", async () => {
    const campagne = await creerCampagne(
      "Transmission réussie",
    );

    // Awa n'a pas de stage actif : elle peut candidater.
    const awa = await ajouterCandidature(
      campagne.id,
      "awa",
    );

    // Fatou possède un stage déclaré dans les données de démonstration.
    // On l'annule pour lui permettre de candidater.
    await aide.interrogerBase(
      "UPDATE stages SET statut = 'annule' WHERE etudiant_id = 6",
    );

    const fatou = await ajouterCandidature(
      campagne.id,
      "fatou",
    );

    // On isole les e-mails de la transmission.
    emailsDesTests.length = 0;

    const reponse = await transmettre(
      campagne.id,
      [awa.id, fatou.id],
    );

    aide.verifierSucces(reponse, 200);

    assert.equal(
      reponse.json.data.nombre_transmis,
      2,
    );

    assert.equal(emailsDesTests.length, 1);

    const email = emailsDesTests[0];

    // Adresse réelle de Teranga Digital dans db/seed.sql.
    assert.deepEqual(
      email.destinataires,
      ["contact@teranga-digital.test"],
    );

    // Un seul e-mail contenant deux CV.
    assert.equal(email.piecesJointes.length, 2);

    for (const piece of email.piecesJointes) {
      assert.ok(piece.nom.startsWith("CV - "));
      assert.ok(piece.nom.endsWith(".pdf"));
      assert.ok(piece.chemin.includes("uploads"));
    }

    assert.match(email.objet, /Transmission réussie/);

    // Vérifier les statuts.
    const lignes = await lireStatuts([
      awa.id,
      fatou.id,
    ]);

    assert.equal(lignes.length, 2);

    assert.ok(
      lignes.every(
        (ligne) => ligne.statut === "transmise",
      ),
    );

    assert.ok(
      lignes.every(
        (ligne) => ligne.transmise_le !== null,
      ),
    );

    // L'API de dépôt ne renvoie pas etudiant_id :
    // on le récupère depuis la base.
    const etudiants = await aide.interrogerBase(
      `SELECT id, etudiant_id
       FROM candidatures
       WHERE id = ANY($1::int[])
       ORDER BY id`,
      [[awa.id, fatou.id]],
    );

    const etudiantIds = etudiants.map(
      (ligne) => ligne.etudiant_id,
    );

    // Vérifier que les deux étudiants ont été notifiés.
    const notifications = await aide.interrogerBase(
      `SELECT utilisateur_id, message
       FROM notifications
       WHERE utilisateur_id = ANY($1::int[])
         AND message LIKE $2`,
      [
        etudiantIds,
        "%Transmission réussie%",
      ],
    );

    assert.equal(notifications.length, 2);

    assert.ok(
      notifications.every(
        (notification) =>
          notification.message.includes(
            "transmis à l'entreprise",
          ),
      ),
    );
  });

  it("entreprise sans e-mail : 400, aucun e-mail et aucun changement", async () => {
    const campagne = await creerCampagne(
      "Entreprise sans e-mail",
    );

    const candidature = await ajouterCandidature(
      campagne.id,
      "awa",
    );

    await aide.interrogerBase(
      "UPDATE entreprises SET email = NULL WHERE id = 1",
    );

    emailsDesTests.length = 0;

    const reponse = await transmettre(
      campagne.id,
      [candidature.id],
    );

    aide.verifierRefus(reponse, 400);

    assert.equal(emailsDesTests.length, 0);

    const lignes = await lireStatuts([
      candidature.id,
    ]);

    assert.equal(lignes[0].statut, "envoyee");
    assert.equal(lignes[0].transmise_le, null);
  });

  it("candidature d'une autre campagne : 400 et aucun changement", async () => {
    const premiere = await creerCampagne(
      "Première campagne",
    );

    const seconde = await creerCampagne(
      "Deuxième campagne",
    );

    const candidature = await ajouterCandidature(
      premiere.id,
      "awa",
    );

    emailsDesTests.length = 0;

    const reponse = await transmettre(
      seconde.id,
      [candidature.id],
    );

    aide.verifierRefus(reponse, 400);

    assert.equal(emailsDesTests.length, 0);

    const lignes = await lireStatuts([
      candidature.id,
    ]);

    assert.equal(lignes[0].statut, "envoyee");
    assert.equal(lignes[0].transmise_le, null);
  });

  it("candidature déjà transmise : 400 et aucun deuxième e-mail", async () => {
    const campagne = await creerCampagne(
      "Candidature déjà transmise",
    );

    const candidature = await ajouterCandidature(
      campagne.id,
      "awa",
    );

    const premiereTentative = await transmettre(
      campagne.id,
      [candidature.id],
    );

    aide.verifierSucces(premiereTentative, 200);

    assert.equal(emailsDesTests.length, 1);

    // On efface l'historique des e-mails pour vérifier
    // qu'aucun deuxième e-mail n'est envoyé.
    emailsDesTests.length = 0;

    const secondeTentative = await transmettre(
      campagne.id,
      [candidature.id],
    );

    aide.verifierRefus(secondeTentative, 400);

    assert.equal(emailsDesTests.length, 0);

    const lignes = await lireStatuts([
      candidature.id,
    ]);

    assert.equal(lignes[0].statut, "transmise");
  });

  it("plus de 20 CV : 400 avant tout envoi", async () => {
    const campagne = await creerCampagne(
      "Limite de transmission",
    );

    const ids = Array.from(
      { length: 21 },
      (_, index) => index + 1,
    );

    emailsDesTests.length = 0;

    const reponse = await transmettre(
      campagne.id,
      ids,
    );

    aide.verifierRefus(reponse, 400);

    assert.equal(emailsDesTests.length, 0);
  });

  it("un échec d'e-mail renvoie 500 et ne change aucun statut", async () => {
    const campagne = await creerCampagne(
      "Échec de transmission",
    );

    const candidature = await ajouterCandidature(
      campagne.id,
      "awa",
    );

    emailsDesTests.length = 0;

    // Simule un échec SMTP.
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "1";

    const reponse = await transmettre(
      campagne.id,
      [candidature.id],
    );

    aide.verifierRefus(reponse, 500);

    assert.equal(emailsDesTests.length, 0);

    const lignes = await lireStatuts([
      candidature.id,
    ]);

    assert.equal(lignes[0].statut, "envoyee");
    assert.equal(lignes[0].transmise_le, null);
  });

  it("identifiant de campagne ou liste invalide : 400", async () => {
    aide.verifierRefus(
      await transmettre("abc", [1]),
      400,
    );

    const campagne = await creerCampagne(
      "Validation des identifiants",
    );

    const listesInvalides = [
      {},
      { candidature_ids: [] },
      { candidature_ids: "1" },
      { candidature_ids: [0] },
      { candidature_ids: [-1] },
      { candidature_ids: [1.5] },
      { candidature_ids: [1, 1] },
    ];

    for (const corps of listesInvalides) {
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
    const campagne = await creerCampagne(
      "Contrôle des accès",
    );

    emailsDesTests.length = 0;

    const cas = [
      ["adminGestion", 404],
      ["awa", 403],
      [null, 401],
    ];

    for (const [compte, statut] of cas) {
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
