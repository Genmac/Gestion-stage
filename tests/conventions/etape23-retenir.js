// Étape 23 : retenir (le stage est créé tout seul) et ne pas retenir (issue B6).
// Comptes du seed : Awa (4) n'a aucun stage 2026-2027 : elle candidate par l'API. Moussa (5) a deux candidatures
// dans le seed (1 : envoyée à la campagne 1, 2 : transmise à la campagne 2). Binta (22) et Astou (23) n'ont
// pas de stage non plus : leurs candidatures sont écrites directement en base. L'admin Informatique a l'id 11.

const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const aide = require("./aide");
const {
  listerAnneesUniversitairesPossibles,
} = require("../../src/services/dates");
const { emailsDesTests } = require("../../src/services/emails");

const FILIERE = "Ingénierie informatique";
// L'année universitaire en cours, choisie par l'admin à la création (décidé le 20 décembre)
const ANNEE_EN_COURS = listerAnneesUniversitairesPossibles(new Date())[1];
const CV = {
  octets: Buffer.from("%PDF-1.4\n% faux CV pour les tests\n"),
  nom: "Mon CV.pdf",
  typeMime: "application/pdf",
};

function corpsCampagne(changements) {
  return {
    type: "offre",
    entreprise_id: 1,
    titre: "Développeur web",
    description: "Un stage de six mois.",
    filieres: [FILIERE],
    niveau: "L3",
    places: 3,
    date_limite: aide.dateDansDesAnnees(2, "12-31"),
    annee_universitaire: ANNEE_EN_COURS,
    ...changements,
  };
}

async function creerCampagne(changements) {
  const reponse = await aide.appeler(
    "POST",
    "/api/campagnes",
    "adminInformatique",
    corpsCampagne(changements),
  );
  aide.verifierSucces(reponse, 201);
  return reponse.json.data;
}

async function candidater(campagneId, compte) {
  const reponse = await aide.envoyerFichier(
    "/api/campagnes/" + campagneId + "/candidatures",
    compte,
    CV,
    "cv",
  );
  aide.verifierSucces(reponse, 201);
  return reponse.json.data;
}

// Une candidature écrite directement en base, pour un étudiant qui n'a pas de compte dans les tests
async function ajouterCandidature(campagneId, etudiantId) {
  const lignes = await aide.interrogerBase(
    `INSERT INTO candidatures (campagne_id, etudiant_id, cv_nom_original, cv_chemin, cv_mime_type, cv_taille)
     VALUES ($1, $2, 'cv.pdf', 'uploads/demo/cv_test.pdf', 'application/pdf', 1000)
     RETURNING id`,
    [campagneId, etudiantId],
  );
  return lignes[0].id;
}

function decider(candidatureId, action, compte, corps) {
  return aide.appeler(
    "PUT",
    "/api/candidatures/" + candidatureId + "/" + action,
    compte,
    corps,
  );
}

async function lireCandidature(candidatureId) {
  const lignes = await aide.interrogerBase(
    "SELECT statut, stage_id, decidee_par, decidee_le FROM candidatures WHERE id = $1",
    [candidatureId],
  );
  return lignes[0];
}

// Les stages d'un étudiant POUR UNE ANNÉE : dans le seed, Awa, Moussa et Astou ont déjà un stage 2025-2026
async function lireStagesDeLEtudiant(etudiantId, anneeUniversitaire) {
  return aide.interrogerBase(
    `SELECT id, statut, poste, origine, campagne_id, entreprise_id, departement_id, annee_universitaire,
            maitre_stage_id, encadrant_id, (date_acceptation = CURRENT_DATE) AS accepte_aujourdhui
     FROM stages WHERE etudiant_id = $1 AND annee_universitaire = $2 ORDER BY id`,
    [etudiantId, anneeUniversitaire],
  );
}

describe("Étape 23a : ne pas retenir", () => {
  let campagne;
  let candidature;

  before(async () => {
    aide.reinitialiserBase();
    await aide.cloturerLeStageDAwa();
    emailsDesTests.length = 0;
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = ""; // une étape précédente a pu la laisser à '1'
    campagne = await creerCampagne({ titre: "Offre à refuser" });
    candidature = await candidater(campagne.id, "awa");
  });

  it("l'admin ne retient pas : la candidature passe non_retenue, avec qui et quand, sans stage", async () => {
    const reponse = await decider(
      candidature.id,
      "ne-pas-retenir",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, "non_retenue");
    const ligne = await lireCandidature(candidature.id);
    assert.equal(ligne.statut, "non_retenue");
    assert.equal(ligne.decidee_par, 11);
    assert.notEqual(ligne.decidee_le, null);
    assert.equal(ligne.stage_id, null);
    assert.equal(
      (await lireStagesDeLEtudiant(4, campagne.annee_universitaire)).length,
      0,
    );
  });

  it("l'étudiante reçoit une notification vers obtenir-stage, et aucun e-mail ne part", async () => {
    const lignes = await aide.interrogerBase(
      "SELECT message, lien FROM notifications WHERE utilisateur_id = 4 ORDER BY id DESC LIMIT 1",
    );
    assert.match(lignes[0].message, /Offre à refuser/);
    assert.match(lignes[0].message, /pas été retenue/);
    assert.equal(lignes[0].lien, "etudiant.html#obtenir-stage");
    assert.equal(emailsDesTests.length, 0);
  });

  it("un deuxième clic : 409", async () => {
    const reponse = await decider(
      candidature.id,
      "ne-pas-retenir",
      "adminInformatique",
    );
    aide.verifierRefus(reponse, 409);
  });

  it("une candidature retirée ne peut pas être décidée : 409", async () => {
    const autre = await creerCampagne({ titre: "Offre retirée" });
    const retiree = await candidater(autre.id, "awa");
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + retiree.id + "/retirer",
        "awa",
      ),
      200,
    );
    aide.verifierRefus(
      await decider(retiree.id, "ne-pas-retenir", "adminInformatique"),
      409,
    );
  });

  it("une candidature transmise peut ne pas être retenue (candidature 2 du seed)", async () => {
    const reponse = await decider(2, "ne-pas-retenir", "adminInformatique");
    aide.verifierSucces(reponse, 200);
    assert.equal((await lireCandidature(2)).statut, "non_retenue");
  });

  it("droits : étudiant 403, administration générale 403, admin d'un autre département 404", async () => {
    aide.verifierRefus(await decider(1, "ne-pas-retenir", "awa"), 403);
    aide.verifierRefus(await decider(1, "ne-pas-retenir", "adminTous"), 403);
    aide.verifierRefus(await decider(1, "ne-pas-retenir", "adminGestion"), 404);
    assert.equal((await lireCandidature(1)).statut, "envoyee");
  });

  it("identifiant invalide : 400 ; candidature inexistante : 404", async () => {
    for (const identifiant of ["abc", "0", "-1"]) {
      aide.verifierRefus(
        await decider(identifiant, "ne-pas-retenir", "adminInformatique"),
        400,
      );
    }
    aide.verifierRefus(
      await decider(99999, "ne-pas-retenir", "adminInformatique"),
      404,
    );
  });
});

describe("Étape 23b : retenir, le stage est créé", () => {
  let offre;
  let vivier;
  let candidatureOffre;
  let candidatureVivier;
  let stageId;

  before(async () => {
    aide.reinitialiserBase();
    await aide.cloturerLeStageDAwa();
    emailsDesTests.length = 0;
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = ""; // une étape précédente a pu la laisser à '1'
    offre = await creerCampagne({ titre: "Développeur web (offre)" });
    vivier = await creerCampagne({
      type: "envoi_cv",
      entreprise_id: null,
      titre: "Vivier B",
      filieres: [],
      niveau: null,
      places: null,
    });
    candidatureOffre = await candidater(offre.id, "awa");
    candidatureVivier = await candidater(vivier.id, "awa");
  });

  it("un poste qui n'est pas du texte ou de plus de 150 caractères : 400, rien n'est changé", async () => {
    aide.verifierRefus(
      await decider(candidatureOffre.id, "retenir", "adminInformatique", {
        poste: 123,
      }),
      400,
    );
    aide.verifierRefus(
      await decider(candidatureOffre.id, "retenir", "adminInformatique", {
        poste: "x".repeat(151),
      }),
      400,
    );
    assert.equal(
      (await lireCandidature(candidatureOffre.id)).statut,
      "envoyee",
    );
    assert.equal(
      (await lireStagesDeLEtudiant(4, offre.annee_universitaire)).length,
      0,
    );
  });

  it("retenir : 200, la candidature est retenue et pointe vers le stage créé", async () => {
    const reponse = await decider(
      candidatureOffre.id,
      "retenir",
      "adminInformatique",
      { poste: "Développeur full-stack" },
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, "retenue");
    stageId = reponse.json.data.stage_id;
    const ligne = await lireCandidature(candidatureOffre.id);
    assert.equal(ligne.statut, "retenue");
    assert.equal(ligne.stage_id, stageId);
    assert.equal(ligne.decidee_par, 11);
    assert.notEqual(ligne.decidee_le, null);
  });

  it("le stage existe : déclaré, avec l'origine, la campagne, l'entreprise, le poste et le département", async () => {
    const stages = await lireStagesDeLEtudiant(4, offre.annee_universitaire);
    assert.equal(stages.length, 1);
    const stage = stages[0];
    assert.equal(stage.id, stageId);
    assert.equal(stage.statut, "declare");
    assert.equal(stage.origine, "offre");
    assert.equal(stage.campagne_id, offre.id);
    assert.equal(stage.entreprise_id, 1);
    assert.equal(stage.poste, "Développeur full-stack");
    assert.equal(stage.departement_id, 2);
    assert.equal(stage.annee_universitaire, offre.annee_universitaire);
    assert.equal(stage.accepte_aujourdhui, true);
    assert.equal(stage.maitre_stage_id, null);
    assert.equal(stage.encadrant_id, null);
  });

  it("l'historique a sa ligne : null → declare, écrite par l'admin, avec le titre de la campagne", async () => {
    const lignes = await aide.interrogerBase(
      `SELECT objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par
       FROM historique WHERE stage_id = $1`,
      [stageId],
    );
    assert.equal(lignes.length, 1);
    assert.equal(lignes[0].objet, "stage");
    assert.equal(lignes[0].objet_id, stageId);
    assert.equal(lignes[0].ancien_statut, null);
    assert.equal(lignes[0].nouveau_statut, "declare");
    assert.match(lignes[0].commentaire, /Retenu\(e\) sur la campagne/);
    assert.match(lignes[0].commentaire, /Développeur web \(offre\)/);
    assert.equal(lignes[0].fait_par, 11);
  });

  it("ses autres candidatures sont retirées", async () => {
    assert.equal(
      (await lireCandidature(candidatureVivier.id)).statut,
      "retiree",
    );
  });

  it("l'étudiante est prévenue : notification vers la convention, et e-mail rangé dans emailsDesTests", async () => {
    const lignes = await aide.interrogerBase(
      "SELECT message, lien FROM notifications WHERE utilisateur_id = 4 ORDER BY id DESC LIMIT 1",
    );
    assert.match(lignes[0].message, /retenu\(e\)/);
    assert.match(lignes[0].message, /Développeur full-stack/);
    assert.equal(lignes[0].lien, "etudiant.html#convention");
    assert.equal(emailsDesTests.length, 1);
    const email = emailsDesTests[emailsDesTests.length - 1];
    assert.deepEqual(email.destinataires, ["awa.diop@ecole.test"]);
    assert.match(email.objet, /retenu\(e\)/);
    assert.match(email.texte, /Développeur full-stack/);
    assert.match(email.texte, /etudiant\.html#convention/);
  });

  it("double clic : le deuxième est refusé (409) et il n'y a toujours qu'un seul stage", async () => {
    aide.verifierRefus(
      await decider(candidatureOffre.id, "retenir", "adminInformatique"),
      409,
    );
    assert.equal(
      (await lireStagesDeLEtudiant(4, offre.annee_universitaire)).length,
      1,
    );
    assert.equal(emailsDesTests.length, 1);
  });

  it("une candidature retirée ne peut pas être retenue (409)", async () => {
    aide.verifierRefus(
      await decider(candidatureVivier.id, "retenir", "adminInformatique", {
        entreprise_id: 2,
      }),
      409,
    );
    assert.equal(
      (await lireStagesDeLEtudiant(4, offre.annee_universitaire)).length,
      1,
    );
  });

  it("le parcours 1 continue : l'étudiante crée sa convention depuis son stage", async () => {
    const reponse = await aide.appeler("POST", "/api/conventions", "awa", {
      stage_id: stageId,
      sujet: "Développement du site client",
    });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.statut, "brouillon");
    assert.equal(reponse.json.data.stage_id, stageId);
  });

  it("droits : étudiant 403, administration générale 403, admin d'un autre département 404", async () => {
    aide.verifierRefus(await decider(1, "retenir", "awa"), 403);
    aide.verifierRefus(await decider(1, "retenir", "adminTous"), 403);
    aide.verifierRefus(await decider(1, "retenir", "adminGestion"), 404);
    assert.equal((await lireCandidature(1)).statut, "envoyee");
  });

  it("identifiant invalide : 400 ; candidature inexistante : 404", async () => {
    for (const identifiant of ["abc", "0", "-1"]) {
      aide.verifierRefus(
        await decider(identifiant, "retenir", "adminInformatique"),
        400,
      );
    }
    aide.verifierRefus(
      await decider(99999, "retenir", "adminInformatique"),
      404,
    );
  });
});

describe("Étape 23c : les cas limites", () => {
  beforeEach(() => {
    emailsDesTests.length = 0;
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "";
  });

  before(() => aide.reinitialiserBase());

  it("un étudiant qui a déjà un stage cette année : 409, et RIEN n'est écrit (la transaction est annulée)", async () => {
    const annee = (
      await aide.interrogerBase(
        "SELECT annee_universitaire FROM campagnes WHERE id = 2",
      )
    )[0].annee_universitaire;
    const stageTrouve = await aide.interrogerBase(
      `INSERT INTO stages (etudiant_id, departement_id, annee_universitaire, entreprise_id, poste, date_acceptation)
       VALUES (5, 2, $1, 1, 'Stage trouvé seul', CURRENT_DATE)
       RETURNING id`,
      [annee],
    );
    // La campagne 2 est un envoi de CV : l'admin choisit l'entreprise (2 = Sahel Finance)
    const reponse = await decider(2, "retenir", "adminInformatique", {
      entreprise_id: 2,
    });
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /déjà un stage/);
    const ligne = await lireCandidature(2);
    assert.equal(ligne.statut, "transmise");
    assert.equal(ligne.decidee_le, null);
    assert.equal(ligne.stage_id, null);
    assert.equal((await lireStagesDeLEtudiant(5, annee)).length, 1);
    assert.equal(emailsDesTests.length, 0);
    // On supprime seulement CE stage (Moussa a aussi un stage clôturé en 2025-2026 dans le seed)
    await aide.interrogerBase("DELETE FROM stages WHERE id = $1", [
      stageTrouve[0].id,
    ]);
  });

  it("deux clics en même temps : un seul passe (200 puis 409), un seul stage, poste = titre de la campagne", async () => {
    const reponses = await Promise.all([
      decider(1, "retenir", "adminInformatique"),
      decider(1, "retenir", "adminInformatique"),
    ]);
    assert.deepEqual(
      reponses.map((reponse) => reponse.statut).sort(),
      [200, 409],
    );
    const anneeSeed = (
      await aide.interrogerBase(
        "SELECT annee_universitaire FROM campagnes WHERE id = 1",
      )
    )[0].annee_universitaire;
    const stages = await lireStagesDeLEtudiant(5, anneeSeed);
    assert.equal(stages.length, 1);
    assert.equal(stages[0].poste, "Développeur web");
    assert.equal(stages[0].origine, "offre");
    assert.equal(stages[0].campagne_id, 1);
    assert.equal(emailsDesTests.length, 1);
  });

  it("retenu une fois, sa candidature transmise à une autre campagne est retirée (candidature 2 du seed)", async () => {
    assert.equal((await lireCandidature(2)).statut, "retiree");
  });

  it("un envoi de CV retenu donne un stage d'origine envoi_cv, chez l'entreprise et au poste choisis par l'admin", async () => {
    const vivier = await creerCampagne({
      type: "envoi_cv",
      entreprise_id: null,
      titre: "Vivier C",
      filieres: [],
      niveau: null,
      places: null,
    });
    const candidatureId = await ajouterCandidature(vivier.id, 22);
    const reponse = await decider(
      candidatureId,
      "retenir",
      "adminInformatique",
      { poste: "  Analyste de données  ", entreprise_id: 2 },
    );
    aide.verifierSucces(reponse, 200);
    const stages = await lireStagesDeLEtudiant(22, vivier.annee_universitaire);
    assert.equal(stages.length, 1);
    assert.equal(stages[0].origine, "envoi_cv");
    assert.equal(stages[0].campagne_id, vivier.id);
    assert.equal(stages[0].poste, "Analyste de données");
    assert.equal(stages[0].entreprise_id, 2);
    // Le message cite l'entreprise choisie (Sahel Finance), pas « null »
    const notifications = await aide.interrogerBase(
      "SELECT message FROM notifications WHERE utilisateur_id = 22 AND message LIKE 'Vous êtes retenu%'",
    );
    assert.equal(notifications.length, 1);
    assert.match(notifications[0].message, /Sahel Finance/);
  });

  // Décidé le 20 décembre : l'admin choisit l'entreprise d'un envoi de CV, jamais celle d'une offre
  it("l'entreprise : obligatoire et validée pour un envoi de CV, interdite pour une offre (400, rien n'est créé)", async () => {
    const vivier = await creerCampagne({
      type: "envoi_cv",
      entreprise_id: null,
      titre: "Vivier D",
      filieres: [],
      niveau: null,
      places: null,
    });
    const offre = await creerCampagne({
      titre: "Offre D",
      filieres: [],
      niveau: null,
    });
    const candidatureVivier = await ajouterCandidature(vivier.id, 23);
    const candidatureOffre = await ajouterCandidature(offre.id, 23);
    // 3 = Baobab BTP, encore à valider dans le seed
    for (const entreprise of [undefined, null, "2", 0, 99999, 3]) {
      aide.verifierRefus(
        await decider(candidatureVivier, "retenir", "adminInformatique", {
          entreprise_id: entreprise,
        }),
        400,
      );
    }
    aide.verifierRefus(
      await decider(candidatureOffre, "retenir", "adminInformatique", {
        entreprise_id: 2,
      }),
      400,
    );
    assert.equal((await lireCandidature(candidatureVivier)).statut, "envoyee");
    assert.equal((await lireCandidature(candidatureOffre)).statut, "envoyee");
  });

  it("un e-mail qui ne part pas ne bloque jamais la décision : 200, le stage existe", async () => {
    const campagne = await creerCampagne({
      titre: "Offre e-mail raté",
      filieres: [],
      niveau: null,
    });
    // Astou (23) a un stage 2025-2026 en cours dans le seed : on le clôture (règle « un stage à la fois »)
    await aide.interrogerBase(
      "UPDATE stages SET statut = 'cloture' WHERE id = 13",
    );
    const candidatureId = await ajouterCandidature(campagne.id, 23);
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "1";
    const reponse = await decider(
      candidatureId,
      "retenir",
      "adminInformatique",
    );
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = "";
    aide.verifierSucces(reponse, 200);
    assert.equal(
      (await lireStagesDeLEtudiant(23, campagne.annee_universitaire)).length,
      1,
    );
    assert.equal((await lireCandidature(candidatureId)).statut, "retenue");
    assert.equal(emailsDesTests.length, 0);
  });

  // Décidé le 20 décembre : annuler supprime la campagne, et c'est refusé dès qu'une candidature est décidée
  it("une campagne annulée n'existe plus : décider sa candidature répond 404", async () => {
    const campagne = await creerCampagne({
      titre: "Offre annulée",
      filieres: [],
      niveau: null,
    });
    const candidatureId = await ajouterCandidature(campagne.id, 21);
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagne.id + "/annuler",
        "adminInformatique",
        {},
      ),
      200,
    );
    for (const action of ["retenir", "ne-pas-retenir"]) {
      aide.verifierRefus(
        await decider(candidatureId, action, "adminInformatique"),
        404,
      );
    }
    assert.equal(
      (await lireStagesDeLEtudiant(21, campagne.annee_universitaire)).length,
      0,
    );
  });
});
