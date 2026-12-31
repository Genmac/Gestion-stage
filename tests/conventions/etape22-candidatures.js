// Étape 22 : ce que voit l'étudiant (campagnes), candidater avec un CV, ses candidatures, retirer, ouvrir un CV.
// Comptes du seed : Awa (4) n'a aucun stage 2026-2027 ; son stage 2025-2026 est clôturé au début de chaque
// partie (aide.cloturerLeStageDAwa) : elle peut candidater. Cheikh (3) a un stage en cours cette année.
// Ibrahima (7) est en Gestion. Fatou (6) a un stage « déclaré » (on l'annule dans un test).

const fs = require("fs");
const { describe, it, before, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const aide = require("./aide");
const {
  listerAnneesUniversitairesPossibles,
} = require("../../src/services/dates");

const FILIERE = "Ingénierie informatique";
// L'année universitaire en cours, choisie par l'admin à la création (décidé le 20 décembre)
const ANNEE_EN_COURS = listerAnneesUniversitairesPossibles(new Date())[1];
const CV = {
  octets: Buffer.from("%PDF-1.4\n% faux CV pour les tests\n"),
  nom: "Mon CV.pdf",
  typeMime: "application/pdf",
};

const LETTRE = {
  octets: Buffer.from("%PDF-1.4\n% fausse lettre de motivation pour les tests\n"),
  nom: "Ma lettre.pdf",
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

async function creerCampagne(changements, admin) {
  const reponse = await aide.appeler(
    "POST",
    "/api/campagnes",
    admin || "adminInformatique",
    corpsCampagne(changements),
  );
  aide.verifierSucces(reponse, 201);
  return reponse.json.data;
}

// Dépose un CV, comme le ferait le formulaire de la page étudiant
// lettre (facultatif) : la lettre de motivation, envoyée dans le champ « lettre »
function candidater(campagneId, compte, fichier, lettre) {
  const cv = fichier === undefined ? CV : fichier;
  return aide.envoyerFichier(
    "/api/campagnes/" + campagneId + "/candidatures",
    compte,
    cv,
    "cv",
    undefined,
    lettre,
  );
}

function compterFichiersDeposes() {
  return fs.readdirSync("uploads").length;
}

async function lireCandidatures(campagneId) {
  return aide.interrogerBase(
    "SELECT id, etudiant_id, statut, cv_nom_original, lettre_nom_original FROM candidatures WHERE campagne_id = $1 ORDER BY id",
    [campagneId],
  );
}

describe("Étape 22a : les campagnes vues par un étudiant", () => {
  let ouverte;

  before(async () => {
    aide.reinitialiserBase();
    await aide.cloturerLeStageDAwa();
    ouverte = await creerCampagne({ titre: "Offre visible" });
  });

  it("un étudiant du département, de la bonne filière et du bon niveau voit la campagne ouverte", async () => {
    const reponse = await aide.appeler("GET", "/api/campagnes", "awa");
    aide.verifierSucces(reponse, 200);
    const ligne = reponse.json.data.find(
      (campagne) => campagne.id === ouverte.id,
    );
    assert.equal(ligne.titre, "Offre visible");
    assert.equal(ligne.entreprise, "Teranga Digital");
    assert.equal(ligne.ouverte_aux_candidatures, true);
    assert.equal(ligne.ma_candidature, null);
    assert.deepEqual(ligne.filieres, [FILIERE]);
  });

  it("il ne voit ni l'e-mail de l'entreprise, ni les autres candidatures, ni les comptes, ni le créateur", async () => {
    const detail = (
      await aide.appeler("GET", "/api/campagnes/" + ouverte.id, "awa")
    ).json.data;
    assert.equal(detail.entreprise, "Teranga Digital");
    assert.ok("entreprise_ville" in detail);
    assert.ok("entreprise_pays" in detail);
    for (const interdit of [
      "entreprise_email",
      "candidatures",
      "nombre_candidatures",
      "nombre_retenues",
      "creee_par",
    ]) {
      assert.equal(
        interdit in detail,
        false,
        interdit + " ne doit pas être renvoyé à un étudiant",
      );
    }
    const ligne = (await aide.appeler("GET", "/api/campagnes", "awa")).json
      .data[0];
    assert.equal("creee_par" in ligne, false);
    assert.equal("nombre_candidatures" in ligne, false);
  });

  it("une campagne sans filière ni niveau est vue par tous les étudiants du département", async () => {
    const libre = await creerCampagne({
      titre: "Pour tous",
      filieres: [],
      niveau: null,
    });
    const reponse = await aide.appeler(
      "GET",
      "/api/campagnes/" + libre.id,
      "awa",
    );
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.ouverte_aux_candidatures, true);
  });

  it("un étudiant d'un autre département ne la voit pas : absente de sa liste, 404 sur le détail", async () => {
    const liste = (await aide.appeler("GET", "/api/campagnes", "ibrahima")).json
      .data;
    assert.deepEqual(
      liste.map((campagne) => campagne.id).filter((id) => id === ouverte.id),
      [],
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/" + ouverte.id, "ibrahima"),
      404,
    );
  });

  it("un étudiant d'une autre filière ne la voit pas (404)", async () => {
    await aide.interrogerBase(
      "UPDATE etudiants SET filiere = 'Réseaux et télécoms' WHERE utilisateur_id = 4",
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/" + ouverte.id, "awa"),
      404,
    );
    const liste = (await aide.appeler("GET", "/api/campagnes", "awa")).json
      .data;
    assert.equal(
      liste.some((campagne) => campagne.id === ouverte.id),
      false,
    );
    // Cheikh, de la bonne filière, la voit toujours
    aide.verifierSucces(
      await aide.appeler("GET", "/api/campagnes/" + ouverte.id, "cheikh"),
      200,
    );
    await aide.interrogerBase(
      "UPDATE etudiants SET filiere = $1 WHERE utilisateur_id = 4",
      [FILIERE],
    );
  });

  it("un étudiant d'un autre niveau ne la voit pas (404)", async () => {
    await aide.interrogerBase(
      "UPDATE etudiants SET niveau = 'M2' WHERE utilisateur_id = 4",
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/" + ouverte.id, "awa"),
      404,
    );
    await aide.interrogerBase(
      "UPDATE etudiants SET niveau = 'L3' WHERE utilisateur_id = 4",
    );
  });

  it("fermée, annulée ou date limite passée, sans candidature : la campagne disparaît (404)", async () => {
    const fermee = await creerCampagne({ titre: "Fermée" });
    const annulee = await creerCampagne({ titre: "Annulée" });
    const passee = await creerCampagne({ titre: "Date passée" });
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + fermee.id + "/fermer",
        "adminInformatique",
      ),
      200,
    );
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + annulee.id + "/annuler",
        "adminInformatique",
      ),
      200,
    );
    await aide.interrogerBase(
      "UPDATE campagnes SET date_limite = CURRENT_DATE - 1 WHERE id = $1",
      [passee.id],
    );
    const liste = (
      await aide.appeler("GET", "/api/campagnes", "awa")
    ).json.data.map((campagne) => campagne.id);
    for (const campagne of [fermee, annulee, passee]) {
      assert.equal(liste.includes(campagne.id), false);
      aide.verifierRefus(
        await aide.appeler("GET", "/api/campagnes/" + campagne.id, "awa"),
        404,
      );
    }
  });

  it("il voit aussi les campagnes où il a une candidature, même fermées, avec ma_candidature", async () => {
    const suivie = await creerCampagne({ titre: "Suivie" });
    aide.verifierSucces(await candidater(suivie.id, "awa"), 201);
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + suivie.id + "/fermer",
        "adminInformatique",
      ),
      200,
    );
    const detail = await aide.appeler(
      "GET",
      "/api/campagnes/" + suivie.id,
      "awa",
    );
    aide.verifierSucces(detail, 200);
    assert.equal(detail.json.data.statut, "fermee");
    assert.equal(detail.json.data.ouverte_aux_candidatures, false);
    assert.equal(detail.json.data.ma_candidature.statut, "envoyee");
    assert.ok(detail.json.data.ma_candidature.id > 0);
    const liste = (await aide.appeler("GET", "/api/campagnes", "awa")).json
      .data;
    assert.ok(liste.some((campagne) => campagne.id === suivie.id));
    // Annulée par l'admin : elle est supprimée avec ses candidatures (décidé le 20 décembre) ;
    // l'étudiante garde seulement la notification
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + suivie.id + "/annuler",
        "adminInformatique",
      ),
      200,
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/" + suivie.id, "awa"),
      404,
    );
    const listeApres = (await aide.appeler("GET", "/api/campagnes", "awa"))
      .json.data;
    assert.ok(!listeApres.some((campagne) => campagne.id === suivie.id));
    const mesCandidatures = (
      await aide.appeler("GET", "/api/candidatures", "awa")
    ).json.data;
    assert.ok(
      !mesCandidatures.some((candidature) => candidature.campagne_id === suivie.id),
    );
    const enBase = await aide.interrogerBase(
      "SELECT statut FROM candidatures WHERE campagne_id = $1",
      [suivie.id],
    );
    assert.equal(enBase.length, 0);
  });

  it("ma_candidature montre la candidature vivante, sinon la plus récente (retirée par exemple)", async () => {
    const campagne = await creerCampagne({ titre: "Retrait puis retour" });
    const premiere = await candidater(campagne.id, "awa");
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + premiere.json.data.id + "/retirer",
        "awa",
      ),
      200,
    );
    const retiree = (
      await aide.appeler("GET", "/api/campagnes/" + campagne.id, "awa")
    ).json.data;
    assert.equal(retiree.ma_candidature.statut, "retiree");
    assert.equal(retiree.ouverte_aux_candidatures, true);
    const seconde = await candidater(campagne.id, "awa");
    aide.verifierSucces(seconde, 201);
    const vivante = (
      await aide.appeler("GET", "/api/campagnes/" + campagne.id, "awa")
    ).json.data;
    assert.equal(vivante.ma_candidature.id, seconde.json.data.id);
    assert.equal(vivante.ma_candidature.statut, "envoyee");
  });

  it("identifiant invalide : 400 ; campagne inconnue : 404 ; encadrant et maître de stage : 403 ; sans connexion : 401", async () => {
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/abc", "awa"),
      400,
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/99999", "awa"),
      404,
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/" + ouverte.id, "mamadou"),
      403,
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/" + ouverte.id, "lamine"),
      403,
    );
    aide.verifierRefus(
      await aide.appeler("GET", "/api/campagnes/" + ouverte.id, null),
      401,
    );
  });
});

describe("Étape 22b : candidater", () => {
  let offre;

  before(async () => {
    aide.reinitialiserBase();
    await aide.cloturerLeStageDAwa();
    offre = await creerCampagne({ titre: "Développeur web" });
  });

  it("dépose un CV PDF et une lettre de motivation PDF : 201, candidature « envoyee », aucun chemin n'est renvoyé", async () => {
    const reponse = await candidater(offre.id, "awa", CV, LETTRE);
    aide.verifierSucces(reponse, 201);
    const candidature = reponse.json.data;
    assert.equal(candidature.campagne_id, offre.id);
    assert.equal(candidature.statut, "envoyee");
    assert.equal(candidature.cv_nom_original, "Mon CV.pdf");
    assert.equal(candidature.lettre_nom_original, "Ma lettre.pdf");
    assert.equal("cv_chemin" in candidature, false);
    assert.equal("lettre_chemin" in candidature, false);
    const lignes = await aide.interrogerBase(
      `SELECT etudiant_id, cv_mime_type, cv_taille, cv_chemin, lettre_mime_type, lettre_taille, lettre_chemin
       FROM candidatures WHERE id = $1`,
      [candidature.id],
    );
    assert.equal(lignes[0].etudiant_id, 4);
    assert.equal(lignes[0].cv_mime_type, "application/pdf");
    assert.equal(lignes[0].cv_taille, CV.octets.length);
    assert.ok(fs.existsSync(lignes[0].cv_chemin));
    assert.equal(lignes[0].lettre_mime_type, "application/pdf");
    assert.equal(lignes[0].lettre_taille, LETTRE.octets.length);
    assert.ok(fs.existsSync(lignes[0].lettre_chemin));
  });

  it("les admins du département sont prévenus (cloche), pas ceux des autres départements", async () => {
    const informatique = await aide.interrogerBase(
      "SELECT message, lien FROM notifications WHERE utilisateur_id = 11 AND message LIKE 'Nouvelle candidature%'",
    );
    assert.equal(informatique.length, 1);
    assert.equal(
      informatique[0].message,
      "Nouvelle candidature de Awa Diop pour « Développeur web »",
    );
    assert.equal(informatique[0].lien, "admin.html#campagnes");
    const autres = await aide.interrogerBase(
      "SELECT COUNT(*)::int AS nombre FROM notifications WHERE utilisateur_id <> 11 AND message LIKE 'Nouvelle candidature%'",
    );
    assert.equal(autres[0].nombre, 0);
  });

  it("la lettre est facultative, et un envoi de CV se candidate avec le CV seul", async () => {
    const vivier = await creerCampagne({
      type: "envoi_cv",
      entreprise_id: null,
      titre: "Vivier Sahel",
      filieres: [],
      niveau: null,
    });
    const reponse = await candidater(vivier.id, "awa");
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.lettre_nom_original, null);
  });

  it("vérification 1 : campagne inconnue, invisible ou identifiant invalide → 404 / 400, et le fichier est supprimé", async () => {
    const avant = compterFichiersDeposes();
    aide.verifierRefus(await candidater(99999, "awa"), 404);
    aide.verifierRefus(await candidater("abc", "awa"), 400);
    // Ibrahima est en Gestion : la campagne n'existe pas pour lui
    aide.verifierRefus(await candidater(offre.id, "ibrahima"), 404);
    assert.equal(compterFichiersDeposes(), avant);
  });

  it("vérification 1 : une autre filière ou un autre niveau → 404", async () => {
    const reseaux = await creerCampagne({
      titre: "Pour une autre filière",
      filieres: ["Ingénierie informatique"],
      niveau: "L3",
    });
    await aide.interrogerBase(
      "UPDATE etudiants SET filiere = 'Réseaux et télécoms' WHERE utilisateur_id = 4",
    );
    aide.verifierRefus(await candidater(reseaux.id, "awa"), 404);
    await aide.interrogerBase(
      "UPDATE etudiants SET filiere = $1, niveau = 'M2' WHERE utilisateur_id = 4",
      [FILIERE],
    );
    aide.verifierRefus(await candidater(reseaux.id, "awa"), 404);
    await aide.interrogerBase(
      "UPDATE etudiants SET niveau = 'L3' WHERE utilisateur_id = 4",
    );
    assert.deepEqual(await lireCandidatures(reseaux.id), []);
  });

  it("vérification 2 : date limite passée → 409 (pour qui a déjà une candidature, donc voit encore la campagne)", async () => {
    const campagne = await creerCampagne({ titre: "Trop tard" });
    const premiere = await candidater(campagne.id, "awa");
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + premiere.json.data.id + "/retirer",
        "awa",
      ),
      200,
    );
    await aide.interrogerBase(
      "UPDATE campagnes SET date_limite = CURRENT_DATE - 1 WHERE id = $1",
      [campagne.id],
    );
    const avant = compterFichiersDeposes();
    const reponse = await candidater(campagne.id, "awa");
    aide.verifierRefus(reponse, 409);
    assert.equal(
      reponse.json.error.message,
      "Cette campagne n'accepte plus de candidatures.",
    );
    assert.equal(compterFichiersDeposes(), avant);
  });

  it("vérification 2 : campagne fermée → 409 ; sans candidature préalable, elle n'est plus visible (404)", async () => {
    const campagne = await creerCampagne({ titre: "Fermée en cours de route" });
    const premiere = await candidater(campagne.id, "awa");
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + premiere.json.data.id + "/retirer",
        "awa",
      ),
      200,
    );
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + campagne.id + "/fermer",
        "adminInformatique",
      ),
      200,
    );
    aide.verifierRefus(await candidater(campagne.id, "awa"), 409);
    aide.verifierRefus(await candidater(campagne.id, "cheikh"), 404);
  });

  it("vérification 3 : sans fichier → 400", async () => {
    const campagne = await creerCampagne({ titre: "Sans fichier" });
    aide.verifierRefus(await candidater(campagne.id, "awa", null), 400);
  });

  it("vérification 3 : un CV en image (PNG, JPEG, WEBP) → 400, et le fichier est supprimé", async () => {
    const campagne = await creerCampagne({ titre: "Image refusée" });
    const png = {
      octets: Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
      ]),
      nom: "cv.png",
      typeMime: "image/png",
    };
    const jpeg = {
      octets: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]),
      nom: "cv.jpg",
      typeMime: "image/jpeg",
    };
    const avant = compterFichiersDeposes();
    for (const image of [png, jpeg]) {
      const reponse = await candidater(campagne.id, "awa", image);
      aide.verifierRefus(reponse, 400);
      assert.equal(
        reponse.json.error.message,
        "Le CV doit être un fichier PDF.",
      );
    }
    assert.equal(compterFichiersDeposes(), avant);
    assert.deepEqual(await lireCandidatures(campagne.id), []);
  });

  it("vérification 3 : un faux PDF (contenu d'un autre type) ou une extension refusée → 400", async () => {
    const campagne = await creerCampagne({ titre: "Faux PDF" });
    const fauxPdf = {
      octets: Buffer.from("ceci est du texte, pas un PDF"),
      nom: "cv.pdf",
      typeMime: "application/pdf",
    };
    const document = {
      octets: Buffer.from("PK"),
      nom: "cv.docx",
      typeMime:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
    aide.verifierRefus(await candidater(campagne.id, "awa", fauxPdf), 400);
    aide.verifierRefus(await candidater(campagne.id, "awa", document), 400);
  });

  it("un fichier de plus de 10 Mo → 413", async () => {
    const campagne = await creerCampagne({ titre: "Trop gros" });
    const gros = {
      octets: Buffer.concat([
        Buffer.from("%PDF-1.4\n"),
        Buffer.alloc(11 * 1024 * 1024),
      ]),
      nom: "gros.pdf",
      typeMime: "application/pdf",
    };
    // Le code d'erreur 413 n'est pas dans la liste de aide.js : on vérifie la réponse à la main
    const reponse = await candidater(campagne.id, "awa", gros);
    assert.equal(reponse.statut, 413);
    assert.equal(reponse.json.success, false);
    assert.equal(reponse.json.error.code, "FICHIER_TROP_GROS");
  });

  it("vérification 4 : la lettre doit être un PDF, et pas de lettre pour un envoi de CV → 400, et les deux fichiers sont supprimés", async () => {
    const campagne = await creerCampagne({ titre: "Lettre en image" });
    const vivier = await creerCampagne({
      type: "envoi_cv",
      entreprise_id: null,
      titre: "Vivier sans lettre",
      filieres: [],
      niveau: null,
    });
    const lettreEnImage = {
      octets: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
      nom: "lettre.png",
      typeMime: "image/png",
    };
    const avant = compterFichiersDeposes();
    const enImage = await candidater(campagne.id, "awa", CV, lettreEnImage);
    aide.verifierRefus(enImage, 400);
    assert.match(enImage.json.error.message, /lettre de motivation doit être un fichier PDF/);
    const pourUnVivier = await candidater(vivier.id, "awa", CV, LETTRE);
    aide.verifierRefus(pourUnVivier, 400);
    assert.match(pourUnVivier.json.error.message, /Pas de lettre de motivation pour un envoi de CV/);
    assert.equal(compterFichiersDeposes(), avant);
  });

  it("un fichier dans un champ inconnu → 400, et rien ne reste sur le disque", async () => {
    const campagne = await creerCampagne({ titre: "Champ inconnu" });
    const avant = compterFichiersDeposes();
    const reponse = await aide.envoyerFichier(
      "/api/campagnes/" + campagne.id + "/candidatures",
      "awa",
      CV,
      "photo",
    );
    aide.verifierRefus(reponse, 400);
    assert.equal(compterFichiersDeposes(), avant);
  });

  it("vérification 5 : un étudiant qui a déjà un stage cette année → 409", async () => {
    const campagne = await creerCampagne({ titre: "Déjà un stage" });
    const avant = compterFichiersDeposes();
    const reponse = await candidater(campagne.id, "cheikh");
    aide.verifierRefus(reponse, 409);
    // Son stage est en cours : c'est la règle « un stage à la fois » qui répond d'abord
    assert.equal(
      reponse.json.error.message,
      "Vous avez déjà un stage en cours : vous pourrez candidater une fois qu'il sera clôturé.",
    );
    assert.equal(compterFichiersDeposes(), avant);
    assert.deepEqual(await lireCandidatures(campagne.id), []);
  });

  it("vérification 5 : un stage annulé ne bloque pas", async () => {
    const campagne = await creerCampagne({ titre: "Stage annulé" });
    aide.verifierRefus(await candidater(campagne.id, "fatou"), 409);
    await aide.interrogerBase(
      "UPDATE stages SET statut = 'annule' WHERE etudiant_id = 6",
    );
    aide.verifierSucces(await candidater(campagne.id, "fatou"), 201);
  });

  it("vérification 5 : un stage clôturé ou annulé de la même année bloque encore (un stage par année)", async () => {
    const campagne = await creerCampagne({ titre: "Même année" });
    await aide.interrogerBase(
      "UPDATE stages SET statut = 'cloture' WHERE etudiant_id = 3",
    );
    const reponse = await candidater(campagne.id, "cheikh");
    aide.verifierRefus(reponse, 409);
    assert.equal(
      reponse.json.error.message,
      "Vous avez déjà un stage cette année.",
    );
    // On remet son stage en cours : le test suivant en a besoin
    await aide.interrogerBase(
      "UPDATE stages SET statut = 'en_cours' WHERE etudiant_id = 3",
    );
  });

  // Décidé le 20 décembre : un stage à la fois
  it("vérification 5 : un stage en cours d'une AUTRE année bloque aussi (un stage à la fois)", async () => {
    // Cheikh : stage 9 en cours, de l'année en cours ; la campagne est de l'année PRÉCÉDENTE, où il n'a rien
    const campagne = await creerCampagne({
      titre: "Un stage à la fois",
      annee_universitaire: listerAnneesUniversitairesPossibles(new Date())[0],
    });
    const reponse = await candidater(campagne.id, "cheikh");
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /stage en cours/);
  });

  it("vérification 5 : le stage compte pour l'année de la campagne (un stage clôturé d'une autre année ne bloque pas)", async () => {
    // Awa : son stage 2025-2026 est clôturé au début de ces tests (cloturerLeStageDAwa)
    const campagne = await creerCampagne({ titre: "Autre année" });
    const lignes = await aide.interrogerBase(
      "SELECT annee_universitaire FROM stages WHERE etudiant_id = 4",
    );
    assert.ok(lignes.length > 0);
    assert.notEqual(
      lignes[0].annee_universitaire,
      campagne.annee_universitaire,
    );
    aide.verifierSucces(await candidater(campagne.id, "awa"), 201);
  });

  it("vérification 6 : une deuxième candidature vivante à la même campagne → 409", async () => {
    const campagne = await creerCampagne({ titre: "Deux fois" });
    aide.verifierSucces(await candidater(campagne.id, "awa"), 201);
    const avant = compterFichiersDeposes();
    aide.verifierRefus(await candidater(campagne.id, "awa"), 409);
    assert.equal(compterFichiersDeposes(), avant);
    assert.equal((await lireCandidatures(campagne.id)).length, 1);
  });

  it("double clic : deux envois en même temps, une seule candidature (201 puis 409)", async () => {
    const campagne = await creerCampagne({ titre: "Double clic" });
    const reponses = await Promise.all([
      candidater(campagne.id, "awa"),
      candidater(campagne.id, "awa"),
    ]);
    assert.deepEqual(
      reponses.map((reponse) => reponse.statut).sort(),
      [201, 409],
    );
    assert.equal((await lireCandidatures(campagne.id)).length, 1);
  });

  it("retirer puis recandidater : une nouvelle candidature, l'ancienne reste « retiree »", async () => {
    const campagne = await creerCampagne({ titre: "Retirer et revenir" });
    const premiere = await candidater(campagne.id, "awa");
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + premiere.json.data.id + "/retirer",
        "awa",
      ),
      200,
    );
    const seconde = await candidater(campagne.id, "awa");
    aide.verifierSucces(seconde, 201);
    assert.notEqual(seconde.json.data.id, premiere.json.data.id);
    const lignes = await lireCandidatures(campagne.id);
    assert.deepEqual(
      lignes.map((ligne) => ligne.statut),
      ["retiree", "envoyee"],
    );
  });

  it("les vérifications se font dans l'ordre : 1 avant 2, 2 avant 3, 3 avant 5", async () => {
    const image = {
      octets: Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
      ]),
      nom: "cv.png",
      typeMime: "image/png",
    };
    // 1 avant 3 : une campagne invisible répond 404 même avec une image
    aide.verifierRefus(await candidater(offre.id, "ibrahima", image), 404);
    // 3 avant 5 : Cheikh a un stage, mais l'image est refusée d'abord (400, pas 409)
    const campagne = await creerCampagne({ titre: "Ordre" });
    aide.verifierRefus(await candidater(campagne.id, "cheikh", image), 400);
    aide.verifierRefus(await candidater(campagne.id, "cheikh"), 409);
    // 2 avant 3 : campagne fermée (Awa y a une candidature) et image → 409, pas 400
    const suivie = await creerCampagne({ titre: "Ordre 2" });
    aide.verifierSucces(await candidater(suivie.id, "awa"), 201);
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/campagnes/" + suivie.id + "/fermer",
        "adminInformatique",
      ),
      200,
    );
    aide.verifierRefus(await candidater(suivie.id, "awa", image), 409);
  });

  it("seuls les étudiants candidatent : 403 pour les admins, l'encadrant, le maître de stage ; 401 sans connexion", async () => {
    for (const compte of [
      "adminInformatique",
      "adminTous",
      "mamadou",
      "lamine",
    ]) {
      aide.verifierRefus(await candidater(offre.id, compte), 403);
    }
    aide.verifierRefus(await candidater(offre.id, null), 401);
  });
});

describe("Étape 22c : mes candidatures, retirer, le CV", () => {
  let campagne;
  let candidatureAwa;

  before(async () => {
    aide.reinitialiserBase();
    await aide.cloturerLeStageDAwa();
    campagne = await creerCampagne({ titre: "Suivi" });
    const reponse = await candidater(campagne.id, "awa", CV, LETTRE);
    candidatureAwa = reponse.json.data;
  });

  it("GET /candidatures : mes candidatures avec le titre, le type et l'entreprise de la campagne, sans le chemin du CV", async () => {
    const reponse = await aide.appeler("GET", "/api/candidatures", "awa");
    aide.verifierSucces(reponse, 200);
    // Le seed peut déjà contenir des candidatures de démonstration : on retrouve la sienne par son id
    const ligne = reponse.json.data.find(
      (element) => element.id === candidatureAwa.id,
    );
    assert.equal(ligne.id, candidatureAwa.id);
    assert.equal(ligne.campagne_titre, "Suivi");
    assert.equal(ligne.campagne_type, "offre");
    assert.equal(ligne.entreprise, "Teranga Digital");
    assert.equal(ligne.campagne_statut, "ouverte");
    assert.equal(ligne.statut, "envoyee");
    assert.equal(ligne.cv_nom_original, "Mon CV.pdf");
    assert.equal("cv_chemin" in ligne, false);
  });

  it("GET /candidatures : je ne vois jamais celles des autres", async () => {
    const lignes = (await aide.appeler("GET", "/api/candidatures", "cheikh"))
      .json.data;
    assert.equal(
      lignes.some((ligne) => ligne.id === candidatureAwa.id),
      false,
    );
    const siennes = await aide.interrogerBase(
      "SELECT COUNT(*)::int AS nombre FROM candidatures WHERE etudiant_id = 3",
    );
    assert.equal(lignes.length, siennes[0].nombre);
  });

  it("GET /candidatures : réservé aux étudiants (403 admins, encadrant, maître de stage ; 401 sans connexion)", async () => {
    for (const compte of [
      "adminInformatique",
      "adminTous",
      "mamadou",
      "lamine",
    ]) {
      aide.verifierRefus(
        await aide.appeler("GET", "/api/candidatures", compte),
        403,
      );
    }
    aide.verifierRefus(
      await aide.appeler("GET", "/api/candidatures", null),
      401,
    );
  });

  it("le CV : lisible par l'étudiant qui l'a déposé, avec le nom d'origine", async () => {
    const reponse = await aide.appelerFichier(
      "/api/candidatures/" + candidatureAwa.id + "/cv",
      "awa",
    );
    assert.equal(reponse.statut, 200);
    assert.ok(reponse.typeContenu.includes("application/pdf"));
    assert.ok(
      reponse.disposition.includes("Mon%20CV.pdf") ||
        reponse.disposition.includes("Mon CV.pdf"),
    );
    assert.deepEqual(reponse.octets, CV.octets);
  });

  it("la lettre : lisible par l'étudiant et l'admin du département, avec le nom d'origine ; 404 pour un autre étudiant", async () => {
    const chemin = "/api/candidatures/" + candidatureAwa.id + "/lettre";
    const reponse = await aide.appelerFichier(chemin, "awa");
    assert.equal(reponse.statut, 200);
    assert.ok(reponse.typeContenu.includes("application/pdf"));
    assert.ok(
      reponse.disposition.includes("Ma%20lettre.pdf") ||
        reponse.disposition.includes("Ma lettre.pdf"),
    );
    assert.deepEqual(reponse.octets, LETTRE.octets);
    assert.equal((await aide.appelerFichier(chemin, "adminInformatique")).statut, 200);
    assert.equal((await aide.appelerFichier(chemin, "cheikh")).statut, 404);
    assert.equal((await aide.appelerFichier(chemin, "mamadou")).statut, 403);
  });

  it("la lettre : une candidature sans lettre → 404 « Aucune lettre de motivation »", async () => {
    const lignes = await aide.interrogerBase(
      `INSERT INTO candidatures (campagne_id, etudiant_id, cv_nom_original, cv_chemin, cv_mime_type, cv_taille)
       VALUES ($1, 3, 'cv.pdf', 'uploads/demo/sans-lettre.pdf', 'application/pdf', 100) RETURNING id`,
      [campagne.id],
    );
    const reponse = await aide.appeler(
      "GET",
      "/api/candidatures/" + lignes[0].id + "/lettre",
      "cheikh",
    );
    aide.verifierRefus(reponse, 404);
    assert.match(reponse.json.error.message, /Aucune lettre de motivation/);
    await aide.interrogerBase("DELETE FROM candidatures WHERE id = $1", [lignes[0].id]);
  });

  it("le CV : lisible par l'admin du département et par l'administration générale", async () => {
    assert.equal(
      (
        await aide.appelerFichier(
          "/api/candidatures/" + candidatureAwa.id + "/cv",
          "adminInformatique",
        )
      ).statut,
      200,
    );
    assert.equal(
      (
        await aide.appelerFichier(
          "/api/candidatures/" + candidatureAwa.id + "/cv",
          "adminTous",
        )
      ).statut,
      200,
    );
  });

  it("le CV : introuvable (404) pour un autre étudiant et pour l'admin d'un autre département ; 403 encadrant et maître de stage ; 401 sans connexion", async () => {
    const chemin = "/api/candidatures/" + candidatureAwa.id + "/cv";
    assert.equal((await aide.appelerFichier(chemin, "cheikh")).statut, 404);
    assert.equal((await aide.appelerFichier(chemin, "ibrahima")).statut, 404);
    assert.equal(
      (await aide.appelerFichier(chemin, "adminGestion")).statut,
      404,
    );
    assert.equal((await aide.appelerFichier(chemin, "mamadou")).statut, 403);
    assert.equal((await aide.appelerFichier(chemin, "lamine")).statut, 403);
    assert.equal((await aide.appelerFichier(chemin, null)).statut, 401);
  });

  it("le CV : identifiant invalide (400), candidature inconnue (404), fichier absent du disque (404)", async () => {
    assert.equal(
      (await aide.appelerFichier("/api/candidatures/abc/cv", "awa")).statut,
      400,
    );
    assert.equal(
      (await aide.appelerFichier("/api/candidatures/99999/cv", "awa")).statut,
      404,
    );
    // Un CV dont le fichier n'existe pas (comme les documents du seed)
    const lignes = await aide.interrogerBase(
      `INSERT INTO candidatures (campagne_id, etudiant_id, cv_nom_original, cv_chemin, cv_mime_type, cv_taille)
       VALUES ($1, 3, 'cv.pdf', 'uploads/demo/absent.pdf', 'application/pdf', 100) RETURNING id`,
      [campagne.id],
    );
    const reponse = await aide.appelerFichier(
      "/api/candidatures/" + lignes[0].id + "/cv",
      "cheikh",
    );
    assert.equal(reponse.statut, 404);
  });

  it("le CV : un chemin hors de uploads/ n'est jamais servi (404)", async () => {
    const lignes = await aide.interrogerBase(
      `INSERT INTO candidatures (campagne_id, etudiant_id, cv_nom_original, cv_chemin, cv_mime_type, cv_taille)
       VALUES ($1, 6, 'cv.pdf', 'package.json', 'application/pdf', 100) RETURNING id`,
      [campagne.id],
    );
    assert.equal(
      (
        await aide.appelerFichier(
          "/api/candidatures/" + lignes[0].id + "/cv",
          "fatou",
        )
      ).statut,
      404,
    );
  });

  it("retirer : un autre étudiant ne peut pas (404), les non-étudiants non plus (403)", async () => {
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + candidatureAwa.id + "/retirer",
        "cheikh",
      ),
      404,
    );
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + candidatureAwa.id + "/retirer",
        "adminInformatique",
      ),
      403,
    );
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + candidatureAwa.id + "/retirer",
        null,
      ),
      401,
    );
    assert.equal((await lireCandidatures(campagne.id))[0].statut, "envoyee");
  });

  it("retirer : identifiant invalide (400), candidature inconnue (404)", async () => {
    aide.verifierRefus(
      await aide.appeler("PUT", "/api/candidatures/abc/retirer", "awa"),
      400,
    );
    aide.verifierRefus(
      await aide.appeler("PUT", "/api/candidatures/99999/retirer", "awa"),
      404,
    );
  });

  it("retirer : envoyee → retiree ; une deuxième fois → 409 ; le CV reste lisible pour l'admin", async () => {
    const reponse = await aide.appeler(
      "PUT",
      "/api/candidatures/" + candidatureAwa.id + "/retirer",
      "awa",
    );
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data, {
      id: candidatureAwa.id,
      statut: "retiree",
    });
    aide.verifierRefus(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + candidatureAwa.id + "/retirer",
        "awa",
      ),
      409,
    );
    assert.equal(
      (
        await aide.appelerFichier(
          "/api/candidatures/" + candidatureAwa.id + "/cv",
          "adminInformatique",
        )
      ).statut,
      200,
    );
  });

  it("retirer : une candidature transmise se retire aussi", async () => {
    const nouvelle = await candidater(campagne.id, "awa");
    await aide.interrogerBase(
      "UPDATE candidatures SET statut = 'transmise' WHERE id = $1",
      [nouvelle.json.data.id],
    );
    aide.verifierSucces(
      await aide.appeler(
        "PUT",
        "/api/candidatures/" + nouvelle.json.data.id + "/retirer",
        "awa",
      ),
      200,
    );
  });

  it("retirer : une candidature déjà décidée (retenue, non retenue) → 409", async () => {
    for (const statut of ["retenue", "non_retenue"]) {
      // Une campagne par statut : une seule candidature « vivante » par étudiant et par campagne
      const autre = await creerCampagne({ titre: "Décidée " + statut });
      const lignes = await aide.interrogerBase(
        `INSERT INTO candidatures (campagne_id, etudiant_id, cv_nom_original, cv_chemin, cv_mime_type, cv_taille, statut)
         VALUES ($1, 4, 'cv.pdf', 'uploads/demo/x.pdf', 'application/pdf', 100, $2) RETURNING id`,
        [autre.id, statut],
      );
      aide.verifierRefus(
        await aide.appeler(
          "PUT",
          "/api/candidatures/" + lignes[0].id + "/retirer",
          "awa",
        ),
        409,
      );
      const apres = await aide.interrogerBase(
        "SELECT statut FROM candidatures WHERE id = $1",
        [lignes[0].id],
      );
      assert.equal(apres[0].statut, statut);
    }
  });

  it("retirer : deux clics en même temps, un seul passe (200 puis 409)", async () => {
    const autre = await creerCampagne({ titre: "Double retrait" });
    const candidature = (await candidater(autre.id, "awa")).json.data;
    const reponses = await Promise.all([
      aide.appeler(
        "PUT",
        "/api/candidatures/" + candidature.id + "/retirer",
        "awa",
      ),
      aide.appeler(
        "PUT",
        "/api/candidatures/" + candidature.id + "/retirer",
        "awa",
      ),
    ]);
    assert.deepEqual(
      reponses.map((reponse) => reponse.statut).sort(),
      [200, 409],
    );
  });
});
