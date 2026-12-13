// tests/conventions/etape17-stages-annules.js
// Étape 17 : un stage annulé, l'admin de son département le rouvre ou le supprime (décidé le 12 décembre).
// Le seed : le stage 8 (Aminata, 2026-2027) a été annulé alors qu'il était « déclaré », après le refus
// de sa convention (n° 8), puis elle a déclaré le stage 12. Rouvert, le stage 8 redevient « déclaré »
// et sa convention repasse « à corriger ».

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

describe('Étape 17a : qui peut rouvrir ou supprimer', () => {
  before(() => aide.reinitialiserBase());

  it('l\'admin « ALL » (403), l\'admin Gestion (404), un encadrant (403) ; un stage non annulé (409)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/8/rouvrir', 'adminTous', {}), 403);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/stages/8', 'adminGestion'), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/8/rouvrir', 'aissatou', {}), 403);
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/9/rouvrir', 'adminInformatique', {}), 409);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/stages/9', 'adminInformatique'), 409);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/stages/abc', 'adminInformatique'), 400);
  });
});

describe('Étape 17b : rouvrir le stage d\'Aminata', () => {
  // Dans le seed, Aminata a redéclaré un stage (n° 12) après l'annulation du stage 8.

  it('elle a déjà un autre stage cette année (le 12) : refusé (409)', async () => {
    const reponse = await aide.appeler('PUT', '/api/stages/8/rouvrir', 'adminInformatique', {});
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /autre stage cette année/);
  });

  it('le stage 12 annulé, le stage 8 redevient « déclaré » ; sa convention repasse « à corriger »', async () => {
    aide.verifierSucces(await aide.appeler('PUT', '/api/stages/12/annuler', 'adminInformatique', { motif: 'Doublon' }), 200);
    const reponse = await aide.appeler('PUT', '/api/stages/8/rouvrir', 'adminInformatique', {});
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'declare');
    assert.equal(reponse.json.data.motif_annulation, null);
    assert.equal(reponse.json.data.convention.statut, 'a_corriger');
    const historique = await aide.interrogerBase(
      'SELECT objet, ancien_statut, nouveau_statut, fait_par FROM historique WHERE stage_id = 8 ORDER BY id DESC LIMIT 2');
    assert.deepEqual(historique.map((ligne) => ligne.objet + ':' + ligne.ancien_statut + '>' + ligne.nouveau_statut),
      ['convention:refusee>a_corriger', 'stage:annule>declare']);
    assert.equal(historique[0].fait_par, 11);
    assert.match(await aide.dernierMessage(14), /rouvert votre stage.*à corriger/);
  });

  it('le motif du refus reste lisible jusqu\'à la validation par l\'encadrant', async () => {
    const lignes = await aide.interrogerBase('SELECT motif FROM conventions WHERE stage_id = 8');
    assert.match(lignes[0].motif, /Preuve d'acceptation non valable/);
  });

  it('supprimer définitivement le stage 12 annulé : tout le dossier disparaît, l\'étudiante est prévenue', async () => {
    const reponse = await aide.appeler('DELETE', '/api/stages/12', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    const stages = await aide.interrogerBase('SELECT id FROM stages WHERE id = 12');
    const documents = await aide.interrogerBase('SELECT id FROM documents WHERE stage_id = 12');
    const historique = await aide.interrogerBase('SELECT id FROM historique WHERE stage_id = 12');
    assert.equal(stages.length + documents.length + historique.length, 0);
    assert.match(await aide.dernierMessage(14), /supprimé votre stage annulé/);
    aide.verifierRefus(await aide.appeler('GET', '/api/stages/12', 'adminInformatique'), 404);
  });
});

describe('Étape 17c : un stage annulé alors qu\'il était en cours reprend « en cours »', () => {
  it('Cheikh (stage 9) : annulé puis rouvert, il est de nouveau en cours', async () => {
    aide.verifierSucces(await aide.appeler('PUT', '/api/stages/9/annuler', 'adminInformatique', { motif: 'Rupture' }), 200);
    const reponse = await aide.appeler('PUT', '/api/stages/9/rouvrir', 'adminInformatique', {});
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'en_cours');
    assert.match(await aide.dernierMessage(3), /de nouveau en cours/);
  });
});
