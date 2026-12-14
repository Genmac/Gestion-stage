// Étape 20 : le service d'e-mails (src/services/emails.js).
// Pendant les tests, rien ne part : chaque e-mail est rangé dans emailsDesTests.

const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const aide = require("./aide");
const {
  envoyerEmail,
  emailsDesTests,
  appliquerRedirection,
} = require("../../src/services/emails");

describe("Étape 20 : le service d'e-mails", () => {
  beforeEach(() => {
    emailsDesTests.length = 0;
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "";
  });

  it("en mode test, l'e-mail est rangé dans emailsDesTests et envoyerEmail renvoie true", async () => {
    const parti = await envoyerEmail({
      destinataires: "a@ecole.test",
      objet: "Bonjour",
      texte: "Le texte.",
    });
    assert.equal(parti, true);
    assert.equal(emailsDesTests.length, 1);
    assert.deepEqual(emailsDesTests[0].destinataires, ["a@ecole.test"]);
    assert.equal(emailsDesTests[0].objet, "Bonjour");
    assert.equal(emailsDesTests[0].texte, "Le texte.");
    assert.equal(emailsDesTests[0].copieCachee, false);
    assert.deepEqual(emailsDesTests[0].piecesJointes, []);
  });

  it("plusieurs destinataires, copie cachée et pièces jointes sont conservés", async () => {
    const piecesJointes = [
      { nom: "Camara Moussa - CV.pdf", chemin: "uploads/x.pdf" },
    ];
    await envoyerEmail({
      destinataires: ["a@ecole.test", "b@ecole.test"],
      objet: "Annonce",
      texte: "T",
      copieCachee: true,
      piecesJointes,
    });
    assert.deepEqual(emailsDesTests[0].destinataires, [
      "a@ecole.test",
      "b@ecole.test",
    ]);
    assert.equal(emailsDesTests[0].copieCachee, true);
    assert.deepEqual(emailsDesTests[0].piecesJointes, piecesJointes);
  });

  it("un envoi raté (EMAIL_ECHEC_POUR_LES_TESTS=1) renvoie false, sans lever d'erreur ni ranger l'e-mail", async () => {
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "1";
    const parti = await envoyerEmail({
      destinataires: "a@ecole.test",
      objet: "Raté",
      texte: "T",
    });
    assert.equal(parti, false);
    assert.equal(emailsDesTests.length, 0);
  });

  it("sans destinataire valable : false", async () => {
    assert.equal(
      await envoyerEmail({ destinataires: [], objet: "Vide", texte: "T" }),
      false,
    );
    assert.equal(
      await envoyerEmail({
        destinataires: ["", "  "],
        objet: "Vide",
        texte: "T",
      }),
      false,
    );
    assert.equal(
      await envoyerEmail({ destinataires: null, objet: "Vide", texte: "T" }),
      false,
    );
    assert.equal(emailsDesTests.length, 0);
  });

  it("la redirection : tout part à l'adresse de test, l'objet dit pour qui", () => {
    const ancienne = process.env.EMAIL_REDIRECTION;
    try {
      process.env.EMAIL_REDIRECTION = "moi@exemple.com";
      const envoi = appliquerRedirection(["a@x.sn", "b@y.sn"], "Mes accès");
      assert.deepEqual(envoi.destinataires, ["moi@exemple.com"]);
      assert.equal(envoi.objet, "[pour a@x.sn, b@y.sn] Mes accès");
      // Redirection vide (production) : rien ne change
      process.env.EMAIL_REDIRECTION = "";
      const normal = appliquerRedirection(["a@x.sn"], "Mes accès");
      assert.deepEqual(normal.destinataires, ["a@x.sn"]);
      assert.equal(normal.objet, "Mes accès");
    } finally {
      process.env.EMAIL_REDIRECTION = ancienne === undefined ? "" : ancienne;
    }
  });
});

// ---------- B2 : envoyer les accès ----------

function dernierEmail() {
  return emailsDesTests[emailsDesTests.length - 1];
}

// Le mot de passe provisoire écrit dans le texte d'un e-mail d'accès
function lireMotDePasseDansLEmail(email) {
  const ligne = email.texte
    .split("\n")
    .find((texte) => texte.startsWith("Mot de passe provisoire : "));
  return ligne.replace("Mot de passe provisoire : ", "");
}

const NOUVEL_ETUDIANT = {
  nom: "Essai",
  prenom: "Acces",
  email: "Acces.Essai@ecole.test",
  role: "etudiant",
  matricule: "PD-2026-9001",
  filiere: "Ingénierie informatique",
  niveau: "L3",
};

describe("Étape 20b : les accès envoyés par e-mail", () => {
  before(() => aide.reinitialiserBase());
  beforeEach(() => {
    emailsDesTests.length = 0;
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "";
  });

  it("créer un compte : l'e-mail part après la création, avec le mot de passe, et la date d'envoi est notée", async () => {
    const reponse = await aide.appeler(
      "POST",
      "/api/utilisateurs",
      "adminInformatique",
      NOUVEL_ETUDIANT,
    );
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.acces_envoyes, true);
    const motDePasse = reponse.json.data.mot_de_passe_provisoire;
    assert.ok(motDePasse);
    assert.equal(emailsDesTests.length, 1);
    assert.deepEqual(dernierEmail().destinataires, ["acces.essai@ecole.test"]);
    assert.equal(dernierEmail().objet, "Vos accès à la plateforme des stages");
    assert.equal(lireMotDePasseDansLEmail(dernierEmail()), motDePasse);
    assert.ok(dernierEmail().texte.includes("Bonjour Acces Essai"));
    assert.ok(dernierEmail().texte.includes("/login.html"));
    assert.ok(reponse.json.data.utilisateur.acces_envoyes_le);
  });

  it("créer un compte : si l'e-mail ne part pas, le compte est créé quand même et le mot de passe est affiché", async () => {
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "1";
    const reponse = await aide.appeler(
      "POST",
      "/api/utilisateurs",
      "adminInformatique",
      {
        ...NOUVEL_ETUDIANT,
        email: "rate@ecole.test",
        matricule: "PD-2026-9002",
      },
    );
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.acces_envoyes, false);
    assert.ok(reponse.json.data.mot_de_passe_provisoire);
    assert.equal(reponse.json.data.utilisateur.acces_envoyes_le, null);
    assert.equal(emailsDesTests.length, 0);
  });

  it("un compte refusé (400, 409) n'envoie aucun e-mail", async () => {
    const doublon = await aide.appeler(
      "POST",
      "/api/utilisateurs",
      "adminInformatique",
      { ...NOUVEL_ETUDIANT, matricule: "PD-2026-9003" },
    );
    aide.verifierRefus(doublon, 409);
    const invalide = await aide.appeler(
      "POST",
      "/api/utilisateurs",
      "adminInformatique",
      { ...NOUVEL_ETUDIANT, email: "sans-arobase" },
    );
    aide.verifierRefus(invalide, 400);
    assert.equal(emailsDesTests.length, 0);
  });

  it("réinitialiser le mot de passe : e-mail avec le nouveau mot de passe, qui permet de se connecter", async () => {
    const compte = (
      await aide.interrogerBase(
        "SELECT id FROM utilisateurs WHERE email = 'khady.mbaye@ecole.test'",
      )
    )[0];
    const reponse = await aide.appeler(
      "PUT",
      "/api/utilisateurs/" + compte.id + "/mot-de-passe",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.acces_envoyes, true);
    assert.equal(emailsDesTests.length, 1);
    assert.deepEqual(dernierEmail().destinataires, ["khady.mbaye@ecole.test"]);
    const motDePasse = lireMotDePasseDansLEmail(dernierEmail());
    assert.equal(motDePasse, reponse.json.data.mot_de_passe_provisoire);
    const connexion = await aide.appeler("POST", "/api/auth/connexion", null, {
      email: "khady.mbaye@ecole.test",
      mot_de_passe: motDePasse,
    });
    aide.verifierSucces(connexion, 200);
    assert.equal(connexion.json.data.utilisateur.premiere_connexion, true);
  });

  it("PUT /:id/envoyer-acces : nouveau mot de passe envoyé par e-mail, jamais renvoyé dans la réponse", async () => {
    const compte = (
      await aide.interrogerBase(
        "SELECT id FROM utilisateurs WHERE email = 'pape.diouf@ecole.test'",
      )
    )[0];
    const reponse = await aide.appeler(
      "PUT",
      "/api/utilisateurs/" + compte.id + "/envoyer-acces",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data, { acces_envoyes: true });
    assert.equal(emailsDesTests.length, 1);
    const motDePasse = lireMotDePasseDansLEmail(dernierEmail());
    const connexion = await aide.appeler("POST", "/api/auth/connexion", null, {
      email: "pape.diouf@ecole.test",
      mot_de_passe: motDePasse,
    });
    aide.verifierSucces(connexion, 200);
    assert.equal(connexion.json.data.utilisateur.premiere_connexion, true);
    const lignes = await aide.interrogerBase(
      "SELECT acces_envoyes_le FROM utilisateurs WHERE id = $1",
      [compte.id],
    );
    assert.ok(lignes[0].acces_envoyes_le);
  });

  it("PUT /:id/envoyer-acces : envoi raté → acces_envoyes false, date non notée", async () => {
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "1";
    const compte = (
      await aide.interrogerBase(
        "SELECT id FROM utilisateurs WHERE email = 'ousmane.diallo@ecole.test'",
      )
    )[0];

    await aide.interrogerBase(
      "UPDATE utilisateurs SET acces_envoyes_le = NULL WHERE id = $1",
      [compte.id],
    );
    const reponse = await aide.appeler(
      "PUT",
      "/api/utilisateurs/" + compte.id + "/envoyer-acces",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data, { acces_envoyes: false });
    const lignes = await aide.interrogerBase(
      "SELECT acces_envoyes_le FROM utilisateurs WHERE id = $1",
      [compte.id],
    );
    assert.equal(lignes[0].acces_envoyes_le, null);
  });

  it("PUT /:id/envoyer-acces : identifiant invalide (400), inconnu ou hors portée (404), son propre compte (409)", async () => {
    for (const mauvais of ["abc", "-1", "0"]) {
      aide.verifierRefus(
        await aide.appeler(
          "PUT",
          "/api/utilisateurs/" + mauvais + "/envoyer-acces",
          "adminInformatique",
        ),
        400,
      );
    }
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/utilisateurs/99999/envoyer-acces",
        "adminInformatique",
      ),
      404,
    );
    // Ibrahima (7) est en Gestion : hors de la portée de l'admin Informatique
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/utilisateurs/7/envoyer-acces",
        "adminInformatique",
      ),
      404,
    );
    // Un admin de département ne gère pas les comptes admin (même le sien) : 404. L'administration générale (1) : son propre compte → 409
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/utilisateurs/11/envoyer-acces",
        "adminInformatique",
      ),
      404,
    );
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/utilisateurs/1/envoyer-acces",
        "adminTous",
      ),
      409,
    );
    assert.equal(emailsDesTests.length, 0);
  });

  it("les routes d'envoi des accès sont réservées aux admins (401 sans connexion, 403 pour les autres rôles)", async () => {
    aide.verifierRefus(
      await aide.appeler("PUT", "/api/utilisateurs/3/envoyer-acces", null),
      401,
    );
    aide.verifierRefus(
      await aide.appeler("PUT", "/api/utilisateurs/3/envoyer-acces", "cheikh"),
      403,
    );
    aide.verifierRefus(
      await aide.appeler(
        "POST",
        "/api/utilisateurs/envoyer-acces-importes",
        null,
      ),
      401,
    );
    aide.verifierRefus(
      await aide.appeler(
        "POST",
        "/api/utilisateurs/envoyer-acces-importes",
        "mamadou",
      ),
      403,
    );
    aide.verifierRefus(
      await aide.appeler(
        "POST",
        "/api/utilisateurs/envoyer-acces-importes",
        "lamine",
      ),
      403,
    );
  });
});

describe("Étape 20c : « Envoyer les accès aux comptes importés »", () => {
  // 3 étudiants jamais connectés et sans accès envoyés : 2 en Informatique, 1 en Gestion
  async function preparerComptes() {
    aide.reinitialiserBase();
    await aide.interrogerBase(
      "UPDATE utilisateurs SET acces_envoyes_le = NOW()",
    );
    await aide.interrogerBase(
      `INSERT INTO utilisateurs (nom, prenom, email, mot_de_passe, role, departement_id, statut, derniere_connexion, acces_envoyes_le) VALUES
       ('Import', 'Un', 'import.un@ecole.test', 'x', 'etudiant', 2, 'actif', NULL, NULL),
       ('Import', 'Deux', 'import.deux@ecole.test', 'x', 'etudiant', 2, 'actif', NULL, NULL),
       ('Import', 'Gestion', 'import.gestion@ecole.test', 'x', 'etudiant', 3, 'actif', NULL, NULL),
       ('Import', 'Desactive', 'import.desactive@ecole.test', 'x', 'etudiant', 2, 'desactive', NULL, NULL),
       ('Import', 'Connecte', 'import.connecte@ecole.test', 'x', 'etudiant', 2, 'actif', NOW(), NULL)`,
    );
  }

  before(preparerComptes);
  beforeEach(() => {
    emailsDesTests.length = 0;
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "";
  });

  it("un admin de département n'envoie qu'aux comptes de sa portée, actifs et jamais connectés", async () => {
    const reponse = await aide.appeler(
      "POST",
      "/api/utilisateurs/envoyer-acces-importes",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data, { envoyes: 2, echecs: 0, restants: 0 });
    const destinataires = emailsDesTests
      .map((email) => email.destinataires[0])
      .sort();
    assert.deepEqual(destinataires, [
      "import.deux@ecole.test",
      "import.un@ecole.test",
    ]);
    const gestion = await aide.interrogerBase(
      "SELECT acces_envoyes_le FROM utilisateurs WHERE email = 'import.gestion@ecole.test'",
    );
    assert.equal(gestion[0].acces_envoyes_le, null);
  });

  it("un deuxième clic n'envoie plus rien aux mêmes comptes", async () => {
    const reponse = await aide.appeler(
      "POST",
      "/api/utilisateurs/envoyer-acces-importes",
      "adminInformatique",
    );
    assert.deepEqual(reponse.json.data, { envoyes: 0, echecs: 0, restants: 0 });
    assert.equal(emailsDesTests.length, 0);
  });

  it("l'administration générale (ALL) envoie aux autres départements", async () => {
    const reponse = await aide.appeler(
      "POST",
      "/api/utilisateurs/envoyer-acces-importes",
      "adminTous",
    );
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data, { envoyes: 1, echecs: 0, restants: 0 });
    assert.deepEqual(dernierEmail().destinataires, [
      "import.gestion@ecole.test",
    ]);
  });

  it("les comptes qui reçoivent leurs accès ont un nouveau mot de passe provisoire et doivent le changer", async () => {
    const lignes = await aide.interrogerBase(
      "SELECT premiere_connexion, mot_de_passe FROM utilisateurs WHERE email = 'import.un@ecole.test'",
    );
    assert.equal(lignes[0].premiere_connexion, true);
    assert.notEqual(lignes[0].mot_de_passe, "x");
  });

  it("envois ratés : comptés dans « echecs », les comptes restent à envoyer", async () => {
    await preparerComptes();
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "1";
    const reponse = await aide.appeler(
      "POST",
      "/api/utilisateurs/envoyer-acces-importes",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data, { envoyes: 0, echecs: 2, restants: 2 });
  });

  it("200 comptes au plus par clic : « restants » dit combien il en reste", async () => {
    aide.reinitialiserBase();
    await aide.interrogerBase(
      "UPDATE utilisateurs SET acces_envoyes_le = NOW()",
    );
    await aide.interrogerBase(
      `INSERT INTO utilisateurs (nom, prenom, email, mot_de_passe, role, departement_id)
       SELECT 'Lot', 'Import ' || n, 'lot' || n || '@ecole.test', 'x', 'etudiant', 2
       FROM generate_series(1, 203) AS n`,
    );
    const premier = await aide.appeler(
      "POST",
      "/api/utilisateurs/envoyer-acces-importes",
      "adminInformatique",
    );
    assert.deepEqual(premier.json.data, {
      envoyes: 200,
      echecs: 0,
      restants: 3,
    });
    const second = await aide.appeler(
      "POST",
      "/api/utilisateurs/envoyer-acces-importes",
      "adminInformatique",
    );
    assert.deepEqual(second.json.data, { envoyes: 3, echecs: 0, restants: 0 });
  });
});
