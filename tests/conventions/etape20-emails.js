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

// ---------- B3 : mot de passe oublié ----------

const crypto = require("crypto");
const MESSAGE_DEMANDE =
  "Si cette adresse correspond à un compte, un e-mail vient d'être envoyé.";

// Demande un lien pour une adresse, puis lit le jeton dans l'e-mail envoyé
async function demanderUnLien(email) {
  emailsDesTests.length = 0;
  const reponse = await aide.appeler(
    "POST",
    "/api/auth/mot-de-passe-oublie",
    null,
    { email: email },
  );
  aide.verifierSucces(reponse, 200);
  const correspondance =
    emailsDesTests.length === 0
      ? null
      : dernierEmail().texte.match(/#jeton=([0-9a-f]{64})/);
  return correspondance === null ? null : correspondance[1];
}

describe("Étape 20d : mot de passe oublié", () => {
  before(() => aide.reinitialiserBase());
  beforeEach(() => {
    emailsDesTests.length = 0;
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "";
  });

  it("un compte actif reçoit un lien ; seule l'empreinte du jeton est gardée, valable 1 heure", async () => {
    const reponse = await aide.appeler(
      "POST",
      "/api/auth/mot-de-passe-oublie",
      null,
      { email: "  Awa.Diop@ecole.test " },
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.message, MESSAGE_DEMANDE);
    assert.equal(emailsDesTests.length, 1);
    assert.deepEqual(dernierEmail().destinataires, ["awa.diop@ecole.test"]);
    assert.equal(
      dernierEmail().objet,
      "Réinitialisation de votre mot de passe",
    );
    const jeton = dernierEmail().texte.match(/#jeton=([0-9a-f]{64})/)[1];
    assert.ok(
      dernierEmail().texte.includes("/reinitialiser-mot-de-passe.html#jeton="),
    );
    const lignes = await aide.interrogerBase(
      `SELECT empreinte_jeton, utilise_le,
              expire_le > CURRENT_TIMESTAMP + INTERVAL '59 minutes' AS apres_59_minutes,
              expire_le < CURRENT_TIMESTAMP + INTERVAL '61 minutes' AS avant_61_minutes
       FROM reinitialisations_mot_de_passe WHERE utilisateur_id = 4`,
    );
    assert.equal(lignes.length, 1);
    assert.equal(
      lignes[0].empreinte_jeton,
      crypto.createHash("sha256").update(jeton).digest("hex"),
    );
    assert.notEqual(lignes[0].empreinte_jeton, jeton);
    assert.equal(lignes[0].utilise_le, null);
    assert.equal(lignes[0].apres_59_minutes, true);
    assert.equal(lignes[0].avant_61_minutes, true);
  });

  it("adresse inconnue ou compte désactivé : exactement la même réponse, aucun e-mail, aucun lien", async () => {
    const avant = await aide.interrogerBase(
      "SELECT COUNT(*)::int AS nombre FROM reinitialisations_mot_de_passe",
    );
    const inconnu = await aide.appeler(
      "POST",
      "/api/auth/mot-de-passe-oublie",
      null,
      { email: "personne@ecole.test" },
    );
    const desactive = await aide.appeler(
      "POST",
      "/api/auth/mot-de-passe-oublie",
      null,
      { email: "modou.sarr@ecole.test" },
    );
    for (const reponse of [inconnu, desactive]) {
      aide.verifierSucces(reponse, 200);
      assert.deepEqual(reponse.json, {
        success: true,
        data: { message: MESSAGE_DEMANDE },
      });
    }
    assert.equal(emailsDesTests.length, 0);
    const apres = await aide.interrogerBase(
      "SELECT COUNT(*)::int AS nombre FROM reinitialisations_mot_de_passe",
    );
    assert.equal(apres[0].nombre, avant[0].nombre);
  });

  it("adresse manquante : 400", async () => {
    aide.verifierRefus(
      await aide.appeler("POST", "/api/auth/mot-de-passe-oublie", null, {}),
      400,
    );
    aide.verifierRefus(
      await aide.appeler("POST", "/api/auth/mot-de-passe-oublie", null, {
        email: "   ",
      }),
      400,
    );
    aide.verifierRefus(
      await aide.appeler("POST", "/api/auth/mot-de-passe-oublie", null, {
        email: 12,
      }),
      400,
    );
  });

  it("un nouveau lien rend l'ancien inutilisable", async () => {
    const ancien = await demanderUnLien("aminata.sow@ecole.test");
    const recent = await demanderUnLien("aminata.sow@ecole.test");
    assert.notEqual(ancien, recent);
    const refus = await aide.appeler(
      "POST",
      "/api/auth/reinitialiser-mot-de-passe",
      null,
      { jeton: ancien, nouveau_mot_de_passe: "NouveauMdp1" },
    );
    aide.verifierRefus(refus, 400);
    const succes = await aide.appeler(
      "POST",
      "/api/auth/reinitialiser-mot-de-passe",
      null,
      { jeton: recent, nouveau_mot_de_passe: "NouveauMdp1" },
    );
    aide.verifierSucces(succes, 200);
  });

  it("avec le lien : le nouveau mot de passe fonctionne, l'ancien non, et le lien ne sert qu'une fois", async () => {
    const jeton = await demanderUnLien("ousmane.diallo@ecole.test");
    const reponse = await aide.appeler(
      "POST",
      "/api/auth/reinitialiser-mot-de-passe",
      null,
      { jeton: jeton, nouveau_mot_de_passe: "MotDePasseNeuf9" },
    );
    aide.verifierSucces(reponse, 200);
    const connexion = await aide.appeler("POST", "/api/auth/connexion", null, {
      email: "ousmane.diallo@ecole.test",
      mot_de_passe: "MotDePasseNeuf9",
    });
    aide.verifierSucces(connexion, 200);
    assert.equal(connexion.json.data.utilisateur.premiere_connexion, false);
    aide.verifierRefus(
      await aide.appeler("POST", "/api/auth/connexion", null, {
        email: "ousmane.diallo@ecole.test",
        mot_de_passe: "password123",
      }),
      401,
    );
    // Deuxième utilisation du même lien
    const reutilise = await aide.appeler(
      "POST",
      "/api/auth/reinitialiser-mot-de-passe",
      null,
      { jeton: jeton, nouveau_mot_de_passe: "AutreMotDePasse9" },
    );
    aide.verifierRefus(reutilise, 400);
    assert.equal(
      reutilise.json.error.message,
      "Ce lien n'est plus valable : refaites une demande.",
    );
  });

  it("à la première connexion, le lien « mot de passe oublié » lève aussi l'obligation de changer le mot de passe", async () => {
    // Binta (22) vient d'être créée : premiere_connexion = TRUE
    const jeton = await demanderUnLien("binta.ndour@ecole.test");
    aide.verifierSucces(
      await aide.appeler("POST", "/api/auth/reinitialiser-mot-de-passe", null, {
        jeton: jeton,
        nouveau_mot_de_passe: "ChoisiParBinta1",
      }),
      200,
    );
    const lignes = await aide.interrogerBase(
      "SELECT premiere_connexion FROM utilisateurs WHERE id = 22",
    );
    assert.equal(lignes[0].premiere_connexion, false);
  });

  it("mot de passe trop court : 400, et le lien reste utilisable", async () => {
    const jeton = await demanderUnLien("mariama.fall@ecole.test");
    for (const court of ["1234567", "", undefined, 12345678]) {
      aide.verifierRefus(
        await aide.appeler(
          "POST",
          "/api/auth/reinitialiser-mot-de-passe",
          null,
          { jeton: jeton, nouveau_mot_de_passe: court },
        ),
        400,
      );
    }
    aide.verifierSucces(
      await aide.appeler("POST", "/api/auth/reinitialiser-mot-de-passe", null, {
        jeton: jeton,
        nouveau_mot_de_passe: "HuitCaracteres",
      }),
      200,
    );
  });

  it("jeton inconnu, absent ou expiré : 400 « Ce lien n'est plus valable »", async () => {
    for (const mauvais of [
      { jeton: "inconnu" },
      { jeton: "a".repeat(64) },
      { jeton: "" },
      {},
      { jeton: 42 },
    ]) {
      const reponse = await aide.appeler(
        "POST",
        "/api/auth/reinitialiser-mot-de-passe",
        null,
        { ...mauvais, nouveau_mot_de_passe: "MotDePasseValide1" },
      );
      aide.verifierRefus(reponse, 400);
      assert.equal(
        reponse.json.error.message,
        "Ce lien n'est plus valable : refaites une demande.",
      );
    }
    const jeton = await demanderUnLien("khady.mbaye@ecole.test");
    await aide.interrogerBase(
      "UPDATE reinitialisations_mot_de_passe SET expire_le = CURRENT_TIMESTAMP - INTERVAL '1 minute' WHERE utilisateur_id = 18",
    );
    aide.verifierRefus(
      await aide.appeler("POST", "/api/auth/reinitialiser-mot-de-passe", null, {
        jeton: jeton,
        nouveau_mot_de_passe: "MotDePasseValide1",
      }),
      400,
    );
  });

  it("un compte désactivé entre-temps ne peut plus utiliser son lien", async () => {
    const jeton = await demanderUnLien("abdoulaye.gueye@ecole.test");
    await aide.interrogerBase(
      "UPDATE utilisateurs SET statut = 'desactive' WHERE id = 17",
    );
    aide.verifierRefus(
      await aide.appeler("POST", "/api/auth/reinitialiser-mot-de-passe", null, {
        jeton: jeton,
        nouveau_mot_de_passe: "MotDePasseValide1",
      }),
      400,
    );
  });

  it("double clic : deux demandes en même temps avec le même lien, une seule réussit", async () => {
    const jeton = await demanderUnLien("pape.diouf@ecole.test");
    const corps = { jeton: jeton, nouveau_mot_de_passe: "MotDePasseValide1" };
    const reponses = await Promise.all([
      aide.appeler("POST", "/api/auth/reinitialiser-mot-de-passe", null, corps),
      aide.appeler("POST", "/api/auth/reinitialiser-mot-de-passe", null, corps),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [200, 400]);
  });

  it("limite : 5 demandes par adresse e-mail et par quart d'heure (429), les autres adresses ne sont pas gênées", async () => {
    for (let essai = 1; essai <= 5; essai++) {
      aide.verifierSucces(
        await aide.appeler("POST", "/api/auth/mot-de-passe-oublie", null, {
          email: "Spam@Ecole.test",
        }),
        200,
      );
    }
    // Même adresse, écrite autrement : la limite compte en minuscules et sans espaces
    aide.verifierRefus(
      await aide.appeler("POST", "/api/auth/mot-de-passe-oublie", null, {
        email: " spam@ecole.test",
      }),
      429,
    );
    aide.verifierSucces(
      await aide.appeler("POST", "/api/auth/mot-de-passe-oublie", null, {
        email: "autre.personne@ecole.test",
      }),
      200,
    );
  });

  it("un envoi d'e-mail raté ne change pas la réponse (toujours le même message)", async () => {
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "1";
    const reponse = await aide.appeler(
      "POST",
      "/api/auth/mot-de-passe-oublie",
      null,
      { email: "fatou.ndiaye@ecole.test" },
    );
    assert.deepEqual(reponse.json, {
      success: true,
      data: { message: MESSAGE_DEMANDE },
    });
  });
});
