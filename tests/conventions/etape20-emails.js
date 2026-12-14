// Étape 20 : le service d'e-mails (src/services/emails.js).
// Pendant les tests, rien ne part : chaque e-mail est rangé dans emailsDesTests.

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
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
