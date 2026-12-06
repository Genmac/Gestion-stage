// tests/conventions/etape3-a-traiter.js
// Étape 3 : GET /api/conventions/a-traiter

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

describe('Étape 3 : GET /api/conventions/a-traiter', () => {
  before(() => aide.reinitialiserBase());

  it('maître de stage Babacar Niang : la convention 2 (soumise)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'babacar');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(aide.listerIds(reponse), [2]);
  });

  it('maître de stage Lamine Thiam : rien à traiter', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'lamine');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(aide.listerIds(reponse), []);
  });

  it('encadrant Mamadou Diagne : la convention 4 (confirmée)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'mamadou');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(aide.listerIds(reponse), [4]);
  });

  it('encadrante Aïssatou Kane : rien à traiter', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'aissatou');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(aide.listerIds(reponse), []);
  });

  it('admin Informatique : la convention 7 (scan signé à vérifier), pas la 5 (Gestion)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(aide.listerIds(reponse), [7]);
  });

  it('admin Gestion : la convention 5 (à générer)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'adminGestion');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(aide.listerIds(reponse), [5]);
  });

  it('admin ALL : les conventions 5 et 7', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'adminTous');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(aide.listerIds(reponse), [5, 7]);
  });

  it('chaque ligne contient id, statut, nom de l\'étudiant, entreprise et date', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'babacar');
    const ligne = reponse.json.data[0];
    assert.equal(ligne.statut, 'soumise');
    assert.equal(ligne.etudiant_nom, 'Fall');
    assert.equal(ligne.etudiant_prenom, 'Mariama');
    assert.equal(ligne.entreprise, 'Sahel Finance');
    assert.ok(ligne.created_at);
  });

  it('un étudiant n\'a pas accès à cette liste (403)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'cheikh');
    aide.verifierRefus(reponse, 403);
  });

  it('sans jeton (401)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', null);
    aide.verifierRefus(reponse, 401);
  });
});