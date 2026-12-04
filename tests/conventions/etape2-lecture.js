// tests/conventions/etape2-lecture.js
// Étape 2 : GET /api/conventions/:id

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

describe('Étape 2 : GET /api/conventions/:id', () => {
  before(() => aide.reinitialiserBase());

  it('l\'étudiant lit sa propre convention (200) avec toutes les informations', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/9', 'cheikh');
    aide.verifierSucces(reponse, 200);
    const convention = reponse.json.data;
    assert.equal(convention.id, 9);
    assert.equal(convention.statut, 'validee');
    assert.equal(convention.numero, 'CONV-2026-0003');
    assert.equal(convention.etudiant.nom, 'Faye');
    assert.equal(convention.entreprise.raison_sociale, 'Teranga Digital');
    assert.equal(convention.maitre_stage.nom, 'Thiam');
    assert.equal(convention.encadrant.nom, 'Diagne');
    assert.equal(convention.stage.statut, 'en_cours');
    assert.equal(convention.gratification, 100000);
  });

  it('ne renvoie jamais chemin_pdf, seulement pdf_disponible', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/9', 'cheikh');
    assert.equal(reponse.json.data.pdf_disponible, true);
    assert.equal('chemin_pdf' in reponse.json.data, false);
  });

  it('les dates sont au format AAAA-MM-JJ, sans heure', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/11', 'adminTous');
    assert.equal(reponse.json.data.date_debut, '2026-02-02');
    assert.equal(reponse.json.data.date_fin, '2026-05-29');
  });

  it('un brouillon incomplet : champs vides à null, pas de PDF, pas d\'encadrant', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/1', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    const convention = reponse.json.data;
    assert.equal(convention.statut, 'brouillon');
    assert.equal(convention.missions, null);
    assert.equal(convention.date_debut, null);
    assert.equal(convention.gratification, null);
    assert.equal(convention.pdf_disponible, false);
    assert.equal(convention.encadrant, null);
    assert.equal(convention.maitre_stage.nom, 'Seck');
  });

  it('l\'étudiant ne voit pas la convention d\'un autre (404)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/10', 'cheikh');
    aide.verifierRefus(reponse, 404);
  });

  it('un maître de stage ne voit pas un stage qui n\'est pas le sien (404)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/2', 'lamine');
    aide.verifierRefus(reponse, 404);
  });

  it('l\'admin Informatique ne voit pas un étudiant de Gestion (404)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/5', 'adminInformatique');
    aide.verifierRefus(reponse, 404);
  });

  it('l\'admin ALL voit tous les départements (200)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/5', 'adminTous');
    aide.verifierSucces(reponse, 200);
  });

  it('identifiants invalides : abc, 0, -1 (400)', async () => {
    for (const identifiant of ['abc', '0', '-1', '1.5']) {
      const reponse = await aide.appeler('GET', '/api/conventions/' + identifiant, 'cheikh');
      aide.verifierRefus(reponse, 400);
    }
  });

  it('convention inexistante (404)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/999', 'cheikh');
    aide.verifierRefus(reponse, 404);
  });

  it('sans jeton (401)', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/9', null);
    aide.verifierRefus(reponse, 401);
  });
});