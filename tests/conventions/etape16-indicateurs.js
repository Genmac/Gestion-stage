
// tests/conventions/etape16-indicateurs.js
// Étape 16 : le tableau de bord de l'admin, GET /api/indicateurs (conception, section 6).
// Le seed : en 2026-2027, l'Informatique a 7 stages déclarés, 1 en cours (Cheikh, stage 9), 1 annulé ;
// la Gestion a 1 stage déclaré (Ibrahima). En 2025-2026 : 2 stages en cours (Awa, Astou) et 1 clôturé (Moussa).
// Un jalon est en retard s'il a dépassé sa date limite sans fichier déposé (« à faire » ou « à revoir ») :
// le seul du seed est le rapport intermédiaire de Cheikh.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

describe('Étape 16a : qui peut lire les indicateurs', () => {
  before(() => aide.reinitialiserBase());

  it('sans jeton : 401 ; un encadrant ou un étudiant : 403', async () => {
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs', null), 401);
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs', 'mamadou'), 403);
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs', 'cheikh'), 403);
  });

  it('une année mal écrite : 400', async () => {
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs?annee=2026', 'adminInformatique'), 400);
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs?annee=2026-2028', 'adminInformatique'), 400);
  });
});

describe('Étape 16b : l\'admin Informatique, année en cours (2026-2027)', () => {
  let indicateurs;
  before(async () => {
    const reponse = await aide.appeler('GET', '/api/indicateurs', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    indicateurs = reponse.json.data;
  });

  it('sans « annee », c\'est l\'année en cours ; les années du filtre viennent des stages', () => {
    assert.equal(indicateurs.annee, indicateurs.annee_en_cours);
    assert.equal(indicateurs.annee, '2026-2027');
    assert.deepEqual(indicateurs.annees, ['2026-2027', '2025-2026']);
  });

  it('les stages par statut, du seul département Informatique', () => {
    assert.deepEqual(indicateurs.stages_par_statut, { declare: 7, en_cours: 1, cloture: 0, annule: 1 });
  });

  it('un stage en retard, et la liste de ses jalons en retard', () => {
    assert.equal(indicateurs.stages_en_retard, 1);
    assert.equal(indicateurs.jalons_en_retard.length, 1);
    assert.equal(indicateurs.jalons_en_retard[0].stage_id, 9);
    assert.equal(indicateurs.jalons_en_retard[0].etudiant_prenom, 'Cheikh');
  });

  it('le taux de placement : 1 étudiant placé (Cheikh) sur 12 étudiants actifs', () => {
    assert.deepEqual(indicateurs.placement, { etudiants: 12, places: 1, taux: 8 });
  });

  it('les conventions par statut, et les secteurs et entreprises sans le stage annulé', () => {
    assert.equal(indicateurs.conventions_par_statut.soumise, 1);
    assert.equal(indicateurs.conventions_par_statut.validee_encadrant, 0);
    let total = 0;
    for (const ligne of indicateurs.entreprises) {
      total = total + ligne.nombre;
    }
    assert.equal(total, 8);
  });

  // C5 : répartition des stages selon leur origine.
  it('les stages non annulés par origine', () => {
    assert.deepEqual(indicateurs.par_origine, {
      individuelle: 8,
      offre: 0,
      envoi_cv: 0,
    });
  });

  // C5 : indicateurs des campagnes et de leurs candidatures.
  it('les campagnes et leurs candidatures', () => {
    assert.deepEqual(indicateurs.campagnes, {
      nombre: 3,
      candidatures: 2,
      retenues: 0,
    });
  });
});

describe('Étape 16c : la portée et le filtre par année', () => {
  it('l\'admin Gestion ne voit que son département', async () => {
    const reponse = await aide.appeler('GET', '/api/indicateurs', 'adminGestion');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data.stages_par_statut, { declare: 1, en_cours: 0, cloture: 0, annule: 0 });
    assert.equal(reponse.json.data.conventions_par_statut.validee_encadrant, 1);
    assert.equal(reponse.json.data.stages_en_retard, 0);
  });

  it('l\'admin « ALL » voit toute l\'école ; en 2025-2026, la durée moyenne est calculée', async () => {
    const enCours = await aide.appeler('GET', '/api/indicateurs', 'adminTous');
    assert.equal(enCours.json.data.stages_par_statut.declare, 8);
    const passee = await aide.appeler('GET', '/api/indicateurs?annee=2025-2026', 'adminTous');
    aide.verifierSucces(passee, 200);
    assert.deepEqual(passee.json.data.stages_par_statut, { declare: 0, en_cours: 2, cloture: 1, annule: 0 });
    assert.equal(typeof passee.json.data.duree_moyenne_semaines, 'number');

    // C5 : les origines et campagnes respectent également le filtre par année.
    assert.deepEqual(passee.json.data.par_origine, {
      individuelle: 3,
      offre: 0,
      envoi_cv: 0,
    });
    assert.deepEqual(passee.json.data.campagnes, {
      nombre: 0,
      candidatures: 0,
      retenues: 0,
    });
  });

  it('l\'admin « ALL » filtre par département ; un admin de département garde toujours le sien', async () => {
    const gestion = await aide.appeler('GET', '/api/indicateurs?departement_id=3', 'adminTous');
    aide.verifierSucces(gestion, 200);
    assert.deepEqual(gestion.json.data.stages_par_statut, { declare: 1, en_cours: 0, cloture: 0, annule: 0 });
    const informatique = await aide.appeler('GET', '/api/indicateurs?departement_id=2', 'adminTous');
    assert.equal(informatique.json.data.stages_par_statut.declare, 7);
    const ignore = await aide.appeler('GET', '/api/indicateurs?departement_id=3', 'adminInformatique');
    assert.equal(ignore.json.data.stages_par_statut.declare, 7);
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs?departement_id=abc', 'adminTous'), 400);
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs?departement_id=999', 'adminTous'), 400);
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs?departement_id=1', 'adminTous'), 400);
  });

  // C5 : les nouveaux indicateurs respectent le périmètre du département.
  it('les origines et campagnes respectent le département sélectionné', async () => {
    const gestion = await aide.appeler('GET', '/api/indicateurs', 'adminGestion');
    aide.verifierSucces(gestion, 200);

    assert.deepEqual(gestion.json.data.par_origine, {
      individuelle: 1,
      offre: 0,
      envoi_cv: 0,
    });

    assert.deepEqual(gestion.json.data.campagnes, {
      nombre: 0,
      candidatures: 0,
      retenues: 0,
    });
  });

  it('un jalon déposé, en attente de relecture, n\'est pas en retard', async () => {
    await aide.interrogerBase('UPDATE jalons SET statut = \'depose\' WHERE stage_id = 9 AND date_limite < CURRENT_DATE');
    const reponse = await aide.appeler('GET', '/api/indicateurs', 'adminInformatique');
    assert.equal(reponse.json.data.stages_en_retard, 0);
    assert.equal(reponse.json.data.jalons_en_retard.length, 0);
    await aide.interrogerBase('UPDATE jalons SET statut = \'a_revoir\' WHERE stage_id = 9 AND date_limite < CURRENT_DATE');
    const revoir = await aide.appeler('GET', '/api/indicateurs', 'adminInformatique');
    assert.equal(revoir.json.data.stages_en_retard, 1);
  });
});
