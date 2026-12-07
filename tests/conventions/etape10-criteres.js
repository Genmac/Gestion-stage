// tests/conventions/etape10-criteres.js
// Étape 10 : les liens de la notification « stage démarré » (tâche 0) et les critères d'évaluation.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

function lireLibelles(reponse) {
  return reponse.json.data.map((critere) => critere.libelle);
}

// ===================== TÂCHE 0 =====================

describe('Étape 10a : les liens de la notification « stage démarré »', () => {
  before(() => aide.reinitialiserBase());

  it('l\'étudiant, le maître de stage et l\'encadrant sont envoyés vers les bons onglets', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/7/valider-scan', 'adminInformatique');
    aide.verifierSucces(reponse, 200);

    const liens = {};
    for (const utilisateurId of [19, 10, 13]) {
      const lignes = await aide.interrogerBase(
        'SELECT lien FROM notifications WHERE utilisateur_id = $1 ORDER BY id DESC LIMIT 1',
        [utilisateurId]
      );
      liens[utilisateurId] = lignes[0].lien;
    }
    assert.equal(liens[19], 'etudiant.html#mon-stage');
    assert.equal(liens[10], 'maitre-stage.html#stagiaires');
    assert.equal(liens[13], 'encadrant.html#etudiants');
  });
});

// ===================== LISTER =====================

describe('Étape 10b : lister les critères (GET /api/criteres)', () => {
  before(() => aide.reinitialiserBase());

  it('l\'admin Informatique voit les 4 critères de son département, dans l\'ordre', async () => {
    const reponse = await aide.appeler('GET', '/api/criteres', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(lireLibelles(reponse), [
      'Assiduité et ponctualité',
      'Compétences techniques',
      'Autonomie et initiative',
      'Intégration et communication',
    ]);
    const premier = reponse.json.data[0];
    assert.equal(premier.id, 1);
    assert.equal(premier.ordre, 1);
    assert.equal(premier.departement_id, 2);
    assert.equal(premier.departement, 'Informatique');
  });

  it('l\'admin Gestion n\'en voit aucun (Gestion n\'a pas de critères)', async () => {
    const reponse = await aide.appeler('GET', '/api/criteres', 'adminGestion');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data, []);
  });

  it('l\'admin ALL voit tous les critères, avec le nom du département', async () => {
    const reponse = await aide.appeler('GET', '/api/criteres', 'adminTous');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.length, 4);
    for (const critere of reponse.json.data) {
      assert.equal(critere.departement, 'Informatique');
    }
  });

  it('étudiant, encadrant et maître de stage : 403 ; sans jeton : 401', async () => {
    for (const qui of ['cheikh', 'mamadou', 'babacar']) {
      aide.verifierRefus(await aide.appeler('GET', '/api/criteres', qui), 403);
    }
    aide.verifierRefus(await aide.appeler('GET', '/api/criteres', null), 401);
  });
});

// ===================== CRÉER =====================

describe('Étape 10c : créer un critère (POST /api/criteres)', () => {
  before(() => aide.reinitialiserBase());

  it('un doublon dans le même département : 409', async () => {
    const reponse = await aide.appeler('POST', '/api/criteres', 'adminInformatique', { libelle: 'Compétences techniques', ordre: 9 });
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /existe déjà/);
  });

  it('le même libellé dans un autre département est accepté : l\'admin Gestion le crée dans Gestion (201)', async () => {
    const reponse = await aide.appeler('POST', '/api/criteres', 'adminGestion', { libelle: 'Compétences techniques', ordre: 1 });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.departement, 'Gestion');
    assert.equal(reponse.json.data.departement_id, 3);

    const liste = await aide.appeler('GET', '/api/criteres', 'adminGestion');
    assert.equal(liste.json.data.length, 1);
  });

  it('un admin de département crée TOUJOURS dans le sien : departement_id du corps est ignoré', async () => {
    const reponse = await aide.appeler('POST', '/api/criteres', 'adminInformatique', { libelle: 'Rigueur', ordre: 5, departement_id: 3 });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.departement_id, 2);
  });

  it('ordre absent : 0 ; le libellé est nettoyé des espaces', async () => {
    const reponse = await aide.appeler('POST', '/api/criteres', 'adminInformatique', { libelle: '  Sens du service  ' });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.ordre, 0);
    assert.equal(reponse.json.data.libelle, 'Sens du service');
  });

  it('un libellé de 100 caractères est accepté', async () => {
    const reponse = await aide.appeler('POST', '/api/criteres', 'adminInformatique', { libelle: 'x'.repeat(100) });
    aide.verifierSucces(reponse, 201);
  });

  it('libellé absent, vide, pas du texte ou trop long (400)', async () => {
    const corpsInvalides = [{}, { libelle: '' }, { libelle: '   ' }, { libelle: 12 }, { libelle: 'x'.repeat(101) }];
    for (const corps of corpsInvalides) {
      aide.verifierRefus(await aide.appeler('POST', '/api/criteres', 'adminInformatique', corps), 400);
    }
  });

  it('ordre négatif, décimal, texte, null ou énorme (400)', async () => {
    for (const ordre of [-1, 1.5, 'a', null, 2000000]) {
      const reponse = await aide.appeler('POST', '/api/criteres', 'adminInformatique', { libelle: 'Test ordre', ordre: ordre });
      aide.verifierRefus(reponse, 400);
    }
  });

  it('l\'admin ALL sans departement_id : 400', async () => {
    const reponse = await aide.appeler('POST', '/api/criteres', 'adminTous', { libelle: 'Sans département' });
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.message, /département/);
  });

  it('l\'admin ALL avec le département « ALL », un département inconnu ou du texte : 400', async () => {
    const reponseAll = await aide.appeler('POST', '/api/criteres', 'adminTous', { libelle: 'Test', departement_id: 1 });
    aide.verifierRefus(reponseAll, 400);
    assert.match(reponseAll.json.error.message, /ALL/);
    aide.verifierRefus(await aide.appeler('POST', '/api/criteres', 'adminTous', { libelle: 'Test', departement_id: 999 }), 400);
    aide.verifierRefus(await aide.appeler('POST', '/api/criteres', 'adminTous', { libelle: 'Test', departement_id: 'abc' }), 400);
  });

  it('l\'admin ALL crée dans le département de son choix (201)', async () => {
    const reponse = await aide.appeler('POST', '/api/criteres', 'adminTous', { libelle: 'Créé par ALL', departement_id: 3 });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.departement, 'Gestion');
  });

  it('étudiant : 403 ; sans jeton : 401', async () => {
    aide.verifierRefus(await aide.appeler('POST', '/api/criteres', 'cheikh', { libelle: 'x' }), 403);
    aide.verifierRefus(await aide.appeler('POST', '/api/criteres', null, { libelle: 'x' }), 401);
  });

  it('double clic : deux créations en même temps du même libellé, une seule réussit', async () => {
    const reponses = await Promise.all([
      aide.appeler('POST', '/api/criteres', 'adminInformatique', { libelle: 'Double clic' }),
      aide.appeler('POST', '/api/criteres', 'adminInformatique', { libelle: 'Double clic' }),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [201, 409]);
  });
});

// ===================== MODIFIER =====================

describe('Étape 10d : modifier un critère (PUT /api/criteres/:id)', () => {
  before(() => aide.reinitialiserBase());

  it('l\'admin Gestion ne peut pas modifier un critère d\'Informatique (404)', async () => {
    const reponse = await aide.appeler('PUT', '/api/criteres/1', 'adminGestion', { libelle: 'Piraté', ordre: 1 });
    aide.verifierRefus(reponse, 404);
  });

  it('l\'admin Informatique modifie le libellé et l\'ordre (200)', async () => {
    const reponse = await aide.appeler('PUT', '/api/criteres/1', 'adminInformatique', { libelle: 'Assiduité', ordre: 7 });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.libelle, 'Assiduité');
    assert.equal(reponse.json.data.ordre, 7);
    assert.equal(reponse.json.data.departement_id, 2);   // le département ne change jamais
  });

  it('ordre absent : le critère garde le sien', async () => {
    const reponse = await aide.appeler('PUT', '/api/criteres/1', 'adminInformatique', { libelle: 'Assiduité' });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.ordre, 7);
  });

  it('un libellé déjà pris dans le département (409)', async () => {
    const reponse = await aide.appeler('PUT', '/api/criteres/1', 'adminInformatique', { libelle: 'Compétences techniques' });
    aide.verifierRefus(reponse, 409);
  });

  it('libellé absent ou ordre invalide (400)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/criteres/1', 'adminInformatique', { ordre: 3 }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/criteres/1', 'adminInformatique', { libelle: 'Ok', ordre: -2 }), 400);
  });

  it('identifiant invalide (400), inexistant (404)', async () => {
    for (const identifiant of ['abc', '0', '-1']) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/criteres/' + identifiant, 'adminInformatique', { libelle: 'Ok' }), 400);
    }
    aide.verifierRefus(await aide.appeler('PUT', '/api/criteres/999', 'adminInformatique', { libelle: 'Ok' }), 404);
  });

  it('l\'admin ALL peut modifier n\'importe quel critère (200)', async () => {
    const reponse = await aide.appeler('PUT', '/api/criteres/2', 'adminTous', { libelle: 'Compétences techniques (ALL)', ordre: 2 });
    aide.verifierSucces(reponse, 200);
  });

  it('étudiant : 403 ; sans jeton : 401', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/criteres/1', 'cheikh', { libelle: 'x' }), 403);
    aide.verifierRefus(await aide.appeler('PUT', '/api/criteres/1', null, { libelle: 'x' }), 401);
  });
});

// ===================== SUPPRIMER =====================

describe('Étape 10e : supprimer un critère (DELETE /api/criteres/:id)', () => {
  before(() => aide.reinitialiserBase());

  it('l\'admin Gestion ne peut pas supprimer un critère d\'Informatique (404)', async () => {
    aide.verifierRefus(await aide.appeler('DELETE', '/api/criteres/2', 'adminGestion'), 404);
  });

  it('étudiant : 403 ; sans jeton : 401 ; identifiant invalide : 400', async () => {
    aide.verifierRefus(await aide.appeler('DELETE', '/api/criteres/2', 'cheikh'), 403);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/criteres/2', null), 401);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/criteres/abc', 'adminInformatique'), 400);
  });

  it('l\'admin Informatique supprime le critère 2 (200), puis il n\'existe plus (404)', async () => {
    const reponse = await aide.appeler('DELETE', '/api/criteres/2', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.message, 'Critère supprimé.');

    aide.verifierRefus(await aide.appeler('DELETE', '/api/criteres/2', 'adminInformatique'), 404);

    const liste = await aide.appeler('GET', '/api/criteres', 'adminInformatique');
    assert.equal(liste.json.data.length, 3);
  });

  it('les évaluations déjà faites ne changent pas : le libellé est recopié', async () => {
    // Le critère 2 vient d'être supprimé : l'évaluation 1 (Awa) garde pourtant son niveau
    const lignes = await aide.interrogerBase(
      `SELECT niveau FROM evaluation_niveaux
       WHERE evaluation_id = 1 AND critere = 'Compétences techniques'`
    );
    assert.equal(lignes.length, 1);
    assert.equal(lignes[0].niveau, 'bien');
  });
});