// tests/conventions/etape11-evaluations.js
// Étape 11 : les deux notes de fin de stage (note de stage du maître de stage, note de rapport de l'encadrant).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

const LIBELLES = [
  'Assiduité et ponctualité',
  'Compétences techniques',
  'Autonomie et initiative',
  'Intégration et communication',
];

// Les quatre niveaux du formulaire, tous au même niveau
function fabriquerNiveaux(niveau) {
  return LIBELLES.map((libelle) => ({ critere: libelle, niveau: niveau }));
}

function compterNotifications(utilisateurId) {
  return aide.interrogerBase(
    'SELECT COUNT(*)::int AS nombre FROM notifications WHERE utilisateur_id = $1',
    [utilisateurId]
  ).then((lignes) => lignes[0].nombre);
}

// ===================== LIRE =====================

describe('Étape 11a : lire les notes (GET /api/evaluations/:stageId)', () => {
  before(() => aide.reinitialiserBase());

  it('Awa voit ses deux notes : critères, niveaux dans l\'ordre, auteurs', async () => {
    const reponse = await aide.appeler('GET', '/api/evaluations/10', 'awa');
    aide.verifierSucces(reponse, 200);
    const donnees = reponse.json.data;

    assert.deepEqual(donnees.criteres.map((critere) => critere.libelle), LIBELLES);

    assert.equal(donnees.note_stage.note, 16);
    assert.equal(donnees.note_stage.saisie_par_nom, 'Ndeye Seck');
    assert.match(donnees.note_stage.appreciation, /Stagiaire sérieuse/);
    assert.deepEqual(donnees.note_stage.niveaux.map((niveau) => niveau.critere), LIBELLES);
    assert.equal(donnees.note_stage.niveaux[0].niveau, 'tres_bien');
    assert.equal(donnees.note_stage.niveaux[1].niveau, 'bien');

    assert.equal(donnees.note_rapport.note, 14.5);
    assert.equal(donnees.note_rapport.saisie_par_nom, 'Mamadou Diagne');
    assert.equal('niveaux' in donnees.note_rapport, false);   // la note de rapport n'a pas de niveaux
  });

  it('le maître de stage, l\'encadrant et les admins du bon département les voient aussi (200)', async () => {
    for (const qui of ['ndeye', 'mamadou', 'adminInformatique', 'adminTous']) {
      const reponse = await aide.appeler('GET', '/api/evaluations/10', qui);
      assert.equal(reponse.statut, 200, 'Refusé pour ' + qui);
    }
  });

  it('les autres n\'y ont pas accès (404) : autre étudiant, autre maître de stage, admin d\'un autre département', async () => {
    for (const qui of ['cheikh', 'babacar', 'adminGestion', 'aissatou']) {
      aide.verifierRefus(await aide.appeler('GET', '/api/evaluations/10', qui), 404);
    }
  });

  it('un stage sans note : les deux notes sont null, les critères sont quand même renvoyés', async () => {
    const reponse = await aide.appeler('GET', '/api/evaluations/9', 'cheikh');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.note_stage, null);
    assert.equal(reponse.json.data.note_rapport, null);
    assert.equal(reponse.json.data.criteres.length, 4);
  });

  it('un département sans critères (Gestion) : liste de critères vide', async () => {
    const reponse = await aide.appeler('GET', '/api/evaluations/5', 'ibrahima');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data.criteres, []);
  });

  it('identifiant invalide (400), stage inexistant (404), sans jeton (401)', async () => {
    for (const identifiant of ['abc', '0', '-1']) {
      aide.verifierRefus(await aide.appeler('GET', '/api/evaluations/' + identifiant, 'awa'), 400);
    }
    aide.verifierRefus(await aide.appeler('GET', '/api/evaluations/999', 'awa'), 404);
    aide.verifierRefus(await aide.appeler('GET', '/api/evaluations/10', null), 401);
  });
});

// ===================== NOTE DE STAGE : MODIFIER =====================

describe('Étape 11b : modifier la note de stage (PUT /:stageId/note-stage)', () => {
  before(() => aide.reinitialiserBase());

  it('les refus ne changent rien en base (note, appréciation, niveaux)', async () => {
    const corpsInvalides = [
      { note: 21, niveaux: fabriquerNiveaux('bien') },
      { note: -1, niveaux: fabriquerNiveaux('bien') },
      { note: '15', niveaux: fabriquerNiveaux('bien') },
      { note: 15.555, niveaux: fabriquerNiveaux('bien') },
      { note: null, niveaux: fabriquerNiveaux('bien') },
      { niveaux: fabriquerNiveaux('bien') },
      { note: 15, appreciation: 123, niveaux: fabriquerNiveaux('bien') },
      { note: 15, appreciation: 'x'.repeat(2001), niveaux: fabriquerNiveaux('bien') },
    ];
    for (const corps of corpsInvalides) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', corps), 400);
    }
    const lignes = await aide.interrogerBase('SELECT note FROM evaluations WHERE id = 1');
    assert.equal(Number(lignes[0].note), 16);
  });

  it('niveaux invalides (400) : critère manquant, inconnu, en double, niveau hors liste, pas une liste', async () => {
    const quatre = fabriquerNiveaux('bien');

    const manquant = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15, niveaux: quatre.slice(0, 3) });
    aide.verifierRefus(manquant, 400);
    assert.match(manquant.json.error.message, /Intégration et communication/);   // dit lequel manque

    const inconnu = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye',
      { note: 15, niveaux: quatre.concat([{ critere: 'Créativité', niveau: 'bien' }]) });
    aide.verifierRefus(inconnu, 400);
    assert.match(inconnu.json.error.message, /Créativité/);

    const doublon = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye',
      { note: 15, niveaux: quatre.concat([{ critere: LIBELLES[0], niveau: 'passable' }]) });
    aide.verifierRefus(doublon, 400);
    assert.match(doublon.json.error.message, /deux fois/);

    const horsListe = fabriquerNiveaux('bien');
    horsListe[1].niveau = 'excellent';
    const mauvaisNiveau = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15, niveaux: horsListe });
    aide.verifierRefus(mauvaisNiveau, 400);
    assert.match(mauvaisNiveau.json.error.message, /Compétences techniques/);

    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15 }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15, niveaux: 'bien' }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15, niveaux: ['bien'] }), 400);
  });

  it('Ndeye modifie la note d\'Awa (200) : nouveaux niveaux, date mise à jour, historique, étudiante prévenue', async () => {
    const avant = await aide.interrogerBase('SELECT saisie_le FROM evaluations WHERE id = 1');
    const notificationsAdminAvant = await compterNotifications(11);

    const niveaux = fabriquerNiveaux('passable');
    // l'ordre d'envoi n'a pas d'importance : on envoie les niveaux à l'envers
    const reponse = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', {
      note: 14.5,
      appreciation: '  Bon stage, à confirmer.  ',
      niveaux: niveaux.slice().reverse(),
    });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.note, 14.5);
    assert.equal(reponse.json.data.appreciation, 'Bon stage, à confirmer.');
    assert.deepEqual(reponse.json.data.niveaux.map((niveau) => niveau.critere), LIBELLES);   // renvoyés dans l'ordre du formulaire
    assert.equal(reponse.json.data.niveaux[0].niveau, 'passable');

    const apres = await aide.interrogerBase('SELECT saisie_le, saisie_par FROM evaluations WHERE id = 1');
    assert.ok(new Date(apres[0].saisie_le) > new Date(avant[0].saisie_le));
    assert.equal(apres[0].saisie_par, 9);

    const ancienNiveau = await aide.interrogerBase('SELECT COUNT(*)::int AS nombre FROM evaluation_niveaux WHERE evaluation_id = 1');
    assert.equal(ancienNiveau[0].nombre, 4);   // remplacés, pas ajoutés

    const historique = await aide.interrogerBase(
      `SELECT ancien_statut, nouveau_statut, commentaire, fait_par FROM historique
       WHERE objet = 'evaluation' AND objet_id = 1 ORDER BY id DESC LIMIT 1`
    );
    assert.equal(historique[0].ancien_statut, 'saisie');
    assert.equal(historique[0].nouveau_statut, 'modifiee');
    assert.equal(historique[0].commentaire, 'Note de stage : 14,5/20');
    assert.equal(historique[0].fait_par, 9);

    assert.match(await aide.dernierMessage(4), /Ndeye Seck a modifié votre note de stage : 14,5\/20/);
    assert.equal(await compterNotifications(11), notificationsAdminAvant);   // une modification ne prévient pas les admins
  });

  it('les bornes 0, 20 et deux décimales sont acceptées ; l\'appréciation est facultative', async () => {
    for (const note of [0, 20, 14.55]) {
      const reponse = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: note, niveaux: fabriquerNiveaux('bien') });
      aide.verifierSucces(reponse, 200);
      assert.equal(reponse.json.data.note, note);
    }
    const sansAppreciation = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye',
      { note: 12, appreciation: '   ', niveaux: fabriquerNiveaux('bien') });
    aide.verifierSucces(sansAppreciation, 200);
    assert.equal(sansAppreciation.json.data.appreciation, null);
  });

  it('mauvais rôle (403) : encadrant, étudiant, admin', async () => {
    for (const qui of ['mamadou', 'awa', 'adminInformatique']) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', qui, { note: 15, niveaux: fabriquerNiveaux('bien') }), 403);
    }
  });

  it('le stage d\'un autre maître de stage (404)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'babacar', { note: 15, niveaux: fabriquerNiveaux('bien') }), 404);
  });

  it('stage clôturé (409) et stage seulement déclaré (409)', async () => {
    const cloture = await aide.appeler('PUT', '/api/evaluations/11/note-stage', 'babacar', { note: 15, niveaux: fabriquerNiveaux('bien') });
    aide.verifierRefus(cloture, 409);
    assert.match(cloture.json.error.message, /clôturé/);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/5/note-stage', 'babacar', { note: 15 }), 409);
  });

  it('identifiant invalide (400), inexistant (404), sans jeton (401)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/abc/note-stage', 'ndeye', { note: 15 }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/999/note-stage', 'ndeye', { note: 15 }), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', null, { note: 15 }), 401);
  });
});

// ===================== NOTE DE STAGE : CRÉER =====================

describe('Étape 11c : créer la note de stage (PUT /:stageId/note-stage)', () => {
  before(() => aide.reinitialiserBase());

  it('Lamine saisit la note de Cheikh : 201, historique « saisie », étudiant prévenu, admins pas encore', async () => {
    const notificationsAdminAvant = await compterNotifications(11);

    const reponse = await aide.appeler('PUT', '/api/evaluations/9/note-stage', 'lamine', {
      note: 15,
      appreciation: 'Un stagiaire motivé.',
      niveaux: fabriquerNiveaux('bien'),
    });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.note, 15);
    assert.equal(reponse.json.data.saisie_par_nom, 'Lamine Thiam');
    assert.equal(reponse.json.data.niveaux.length, 4);

    const historique = await aide.interrogerBase(
      `SELECT ancien_statut, nouveau_statut, commentaire, fait_par FROM historique
       WHERE stage_id = 9 AND objet = 'evaluation' ORDER BY id DESC LIMIT 1`
    );
    assert.equal(historique[0].ancien_statut, null);
    assert.equal(historique[0].nouveau_statut, 'saisie');
    assert.equal(historique[0].commentaire, 'Note de stage : 15/20');
    assert.equal(historique[0].fait_par, 8);

    assert.match(await aide.dernierMessage(3), /Lamine Thiam a saisi votre note de stage : 15\/20/);
    assert.equal(await compterNotifications(11), notificationsAdminAvant);   // une seule note : la soutenance n'est pas encore possible
  });

  it('Cheikh la voit tout de suite', async () => {
    const reponse = await aide.appeler('GET', '/api/evaluations/9', 'cheikh');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.note_stage.note, 15);
    assert.equal(reponse.json.data.note_rapport, null);
  });

  it('un deuxième envoi modifie la note au lieu d\'en créer une autre (200)', async () => {
    const reponse = await aide.appeler('PUT', '/api/evaluations/9/note-stage', 'lamine', { note: 16, niveaux: fabriquerNiveaux('tres_bien') });
    aide.verifierSucces(reponse, 200);
    const lignes = await aide.interrogerBase(`SELECT COUNT(*)::int AS nombre FROM evaluations WHERE stage_id = 9 AND type = 'stage'`);
    assert.equal(lignes[0].nombre, 1);
  });
});

describe('Étape 11d : un département sans critères n\'est jamais bloqué', () => {
  before(() => aide.reinitialiserBase());

  it('Gestion : la note sans niveaux est acceptée (201) ; avec des niveaux elle est refusée (400)', async () => {
    await aide.interrogerBase(`UPDATE stages SET statut = 'en_cours' WHERE id = 5`);

    const avecNiveaux = await aide.appeler('PUT', '/api/evaluations/5/note-stage', 'babacar',
      { note: 12, niveaux: [{ critere: 'Ponctualité', niveau: 'bien' }] });
    aide.verifierRefus(avecNiveaux, 400);
    assert.match(avecNiveaux.json.error.message, /aucun critère/);

    const sansNiveaux = await aide.appeler('PUT', '/api/evaluations/5/note-stage', 'babacar', { note: 12, appreciation: 'Sérieux.' });
    aide.verifierSucces(sansNiveaux, 201);
    assert.deepEqual(sansNiveaux.json.data.niveaux, []);

    const lecture = await aide.appeler('GET', '/api/evaluations/5', 'ibrahima');
    assert.equal(lecture.json.data.note_stage.note, 12);
    assert.deepEqual(lecture.json.data.criteres, []);
  });
});

// ===================== NOTE DE RAPPORT =====================

describe('Étape 11e : la note de rapport (PUT /:stageId/note-rapport)', () => {
  before(() => aide.reinitialiserBase());

  it('tant que le rapport final n\'est pas validé : 409 (Cheikh)', async () => {
    const reponse = await aide.appeler('PUT', '/api/evaluations/9/note-rapport', 'mamadou', { note: 14 });
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /rapport final/);
  });

  it('mauvais rôle (403) : maître de stage, étudiant, admin', async () => {
    for (const qui of ['ndeye', 'awa', 'adminInformatique']) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-rapport', qui, { note: 14 }), 403);
    }
  });

  it('un encadrant qui n\'encadre pas ce stage (404)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-rapport', 'aissatou', { note: 14 }), 404);
  });

  it('stage clôturé (409)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/11/note-rapport', 'mamadou', { note: 14 }), 409);
  });

  it('note invalide (400) : 21, texte, trop de décimales', async () => {
    for (const note of [21, '15', 15.555, -2]) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-rapport', 'mamadou', { note: note }), 400);
    }
  });

  it('Mamadou modifie la note de rapport d\'Awa (200), sans niveaux : les niveaux envoyés sont ignorés', async () => {
    const reponse = await aide.appeler('PUT', '/api/evaluations/10/note-rapport', 'mamadou', {
      note: 15,
      niveaux: fabriquerNiveaux('bien'),
    });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.note, 15);
    assert.equal(reponse.json.data.appreciation, null);   // l'appréciation est facultative
    assert.equal('niveaux' in reponse.json.data, false);

    const niveaux = await aide.interrogerBase('SELECT COUNT(*)::int AS nombre FROM evaluation_niveaux WHERE evaluation_id = 2');
    assert.equal(niveaux[0].nombre, 0);

    const historique = await aide.interrogerBase(
      `SELECT nouveau_statut, commentaire FROM historique WHERE objet = 'evaluation' AND objet_id = 2 ORDER BY id DESC LIMIT 1`
    );
    assert.equal(historique[0].nouveau_statut, 'modifiee');
    assert.equal(historique[0].commentaire, 'Note de rapport : 15/20');
    assert.match(await aide.dernierMessage(4), /Mamadou Diagne a modifié votre note de rapport : 15\/20/);
  });

  it('identifiant invalide (400), inexistant (404), sans jeton (401)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/abc/note-rapport', 'mamadou', { note: 14 }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/999/note-rapport', 'mamadou', { note: 14 }), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-rapport', null, { note: 14 }), 401);
  });
});

describe('Étape 11f : les deux notes saisies préviennent les admins', () => {
  before(() => aide.reinitialiserBase());

  it('à la création de la deuxième note, les admins du département sont prévenus', async () => {
    await aide.interrogerBase(`UPDATE jalons SET statut = 'valide' WHERE id = 2`);   // le rapport final de Cheikh est validé
    const avant = await compterNotifications(11);
    const avantAutreDepartement = await compterNotifications(20);

    aide.verifierSucces(await aide.appeler('PUT', '/api/evaluations/9/note-stage', 'lamine', { note: 15, niveaux: fabriquerNiveaux('bien') }), 201);
    assert.equal(await compterNotifications(11), avant);   // la première note ne prévient pas

    aide.verifierSucces(await aide.appeler('PUT', '/api/evaluations/9/note-rapport', 'mamadou', { note: 13 }), 201);
    assert.equal(await compterNotifications(11), avant + 1);
    const message = await aide.dernierMessage(11);
    assert.match(message, /Les deux notes de Cheikh Faye sont saisies/);

    const lien = await aide.interrogerBase('SELECT lien FROM notifications WHERE utilisateur_id = 11 ORDER BY id DESC LIMIT 1');
    assert.equal(lien[0].lien, 'admin.html#soutenances');

    // l'admin d'un autre département n'est pas prévenu
    assert.equal(await compterNotifications(20), avantAutreDepartement);

    // modifier une note existante ne prévient plus personne côté admin
    aide.verifierSucces(await aide.appeler('PUT', '/api/evaluations/9/note-rapport', 'mamadou', { note: 14 }), 200);
    assert.equal(await compterNotifications(11), avant + 1);

    const lecture = await aide.appeler('GET', '/api/evaluations/9', 'cheikh');
    assert.equal(lecture.json.data.note_stage.note, 15);
    assert.equal(lecture.json.data.note_rapport.note, 14);
  });
});

// ===================== À TRAITER =====================

describe('Étape 11g : les notes à saisir (GET /api/evaluations/a-traiter)', () => {
  before(() => aide.reinitialiserBase());

  it('au départ, rien à saisir : Awa a ses deux notes, Cheikh est encore en stage', async () => {
    for (const qui of ['ndeye', 'lamine', 'babacar', 'mamadou']) {
      const reponse = await aide.appeler('GET', '/api/evaluations/a-traiter', qui);
      aide.verifierSucces(reponse, 200);
      assert.deepEqual(reponse.json.data, [], 'Pas vide pour ' + qui);
    }
  });

  it('maître de stage : le stage apparaît à la date de fin, puis disparaît une fois la note saisie', async () => {
    await aide.interrogerBase(`UPDATE conventions SET date_fin = CURRENT_DATE - 1 WHERE stage_id = 9`);

    const avant = await aide.appeler('GET', '/api/evaluations/a-traiter', 'lamine');
    aide.verifierSucces(avant, 200);
    assert.equal(avant.json.data.length, 1);
    const ligne = avant.json.data[0];
    assert.equal(ligne.stage_id, 9);
    assert.equal(ligne.etudiant_nom, 'Faye');
    assert.equal(ligne.etudiant_prenom, 'Cheikh');
    assert.equal(ligne.entreprise, 'Teranga Digital');
    assert.match(ligne.date_fin, /^\d{4}-\d{2}-\d{2}$/);

    aide.verifierSucces(await aide.appeler('PUT', '/api/evaluations/9/note-stage', 'lamine', { note: 15, niveaux: fabriquerNiveaux('bien') }), 201);
    const apres = await aide.appeler('GET', '/api/evaluations/a-traiter', 'lamine');
    assert.deepEqual(apres.json.data, []);
  });

  it('encadrant : le stage apparaît quand le rapport final est validé, puis disparaît une fois la note saisie', async () => {
    await aide.interrogerBase(`UPDATE jalons SET statut = 'valide' WHERE id = 2`);

    const avant = await aide.appeler('GET', '/api/evaluations/a-traiter', 'mamadou');
    aide.verifierSucces(avant, 200);
    assert.deepEqual(avant.json.data.map((ligne) => ligne.stage_id), [9]);

    aide.verifierSucces(await aide.appeler('PUT', '/api/evaluations/9/note-rapport', 'mamadou', { note: 13 }), 201);
    const apres = await aide.appeler('GET', '/api/evaluations/a-traiter', 'mamadou');
    assert.deepEqual(apres.json.data, []);
  });

  it('étudiant et admin : 403 ; sans jeton : 401 ; « a-traiter » n\'est pas pris pour un identifiant', async () => {
    aide.verifierRefus(await aide.appeler('GET', '/api/evaluations/a-traiter', 'awa'), 403);
    aide.verifierRefus(await aide.appeler('GET', '/api/evaluations/a-traiter', 'adminInformatique'), 403);
    aide.verifierRefus(await aide.appeler('GET', '/api/evaluations/a-traiter', null), 401);
  });
});

// ===================== CAS PARTICULIERS =====================

describe('Étape 11h : double clic et critère supprimé', () => {
  before(() => aide.reinitialiserBase());

  it('deux saisies en même temps de la première note : jamais d\'erreur 500, une seule note en base', async () => {
    const corps = { note: 15, niveaux: fabriquerNiveaux('bien') };
    const reponses = await Promise.all([
      aide.appeler('PUT', '/api/evaluations/9/note-stage', 'lamine', corps),
      aide.appeler('PUT', '/api/evaluations/9/note-stage', 'lamine', corps),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut);
    assert.ok(statuts.includes(201), 'Aucune création : ' + statuts);
    for (const statut of statuts) {
      assert.ok([200, 201, 409].includes(statut), 'Statut inattendu : ' + statut);
    }
    const lignes = await aide.interrogerBase(`SELECT COUNT(*)::int AS nombre FROM evaluations WHERE stage_id = 9 AND type = 'stage'`);
    assert.equal(lignes[0].nombre, 1);
    const niveaux = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM evaluation_niveaux n JOIN evaluations e ON e.id = n.evaluation_id WHERE e.stage_id = 9`
    );
    assert.equal(niveaux[0].nombre, 4);
  });

  it('un critère supprimé ensuite reste affiché dans l\'évaluation déjà faite', async () => {
    aide.verifierSucces(await aide.appeler('DELETE', '/api/criteres/2', 'adminInformatique'), 200);

    const reponse = await aide.appeler('GET', '/api/evaluations/10', 'awa');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.criteres.length, 3);   // le formulaire n'a plus que 3 critères
    const libelles = reponse.json.data.note_stage.niveaux.map((niveau) => niveau.critere);
    assert.equal(libelles.length, 4);                      // mais la note d'Awa garde ses 4 niveaux
    assert.equal(libelles[3], 'Compétences techniques');   // le critère supprimé passe en dernier
  });
});