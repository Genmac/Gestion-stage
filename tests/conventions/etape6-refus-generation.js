// tests/conventions/etape6-refus-generation.js
// Étape 6 : refuser (convention refusée + stage annulé) et générer (numéro, sans PDF)

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

const ANNEE = new Date().getFullYear();

describe('Étape 6a : refuser (POST /:id/refuser)', () => {
  before(() => aide.reinitialiserBase());

  it('motif absent, vide ou pas du texte (400)', async () => {
    const corpsInvalides = [{}, { motif: '   ' }, { motif: 123 }];
    for (const corps of corpsInvalides) {
      const reponse = await aide.appeler('POST', '/api/conventions/5/refuser', 'adminGestion', corps);
      aide.verifierRefus(reponse, 400);
    }
  });

  it('un étudiant, un encadrant, un maître de stage ne peuvent pas refuser (403)', async () => {
    for (const qui of ['ibrahima', 'seydou', 'babacar']) {
      const reponse = await aide.appeler('POST', '/api/conventions/5/refuser', qui, { motif: 'Test.' });
      aide.verifierRefus(reponse, 403);
    }
  });

  it('l\'admin Informatique ne peut pas refuser un étudiant de Gestion (404)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/5/refuser', 'adminInformatique', { motif: 'Test.' });
    aide.verifierRefus(reponse, 404);
  });

  it('mauvais statut : refuser une convention soumise (2), générée (6) ou déjà refusée (8) (409)', async () => {
    for (const conventionId of [2, 6, 8]) {
      const reponse = await aide.appeler('POST', '/api/conventions/' + conventionId + '/refuser', 'adminInformatique', { motif: 'Test.' });
      aide.verifierRefus(reponse, 409);
    }
  });

  it('l\'admin Gestion refuse la convention 5 : convention refusée et stage annulé', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/5/refuser', 'adminGestion', {
      motif: 'Preuve d\'acceptation illisible.',
    });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'refusee');
    assert.equal(reponse.json.data.motif, 'Preuve d\'acceptation illisible.');
    assert.equal(reponse.json.data.stage.statut, 'annule');

    const stages = await aide.interrogerBase('SELECT statut, motif_annulation FROM stages WHERE id = 5');
    assert.equal(stages[0].statut, 'annule');
    assert.equal(stages[0].motif_annulation, 'Preuve d\'acceptation illisible.');
  });

  it('deux lignes d\'historique : une pour la convention, une pour le stage', async () => {
    const ligneConvention = await aide.derniereLigneHistorique(5);
    assert.equal(ligneConvention.ancien_statut, 'validee_encadrant');
    assert.equal(ligneConvention.nouveau_statut, 'refusee');
    assert.equal(ligneConvention.commentaire, 'Preuve d\'acceptation illisible.');
    assert.equal(ligneConvention.fait_par, 20);

    const lignesStage = await aide.interrogerBase(
      `SELECT ancien_statut, nouveau_statut, commentaire, fait_par FROM historique
       WHERE objet = 'stage' AND objet_id = 5 ORDER BY id DESC LIMIT 1`
    );
    assert.equal(lignesStage[0].ancien_statut, 'declare');
    assert.equal(lignesStage[0].nouveau_statut, 'annule');
    assert.equal(lignesStage[0].commentaire, 'Preuve d\'acceptation illisible.');
    assert.equal(lignesStage[0].fait_par, 20);
  });

  it('l\'étudiant est prévenu, avec le motif', async () => {
    const message = await aide.dernierMessage(7);
    assert.match(message, /Preuve d'acceptation illisible\./);
    assert.match(message, /refusé votre convention/);
  });

  it('statut final : plus aucune action possible (409)', async () => {
    const generer = await aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion');
    aide.verifierRefus(generer, 409);
    const corriger = await aide.appeler('POST', '/api/conventions/5/corriger', 'adminGestion', { motif: 'Test.' });
    aide.verifierRefus(corriger, 409);
    const refuser = await aide.appeler('POST', '/api/conventions/5/refuser', 'adminGestion', { motif: 'Test.' });
    aide.verifierRefus(refuser, 409);
  });

  it('identifiant invalide (400), inexistante (404), sans jeton (401)', async () => {
    const invalide = await aide.appeler('POST', '/api/conventions/abc/refuser', 'adminInformatique', { motif: 'Test.' });
    aide.verifierRefus(invalide, 400);
    const inexistante = await aide.appeler('POST', '/api/conventions/999/refuser', 'adminInformatique', { motif: 'Test.' });
    aide.verifierRefus(inexistante, 404);
    const sansJeton = await aide.appeler('POST', '/api/conventions/5/refuser', null, { motif: 'Test.' });
    aide.verifierRefus(sansJeton, 401);
  });
});

describe('Étape 6b : générer (POST /:id/generer)', () => {
  let pdfAvant = [];
  before(() => {
    aide.reinitialiserBase();
    pdfAvant = aide.listerPdfConventions();
  });
  after(() => aide.supprimerNouveauxPdf(pdfAvant));

  it('un étudiant, un encadrant, un maître de stage ne peuvent pas générer (403)', async () => {
    for (const qui of ['ibrahima', 'seydou', 'babacar']) {
      const reponse = await aide.appeler('POST', '/api/conventions/5/generer', qui);
      aide.verifierRefus(reponse, 403);
    }
  });

  it('l\'admin Informatique ne peut pas générer un étudiant de Gestion (404)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/5/generer', 'adminInformatique');
    aide.verifierRefus(reponse, 404);
  });

  it('mauvais statut : soumise (2), générée (6), brouillon (1) (409)', async () => {
    for (const conventionId of [2, 6, 1]) {
      const reponse = await aide.appeler('POST', '/api/conventions/' + conventionId + '/generer', 'adminInformatique');
      aide.verifierRefus(reponse, 409);
    }
  });

  it('l\'admin ALL génère la convention 5 : numéro CONV-AAAA-0007', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'generee');
    assert.equal(reponse.json.data.numero, 'CONV-' + ANNEE + '-0007');
    assert.equal(reponse.json.data.pdf_disponible, true);   
  });

  it('historique avec le numéro en commentaire, et notification à l\'étudiant', async () => {
    const ligne = await aide.derniereLigneHistorique(5);
    assert.equal(ligne.ancien_statut, 'validee_encadrant');
    assert.equal(ligne.nouveau_statut, 'generee');
    assert.equal(ligne.commentaire, 'Convention CONV-' + ANNEE + '-0007');
    assert.equal(ligne.fait_par, 20);   // l'admin Gestion : le stage 5 est en Gestion

    const message = await aide.dernierMessage(7);
    assert.match(message, new RegExp('CONV-' + ANNEE + '-0007'));
    assert.match(message, /déposez le scan/);
  });

  it('le stage reste « déclaré » après la génération', async () => {
    const stages = await aide.interrogerBase('SELECT statut FROM stages WHERE id = 5');
    assert.equal(stages[0].statut, 'declare');
  });

  it('générer une deuxième fois (409)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion');
    aide.verifierRefus(reponse, 409);
  });

  it('la génération suivante reçoit le numéro suivant (0008)', async () => {
    const validation = await aide.appeler('POST', '/api/conventions/4/valider', 'mamadou');
    aide.verifierSucces(validation, 200);

    const reponse = await aide.appeler('POST', '/api/conventions/4/generer', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.numero, 'CONV-' + ANNEE + '-0008');
  });

  it('identifiant invalide (400), inexistante (404), sans jeton (401)', async () => {
    const invalide = await aide.appeler('POST', '/api/conventions/abc/generer', 'adminInformatique');
    aide.verifierRefus(invalide, 400);
    const inexistante = await aide.appeler('POST', '/api/conventions/999/generer', 'adminInformatique');
    aide.verifierRefus(inexistante, 404);
    const sansJeton = await aide.appeler('POST', '/api/conventions/5/generer', null);
    aide.verifierRefus(sansJeton, 401);
  });
});

describe('Étape 6c : un numéro déjà attribué est conservé', () => {
  let pdfAvant = [];
  before(() => {
    aide.reinitialiserBase();
    pdfAvant = aide.listerPdfConventions();
  });
  after(() => aide.supprimerNouveauxPdf(pdfAvant));

  it('une convention qui a déjà un numéro le garde, et la séquence n\'avance pas', async () => {
    await aide.interrogerBase(`UPDATE conventions SET numero = 'CONV-2026-0099' WHERE id = 5`);

    const reponse = await aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.numero, 'CONV-2026-0099');

    // La séquence n'a pas été consommée : la prochaine génération donne bien 0007
    const validation = await aide.appeler('POST', '/api/conventions/4/valider', 'mamadou');
    aide.verifierSucces(validation, 200);
    const suivante = await aide.appeler('POST', '/api/conventions/4/generer', 'adminInformatique');
    aide.verifierSucces(suivante, 200);
    assert.equal(suivante.json.data.numero, 'CONV-' + ANNEE + '-0007');
  });
});

describe('Étape 6d : deux générations en même temps', () => {
  let pdfAvant = [];
  before(() => {
    aide.reinitialiserBase();
    pdfAvant = aide.listerPdfConventions();
  });
  after(() => aide.supprimerNouveauxPdf(pdfAvant));

  it('une seule réussit (200), l\'autre est refusée (409), un seul numéro est attribué', async () => {
    const reponses = await Promise.all([
      aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion'),
      aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion'),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [200, 409]);

    const lignes = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM historique
       WHERE objet = 'convention' AND objet_id = 5 AND nouveau_statut = 'generee'`
    );
    assert.equal(lignes[0].nombre, 1);

    const sequence = await aide.interrogerBase(`SELECT last_value::int AS valeur FROM seq_numero_convention`);
    assert.equal(sequence[0].valeur, 7);   // un seul numéro consommé (le seed s'arrête à 6)
  });
});