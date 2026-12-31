// tests/conventions/etape28-annees.js
// Décidé le 20 décembre : l'année universitaire du stage est CHOISIE à la déclaration (la précédente ou celle
// en cours), et un étudiant n'a qu'un stage à la fois (déclaré ou en cours) : il ne déclare pas d'autre stage,
// et ne peut pas être retenu sur une campagne, tant que le sien n'est pas clôturé ou annulé.
// Comptes du seed : Moussa (5) a un stage 2025-2026 clôturé ; Awa (4) a un stage 2025-2026 en cours.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');
const { listerAnneesUniversitairesPossibles } = require('../../src/services/dates');

const UN_PDF = {
  octets: Buffer.from('%PDF-1.4\n% faux fichier pour les tests\n'),
  nom: 'preuve.pdf',
  typeMime: 'application/pdf',
};
const ANNEES_POSSIBLES = listerAnneesUniversitairesPossibles(new Date());
const ANNEE_PRECEDENTE = ANNEES_POSSIBLES[0];
const ANNEE_EN_COURS = ANNEES_POSSIBLES[1];

// Une déclaration valide chez Teranga Digital (1), avec le compte de Lamine (8) comme maître de stage
function champsDeclaration(changements) {
  return Object.assign(
    {
      entreprise_id: 1,
      poste: 'Développeur',
      date_acceptation: '2026-12-01',
      annee_universitaire: ANNEE_EN_COURS,
      maitre_stage_id: 8,
    },
    changements,
  );
}

function declarer(compte, changements) {
  return aide.envoyerFichier('/api/stages', compte, UN_PDF, 'fichier', champsDeclaration(changements));
}

async function compterStages(etudiantId) {
  const lignes = await aide.interrogerBase(
    'SELECT COUNT(*)::int AS nombre FROM stages WHERE etudiant_id = $1',
    [etudiantId],
  );
  return lignes[0].nombre;
}

describe('Étape 28a : l\'année universitaire choisie à la déclaration', () => {
  before(() => aide.reinitialiserBase());

  it('sans année, ou une année qui n\'est ni la précédente ni celle en cours : 400, rien n\'est créé', async () => {
    const premiereAnnee = Number(ANNEE_EN_COURS.slice(0, 4));
    const suivante = (premiereAnnee + 1) + '-' + (premiereAnnee + 2);
    for (const annee of [undefined, '', suivante, '2020-2021', 'n\'importe quoi']) {
      const reponse = await declarer('moussa', { annee_universitaire: annee });
      aide.verifierRefus(reponse, 400);
      assert.match(reponse.json.error.message, /année universitaire/);
    }
    assert.equal(await compterStages(5), 1);   // seulement son stage clôturé
  });

  it('Moussa (stage 2025-2026 clôturé) ne redéclare pas pour cette même année : 409', async () => {
    aide.verifierRefus(await declarer('moussa', { annee_universitaire: ANNEE_PRECEDENTE }), 409);
  });

  it('Moussa déclare un stage pour l\'année en cours : 201, avec l\'année choisie', async () => {
    const reponse = await declarer('moussa', { annee_universitaire: ANNEE_EN_COURS });
    aide.verifierSucces(reponse, 201);
    const lignes = await aide.interrogerBase(
      'SELECT annee_universitaire, statut FROM stages WHERE etudiant_id = 5 ORDER BY id DESC LIMIT 1',
    );
    assert.deepEqual(lignes[0], { annee_universitaire: ANNEE_EN_COURS, statut: 'declare' });
  });
});

describe('Étape 28b : un stage à la fois', () => {
  before(() => aide.reinitialiserBase());

  it('Awa (stage 2025-2026 en cours) ne déclare pas de stage pour l\'année en cours : 409, rien n\'est créé', async () => {
    const reponse = await declarer('awa', { annee_universitaire: ANNEE_EN_COURS });
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /stage en cours/);
    assert.equal(await compterStages(4), 1);
  });

  it('l\'admin non plus ne déclare pas à sa place : 409, avec un message qui parle de l\'étudiant', async () => {
    const reponse = await declarer('adminInformatique', { etudiant_id: 4 });
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /Cet étudiant a déjà un stage en cours/);
  });

  it('une fois son stage clôturé, Awa déclare pour l\'année en cours : 201', async () => {
    await aide.cloturerLeStageDAwa();
    aide.verifierSucces(await declarer('awa', { annee_universitaire: ANNEE_EN_COURS }), 201);
  });

  it('retenir un étudiant qui a un stage en cours d\'une autre année : 409, aucun stage créé', async () => {
    aide.reinitialiserBase();   // Awa retrouve son stage 2025-2026 en cours
    const creation = await aide.appeler('POST', '/api/campagnes', 'adminInformatique', {
      type: 'offre',
      entreprise_id: 1,
      titre: 'Offre de l\'année en cours',
      date_limite: aide.dateDansDesAnnees(2, '12-31'),
      annee_universitaire: ANNEE_EN_COURS,
    });
    aide.verifierSucces(creation, 201);
    // La candidature est écrite à la main : la route des étudiants refuserait déjà Awa
    const lignes = await aide.interrogerBase(
      `INSERT INTO candidatures (campagne_id, etudiant_id, cv_nom_original, cv_chemin, cv_mime_type, cv_taille)
       VALUES ($1, 4, 'cv.pdf', 'uploads/cv.pdf', 'application/pdf', 100) RETURNING id`,
      [creation.json.data.id],
    );
    const reponse = await aide.appeler(
      'PUT',
      '/api/candidatures/' + lignes[0].id + '/retenir',
      'adminInformatique',
      {},
    );
    aide.verifierRefus(reponse, 409);
    assert.equal(await compterStages(4), 1);
  });
});
