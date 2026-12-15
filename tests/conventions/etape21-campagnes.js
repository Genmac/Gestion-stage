// Étape 21 : les campagnes (parcours 2 et 3), côté admin : lister, voir, créer, modifier, fermer, annuler.
// Les entreprises du seed : 1 Teranga Digital et 2 Sahel Finance (validées), 3 Baobab BTP (à valider).
// Étudiants Informatique du seed : tous « Ingénierie informatique », « L3 » ; Ibrahima (7) est en Gestion ;
// Modou (21) est désactivé.

const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const aide = require("./aide");
const annonces = require("../../src/services/annonces");
const campagnesService = require("../../src/services/campagnes");

const FILIERE = "Ingénierie informatique";

// Une campagne valide ; chaque test change seulement ce qui l'intéresse
function corpsCampagne(changements) {
  return {
    type: "offre",
    entreprise_id: 1,
    titre: "Développeur web",
    description: "Un stage de six mois.",
    filieres: [FILIERE],
    niveau: "L3",
    places: 3,
    date_limite: "2099-12-31",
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

// Une candidature « à la main » (la route des étudiants arrive avec l'issue B5)
async function ajouterCandidature(campagneId, etudiantId, statut) {
  await aide.interrogerBase(
    `INSERT INTO candidatures (campagne_id, etudiant_id, cv_nom_original, cv_chemin, cv_mime_type, cv_taille, statut)
     VALUES ($1, $2, 'cv.pdf', 'uploads/cv.pdf', 'application/pdf', 100, $3)`,
    [campagneId, etudiantId, statut],
  );
}

async function lireStatutsDesCandidatures(campagneId) {
  const lignes = await aide.interrogerBase(
    "SELECT etudiant_id, statut FROM candidatures WHERE campagne_id = $1 ORDER BY etudiant_id",
    [campagneId],
  );
  return lignes.map((ligne) => ligne.etudiant_id + ":" + ligne.statut);
}

describe("Étape 21a : lire les campagnes", () => {
  // Le seed peut contenir des campagnes de démonstration : les tests partent de ce qui existe
  let dejaEnInformatique;
  let dejaEnGestion;

  before(async () => {
    aide.reinitialiserBase();
    dejaEnInformatique = (
      await aide.interrogerBase(
        "SELECT COUNT(*)::int AS nombre FROM campagnes WHERE departement_id = 2",
      )
    )[0].nombre;
    dejaEnGestion = (
      await aide.interrogerBase(
        "SELECT COUNT(*)::int AS nombre FROM campagnes WHERE departement_id = 3",
      )
    )[0].nombre;
  });

  it("401 sans connexion ; l'encadrant et le maître de stage n'ont pas accès ; /filieres et l'écriture sont réservés aux admins", async () => {
    aide.verifierRefus(await aide.appeler("GET", "/api/campagnes", null), 401);
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes", "mamadou"),
      403,
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes", "lamine"),
      403,
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/1", "mamadou"),
      403,
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/filieres", "lamine"),
      403,
    );
    // Un étudiant lit ses campagnes (étape 22), mais ne gère rien
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/filieres", "cheikh"),
      403,
    );
    aide.verifierRefus(
      await aide.appeler("POST", "/api/campagnes", "cheikh", corpsCampagne({})),
      403,
    );
  });

  it("la liste donne les campagnes du département, les plus récentes d'abord", async () => {
    const reponse = await aide.appeler(
      "GET",
      "/api/campagnes",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.length, dejaEnInformatique);
    const identifiants = reponse.json.data.map((campagne) => campagne.id);
    assert.deepEqual(
      identifiants,
      [...identifiants].sort((a, b) => b - a),
    );
  });

  it("GET /filieres : les filières et niveaux qui existent chez les étudiants actifs du département", async () => {
    const informatique = await aide.appeler(
      "GET",
      "/api/campagnes/filieres",
      "adminInformatique",
    );
    aide.verifierSucces(informatique, 200);
    assert.deepEqual(informatique.json.data, {
      filieres: [FILIERE],
      niveaux: ["L3"],
    });
    const gestion = await aide.appeler(
      "GET",
      "/api/campagnes/filieres",
      "adminGestion",
    );
    assert.deepEqual(gestion.json.data, {
      filieres: ["Gestion des entreprises"],
      niveaux: ["L3"],
    });
    // L'administration générale : toute l'école, ou le département choisi
    const toute = await aide.appeler(
      "GET",
      "/api/campagnes/filieres",
      "adminTous",
    );
    assert.deepEqual(toute.json.data.filieres, [
      "Gestion des entreprises",
      FILIERE,
    ]);
    const choisi = await aide.appeler(
      "GET",
      "/api/campagnes/filieres?departement_id=3",
      "adminTous",
    );
    assert.deepEqual(choisi.json.data.filieres, ["Gestion des entreprises"]);
    aide.verifierRefus(
      await aide.appeler(
        "GET",
        "/api/campagnes/filieres?departement_id=abc",
        "adminTous",
      ),
      400,
    );
  });

  it("la liste donne l'entreprise, les filières, les nombres de candidatures et de retenus", async () => {
    const campagne = await creerCampagne({});
    await ajouterCandidature(campagne.id, 3, "envoyee");
    await ajouterCandidature(campagne.id, 4, "retenue");
    await ajouterCandidature(campagne.id, 5, "retiree");
    const reponse = await aide.appeler(
      "GET",
      "/api/campagnes",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.length, dejaEnInformatique + 1);
    const ligne = reponse.json.data.find(
      (element) => element.id === campagne.id,
    );
    assert.equal(ligne.id, campagne.id);
    assert.equal(ligne.entreprise, "Teranga Digital");
    assert.deepEqual(ligne.filieres, [FILIERE]);
    // Les candidatures retirées ne comptent pas
    assert.equal(ligne.nombre_candidatures, 2);
    assert.equal(ligne.nombre_retenues, 1);
    assert.equal(ligne.ouverte_aux_candidatures, true);
  });

  it("chaque admin voit les campagnes de son département ; l'administration générale les voit toutes, avec un filtre", async () => {
    const gestion = await aide.appeler("GET", "/api/campagnes", "adminGestion");
    assert.equal(gestion.json.data.length, dejaEnGestion);
    const tous = await aide.appeler("GET", "/api/campagnes", "adminTous");
    assert.equal(tous.json.data.length, dejaEnInformatique + dejaEnGestion + 1);
    const filtre = await aide.appeler(
      "GET",
      "/api/campagnes?departement_id=3",
      "adminTous",
    );
    assert.equal(filtre.json.data.length, dejaEnGestion);
    const filtreInformatique = await aide.appeler(
      "GET",
      "/api/campagnes?departement_id=2",
      "adminTous",
    );
    assert.equal(filtreInformatique.json.data.length, dejaEnInformatique + 1);
    aide.verifierRefus(
      await aide.appeler(
        "GET",
        "/api/campagnes?departement_id=999",
        "adminTous",
      ),
      400,
    );
    // Un admin de département ne choisit pas : le filtre est ignoré
    const ignore = await aide.appeler(
      "GET",
      "/api/campagnes?departement_id=3",
      "adminInformatique",
    );
    assert.equal(ignore.json.data.length, dejaEnInformatique + 1);
  });

  it("le détail donne l'entreprise, les filières et les candidatures avec leur étudiant", async () => {
    const liste = (
      await aide.appeler("GET", "/api/campagnes", "adminInformatique")
    ).json.data;
    const reponse = await aide.appeler(
      "GET",
      "/api/campagnes/" + liste[0].id,
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    const campagne = reponse.json.data;
    assert.equal(campagne.entreprise, "Teranga Digital");
    assert.equal(campagne.entreprise_email, "contact@teranga-digital.test");
    assert.ok("entreprise_ville" in campagne);
    assert.ok("entreprise_pays" in campagne);
    assert.equal(campagne.description, "Un stage de six mois.");
    assert.equal(campagne.candidatures.length, 3);
    const premiere = campagne.candidatures[0];
    assert.equal(premiere.etudiant_id, 3);
    assert.equal(premiere.etudiant_nom, "Faye");
    assert.equal(premiere.etudiant_prenom, "Cheikh");
    assert.equal(premiere.matricule, "PD-2024-0003");
    assert.equal(premiere.filiere, FILIERE);
    assert.equal(premiere.niveau, "L3");
    assert.equal(premiere.statut, "envoyee");
    // Le chemin du CV n'est jamais renvoyé : le fichier passe par la route du CV
    assert.equal("cv_chemin" in premiere, false);
  });

  it("identifiant invalide : 400 ; campagne inconnue ou d'un autre département : 404", async () => {
    for (const mauvais of ["abc", "0", "-1"]) {
      aide.verifierRefus(
        await aide.appeler(
          "GET",
          "/api/campagnes/" + mauvais,
          "adminInformatique",
        ),
        400,
      );
    }
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/99999", "adminInformatique"),
      404,
    );
    const liste = (
      await aide.appeler("GET", "/api/campagnes", "adminInformatique")
    ).json.data;
    aide.verifierRefus(
      await aide.appeler(
        "GET",
        "/api/campagnes/" + liste[0].id,
        "adminGestion",
      ),
      404,
    );
    aide.verifierSucces(
      await aide.appeler("GET", "/api/campagnes/" + liste[0].id, "adminTous"),
      200,
    );
  });

  it("ouverte_aux_candidatures dépend aussi de la date limite : aucune tâche ne change le statut", async () => {
    const campagne = await creerCampagne({ titre: "Date limite passée" });
    await aide.interrogerBase(
      "UPDATE campagnes SET date_limite = CURRENT_DATE - 1 WHERE id = $1",
      [campagne.id],
    );
    const reponse = await aide.appeler(
      "GET",
      "/api/campagnes/" + campagne.id,
      "adminInformatique",
    );
    assert.equal(reponse.json.data.statut, "ouverte");
    assert.equal(reponse.json.data.ouverte_aux_candidatures, false);
    // Le dernier jour compte encore
    await aide.interrogerBase(
      "UPDATE campagnes SET date_limite = CURRENT_DATE WHERE id = $1",
      [campagne.id],
    );
    const aujourdHui = await aide.appeler(
      "GET",
      "/api/campagnes/" + campagne.id,
      "adminInformatique",
    );
    assert.equal(aujourdHui.json.data.ouverte_aux_candidatures, true);
  });
});

describe("Étape 21b : créer une campagne", () => {
  before(() => aide.reinitialiserBase());
  beforeEach(() => {
    annonces.annoncerCampagne = async () => {};
  });

  it("crée une offre : département de l'admin, année universitaire, ouverte, filières enregistrées", async () => {
    const reponse = await aide.appeler(
      "POST",
      "/api/campagnes",
      "adminInformatique",
      corpsCampagne({}),
    );
    aide.verifierSucces(reponse, 201);
    const campagne = reponse.json.data;
    assert.equal(campagne.type, "offre");
    assert.equal(campagne.departement_id, 2);
    assert.equal(campagne.creee_par, 11);
    assert.equal(campagne.entreprise, "Teranga Digital");
    assert.equal(campagne.titre, "Développeur web");
    assert.equal(campagne.statut, "ouverte");
    assert.equal(campagne.ouverte_aux_candidatures, true);
    assert.equal(campagne.niveau, "L3");
    assert.equal(campagne.places, 3);
    assert.equal(campagne.date_limite, "2099-12-31");
    assert.match(campagne.annee_universitaire, /^\d{4}-\d{4}$/);
    assert.deepEqual(campagne.filieres, [FILIERE]);
    assert.deepEqual(campagne.candidatures, []);
  });

  it("crée un envoi de CV sans filière, sans niveau et sans nombre de places (tout le département, indicatif)", async () => {
    const campagne = await creerCampagne({
      type: "envoi_cv",
      entreprise_id: 2,
      titre: "Vivier Sahel",
      description: undefined,
      filieres: undefined,
      niveau: undefined,
      places: undefined,
    });
    assert.equal(campagne.type, "envoi_cv");
    assert.deepEqual(campagne.filieres, []);
    assert.equal(campagne.niveau, null);
    assert.equal(campagne.places, null);
    assert.equal(campagne.description, null);
  });

  it("nettoie les espaces, accepte un niveau vide, et ignore les filières en double", async () => {
    const campagne = await creerCampagne({
      titre: "  Stagiaire réseau  ",
      niveau: "",
      filieres: [FILIERE, FILIERE],
    });
    assert.equal(campagne.titre, "Stagiaire réseau");
    assert.equal(campagne.niveau, null);
    assert.deepEqual(campagne.filieres, [FILIERE]);
  });

  it("type absent ou inconnu : 400", async () => {
    for (const type of [undefined, "autre", "offre ", 12]) {
      aide.verifierRefus(
        await aide.appeler(
          "POST",
          "/api/campagnes",
          "adminInformatique",
          corpsCampagne({ type: type }),
        ),
        400,
      );
    }
  });

  it("entreprise absente, inconnue ou pas encore validée : 400", async () => {
    for (const entreprise of [undefined, "abc", 0, 99999, 3]) {
      const reponse = await aide.appeler(
        "POST",
        "/api/campagnes",
        "adminInformatique",
        corpsCampagne({ entreprise_id: entreprise }),
      );
      aide.verifierRefus(reponse, 400);
    }
  });

  it("titre, description, filières, niveau, places et date limite sont vérifiés (400)", async () => {
    const mauvais = [
      { titre: "   " },
      { titre: "x".repeat(151) },
      { titre: 42 },
      { description: 12 },
      { description: "x".repeat(5001) },
      { filieres: "Ingénierie informatique" },
      { filieres: ["Filière inventée"] },
      { filieres: [12] },
      { niveau: "M2" },
      { niveau: 3 },
      { places: 0 },
      { places: 1.5 },
      { places: "3" },
      { date_limite: undefined },
      { date_limite: "31/12/2099" },
      { date_limite: "2099-02-31" },
      { date_limite: "2020-01-01" },
    ];
    for (const changement of mauvais) {
      const reponse = await aide.appeler(
        "POST",
        "/api/campagnes",
        "adminInformatique",
        corpsCampagne(changement),
      );
      aide.verifierRefus(reponse, 400);
    }
    // Les filières et niveaux d'un autre département n'existent pas pour cet admin
    aide.verifierRefus(
      await aide.appeler(
        "POST",
        "/api/campagnes",
        "adminInformatique",
        corpsCampagne({ filieres: ["Gestion des entreprises"] }),
      ),
      400,
    );
  });

  it("la date limite d'aujourd'hui est acceptée (dernier jour pour candidater)", async () => {
    const aujourdHui = (
      await aide.interrogerBase(
        "SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS jour",
      )
    )[0].jour;
    const campagne = await creerCampagne({ date_limite: aujourdHui });
    assert.equal(campagne.ouverte_aux_candidatures, true);
  });

  it("l'administration générale ne crée rien : 403", async () => {
    aide.verifierRefus(
      await aide.appeler(
        "POST",
        "/api/campagnes",
        "adminTous",
        corpsCampagne({}),
      ),
      403,
    );
  });

  it("une campagne refusée ne laisse aucune ligne en base", async () => {
    const avant = await aide.interrogerBase(
      "SELECT COUNT(*)::int AS nombre FROM campagnes",
    );
    aide.verifierRefus(
      await aide.appeler(
        "POST",
        "/api/campagnes",
        "adminInformatique",
        corpsCampagne({ places: 0 }),
      ),
      400,
    );
    const apres = await aide.interrogerBase(
      "SELECT COUNT(*)::int AS nombre FROM campagnes",
    );
    assert.equal(apres[0].nombre, avant[0].nombre);
  });

  it("après la création, l'annonce est demandée avec l'id de la campagne", async () => {
    const appels = [];
    annonces.annoncerCampagne = async (campagneId) => {
      appels.push(campagneId);
    };
    const campagne = await creerCampagne({ titre: "Annoncée" });
    assert.deepEqual(appels, [campagne.id]);
  });

  it("une annonce qui échoue ne bloque jamais la création", async () => {
    annonces.annoncerCampagne = async () => {
      throw new Error("SMTP en panne");
    };
    const reponse = await aide.appeler(
      "POST",
      "/api/campagnes",
      "adminInformatique",
      corpsCampagne({ titre: "Malgré la panne" }),
    );
    aide.verifierSucces(reponse, 201);
  });

  it("une création refusée n'annonce rien", async () => {
    const appels = [];
    annonces.annoncerCampagne = async (campagneId) => {
      appels.push(campagneId);
    };
    aide.verifierRefus(
      await aide.appeler(
        "POST",
        "/api/campagnes",
        "adminInformatique",
        corpsCampagne({ titre: "" }),
      ),
      400,
    );
    assert.deepEqual(appels, []);
  });
});

describe("Étape 21c : modifier, fermer, annuler", () => {
  let campagneId;

  before(() => aide.reinitialiserBase());
  beforeEach(async () => {
    const campagne = await creerCampagne({ titre: "À modifier" });
    campagneId = campagne.id;
  });

  it("modifie les champs et remplace les filières ; le type et l'entreprise ne changent pas", async () => {
    const reponse = await aide.appeler(
      "PUT",
      "/api/campagnes/" + campagneId,
      "adminInformatique",
      {
        titre: "Titre modifié",
        description: "Nouveau texte",
        filieres: [],
        niveau: null,
        places: 5,
        date_limite: "2100-01-15",
      },
    );
    aide.verifierSucces(reponse, 200);
    const campagne = reponse.json.data;
    assert.equal(campagne.titre, "Titre modifié");
    assert.equal(campagne.description, "Nouveau texte");
    assert.deepEqual(campagne.filieres, []);
    assert.equal(campagne.niveau, null);
    assert.equal(campagne.places, 5);
    assert.equal(campagne.date_limite, "2100-01-15");
    assert.equal(campagne.type, "offre");
    assert.equal(campagne.entreprise_id, 1);
  });

  it("envoyer le même type et la même entreprise est accepté ; un autre est refusé (400)", async () => {
    const memes = await aide.appeler(
      "PUT",
      "/api/campagnes/" + campagneId,
      "adminInformatique",
      corpsCampagne({}),
    );
    aide.verifierSucces(memes, 200);
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId,
        "adminInformatique",
        corpsCampagne({ type: "envoi_cv" }),
      ),
      400,
    );
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId,
        "adminInformatique",
        corpsCampagne({ entreprise_id: 2 }),
      ),
      400,
    );
  });

  it("les mêmes vérifications qu'à la création (400), et rien ne change", async () => {
    for (const changement of [
      { titre: "" },
      { places: -1 },
      { niveau: "M2" },
      { filieres: ["Inventée"] },
      { date_limite: "2020-01-01" },
    ]) {
      const reponse = await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId,
        "adminInformatique",
        corpsCampagne(changement),
      );
      aide.verifierRefus(reponse, 400);
    }
    const lue = await aide.appeler(
      "GET",
      "/api/campagnes/" + campagneId,
      "adminInformatique",
    );
    assert.equal(lue.json.data.titre, "À modifier");
  });

  it("une campagne dont la date limite est passée garde sa date, mais n'en reçoit pas une autre dans le passé", async () => {
    await aide.interrogerBase(
      "UPDATE campagnes SET date_limite = '2020-06-30' WHERE id = $1",
      [campagneId],
    );
    const gardee = await aide.appeler(
      "PUT",
      "/api/campagnes/" + campagneId,
      "adminInformatique",
      corpsCampagne({ date_limite: "2020-06-30", titre: "Renommée" }),
    );
    aide.verifierSucces(gardee, 200);
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId,
        "adminInformatique",
        corpsCampagne({ date_limite: "2020-07-01" }),
      ),
      400,
    );
  });

  it("modifier une campagne fermée est permis (rouvrir n'existe pas : elle reste fermée)", async () => {
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId + "/fermer",
        "adminInformatique",
      ),
      200,
    );
    const reponse = await aide.appeler(
      "PUT",
      "/api/campagnes/" + campagneId,
      "adminInformatique",
      corpsCampagne({ date_limite: "2101-01-01" }),
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, "fermee");
  });

  it("fermer : ouverte → fermée ; une deuxième fois : 409", async () => {
    const reponse = await aide.appeler(
      "PUT",
      "/api/campagnes/" + campagneId + "/fermer",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, "fermee");
    assert.equal(reponse.json.data.ouverte_aux_candidatures, false);
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId + "/fermer",
        "adminInformatique",
      ),
      409,
    );
  });

  it("annuler : les candidatures envoyées ou transmises sont annulées, les retenues et retirées ne bougent pas", async () => {
    await ajouterCandidature(campagneId, 3, "envoyee");
    await ajouterCandidature(campagneId, 4, "transmise");
    await ajouterCandidature(campagneId, 5, "retenue");
    await ajouterCandidature(campagneId, 6, "retiree");
    await ajouterCandidature(campagneId, 14, "non_retenue");
    const reponse = await aide.appeler(
      "PUT",
      "/api/campagnes/" + campagneId + "/annuler",
      "adminInformatique",
      { motif: "Offre retirée par l'entreprise" },
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, "annulee");
    assert.equal(
      reponse.json.data.motif_annulation,
      "Offre retirée par l'entreprise",
    );
    assert.deepEqual(await lireStatutsDesCandidatures(campagneId), [
      "3:annulee",
      "4:annulee",
      "5:retenue",
      "6:retiree",
      "14:non_retenue",
    ]);
  });

  it("annuler prévient les étudiants dont la candidature était vivante, et eux seuls", async () => {
    await aide.interrogerBase("DELETE FROM notifications");
    await ajouterCandidature(campagneId, 3, "envoyee");
    await ajouterCandidature(campagneId, 4, "transmise");
    await ajouterCandidature(campagneId, 5, "retenue");
    await ajouterCandidature(campagneId, 6, "retiree");
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId + "/annuler",
        "adminInformatique",
        { motif: "Plus de budget" },
      ),
      200,
    );
    const lignes = await aide.interrogerBase(
      "SELECT utilisateur_id, message, lien FROM notifications ORDER BY utilisateur_id",
    );
    assert.deepEqual(
      lignes.map((ligne) => ligne.utilisateur_id),
      [3, 4],
    );
    assert.ok(lignes[0].message.includes("À modifier"));
    assert.ok(lignes[0].message.includes("Teranga Digital"));
    assert.ok(lignes[0].message.includes("Plus de budget"));
    assert.equal(lignes[0].lien, "etudiant.html#obtenir-stage");
  });

  it("annuler sans motif est permis ; une campagne fermée peut être annulée ; une deuxième annulation : 409", async () => {
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId + "/fermer",
        "adminInformatique",
      ),
      200,
    );
    const reponse = await aide.appeler(
      "PUT",
      "/api/campagnes/" + campagneId + "/annuler",
      "adminInformatique",
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.motif_annulation, null);
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId + "/annuler",
        "adminInformatique",
      ),
      409,
    );
  });

  it("le motif doit être du texte de 500 caractères au plus (400), et rien n'est annulé", async () => {
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId + "/annuler",
        "adminInformatique",
        { motif: 12 },
      ),
      400,
    );
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId + "/annuler",
        "adminInformatique",
        { motif: "x".repeat(501) },
      ),
      400,
    );
    const lue = await aide.appeler(
      "GET",
      "/api/campagnes/" + campagneId,
      "adminInformatique",
    );
    assert.equal(lue.json.data.statut, "ouverte");
  });

  it("une campagne annulée ne se modifie plus et ne se ferme plus (409)", async () => {
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId + "/annuler",
        "adminInformatique",
      ),
      200,
    );
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId,
        "adminInformatique",
        corpsCampagne({}),
      ),
      409,
    );
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagneId + "/fermer",
        "adminInformatique",
      ),
      409,
    );
  });

  it("identifiant invalide : 400 ; inconnu ou d'un autre département : 404 ; administration générale : 403", async () => {
    for (const action of ["", "/fermer", "/annuler"]) {
      aide.verifierRefus(
        await aide.appeler(
          "PUT",
          "/api/campagnes/abc" + action,
          "adminInformatique",
          corpsCampagne({}),
        ),
        400,
      );
      aide.verifierRefus(
        await aide.appeler(
          "PUT",
          "/api/campagnes/99999" + action,
          "adminInformatique",
          corpsCampagne({}),
        ),
        404,
      );
      aide.verifierRefus(
        await aide.appeler(
          "PUT",
          "/api/campagnes/" + campagneId + action,
          "adminGestion",
          corpsCampagne({}),
        ),
        404,
      );
      aide.verifierRefus(
        await aide.appeler(
          "PUT",
          "/api/campagnes/" + campagneId + action,
          "adminTous",
          corpsCampagne({}),
        ),
        403,
      );
      aide.verifierRefus(
        await aide.appeler(
          "PUT",
          "/api/campagnes/" + campagneId + action,
          "cheikh",
          corpsCampagne({}),
        ),
        403,
      );
      aide.verifierRefus(
        await aide.appeler(
          "PUT",
          "/api/campagnes/" + campagneId + action,
          null,
          corpsCampagne({}),
        ),
        401,
      );
    }
    // Rien n'a changé
    const lue = await aide.appeler(
      "GET",
      "/api/campagnes/" + campagneId,
      "adminInformatique",
    );
    assert.equal(lue.json.data.statut, "ouverte");
    assert.equal(lue.json.data.titre, "À modifier");
  });
});

describe("Étape 21d : les étudiants visés par une campagne (pour l'annonce de C)", () => {
  before(async () => {
    aide.reinitialiserBase();
    // Deux étudiants de plus en Informatique : une autre filière, un autre niveau
    await aide.interrogerBase(
      `INSERT INTO utilisateurs (nom, prenom, email, mot_de_passe, role, departement_id) VALUES
       ('Reseau', 'Rama', 'rama.reseau@ecole.test', 'x', 'etudiant', 2),
       ('Master', 'Marc', 'marc.master@ecole.test', 'x', 'etudiant', 2)`,
    );
    await aide.interrogerBase(
      `INSERT INTO etudiants (utilisateur_id, matricule, filiere, niveau)
       SELECT id, 'PD-2026-' || id, CASE WHEN email LIKE 'rama%' THEN 'Réseaux et télécoms' ELSE 'Ingénierie informatique' END,
              CASE WHEN email LIKE 'marc%' THEN 'M2' ELSE 'L3' END
       FROM utilisateurs WHERE email IN ('rama.reseau@ecole.test', 'marc.master@ecole.test')`,
    );
  });

  async function emailsVises(campagneId) {
    const etudiants = await campagnesService.listerEtudiantsVises(campagneId);
    return etudiants.map((etudiant) => etudiant.email);
  }

  it("sans filière ni niveau : tous les étudiants actifs du département, et eux seuls", async () => {
    const campagne = await creerCampagne({ filieres: [], niveau: null });
    const emails = await emailsVises(campagne.id);
    assert.equal(emails.length, 14); // 12 du seed + Rama et Marc
    assert.ok(emails.includes("rama.reseau@ecole.test"));
    assert.ok(emails.includes("marc.master@ecole.test"));
    // Modou est désactivé, Ibrahima est en Gestion, les encadrants et admins ne sont pas des étudiants
    assert.equal(emails.includes("modou.sarr@ecole.test"), false);
    assert.equal(emails.includes("ibrahima.ba@ecole.test"), false);
    assert.equal(emails.includes("mamadou.diagne@ecole.test"), false);
  });

  it("une filière : seulement les étudiants de cette filière", async () => {
    const campagne = await creerCampagne({
      filieres: ["Réseaux et télécoms"],
      niveau: null,
    });
    assert.deepEqual(await emailsVises(campagne.id), [
      "rama.reseau@ecole.test",
    ]);
  });

  it("un niveau : seulement ce niveau ; filière et niveau : les deux conditions", async () => {
    const niveau = await creerCampagne({ filieres: [], niveau: "M2" });
    assert.deepEqual(await emailsVises(niveau.id), ["marc.master@ecole.test"]);
    const lesDeux = await creerCampagne({
      filieres: ["Réseaux et télécoms"],
      niveau: "M2",
    });
    assert.deepEqual(await emailsVises(lesDeux.id), []);
  });

  it("plusieurs filières : l'une ou l'autre ; chaque étudiant a ses champs id, nom, prenom, email", async () => {
    const campagne = await creerCampagne({
      filieres: ["Réseaux et télécoms", FILIERE],
      niveau: "M2",
    });
    const etudiants = await campagnesService.listerEtudiantsVises(campagne.id);
    assert.equal(etudiants.length, 1);
    assert.deepEqual(Object.keys(etudiants[0]).sort(), [
      "email",
      "id",
      "nom",
      "prenom",
    ]);
  });

  it("une campagne inconnue ne vise personne", async () => {
    assert.deepEqual(await campagnesService.listerEtudiantsVises(99999), []);
  });
});
