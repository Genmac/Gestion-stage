
const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");

const aide = require("./aide");
const { formaterDate } = require("../../src/services/dates");

// On conserve la vraie fonction avant les tests C2/C3 qui peuvent remplacer
// temporairement la propriété annoncerCampagne du module.
const annoncerCampagne =
  require("../../src/services/annonces").annoncerCampagne;

const campagnesService = require("../../src/services/campagnes");
const notificationsService = require("../../src/services/notifications");
const emailsService = require("../../src/services/emails");

const FILIERE = "Ingénierie informatique";

async function creerCampagneTest(titre) {
  return campagnesService.creerCampagne(
    {
      type: "offre",
      departementId: 2,
      entrepriseId: 1,
      titre,
      description: "Campagne de test C4.",
      niveau: "L3",
      places: 3,
      dateLimite: aide.dateDansDesAnnees(2, "12-31"),
      anneeUniversitaire: "2026-2027",
      filieres: [FILIERE],
    },
    11,
  );
}

describe("C4 : annonce d'une campagne aux étudiants visés", () => {
  before(() => {
    aide.reinitialiserBase();
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "";
    emailsService.emailsDesTests.length = 0;
  });

  it("prévient uniquement les étudiants visés et leur envoie un e-mail", async () => {
    const campagneId = await creerCampagneTest("Annonce C4 ciblage");

    const etudiants =
      await campagnesService.listerEtudiantsVises(campagneId);

    assert.ok(etudiants.length > 0);

    await annoncerCampagne(campagneId);

    const notifications = await aide.interrogerBase(
      `SELECT utilisateur_id, message, lien
       FROM notifications
       WHERE message = $1 AND lien = $2
       ORDER BY utilisateur_id`,
      [
        "Une nouvelle campagne « Annonce C4 ciblage » de Teranga Digital est disponible. Date limite : " +
          formaterDate(aide.dateDansDesAnnees(2, "12-31")) + ".",
        "etudiant.html#obtenir-stage",
      ],
    );

    assert.deepEqual(
      notifications.map((ligne) => ligne.utilisateur_id).sort((a, b) => a - b),
      etudiants.map((etudiant) => etudiant.id).sort((a, b) => a - b),
    );

    assert.ok(
      notifications.every(
        (ligne) => ligne.message.includes("Annonce C4 ciblage"),
      ),
    );

    assert.equal(emailsService.emailsDesTests.length, 1);

    const email = emailsService.emailsDesTests[0];

    assert.deepEqual(
      email.destinataires.sort(),
      etudiants.map((etudiant) => etudiant.email).sort(),
    );
    assert.equal(email.copieCachee, true);
    assert.equal(email.objet, "Nouvelle campagne : Annonce C4 ciblage");
    assert.match(email.texte, /Teranga Digital/);
    assert.ok(email.texte.includes(formaterDate(aide.dateDansDesAnnees(2, "12-31"))));
    assert.match(email.texte, /etudiant\.html#obtenir-stage/);
  });

  it("envoie les e-mails par paquets de 50", async () => {
    const campagneId = await creerCampagneTest("Annonce C4 paquets");

    const ancienneListe = campagnesService.listerEtudiantsVises;
    const ancienneNotification = notificationsService.notifier;
    const ancienEnvoi = emailsService.envoyerEmail;

    const notifications = [];
    const emails = [];

    campagnesService.listerEtudiantsVises = async () =>
      Array.from({ length: 51 }, (_, index) => ({
        id: index + 1000,
        nom: "Etudiant",
        prenom: `Test${index + 1}`,
        email: `etudiant${index + 1}@test.example`,
      }));

    notificationsService.notifier = async (id, message, lien) => {
      notifications.push({ id, message, lien });
      return id;
    };

    emailsService.envoyerEmail = async (donnees) => {
      emails.push(donnees);
      return true;
    };

    try {
      await annoncerCampagne(campagneId);
    } finally {
      campagnesService.listerEtudiantsVises = ancienneListe;
      notificationsService.notifier = ancienneNotification;
      emailsService.envoyerEmail = ancienEnvoi;
    }

    assert.equal(notifications.length, 51);
    assert.equal(emails.length, 2);
    assert.equal(emails[0].destinataires.length, 50);
    assert.equal(emails[1].destinataires.length, 1);
    assert.equal(emails[0].copieCachee, true);
    assert.equal(emails[1].copieCachee, true);
  });

  it("ne remonte pas une erreur si la recherche des étudiants échoue", async () => {
    const campagneId = await creerCampagneTest("Annonce C4 erreur");
    const ancienneListe = campagnesService.listerEtudiantsVises;
    const ancienneErreur = console.error;

    campagnesService.listerEtudiantsVises = async () => {
      throw new Error("Erreur de test");
    };
    console.error = () => {};

    try {
      await assert.doesNotReject(annoncerCampagne(campagneId));
    } finally {
      campagnesService.listerEtudiantsVises = ancienneListe;
      console.error = ancienneErreur;
    }
  });
});
