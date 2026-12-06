// tests/conventions/etape5-circuit.js
// Étape 5 : confirmer (maître de stage), valider (encadrant), corriger (selon le statut)

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

describe('Étape 5a : confirmer et valider', () => {
  before(() => aide.reinitialiserBase());

  it('Mamadou (encadrant) ne peut pas corriger une convention « soumise » : c\'est au maître de stage (403)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/2/corriger', 'mamadou', { motif: 'Test.' });
    aide.verifierRefus(reponse, 403);
  });

  it('Lamine confirme la convention d\'un autre maître de stage (404)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/2/confirmer', 'lamine');
    aide.verifierRefus(reponse, 404);
  });

  it('un étudiant ne peut pas confirmer (403)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/2/confirmer', 'cheikh');
    aide.verifierRefus(reponse, 403);
  });

  it('Ndeye confirme un brouillon (409)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/1/confirmer', 'ndeye');
    aide.verifierRefus(reponse, 409);
  });

  it('Babacar confirme la convention 2 : confirmee, historique, notification à l\'encadrant', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/2/confirmer', 'babacar');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'confirmee');

    const ligne = await aide.derniereLigneHistorique(2);
    assert.equal(ligne.ancien_statut, 'soumise');
    assert.equal(ligne.nouveau_statut, 'confirmee');
    assert.equal(ligne.fait_par, 10);

    const message = await aide.dernierMessage(2);
    assert.match(message, /Babacar Niang a confirmé la convention de Mariama Fall/);
  });

  it('double clic : confirmer une deuxième fois (409)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/2/confirmer', 'babacar');
    aide.verifierRefus(reponse, 409);
  });

  it('un maître de stage ne peut pas valider (403)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/4/valider', 'babacar');
    aide.verifierRefus(reponse, 403);
  });

  it('Aïssatou valide la convention d\'un stage qu\'elle n\'encadre pas (404)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/4/valider', 'aissatou');
    aide.verifierRefus(reponse, 404);
  });

  it('Mamadou valide les conventions 2 et 4 : validee_encadrant', async () => {
    const reponse2 = await aide.appeler('POST', '/api/conventions/2/valider', 'mamadou');
    aide.verifierSucces(reponse2, 200);
    assert.equal(reponse2.json.data.statut, 'validee_encadrant');

    const reponse4 = await aide.appeler('POST', '/api/conventions/4/valider', 'mamadou');
    aide.verifierSucces(reponse4, 200);

    const ligne = await aide.derniereLigneHistorique(4);
    assert.equal(ligne.ancien_statut, 'confirmee');
    assert.equal(ligne.nouveau_statut, 'validee_encadrant');
    assert.equal(ligne.fait_par, 2);

    const message = await aide.dernierMessage(11);
    assert.match(message, /Mamadou Diagne a validé la convention de Khady Mbaye/);
  });

  it('valider une deuxième fois (409), valider une convention déjà soumise (409)', async () => {
    const deuxieme = await aide.appeler('POST', '/api/conventions/4/valider', 'mamadou');
    aide.verifierRefus(deuxieme, 409);
  });

  it('Mamadou valide un stage encadré par quelqu\'un d\'autre (404)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/3/valider', 'mamadou');
    aide.verifierRefus(reponse, 404);
  });

  it('l\'admin Informatique voit maintenant les conventions 2, 4 et 7 à traiter', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(aide.listerIds(reponse), [2, 4, 7]);
  });

  it('identifiant invalide (400), inexistante (404), sans jeton (401)', async () => {
    const invalide = await aide.appeler('POST', '/api/conventions/abc/confirmer', 'babacar');
    aide.verifierRefus(invalide, 400);
    const invalideValider = await aide.appeler('POST', '/api/conventions/abc/valider', 'mamadou');
    aide.verifierRefus(invalideValider, 400);
    const inexistante = await aide.appeler('POST', '/api/conventions/999/confirmer', 'babacar');
    aide.verifierRefus(inexistante, 404);
    const sansJeton = await aide.appeler('POST', '/api/conventions/2/confirmer', null);
    aide.verifierRefus(sansJeton, 401);
  });
});

describe('Étape 5b : confirmer quand il n\'y a pas d\'encadrant', () => {
  before(() => aide.reinitialiserBase());

  it('les admins du département sont prévenus qu\'aucun encadrant n\'est affecté', async () => {
    await aide.interrogerBase('UPDATE stages SET encadrant_id = NULL WHERE id = 2');

    const reponse = await aide.appeler('POST', '/api/conventions/2/confirmer', 'babacar');
    aide.verifierSucces(reponse, 200);

    const message = await aide.dernierMessage(11);
    assert.match(message, /aucun encadrant n'est encore affecté/);
  });
});

describe('Étape 5c : deux confirmations en même temps (double clic)', () => {
  before(() => aide.reinitialiserBase());

  it('une seule réussit (200), l\'autre est refusée (409)', async () => {
    const reponses = await Promise.all([
      aide.appeler('POST', '/api/conventions/2/confirmer', 'babacar'),
      aide.appeler('POST', '/api/conventions/2/confirmer', 'babacar'),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [200, 409]);

    const lignes = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM historique
       WHERE objet = 'convention' AND objet_id = 2 AND nouveau_statut = 'confirmee'`
    );
    assert.equal(lignes[0].nombre, 1);   // une seule ligne d'historique
  });
});

describe('Étape 5d : demander une correction', () => {
  before(() => aide.reinitialiserBase());

  it('motif absent, vide ou pas du texte (400)', async () => {
    const corpsInvalides = [{}, { motif: '   ' }, { motif: 123 }];
    for (const corps of corpsInvalides) {
      const reponse = await aide.appeler('POST', '/api/conventions/2/corriger', 'babacar', corps);
      aide.verifierRefus(reponse, 400);
    }
  });

  it('Babacar renvoie la convention 2 (soumise) en correction : motif, historique, notification', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/2/corriger', 'babacar', {
      motif: 'Le sujet est trop vague.',
    });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'a_corriger');
    assert.equal(reponse.json.data.motif, 'Le sujet est trop vague.');

    const ligne = await aide.derniereLigneHistorique(2);
    assert.equal(ligne.ancien_statut, 'soumise');
    assert.equal(ligne.nouveau_statut, 'a_corriger');
    assert.equal(ligne.commentaire, 'Le sujet est trop vague.');

    const message = await aide.dernierMessage(16);
    assert.match(message, /Le sujet est trop vague\./);
  });

  it('corriger une convention déjà « à corriger » (409)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/2/corriger', 'babacar', { motif: 'Encore.' });
    aide.verifierRefus(reponse, 409);
  });

  it('Mamadou corrige la convention 4 (confirmée)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/4/corriger', 'mamadou', { motif: 'Dates à revoir.' });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'a_corriger');
  });

  it('l\'admin Gestion corrige la convention 5 (validee_encadrant)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/5/corriger', 'adminGestion', { motif: 'Missions à préciser.' });
    aide.verifierSucces(reponse, 200);
  });

  it('l\'admin Informatique ne peut pas corriger un étudiant de Gestion (404)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/5/corriger', 'adminInformatique', { motif: 'Test.' });
    aide.verifierRefus(reponse, 404);
  });

  it('l\'admin Informatique corrige la convention 6 déjà générée', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/6/corriger', 'adminInformatique', { motif: 'Erreur dans l\'adresse.' });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'a_corriger');
  });

  it('statuts où personne ne peut corriger : signee, refusee, validee, brouillon (409)', async () => {
    const conventions = [7, 8, 9, 1];
    for (const conventionId of conventions) {
      const reponse = await aide.appeler('POST', '/api/conventions/' + conventionId + '/corriger', 'adminInformatique', { motif: 'Test.' });
      aide.verifierRefus(reponse, 409);
    }
  });

  it('un étudiant ne peut pas demander de correction (403)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/9/corriger', 'cheikh', { motif: 'Test.' });
    aide.verifierRefus(reponse, 403);
  });

  it('identifiant invalide (400), inexistante (404), sans jeton (401)', async () => {
    const invalide = await aide.appeler('POST', '/api/conventions/abc/corriger', 'babacar', { motif: 'Test.' });
    aide.verifierRefus(invalide, 400);
    const inexistante = await aide.appeler('POST', '/api/conventions/999/corriger', 'babacar', { motif: 'Test.' });
    aide.verifierRefus(inexistante, 404);
    const sansJeton = await aide.appeler('POST', '/api/conventions/2/corriger', null, { motif: 'Test.' });
    aide.verifierRefus(sansJeton, 401);
  });
});