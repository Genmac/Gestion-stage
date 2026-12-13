// tests/conventions/etape11-evaluations.js
// Étape 11 : les deux notes de fin de stage (revues le 12 décembre) :
//   - la note de stage du maître de stage : critères du département + critères ajoutés, missions réalisées ;
//   - la note du jury, saisie par l'encadrant après la soutenance : titre décerné, mention calculée.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

// Les 6 critères du département Informatique, dans l'ordre du seed
const LIBELLES = [
  'Assiduité et ponctualité',
  'Comportement',
  'Intégration dans le milieu professionnel',
  'Relations avec les collègues',
  'Compétences techniques',
  'Autonomie et initiative',
];

// Un niveau pour chacun des 6 critères, tous au même niveau
function fabriquerNiveaux(niveau) {
  return LIBELLES.map((libelle) => ({ critere: libelle, niveau: niveau }));
}

function compterNotifications(utilisateurId) {
  return aide.interrogerBase(
    'SELECT COUNT(*)::int AS nombre FROM notifications WHERE utilisateur_id = $1',
    [utilisateurId]
  ).then((lignes) => lignes[0].nombre);
}

// La soutenance d'Awa (stage 10) est planifiée dans 7 jours dans le seed : la note du jury
// demande une soutenance réalisée.
function marquerSoutenanceRealisee(stageId) {
  return aide.interrogerBase(`UPDATE soutenances SET statut = 'realisee' WHERE stage_id = $1`, [stageId]);
}

// ===================== LIRE =====================

describe('Étape 11a : lire les notes (GET /api/evaluations/:stageId)', () => {
  before(() => aide.reinitialiserBase());

  it('Awa voit sa note de stage : critères, niveaux dans l\'ordre (avec le critère ajouté), missions, auteur', async () => {
    const reponse = await aide.appeler('GET', '/api/evaluations/10', 'awa');
    aide.verifierSucces(reponse, 200);
    const donnees = reponse.json.data;

    assert.deepEqual(donnees.criteres.map((critere) => critere.libelle), LIBELLES);

    const noteStage = donnees.note_stage;
    assert.equal(noteStage.note, 16);
    assert.equal(noteStage.saisie_par_nom, 'Ndeye Seck');
    assert.match(noteStage.appreciation, /Stagiaire sérieuse/);
    assert.match(noteStage.missions_realisees, /application mobile/);
    assert.deepEqual(noteStage.niveaux.map((niveau) => niveau.critere), LIBELLES.concat(['Rigueur de la documentation']));
    assert.equal(noteStage.niveaux[0].niveau, 'tres_bien');
    assert.equal(noteStage.niveaux[0].ajoute, false);
    assert.equal(noteStage.niveaux[6].ajoute, true);   // ajouté par le maître de stage pour cette fiche
    assert.equal('mention' in noteStage, false);         // la mention ne concerne que la note du jury

    assert.equal(donnees.note_jury, null);               // sa soutenance n'a pas encore eu lieu
    assert.equal('note_rapport' in donnees, false);      // la note de rapport n'existe plus
  });

  it('la note du jury de Moussa (lue par son encadrant), avec le titre décerné et la mention calculée', async () => {
    const reponse = await aide.appeler('GET', '/api/evaluations/11', 'mamadou');
    aide.verifierSucces(reponse, 200);
    const noteJury = reponse.json.data.note_jury;
    assert.equal(noteJury.note, 14.5);
    assert.equal(noteJury.mention, 'Bien');
    assert.equal(noteJury.titre_decerne, 'Licence en informatique, parcours génie logiciel');
    assert.equal(noteJury.saisie_par_nom, 'Mamadou Diagne');
    assert.equal('niveaux' in noteJury, false);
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
    assert.equal(reponse.json.data.note_jury, null);
    assert.equal(reponse.json.data.criteres.length, 6);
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

  it('les refus ne changent rien en base (note, appréciation, missions, niveaux)', async () => {
    const corpsInvalides = [
      { note: 21, niveaux: fabriquerNiveaux('bien') },
      { note: -1, niveaux: fabriquerNiveaux('bien') },
      { note: '15', niveaux: fabriquerNiveaux('bien') },
      { note: 15.555, niveaux: fabriquerNiveaux('bien') },
      { note: null, niveaux: fabriquerNiveaux('bien') },
      { niveaux: fabriquerNiveaux('bien') },
      { note: 15, appreciation: 123, niveaux: fabriquerNiveaux('bien') },
      { note: 15, appreciation: 'x'.repeat(2001), niveaux: fabriquerNiveaux('bien') },
      { note: 15, missions_realisees: 42, niveaux: fabriquerNiveaux('bien') },
      { note: 15, missions_realisees: 'x'.repeat(4001), niveaux: fabriquerNiveaux('bien') },
    ];
    for (const corps of corpsInvalides) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', corps), 400);
    }
    const lignes = await aide.interrogerBase('SELECT note FROM evaluations WHERE id = 1');
    assert.equal(Number(lignes[0].note), 16);
  });

  it('niveaux invalides (400) : critère du département manquant, en double, niveau hors liste, libellé vide, pas une liste', async () => {
    const six = fabriquerNiveaux('bien');

    const manquant = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15, niveaux: six.slice(0, 5) });
    aide.verifierRefus(manquant, 400);
    assert.match(manquant.json.error.message, /Autonomie et initiative/);   // dit lequel manque

    const doublon = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye',
      { note: 15, niveaux: six.concat([{ critere: LIBELLES[0], niveau: 'passable' }]) });
    aide.verifierRefus(doublon, 400);
    assert.match(doublon.json.error.message, /deux fois/);

    const horsListe = fabriquerNiveaux('bien');
    horsListe[1].niveau = 'excellent';
    const mauvaisNiveau = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15, niveaux: horsListe });
    aide.verifierRefus(mauvaisNiveau, 400);
    assert.match(mauvaisNiveau.json.error.message, /Comportement/);

    const libelleVide = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye',
      { note: 15, niveaux: six.concat([{ critere: '   ', niveau: 'bien' }]) });
    aide.verifierRefus(libelleVide, 400);

    const libelleTropLong = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye',
      { note: 15, niveaux: six.concat([{ critere: 'x'.repeat(101), niveau: 'bien' }]) });
    aide.verifierRefus(libelleTropLong, 400);

    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15 }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15, niveaux: 'bien' }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: 15, niveaux: ['bien'] }), 400);
  });

  it('critères ajoutés par le maître de stage : acceptés à la fin de la fiche, 10 au plus', async () => {
    const ajouts = [
      { critere: 'Créativité', niveau: 'tres_bien' },
      { critere: 'Prise de parole', niveau: 'assez_bien' },
    ];
    // envoyés AVANT les critères du département : ils sont quand même rangés après
    const reponse = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye',
      { note: 15, niveaux: ajouts.concat(fabriquerNiveaux('bien')) });
    aide.verifierSucces(reponse, 200);
    const niveaux = reponse.json.data.niveaux;
    assert.deepEqual(niveaux.map((niveau) => niveau.critere), LIBELLES.concat(['Créativité', 'Prise de parole']));
    assert.equal(niveaux[6].ajoute, true);
    assert.equal(niveaux[7].niveau, 'assez_bien');

    const onze = [];
    for (let numero = 1; numero <= 11; numero = numero + 1) {
      onze.push({ critere: 'Critère ajouté ' + numero, niveau: 'bien' });
    }
    const tropDAjouts = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye',
      { note: 15, niveaux: fabriquerNiveaux('bien').concat(onze) });
    aide.verifierRefus(tropDAjouts, 400);
    assert.match(tropDAjouts.json.error.message, /au plus 10/);
  });

  it('Ndeye modifie la note d\'Awa (200) : nouveaux niveaux, missions, date mise à jour, historique, étudiante prévenue', async () => {
    const avant = await aide.interrogerBase('SELECT saisie_le FROM evaluations WHERE id = 1');
    const notificationsAdminAvant = await compterNotifications(11);

    const niveaux = fabriquerNiveaux('passable');
    // l'ordre d'envoi n'a pas d'importance : on envoie les niveaux à l'envers
    const reponse = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', {
      note: 14.5,
      appreciation: '  Bon stage, à confirmer.  ',
      missions_realisees: '  Refonte du site vitrine.  ',
      niveaux: niveaux.slice().reverse(),
    });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.note, 14.5);
    assert.equal(reponse.json.data.appreciation, 'Bon stage, à confirmer.');
    assert.equal(reponse.json.data.missions_realisees, 'Refonte du site vitrine.');
    assert.deepEqual(reponse.json.data.niveaux.map((niveau) => niveau.critere), LIBELLES);   // renvoyés dans l'ordre du formulaire
    assert.equal(reponse.json.data.niveaux[0].niveau, 'passable');

    const apres = await aide.interrogerBase('SELECT saisie_le, saisie_par FROM evaluations WHERE id = 1');
    assert.ok(new Date(apres[0].saisie_le) > new Date(avant[0].saisie_le));
    assert.equal(apres[0].saisie_par, 9);

    const nombreNiveaux = await aide.interrogerBase('SELECT COUNT(*)::int AS nombre FROM evaluation_niveaux WHERE evaluation_id = 1');
    assert.equal(nombreNiveaux[0].nombre, 6);   // remplacés, pas ajoutés (les critères ajoutés avant ont disparu)

    const historique = await aide.interrogerBase(
      `SELECT ancien_statut, nouveau_statut, commentaire, fait_par FROM historique
       WHERE objet = 'evaluation' AND objet_id = 1 ORDER BY id DESC LIMIT 1`
    );
    assert.equal(historique[0].ancien_statut, 'saisie');
    assert.equal(historique[0].nouveau_statut, 'modifiee');
    assert.equal(historique[0].commentaire, 'Note de stage : 14,5/20');
    assert.equal(historique[0].fait_par, 9);

    assert.match(await aide.dernierMessage(4), /Ndeye Seck a modifié votre note de stage : 14,5\/20/);
    assert.equal(await compterNotifications(11), notificationsAdminAvant);   // la note de stage ne prévient pas les admins
  });

  it('les bornes 0, 20 et deux décimales sont acceptées ; appréciation et missions sont facultatives', async () => {
    for (const note of [0, 20, 14.55]) {
      const reponse = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye', { note: note, niveaux: fabriquerNiveaux('bien') });
      aide.verifierSucces(reponse, 200);
      assert.equal(reponse.json.data.note, note);
    }
    const sansTexte = await aide.appeler('PUT', '/api/evaluations/10/note-stage', 'ndeye',
      { note: 12, appreciation: '   ', missions_realisees: '', niveaux: fabriquerNiveaux('bien') });
    aide.verifierSucces(sansTexte, 200);
    assert.equal(sansTexte.json.data.appreciation, null);
    assert.equal(sansTexte.json.data.missions_realisees, null);
  });

  it('mauvais rôle (403) : encadrant, étudiant, admin « ALL » (il consulte seulement)', async () => {
    for (const qui of ['mamadou', 'awa', 'adminTous']) {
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

  it('Lamine saisit la note de Cheikh : 201, historique « saisie », étudiant prévenu, admins non', async () => {
    const notificationsAdminAvant = await compterNotifications(11);

    const reponse = await aide.appeler('PUT', '/api/evaluations/9/note-stage', 'lamine', {
      note: 15,
      appreciation: 'Un stagiaire motivé.',
      missions_realisees: 'Mise en place de l\'intégration continue.',
      niveaux: fabriquerNiveaux('bien'),
    });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.note, 15);
    assert.equal(reponse.json.data.saisie_par_nom, 'Lamine Thiam');
    assert.equal(reponse.json.data.niveaux.length, 6);
    assert.equal(reponse.json.data.missions_realisees, 'Mise en place de l\'intégration continue.');

    const historique = await aide.interrogerBase(
      `SELECT ancien_statut, nouveau_statut, commentaire, fait_par FROM historique
       WHERE stage_id = 9 AND objet = 'evaluation' ORDER BY id DESC LIMIT 1`
    );
    assert.equal(historique[0].ancien_statut, null);
    assert.equal(historique[0].nouveau_statut, 'saisie');
    assert.equal(historique[0].commentaire, 'Note de stage : 15/20');
    assert.equal(historique[0].fait_par, 8);

    assert.match(await aide.dernierMessage(3), /Lamine Thiam a saisi votre note de stage : 15\/20/);
    assert.equal(await compterNotifications(11), notificationsAdminAvant);
  });

  it('Cheikh la voit tout de suite', async () => {
    const reponse = await aide.appeler('GET', '/api/evaluations/9', 'cheikh');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.note_stage.note, 15);
    assert.equal(reponse.json.data.note_jury, null);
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

  it('Gestion : la note sans niveaux est acceptée (201), et le maître de stage peut ajouter ses critères', async () => {
    await aide.interrogerBase(`UPDATE stages SET statut = 'en_cours' WHERE id = 5`);

    const sansNiveaux = await aide.appeler('PUT', '/api/evaluations/5/note-stage', 'babacar', { note: 12, appreciation: 'Sérieux.' });
    aide.verifierSucces(sansNiveaux, 201);
    assert.deepEqual(sansNiveaux.json.data.niveaux, []);

    const avecAjout = await aide.appeler('PUT', '/api/evaluations/5/note-stage', 'babacar',
      { note: 12, niveaux: [{ critere: 'Ponctualité', niveau: 'bien' }] });
    aide.verifierSucces(avecAjout, 200);
    assert.equal(avecAjout.json.data.niveaux.length, 1);
    assert.equal(avecAjout.json.data.niveaux[0].ajoute, true);

    const lecture = await aide.appeler('GET', '/api/evaluations/5', 'ibrahima');
    assert.equal(lecture.json.data.note_stage.note, 12);
    assert.deepEqual(lecture.json.data.criteres, []);
  });
});

// ===================== NOTE DU JURY =====================

describe('Étape 11e : la note du jury (PUT /:stageId/note-jury)', () => {
  before(() => aide.reinitialiserBase());

  it('tant que la soutenance n\'est pas réalisée : 409 (Awa : planifiée ; Cheikh : pas de soutenance)', async () => {
    const awa = await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: 14 });
    aide.verifierRefus(awa, 409);
    assert.match(awa.json.error.message, /soutenance/);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/9/note-jury', 'mamadou', { note: 14 }), 409);
  });

  it('mauvais rôle (403) : maître de stage, étudiant, admin « ALL » (il consulte seulement)', async () => {
    await marquerSoutenanceRealisee(10);
    for (const qui of ['ndeye', 'awa', 'adminTous']) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-jury', qui, { note: 14 }), 403);
    }
  });

  it('un encadrant qui n\'encadre pas ce stage (404)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'aissatou', { note: 14 }), 404);
  });

  it('stage clôturé (409)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/11/note-jury', 'mamadou', { note: 14 }), 409);
  });

  it('champs invalides (400) : note, appréciation, titre', async () => {
    for (const note of [21, '15', 15.555, -2]) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: note }), 400);
    }
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: 14, titre_decerne: 3 }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: 14, titre_decerne: 'x'.repeat(301) }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: 14, appreciation: [] }), 400);
  });

  it('Mamadou saisit la note du jury d\'Awa (201) : titre, mention, historique', async () => {
    const reponse = await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', {
      note: 16.5,
      appreciation: 'Très bonne soutenance.',
      titre_decerne: '  Licence en informatique  ',
      missions_realisees: 'ignoré : ce champ appartient à la note de stage',
      niveaux: fabriquerNiveaux('bien'),
    });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.note, 16.5);
    assert.equal(reponse.json.data.mention, 'Très bien');
    assert.equal(reponse.json.data.titre_decerne, 'Licence en informatique');
    assert.equal('niveaux' in reponse.json.data, false);
    assert.equal('missions_realisees' in reponse.json.data, false);

    const lignes = await aide.interrogerBase(
      `SELECT id, missions_realisees FROM evaluations WHERE stage_id = 10 AND type = 'jury'`
    );
    assert.equal(lignes[0].missions_realisees, null);
    const niveaux = await aide.interrogerBase('SELECT COUNT(*)::int AS nombre FROM evaluation_niveaux WHERE evaluation_id = $1', [lignes[0].id]);
    assert.equal(niveaux[0].nombre, 0);

    const historique = await aide.interrogerBase(
      `SELECT nouveau_statut, commentaire FROM historique WHERE objet = 'evaluation' AND objet_id = $1 ORDER BY id DESC LIMIT 1`,
      [lignes[0].id]
    );
    assert.equal(historique[0].nouveau_statut, 'saisie');
    assert.equal(historique[0].commentaire, 'Note du jury : 16,5/20');
  });

  it('la mention suit la note : Excellent, Très bien, Bien, Assez bien, Passable, Ajourné', async () => {
    const attendues = [
      [20, 'Excellent'], [18, 'Excellent'], [17.99, 'Très bien'], [16, 'Très bien'], [14, 'Bien'],
      [12, 'Assez bien'], [10, 'Passable'], [9.99, 'Ajourné'], [0, 'Ajourné'],
    ];
    for (const [note, mention] of attendues) {
      const reponse = await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: note });
      aide.verifierSucces(reponse, 200);
      assert.equal(reponse.json.data.mention, mention, 'Mauvaise mention pour ' + note);
    }
  });

  it('identifiant invalide (400), inexistant (404), sans jeton (401) ; l\'ancienne route note-rapport n\'existe plus', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/abc/note-jury', 'mamadou', { note: 14 }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/999/note-jury', 'mamadou', { note: 14 }), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-jury', null, { note: 14 }), 401);
    aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/10/note-rapport', 'mamadou', { note: 14 }), 404);
  });
});

describe('Étape 11f : qui est prévenu de la note du jury', () => {
  before(() => aide.reinitialiserBase());

  it('l\'étudiante et le maître de stage à chaque saisie ; les admins du département à la première seulement', async () => {
    await marquerSoutenanceRealisee(10);
    const adminAvant = await compterNotifications(11);
    const autreDepartementAvant = await compterNotifications(20);
    const maitreAvant = await compterNotifications(9);

    aide.verifierSucces(await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: 13 }), 201);
    assert.match(await aide.dernierMessage(4), /Mamadou Diagne a saisi votre note du jury : 13\/20/);
    assert.match(await aide.dernierMessage(9), /note du jury : 13\/20 de Awa Diop/);
    assert.equal(await compterNotifications(9), maitreAvant + 1);
    assert.equal(await compterNotifications(11), adminAvant + 1);
    assert.match(await aide.dernierMessage(11), /La note du jury de Awa Diop est saisie : le stage peut être clôturé/);

    const lien = await aide.interrogerBase('SELECT lien FROM notifications WHERE utilisateur_id = 11 ORDER BY id DESC LIMIT 1');
    assert.equal(lien[0].lien, 'admin.html#stages');

    // l'admin d'un autre département n'est pas prévenu
    assert.equal(await compterNotifications(20), autreDepartementAvant);

    // une modification prévient encore l'étudiante et le maître de stage, mais plus les admins
    aide.verifierSucces(await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: 14 }), 200);
    assert.match(await aide.dernierMessage(4), /a modifié votre note du jury : 14\/20/);
    assert.equal(await compterNotifications(9), maitreAvant + 2);
    assert.equal(await compterNotifications(11), adminAvant + 1);
  });
});

// ===================== À TRAITER =====================

describe('Étape 11g : les notes à saisir (GET /api/evaluations/a-traiter)', () => {
  before(() => aide.reinitialiserBase());

  it('au départ, rien à saisir : Awa a sa note de stage et sa soutenance n\'a pas eu lieu, Cheikh est encore en stage', async () => {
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

  it('encadrant : le stage apparaît quand la soutenance est réalisée, puis disparaît une fois la note du jury saisie', async () => {
    await marquerSoutenanceRealisee(10);

    const avant = await aide.appeler('GET', '/api/evaluations/a-traiter', 'mamadou');
    aide.verifierSucces(avant, 200);
    assert.deepEqual(avant.json.data.map((ligne) => ligne.stage_id), [10]);

    aide.verifierSucces(await aide.appeler('PUT', '/api/evaluations/10/note-jury', 'mamadou', { note: 13 }), 201);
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
    assert.equal(niveaux[0].nombre, 6);
  });

  it('un critère supprimé ensuite reste affiché, à sa place, dans l\'évaluation déjà faite', async () => {
    aide.verifierSucces(await aide.appeler('DELETE', '/api/criteres/2', 'adminInformatique'), 200);

    const reponse = await aide.appeler('GET', '/api/evaluations/10', 'awa');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.criteres.length, 5);   // le formulaire n'a plus que 5 critères
    const niveaux = reponse.json.data.note_stage.niveaux;
    assert.equal(niveaux.length, 7);                      // mais la fiche d'Awa garde ses 7 niveaux
    assert.equal(niveaux[1].critere, 'Comportement');     // à la même place : la fiche signée ne bouge pas
    assert.equal(niveaux[1].ajoute, true);                // il n'est plus dans la liste du département
  });
});
