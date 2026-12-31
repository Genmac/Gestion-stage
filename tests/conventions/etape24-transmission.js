// tests/conventions/etape24-transmission.js
// C2, revu le 20 décembre : la transmission des CV se fait HORS plateforme. L'admin télécharge les CV, les envoie
// lui-même, puis les marque « transmis » (PUT /api/campagnes/:id/transmettre) : aucun e-mail ne part d'ici.
// (L'envoi par la plateforme, ajouté le 27 décembre, est testé dans etape31-envoi-cv.js.)
// Awa (4) et Fatou (6) candidatent : le stage d'Awa est clôturé et celui de Fatou annulé au début de chaque test.

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');
const { emailsDesTests } = require('../../src/services/emails');
const { listerAnneesUniversitairesPossibles } = require('../../src/services/dates');

const ANNEE_EN_COURS = listerAnneesUniversitairesPossibles(new Date())[1];
const CV = {
  octets: Buffer.from('%PDF-1.4\n% CV de test\n'),
  nom: 'CV test.pdf',
  typeMime: 'application/pdf',
};

// Une campagne d'envoi de CV (sans entreprise), ou une offre de Teranga Digital (1)
async function creerCampagne(titre, type) {
  const corps = {
    type: 'envoi_cv',
    entreprise_id: null,
    titre: titre,
    filieres: [],
    niveau: null,
    date_limite: aide.dateDansDesAnnees(2, '12-31'),
    annee_universitaire: ANNEE_EN_COURS,
  };
  if (type === 'offre') {
    corps.type = 'offre';
    corps.entreprise_id = 1;
  }
  const reponse = await aide.appeler('POST', '/api/campagnes', 'adminInformatique', corps);
  aide.verifierSucces(reponse, 201);
  return reponse.json.data;
}

// Dépose un CV par la route des étudiants ; renvoie la candidature
async function candidater(campagneId, compte) {
  const reponse = await aide.envoyerFichier(
    '/api/campagnes/' + campagneId + '/candidatures', compte, CV, 'cv', {},
  );
  aide.verifierSucces(reponse, 201);
  return reponse.json.data;
}

function transmettre(campagneId, ids, compte) {
  return aide.appeler(
    'PUT',
    '/api/campagnes/' + campagneId + '/transmettre',
    compte === undefined ? 'adminInformatique' : compte,
    { candidature_ids: ids },
  );
}

async function lireStatuts(ids) {
  return aide.interrogerBase(
    'SELECT id, statut, transmise_le FROM candidatures WHERE id = ANY($1::int[]) ORDER BY id',
    [ids],
  );
}

async function lireNotifications(etudiantId) {
  return aide.interrogerBase(
    "SELECT message, lien FROM notifications WHERE utilisateur_id = $1 AND message LIKE '%transmis%'",
    [etudiantId],
  );
}

describe('C2 : marquer les CV comme transmis (envoyés hors plateforme)', () => {
  beforeEach(async () => {
    aide.reinitialiserBase();
    await aide.cloturerLeStageDAwa();
    await aide.interrogerBase("UPDATE stages SET statut = 'annule' WHERE etudiant_id = 6");
    emailsDesTests.length = 0;
  });

  it('marque plusieurs candidatures « transmise », avec la date ; aucun e-mail ne part', async () => {
    const campagne = await creerCampagne('Vivier développeurs');
    const awa = await candidater(campagne.id, 'awa');
    const fatou = await candidater(campagne.id, 'fatou');
    emailsDesTests.length = 0;

    const reponse = await transmettre(campagne.id, [awa.id, fatou.id]);
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.nombre_transmis, 2);
    assert.equal(emailsDesTests.length, 0);
    for (const ligne of await lireStatuts([awa.id, fatou.id])) {
      assert.equal(ligne.statut, 'transmise');
      assert.notEqual(ligne.transmise_le, null);
    }
  });

  it('les étudiants sont prévenus : « transmis aux entreprises » pour un envoi de CV, le nom de l\'entreprise pour une offre', async () => {
    const vivier = await creerCampagne('Vivier réseau');
    const offre = await creerCampagne('Développeur web', 'offre');
    const candidatureVivier = await candidater(vivier.id, 'awa');
    const candidatureOffre = await candidater(offre.id, 'fatou');
    aide.verifierSucces(await transmettre(vivier.id, [candidatureVivier.id]), 200);
    aide.verifierSucces(await transmettre(offre.id, [candidatureOffre.id]), 200);

    const pourAwa = await lireNotifications(4);
    assert.equal(pourAwa.length, 1);
    assert.match(pourAwa[0].message, /Vivier réseau/);
    assert.match(pourAwa[0].message, /aux entreprises/);
    assert.equal(pourAwa[0].lien, 'etudiant.html#obtenir-stage');
    const pourFatou = await lireNotifications(6);
    assert.equal(pourFatou.length, 1);
    assert.match(pourFatou[0].message, /Teranga Digital/);
  });

  it('candidature d\'une autre campagne : 400, rien n\'est marqué', async () => {
    const premiere = await creerCampagne('Première campagne');
    const seconde = await creerCampagne('Deuxième campagne');
    const candidature = await candidater(premiere.id, 'awa');
    aide.verifierRefus(await transmettre(seconde.id, [candidature.id]), 400);
    const lignes = await lireStatuts([candidature.id]);
    assert.equal(lignes[0].statut, 'envoyee');
    assert.equal(lignes[0].transmise_le, null);
  });

  it('une candidature déjà transmise (ou retirée) dans la liste : 409, et les autres ne sont pas marquées non plus', async () => {
    const campagne = await creerCampagne('Deux fois');
    const awa = await candidater(campagne.id, 'awa');
    const fatou = await candidater(campagne.id, 'fatou');
    aide.verifierSucces(await transmettre(campagne.id, [awa.id]), 200);

    aide.verifierRefus(await transmettre(campagne.id, [awa.id, fatou.id]), 409);
    const lignes = await lireStatuts([awa.id, fatou.id]);
    assert.equal(lignes[0].statut, 'transmise');
    assert.equal(lignes[1].statut, 'envoyee');
  });

  it('double clic : deux demandes en même temps, une seule passe (200 puis 409)', async () => {
    const campagne = await creerCampagne('Double clic');
    const candidature = await candidater(campagne.id, 'awa');
    const reponses = await Promise.all([
      transmettre(campagne.id, [candidature.id]),
      transmettre(campagne.id, [candidature.id]),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [200, 409]);
    assert.equal((await lireNotifications(4)).length, 1);
  });

  it('une fois un CV transmis, la campagne ne peut plus être annulée (409)', async () => {
    const campagne = await creerCampagne('Plus annulable');
    const candidature = await candidater(campagne.id, 'awa');
    aide.verifierSucces(await transmettre(campagne.id, [candidature.id]), 200);
    aide.verifierRefus(
      await aide.appeler('PUT', '/api/campagnes/' + campagne.id + '/annuler', 'adminInformatique', {}),
      409,
    );
  });

  it('identifiant de campagne ou liste invalide : 400 ; plus de limite de 20 CV', async () => {
    aide.verifierRefus(await transmettre('abc', [1]), 400);
    const campagne = await creerCampagne('Validation');
    const listesInvalides = [
      {},
      { candidature_ids: [] },
      { candidature_ids: '1' },
      { candidature_ids: [0] },
      { candidature_ids: [-1] },
      { candidature_ids: [1.5] },
      { candidature_ids: [1, 1] },
    ];
    for (const corps of listesInvalides) {
      aide.verifierRefus(
        await aide.appeler('PUT', '/api/campagnes/' + campagne.id + '/transmettre', 'adminInformatique', corps),
        400,
      );
    }
    // 21 identifiants : refusés parce qu'ils ne sont pas dans la campagne (400), pas à cause de leur nombre
    const vingtEtUn = Array.from({ length: 21 }, (_, index) => index + 1000);
    const reponse = await transmettre(campagne.id, vingtEtUn);
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.message, /pas dans cette campagne/);
  });

  it('admin d\'un autre département : 404 ; étudiant : 403 ; administration générale : 403 ; non connecté : 401', async () => {
    const campagne = await creerCampagne('Contrôle des accès');
    const candidature = await candidater(campagne.id, 'awa');
    const cas = [
      ['adminGestion', 404],
      ['awa', 403],
      ['adminTous', 403],
      [null, 401],
    ];
    for (const [compte, statut] of cas) {
      aide.verifierRefus(await transmettre(campagne.id, [candidature.id], compte), statut);
    }
    assert.equal((await lireStatuts([candidature.id]))[0].statut, 'envoyee');
  });
});
