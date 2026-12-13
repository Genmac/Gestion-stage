// tests/conventions/etape13-cloture.js
// Étape 13 : clôturer un stage (PUT /api/stages/:id/cloturer) et annuler la clôture (PUT /decloturer).
//
// Ce que le seed donne :
//   stage 9  (Cheikh)  : en cours, rien de fait
//   stage 10 (Awa)     : en cours, rapport final validé, attestation (jalon 7) « déposée », note de stage saisie,
//                        soutenance 1 planifiée. Il lui manque donc : l'attestation validée, la soutenance réalisée
//                        et la note du jury (conditions revues le 12 décembre).
//   stage 11 (Moussa Camara, utilisateur 5) : clôturé
// remplirConditionsStage10 règle les trois manques en SQL.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

// ===================== PETITES FONCTIONS DE CE FICHIER =====================

// Valide l'attestation, marque la soutenance réalisée et saisit la note du jury : le stage 10 devient clôturable.
async function remplirConditionsStage10() {
  await aide.interrogerBase(`UPDATE jalons SET statut = 'valide' WHERE stage_id = 10 AND type = 'attestation'`);
  await aide.interrogerBase(`UPDATE soutenances SET statut = 'realisee' WHERE stage_id = 10`);
  await aide.interrogerBase(`INSERT INTO evaluations (stage_id, type, saisie_par, note) VALUES (10, 'jury', 2, 15)`);
}

async function lireStatutStage(stageId) {
  const lignes = await aide.interrogerBase('SELECT statut FROM stages WHERE id = $1', [stageId]);
  return lignes[0].statut;
}

async function derniereLigneHistoriqueStage(stageId) {
  const lignes = await aide.interrogerBase(
    `SELECT ancien_statut, nouveau_statut, commentaire, fait_par
     FROM historique
     WHERE objet = 'stage' AND objet_id = $1
     ORDER BY id DESC LIMIT 1`,
    [stageId]
  );
  return lignes[0];
}

async function compterLignesHistoriqueStage(stageId, nouveauStatut) {
  const lignes = await aide.interrogerBase(
    `SELECT COUNT(*)::int AS nombre FROM historique
     WHERE objet = 'stage' AND objet_id = $1 AND nouveau_statut = $2`,
    [stageId, nouveauStatut]
  );
  return lignes[0].nombre;
}

async function dernierLien(utilisateurId) {
  const lignes = await aide.interrogerBase(
    'SELECT lien FROM notifications WHERE utilisateur_id = $1 ORDER BY id DESC LIMIT 1',
    [utilisateurId]
  );
  return lignes[0].lien;
}

// ===================== CLÔTURER : LES REFUS =====================

describe('Étape 13a : clôturer, ce qui manque (409)', () => {
  before(() => aide.reinitialiserBase());

  it('stage 9 : le message liste TOUT ce qui manque, pas seulement le premier', async () => {
    const reponse = await aide.appeler('PUT', '/api/stages/9/cloturer', 'adminInformatique');
    aide.verifierRefus(reponse, 409);
    const message = reponse.json.error.message;
    assert.match(message, /^Impossible de clôturer/);
    assert.match(message, /rapport final/);
    assert.match(message, /attestation/);
    assert.match(message, /note de stage/);
    assert.match(message, /soutenance/);
    assert.match(message, /note du jury/);
    assert.doesNotMatch(message, /note de rapport/);   // elle n'existe plus
    assert.doesNotMatch(message, /convention/);   // la convention du stage 9 est validée
    assert.equal(await lireStatutStage(9), 'en_cours');
  });

  it('stage 10 : il manque l\'attestation, la soutenance et la note du jury, rien d\'autre', async () => {
    const reponse = await aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique');
    aide.verifierRefus(reponse, 409);
    const message = reponse.json.error.message;
    assert.match(message, /attestation/);
    assert.match(message, /soutenance/);
    assert.match(message, /note du jury/);
    assert.doesNotMatch(message, /rapport final/);
    assert.doesNotMatch(message, /note de stage/);
    assert.doesNotMatch(message, /convention/);
    assert.equal(await lireStatutStage(10), 'en_cours');
    assert.equal(await compterLignesHistoriqueStage(10, 'cloture'), 0);   // rien n'est écrit
  });

  it('une seule condition manquante : seule celle-là est citée (la note du jury)', async () => {
    await aide.interrogerBase(`UPDATE jalons SET statut = 'valide' WHERE stage_id = 10 AND type = 'attestation'`);
    await aide.interrogerBase(`UPDATE soutenances SET statut = 'realisee' WHERE stage_id = 10`);
    const reponse = await aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique');
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /note du jury/);
    assert.doesNotMatch(reponse.json.error.message, /attestation/);
    assert.doesNotMatch(reponse.json.error.message, /soutenance n/);
  });

  it('une soutenance seulement planifiée ne suffit pas', async () => {
    // le test précédent l'a marquée réalisée : on la remet comme dans le seed
    await aide.interrogerBase(`UPDATE soutenances SET statut = 'planifiee' WHERE stage_id = 10`);
    const reponse = await aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique');
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /n'a pas encore eu lieu/);
  });

  it('une convention qui n\'est plus « validée » est citée', async () => {
    await remplirConditionsStage10();
    await aide.interrogerBase(`UPDATE conventions SET statut = 'signee' WHERE stage_id = 10`);
    const reponse = await aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique');
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /convention/);
    await aide.interrogerBase(`UPDATE conventions SET statut = 'validee' WHERE stage_id = 10`);
  });

  it('un stage qui n\'est pas « en cours » : clôturé (11), déclaré (12), annulé (8) : 409', async () => {
    for (const stageId of [11, 12, 8]) {
      const reponse = await aide.appeler('PUT', '/api/stages/' + stageId + '/cloturer', 'adminInformatique');
      aide.verifierRefus(reponse, 409);
      assert.match(reponse.json.error.message, /en cours/);
    }
  });
});

describe('Étape 13b : clôturer, les droits et les identifiants', () => {
  before(async () => {
    aide.reinitialiserBase();
    await remplirConditionsStage10();
  });

  it('étudiant, encadrant, maître de stage : 403 ; sans jeton : 401', async () => {
    for (const qui of ['awa', 'mamadou', 'ndeye']) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/cloturer', qui), 403);
    }
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/cloturer', null), 401);
  });

  it('l\'admin d\'un autre département : 404 (et le stage n\'est pas touché)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/cloturer', 'adminGestion'), 404);
    assert.equal(await lireStatutStage(10), 'en_cours');
  });

  it('identifiant invalide : 400 ; stage inexistant : 404', async () => {
    for (const identifiant of ['abc', '0', '-1', '1.5']) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/stages/' + identifiant + '/cloturer', 'adminInformatique'), 400);
    }
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/999/cloturer', 'adminInformatique'), 404);
  });
});

// ===================== CLÔTURER : LE SUCCÈS =====================

describe('Étape 13c : clôturer, le succès', () => {
  before(async () => {
    aide.reinitialiserBase();
    await remplirConditionsStage10();
  });

  it('l\'admin Informatique clôture le stage 10 : 200, statut, historique', async () => {
    const reponse = await aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.id, 10);
    assert.equal(reponse.json.data.statut, 'cloture');
    assert.equal(await lireStatutStage(10), 'cloture');

    const ligne = await derniereLigneHistoriqueStage(10);
    assert.equal(ligne.ancien_statut, 'en_cours');
    assert.equal(ligne.nouveau_statut, 'cloture');
    assert.equal(ligne.fait_par, 11);
    assert.equal(ligne.commentaire, null);
  });

  it('l\'étudiant est prévenu', async () => {
    assert.equal(await aide.dernierMessage(4), 'Votre stage est clôturé.');
    assert.equal(await dernierLien(4), 'etudiant.html#fin-de-stage');
  });

  it('clôturer une deuxième fois : 409', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique'), 409);
    assert.equal(await compterLignesHistoriqueStage(10, 'cloture'), 1);
  });

  it('le stage clôturé est verrouillé : plus de note (409), plus d\'annulation de la réalisation de la soutenance (409)', async () => {
    const note = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15 });
    aide.verifierRefus(note, 409);
    const soutenance = await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', 'adminInformatique', {});
    aide.verifierRefus(soutenance, 409);
  });
});

describe('Étape 13d : l\'admin ALL clôture ; deux clôtures en même temps', () => {
  before(async () => {
    aide.reinitialiserBase();
    await remplirConditionsStage10();
  });

  it('une seule réussit (200), l\'autre est refusée (409), une seule ligne d\'historique', async () => {
    const reponses = await Promise.all([
      aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique'),
      aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique'),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [200, 409]);
    assert.equal(await compterLignesHistoriqueStage(10, 'cloture'), 1);
    assert.equal(await lireStatutStage(10), 'cloture');
  });
});

// ===================== DÉCLÔTURER =====================

describe('Étape 13e : annuler la clôture (PUT /api/stages/:id/decloturer)', () => {
  before(async () => {
    aide.reinitialiserBase();
    await remplirConditionsStage10();
    aide.verifierSucces(await aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique'), 200);
  });

  it('étudiant, encadrant, maître de stage : 403 ; sans jeton : 401', async () => {
    for (const qui of ['awa', 'mamadou', 'ndeye']) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/decloturer', qui, {}), 403);
    }
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/decloturer', null, {}), 401);
  });

  it('l\'admin d\'un autre département : 404 ; identifiant invalide : 400 ; inexistant : 404', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/decloturer', 'adminGestion', {}), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/abc/decloturer', 'adminInformatique', {}), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/999/decloturer', 'adminInformatique', {}), 404);
    assert.equal(await lireStatutStage(10), 'cloture');
  });

  it('un stage qui n\'est pas clôturé (9, en cours) : 409', async () => {
    const reponse = await aide.appeler('PUT', '/api/stages/9/decloturer', 'adminInformatique', {});
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /pas clôturé/);
  });

  it('un motif qui n\'est pas du texte, ou trop long : 400 (le stage reste clôturé)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/decloturer', 'adminInformatique', { motif: 42 }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/decloturer', 'adminInformatique', { motif: 'x'.repeat(501) }), 400);
    assert.equal(await lireStatutStage(10), 'cloture');
  });

  it('avec un motif : stage en cours, historique et notification avec le motif', async () => {
    const reponse = await aide.appeler('PUT', '/api/stages/10/decloturer', 'adminInformatique', { motif: 'Clôturé par erreur.' });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'en_cours');
    assert.equal(await lireStatutStage(10), 'en_cours');

    const ligne = await derniereLigneHistoriqueStage(10);
    assert.equal(ligne.ancien_statut, 'cloture');
    assert.equal(ligne.nouveau_statut, 'en_cours');
    assert.equal(ligne.commentaire, 'Clôturé par erreur.');
    assert.equal(ligne.fait_par, 11);

    assert.equal(await aide.dernierMessage(4), 'La clôture de votre stage a été annulée. Motif : Clôturé par erreur.');
    assert.equal(await dernierLien(4), 'etudiant.html#fin-de-stage');
  });

  it('déclôturer une deuxième fois : 409', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/10/decloturer', 'adminInformatique', {}), 409);
  });

  it('le stage redevient modifiable : les notes sont à nouveau acceptées, et on peut le clôturer de nouveau', async () => {
    const note = await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: 16 });
    aide.verifierSucces(note, 200);

    const cloture = await aide.appeler('PUT', '/api/stages/10/cloturer', 'adminInformatique');
    aide.verifierSucces(cloture, 200);
    assert.equal(await lireStatutStage(10), 'cloture');
  });
});

describe('Étape 13f : annuler la clôture sans motif (stage 11 du seed)', () => {
  before(() => aide.reinitialiserBase());

  it('sans motif : 200, commentaire vide, notification sans « Motif »', async () => {
    const reponse = await aide.appeler('PUT', '/api/stages/11/decloturer', 'adminInformatique', {});
    aide.verifierSucces(reponse, 200);
    assert.equal(await lireStatutStage(11), 'en_cours');

    const ligne = await derniereLigneHistoriqueStage(11);
    assert.equal(ligne.ancien_statut, 'cloture');
    assert.equal(ligne.nouveau_statut, 'en_cours');
    assert.equal(ligne.commentaire, null);

    assert.equal(await aide.dernierMessage(5), 'La clôture de votre stage a été annulée.');
  });

  it('un motif de simples espaces compte pour « pas de motif »', async () => {
    await aide.interrogerBase(`UPDATE stages SET statut = 'cloture' WHERE id = 11`);
    const reponse = await aide.appeler('PUT', '/api/stages/11/decloturer', 'adminInformatique', { motif: '   ' });
    aide.verifierSucces(reponse, 200);
    const ligne = await derniereLigneHistoriqueStage(11);
    assert.equal(ligne.commentaire, null);
  });
});