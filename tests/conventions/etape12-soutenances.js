// tests/conventions/etape12-soutenances.js
// Étape 12 : les salles et les soutenances (planifier, modifier, annuler, réaliser, annuler la réalisation),
// avec le conflit de salle.
//
// Ce que le seed donne :
//   soutenance 1 : stage 10 (Awa Diop), planifiée à J+7, Salle A101, 9 h-10 h
//   soutenance 2 : stage 11, réalisée (stage clôturé), Salle A101
//   stage 9 (Cheikh Faye) : en cours, mais pas planifiable tant que son rapport final n'est pas validé :
//   preparerStage9 le règle en SQL. (La note de rapport n'existe plus depuis le 12 décembre.)
// Chaque planification envoie aussi le jury : une liste de membres (nom, qualité).
// Comptes : adminInformatique (11), adminGestion (20), adminTous (1), mamadou (encadrant 2),
// lamine (maître de stage 8), ndeye (maître de stage 9), awa (4), cheikh (3).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

// ===================== PETITES FONCTIONS DE CE FICHIER =====================

const PRESIDENT = { nom: 'Pr Abdou Karim Ndoye', qualite: 'president' };
const RAPPORTEUR = { nom: 'Dr Coumba Sarr', qualite: 'rapporteur' };
const JURY = [PRESIDENT, RAPPORTEUR];

// La date d'aujourd'hui + N jours, vue par la base ('AAAA-MM-JJ').
async function dateDans(jours) {
  const lignes = await aide.interrogerBase(
    `SELECT to_char(CURRENT_DATE + $1::int, 'YYYY-MM-DD') AS date`,
    [jours]
  );
  return lignes[0].date;
}

// La date de la soutenance 1 du seed (J+7), lue en base plutôt que supposée.
async function dateDeLaSoutenance1() {
  const lignes = await aide.interrogerBase(`SELECT to_char(date, 'YYYY-MM-DD') AS date FROM soutenances WHERE id = 1`);
  return lignes[0].date;
}

// '2026-12-14' devient '14/12/2026' (le format des messages)
function enFrancais(date) {
  const morceaux = date.split('-');
  return morceaux[2] + '/' + morceaux[1] + '/' + morceaux[0];
}

// Rend le stage 9 planifiable : rapport final validé.
async function preparerStage9() {
  await aide.interrogerBase(`UPDATE jalons SET statut = 'valide' WHERE stage_id = 9 AND type = 'rapport_final'`);
}

// Un corps de requête valide pour planifier le stage 9 ; chaque test change ce dont il a besoin.
function corpsPlanification(date, surcharge) {
  const corps = {
    stage_id: 9, date: date, heure_debut: '10:00', heure_fin: '11:00', salle_id: 1,
    jury: JURY,
  };
  return Object.assign(corps, surcharge);
}

// Le même corps sans stage_id (pour une modification)
function corpsModification(date, surcharge) {
  const corps = {
    date: date, heure_debut: '10:00', heure_fin: '11:00', salle_id: 1,
    jury: JURY,
  };
  return Object.assign(corps, surcharge);
}

async function derniereLigneHistoriqueSoutenance(soutenanceId) {
  const lignes = await aide.interrogerBase(
    `SELECT stage_id, ancien_statut, nouveau_statut, commentaire, fait_par
     FROM historique
     WHERE objet = 'soutenance' AND objet_id = $1
     ORDER BY id DESC LIMIT 1`,
    [soutenanceId]
  );
  return lignes[0];
}

async function compterHistoriqueSoutenances() {
  const lignes = await aide.interrogerBase(`SELECT COUNT(*)::int AS nombre FROM historique WHERE objet = 'soutenance'`);
  return lignes[0].nombre;
}

async function compterSoutenancesDuStage(stageId) {
  const lignes = await aide.interrogerBase(
    'SELECT COUNT(*)::int AS nombre FROM soutenances WHERE stage_id = $1',
    [stageId]
  );
  return lignes[0].nombre;
}

function listerIdsStages(reponse) {
  return reponse.json.data.map((ligne) => ligne.stage_id).sort((a, b) => a - b);
}

// ===================== LES SALLES =====================

describe('Étape 12a : GET /api/salles', () => {
  before(() => aide.reinitialiserBase());

  it('l\'admin voit les 3 salles du seed', async () => {
    const reponse = await aide.appeler('GET', '/api/salles', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    const noms = reponse.json.data.map((salle) => salle.nom);
    assert.deepEqual(noms, ['Amphi B', 'Salle A101', 'Salle A102']);
    assert.ok(reponse.json.data[0].id);
  });

  it('étudiant, encadrant, maître de stage : 403 ; sans jeton : 401', async () => {
    for (const qui of ['cheikh', 'mamadou', 'lamine']) {
      aide.verifierRefus(await aide.appeler('GET', '/api/salles', qui), 403);
    }
    aide.verifierRefus(await aide.appeler('GET', '/api/salles', null), 401);
  });
});

// ===================== LA LECTURE =====================

describe('Étape 12b : GET /api/soutenances (chacun voit les siennes)', () => {
  before(() => aide.reinitialiserBase());

  it('Awa voit sa soutenance : salle, horaires au format HH:MM, étudiant et entreprise', async () => {
    const reponse = await aide.appeler('GET', '/api/soutenances', 'awa');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.length, 1);
    const ligne = reponse.json.data[0];
    assert.equal(ligne.id, 1);
    assert.equal(ligne.stage_id, 10);
    assert.equal(ligne.statut, 'planifiee');
    assert.equal(ligne.salle, 'Salle A101');
    assert.equal(ligne.heure_debut, '09:00');
    assert.equal(ligne.heure_fin, '10:00');
    assert.equal(ligne.etudiant_nom, 'Diop');
    assert.equal(ligne.date, await dateDeLaSoutenance1());
    assert.ok(ligne.entreprise);
  });

  it('Cheikh n\'a pas de soutenance : liste vide', async () => {
    const reponse = await aide.appeler('GET', '/api/soutenances', 'cheikh');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data, []);
  });

  it('le maître de stage et l\'encadrant du stage 10 la voient ; un autre maître de stage non', async () => {
    const ndeye = await aide.appeler('GET', '/api/soutenances', 'ndeye');
    assert.ok(ndeye.json.data.some((ligne) => ligne.id === 1));
    const mamadou = await aide.appeler('GET', '/api/soutenances', 'mamadou');
    assert.ok(mamadou.json.data.some((ligne) => ligne.id === 1));
    const babacar = await aide.appeler('GET', '/api/soutenances', 'babacar');
    assert.equal(babacar.json.data.some((ligne) => ligne.id === 1), false);
  });

  it('l\'admin Informatique la voit ; l\'admin Gestion non ; l\'admin ALL voit les trois soutenances', async () => {
    const informatique = await aide.appeler('GET', '/api/soutenances', 'adminInformatique');
    assert.ok(informatique.json.data.some((ligne) => ligne.id === 1));
    const gestion = await aide.appeler('GET', '/api/soutenances', 'adminGestion');
    assert.equal(gestion.json.data.some((ligne) => ligne.id === 1), false);
    const tous = await aide.appeler('GET', '/api/soutenances', 'adminTous');
    const ids = tous.json.data.map((ligne) => ligne.id).sort((a, b) => a - b);
    assert.deepEqual(ids, [1, 2, 3]);
  });

  it('sans jeton (401)', async () => {
    aide.verifierRefus(await aide.appeler('GET', '/api/soutenances', null), 401);
  });
});

// ===================== LES STAGES À PLANIFIER =====================

describe('Étape 12c : GET /api/soutenances/a-planifier', () => {
  before(() => aide.reinitialiserBase());

  it('au départ, ni le stage 10 (déjà planifié) ni le stage 9 (pas prêt) n\'y sont', async () => {
    const reponse = await aide.appeler('GET', '/api/soutenances/a-planifier', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    const ids = listerIdsStages(reponse);
    assert.equal(ids.includes(10), false);
    assert.equal(ids.includes(9), false);
  });

  it('une fois le rapport final validé et la note de rapport saisie, le stage 9 apparaît', async () => {
    await preparerStage9();
    const reponse = await aide.appeler('GET', '/api/soutenances/a-planifier', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.ok(listerIdsStages(reponse).includes(9));
    const ligne = reponse.json.data.find((stage) => stage.stage_id === 9);
    assert.equal(ligne.etudiant_nom, 'Faye');
    assert.equal(ligne.etudiant_prenom, 'Cheikh');
    assert.match(ligne.date_fin, /^\d{4}-\d{2}-\d{2}$/);
  });

  it('l\'admin Gestion ne voit pas un stage d\'Informatique ; l\'admin ALL le voit', async () => {
    const gestion = await aide.appeler('GET', '/api/soutenances/a-planifier', 'adminGestion');
    aide.verifierSucces(gestion, 200);
    assert.equal(listerIdsStages(gestion).includes(9), false);
    const tous = await aide.appeler('GET', '/api/soutenances/a-planifier', 'adminTous');
    assert.ok(listerIdsStages(tous).includes(9));
  });

  it('un stage dont la soutenance est annulée y revient', async () => {
    await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', {});
    const reponse = await aide.appeler('GET', '/api/soutenances/a-planifier', 'adminInformatique');
    assert.ok(listerIdsStages(reponse).includes(10));
  });

  it('étudiant, encadrant : 403 ; sans jeton : 401', async () => {
    aide.verifierRefus(await aide.appeler('GET', '/api/soutenances/a-planifier', 'cheikh'), 403);
    aide.verifierRefus(await aide.appeler('GET', '/api/soutenances/a-planifier', 'mamadou'), 403);
    aide.verifierRefus(await aide.appeler('GET', '/api/soutenances/a-planifier', null), 401);
  });
});

// ===================== PLANIFIER : LES CONDITIONS =====================

describe('Étape 12d : planifier (POST /api/soutenances), les conditions', () => {
  before(() => aide.reinitialiserBase());

  it('stage 9 pas prêt (rapport final pas validé) : 409, rien n\'est créé', async () => {
    const date = await dateDans(14);
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date));
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /rapport final/);
    assert.doesNotMatch(reponse.json.error.message, /note/);   // aucune note n'est demandée (12 décembre)
    assert.equal(await compterSoutenancesDuStage(9), 0);
  });

  it('stage clôturé (11) ou seulement déclaré (12) : 409', async () => {
    const date = await dateDans(14);
    for (const stageId of [11, 12]) {
      const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date, { stage_id: stageId }));
      aide.verifierRefus(reponse, 409);
      assert.match(reponse.json.error.message, /pas en cours/);
    }
  });

  it('le stage 10 a déjà une soutenance planifiée : 409 « modifiez-la »', async () => {
    const date = await dateDans(14);
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date, { stage_id: 10, salle_id: 2 }));
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /déjà planifiée/);
    assert.equal(await compterSoutenancesDuStage(10), 1);
  });

  it('stage_id absent, en texte, négatif ou décimal : 400', async () => {
    const date = await dateDans(14);
    for (const stageId of [undefined, '9', -1, 1.5]) {
      const corps = corpsPlanification(date, { stage_id: stageId });
      aide.verifierRefus(await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corps), 400);
    }
  });

  it('stage inexistant : 404 ; stage d\'un autre département : 404', async () => {
    await preparerStage9();
    const date = await dateDans(14);
    aide.verifierRefus(await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date, { stage_id: 999 })), 404);
    aide.verifierRefus(await aide.appeler('POST', '/api/soutenances', 'adminGestion', corpsPlanification(date)), 404);
  });

  it('étudiant, encadrant, maître de stage : 403 ; sans jeton : 401', async () => {
    const date = await dateDans(14);
    for (const qui of ['cheikh', 'mamadou', 'lamine']) {
      aide.verifierRefus(await aide.appeler('POST', '/api/soutenances', qui, corpsPlanification(date)), 403);
    }
    aide.verifierRefus(await aide.appeler('POST', '/api/soutenances', null, corpsPlanification(date)), 401);
  });
});

// ===================== PLANIFIER : LES CHAMPS =====================

describe('Étape 12e : planifier, la vérification des champs', () => {
  before(async () => {
    aide.reinitialiserBase();
    await preparerStage9();
  });

  it('date absente, mal écrite, inexistante ou dans le passé : 400', async () => {
    const hier = await dateDans(-1);
    for (const date of [undefined, '14/12/2027', '2027-02-30', 'demain', 20271214, hier]) {
      const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date));
      aide.verifierRefus(reponse, 400);
    }
  });

  it('heures absentes, mal écrites ou impossibles : 400', async () => {
    const date = await dateDans(14);
    const corpsInvalides = [
      { heure_debut: undefined },
      { heure_fin: undefined },
      { heure_debut: '9h' },
      { heure_debut: '25:00' },
      { heure_fin: '10:60' },
      { heure_debut: 900 },
    ];
    for (const surcharge of corpsInvalides) {
      const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date, surcharge));
      aide.verifierRefus(reponse, 400);
    }
  });

  it('jury : pas exactement un président, aucun rapporteur, nom ou qualité invalide, trop de membres : 400', async () => {
    const date = await dateDans(14);
    const corpsInvalides = [
      { jury: undefined },
      { jury: 'Pr Ndoye' },
      { jury: [] },
      { jury: [RAPPORTEUR] },
      { jury: [PRESIDENT, PRESIDENT, RAPPORTEUR] },
      { jury: [PRESIDENT] },
      { jury: [PRESIDENT, RAPPORTEUR, null] },
      { jury: [PRESIDENT, RAPPORTEUR, { nom: '   ', qualite: 'invite' }] },
      { jury: [PRESIDENT, RAPPORTEUR, { nom: 42, qualite: 'invite' }] },
      { jury: [PRESIDENT, RAPPORTEUR, { nom: 'x'.repeat(151), qualite: 'invite' }] },
      { jury: [PRESIDENT, RAPPORTEUR, { nom: 'Dr Fall', qualite: 'visiteur' }] },
      { jury: [PRESIDENT, ...Array(20).fill(RAPPORTEUR)] },
    ];
    for (const surcharge of corpsInvalides) {
      const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date, surcharge));
      aide.verifierRefus(reponse, 400);
      assert.match(reponse.json.error.message, /jury/);
    }
    assert.equal(await compterSoutenancesDuStage(9), 0);
  });

  it('heure de fin avant ou égale à l\'heure de début : 400', async () => {
    const date = await dateDans(14);
    for (const surcharge of [{ heure_debut: '11:00', heure_fin: '10:00' }, { heure_debut: '10:00', heure_fin: '10:00' }]) {
      const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date, surcharge));
      aide.verifierRefus(reponse, 400);
      assert.match(reponse.json.error.message, /après/);
    }
  });

  it('salle absente, en texte ou inexistante : 400', async () => {
    const date = await dateDans(14);
    for (const salleId of [undefined, '1', -1, 999]) {
      const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date, { salle_id: salleId }));
      aide.verifierRefus(reponse, 400);
    }
    assert.equal(await compterSoutenancesDuStage(9), 0);
  });

  it('une soutenance aujourd\'hui est acceptée (pas dans le passé)', async () => {
    const aujourdhui = await dateDans(0);
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(aujourdhui, { salle_id: 3 }));
    aide.verifierSucces(reponse, 201);
  });
});

// ===================== PLANIFIER : LE CONFLIT DE SALLE =====================

describe('Étape 12f : planifier, le conflit de salle', () => {
  before(async () => {
    aide.reinitialiserBase();
    await preparerStage9();
  });

  it('chevauchement partiel (9 h 30-10 h 30, même salle, même jour) : 409 avec la salle et le créneau pris', async () => {
    const jourPris = await dateDeLaSoutenance1();
    const avant = await compterHistoriqueSoutenances();
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique',
      corpsPlanification(jourPris, { heure_debut: '09:30', heure_fin: '10:30', salle_id: 1 }));
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /Salle A101/);
    assert.match(reponse.json.error.message, new RegExp(enFrancais(jourPris)));
    assert.match(reponse.json.error.message, /09:00/);
    assert.match(reponse.json.error.message, /10:00/);

    // Rien n'est écrit : ni soutenance, ni historique
    assert.equal(await compterSoutenancesDuStage(9), 0);
    assert.equal(await compterHistoriqueSoutenances(), avant);
  });

  it('chevauchement par le début (8 h 30-9 h 30), par l\'extérieur (8 h-11 h) et créneau identique : 409', async () => {
    const jourPris = await dateDeLaSoutenance1();
    const creneaux = [
      { heure_debut: '08:30', heure_fin: '09:30' },
      { heure_debut: '08:00', heure_fin: '11:00' },
      { heure_debut: '09:00', heure_fin: '10:00' },
    ];
    for (const creneau of creneaux) {
      const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique',
        corpsPlanification(jourPris, Object.assign({ salle_id: 1 }, creneau)));
      aide.verifierRefus(reponse, 409);
    }
  });

  it('la même heure dans une AUTRE salle, ou un AUTRE jour dans la même salle, ne gêne pas', async () => {
    const jourPris = await dateDeLaSoutenance1();
    const autreSalle = await aide.appeler('POST', '/api/soutenances', 'adminInformatique',
      corpsPlanification(jourPris, { heure_debut: '09:00', heure_fin: '10:00', salle_id: 2 }));
    aide.verifierSucces(autreSalle, 201);

    // On libère le stage 9 pour retenter avec un autre jour
    await aide.interrogerBase('DELETE FROM soutenances WHERE stage_id = 9');
    const autreJour = await dateDans(30);
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique',
      corpsPlanification(autreJour, { heure_debut: '09:00', heure_fin: '10:00', salle_id: 1 }));
    aide.verifierSucces(reponse, 201);
  });

  it('un créneau qui commence à l\'heure où l\'autre finit (10 h-11 h) est accepté', async () => {
    await aide.interrogerBase('DELETE FROM soutenances WHERE stage_id = 9');
    const jourPris = await dateDeLaSoutenance1();
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique',
      corpsPlanification(jourPris, { heure_debut: '10:00', heure_fin: '11:00', salle_id: 1 }));
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.heure_debut, '10:00');
  });

  it('une soutenance annulée ne bloque pas son ancien créneau', async () => {
    await aide.interrogerBase('DELETE FROM soutenances WHERE stage_id = 9');
    const jourPris = await dateDeLaSoutenance1();
    await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', {});
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique',
      corpsPlanification(jourPris, { heure_debut: '09:00', heure_fin: '10:00', salle_id: 1 }));
    aide.verifierSucces(reponse, 201);
  });
});

// ===================== PLANIFIER : LE SUCCÈS =====================

describe('Étape 12g : planifier, le succès', () => {
  before(async () => {
    aide.reinitialiserBase();
    await preparerStage9();
  });

  it('l\'admin Informatique planifie le stage 9 : 201, nouvelle ligne, historique', async () => {
    const date = await dateDans(21);
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique',
      corpsPlanification(date, { heure_debut: '14:00', heure_fin: '15:30', salle_id: 2 }));
    aide.verifierSucces(reponse, 201);
    const soutenance = reponse.json.data;
    assert.equal(soutenance.id, 4);
    assert.equal(soutenance.stage_id, 9);
    assert.equal(soutenance.statut, 'planifiee');
    assert.equal(soutenance.date, date);
    assert.equal(soutenance.heure_debut, '14:00');
    assert.equal(soutenance.heure_fin, '15:30');
    assert.equal(soutenance.salle, 'Salle A102');
    assert.equal(soutenance.etudiant_nom, 'Faye');
    // le jury : les membres saisis, puis l'encadrant et le maître de stage lus par le stage
    assert.deepEqual(soutenance.jury, JURY);
    assert.equal(soutenance.encadrant_nom, 'Mamadou Diagne');
    assert.equal(soutenance.maitre_stage_nom, 'Lamine Thiam');

    const ligne = await derniereLigneHistoriqueSoutenance(4);
    assert.equal(ligne.stage_id, 9);
    assert.equal(ligne.ancien_statut, null);
    assert.equal(ligne.nouveau_statut, 'planifiee');
    assert.equal(ligne.fait_par, 11);
    assert.match(ligne.commentaire, /Soutenance planifiée/);
  });

  it('l\'étudiant ET l\'encadrant sont prévenus, avec la date, la salle et l\'heure', async () => {
    const messageEtudiant = await aide.dernierMessage(3);
    assert.match(messageEtudiant, /Votre soutenance est planifiée le \d{2}\/\d{2}\/\d{4}, Salle A102, de 14 h à 15 h 30\./);

    const messageEncadrant = await aide.dernierMessage(2);
    assert.match(messageEncadrant, /La soutenance de Cheikh Faye est planifiée le/);

    const liens = await aide.interrogerBase(
      `SELECT lien FROM notifications WHERE utilisateur_id = ANY($1) ORDER BY id DESC LIMIT 2`,
      [[3, 2]]
    );
    const liensTries = liens.map((ligne) => ligne.lien).sort();
    assert.deepEqual(liensTries, ['encadrant.html#soutenances', 'etudiant.html#fin-de-stage']);
  });

  it('planifier une deuxième fois le même stage : 409', async () => {
    const date = await dateDans(22);
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date));
    aide.verifierRefus(reponse, 409);
    assert.equal(await compterSoutenancesDuStage(9), 1);
  });
});

describe('Étape 12h : planifier, l\'admin ALL et le double clic', () => {
  before(async () => {
    aide.reinitialiserBase();
    await preparerStage9();
  });

  it('deux planifications en même temps du même stage : une seule réussit', async () => {
    const date = await dateDans(21);
    const reponses = await Promise.all([
      aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date, { salle_id: 2 })),
      aide.appeler('POST', '/api/soutenances', 'adminInformatique', corpsPlanification(date, { salle_id: 2 })),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [201, 409]);
    assert.equal(await compterSoutenancesDuStage(9), 1);

    const lignes = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM historique WHERE objet = 'soutenance' AND stage_id = 9`
    );
    assert.equal(lignes[0].nombre, 1);
  });

  it('deux stages en même temps dans la même salle, au même créneau : un seul est accepté (le verrou de la salle)', async () => {
    // Un deuxième stage planifiable : on libère la ligne du stage 9, et on prépare le stage 10 (soutenance annulée)
    await aide.interrogerBase('DELETE FROM soutenances WHERE stage_id = 9');
    await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', {});

    const date = await dateDans(40);
    const corps9 = corpsPlanification(date, { heure_debut: '09:00', heure_fin: '10:00', salle_id: 3 });
    const corps10 = corpsPlanification(date, { stage_id: 10, heure_debut: '09:30', heure_fin: '10:30', salle_id: 3 });
    const reponses = await Promise.all([
      aide.appeler('POST', '/api/soutenances', 'adminInformatique', corps9),
      aide.appeler('POST', '/api/soutenances', 'adminInformatique', corps10),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [201, 409]);

    const lignes = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM soutenances WHERE salle_id = 3 AND date = $1 AND statut <> 'annulee'`,
      [date]
    );
    assert.equal(lignes[0].nombre, 1);
  });
});

// ===================== MODIFIER =====================

describe('Étape 12i : modifier (PUT /api/soutenances/:id)', () => {
  before(() => aide.reinitialiserBase());

  it('un autre département : 404 ; encadrant, étudiant : 403 ; sans jeton : 401', async () => {
    const date = await dateDans(14);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1', 'adminGestion', corpsModification(date)), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1', 'mamadou', corpsModification(date)), 403);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1', 'awa', corpsModification(date)), 403);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1', null, corpsModification(date)), 401);
  });

  it('identifiant invalide (400), inexistant (404)', async () => {
    const date = await dateDans(14);
    for (const identifiant of ['abc', '0', '-1', '1.5']) {
      aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/' + identifiant, 'adminInformatique', corpsModification(date)), 400);
    }
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/999', 'adminInformatique', corpsModification(date)), 404);
  });

  it('champs invalides : date passée, heures inversées, salle inconnue (400)', async () => {
    const hier = await dateDans(-1);
    const date = await dateDans(14);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique', corpsModification(hier)), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique', corpsModification(date, { heure_debut: '12:00', heure_fin: '11:00' })), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique', corpsModification(date, { salle_id: 999 })), 400);
  });

  it('une soutenance réalisée ne se modifie pas (409)', async () => {
    const date = await dateDans(14);
    const reponse = await aide.appeler('PUT', '/api/soutenances/2', 'adminInformatique', corpsModification(date));
    aide.verifierRefus(reponse, 409);
  });

  it('l\'admin Informatique modifie la soutenance 1 : 200, historique, étudiant et encadrant prévenus', async () => {
    const date = await dateDans(10);
    const nouveauJury = [
      PRESIDENT,
      { nom: '  Dr Mame Fall  ', qualite: 'rapporteur' },
      { nom: 'Dr Aliou Ba', qualite: 'rapporteur' },
      { nom: 'Mme Ndiaye', qualite: 'examinateur' },
      { nom: 'Dr Khady Sow', qualite: 'superviseur' },
      { nom: 'M. Lo', qualite: 'invite' },
    ];
    const reponse = await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique',
      corpsModification(date, { heure_debut: '11:00', heure_fin: '12:00', salle_id: 2, jury: nouveauJury }));
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.date, date);
    assert.equal(reponse.json.data.heure_debut, '11:00');
    assert.equal(reponse.json.data.salle, 'Salle A102');
    assert.equal(reponse.json.data.statut, 'planifiee');
    // le nouveau jury remplace l'ancien en entier : six membres, deux rapporteurs, noms sans espaces autour
    nouveauJury[1].nom = 'Dr Mame Fall';
    assert.deepEqual(reponse.json.data.jury, nouveauJury);

    // l'étudiante voit le même jury dans sa liste
    const liste = await aide.appeler('GET', '/api/soutenances', 'awa');
    assert.deepEqual(liste.json.data[0].jury, nouveauJury);

    const ligne = await derniereLigneHistoriqueSoutenance(1);
    assert.equal(ligne.ancien_statut, 'planifiee');
    assert.equal(ligne.nouveau_statut, 'planifiee');
    assert.match(ligne.commentaire, /Soutenance modifiée/);
    assert.equal(ligne.fait_par, 11);

    assert.match(await aide.dernierMessage(4), /Votre soutenance est modifiée le \d{2}\/\d{2}\/\d{4}, Salle A102, de 11 h à 12 h\./);
    assert.match(await aide.dernierMessage(2), /La soutenance de Awa Diop est modifiée/);
  });

  it('on peut remettre le même créneau : la soutenance ne se compare pas à elle-même', async () => {
    const lignes = await aide.interrogerBase(`SELECT to_char(date, 'YYYY-MM-DD') AS date FROM soutenances WHERE id = 1`);
    const reponse = await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique',
      corpsModification(lignes[0].date, { heure_debut: '11:00', heure_fin: '12:00', salle_id: 2 }));
    aide.verifierSucces(reponse, 200);
  });
});

describe('Étape 12j : modifier, le conflit de salle', () => {
  before(async () => {
    aide.reinitialiserBase();
    // Le stage 9 a une soutenance à côté de celle d'Awa : même jour (J+7), même salle, 10 h-11 h
    await preparerStage9();
    await aide.interrogerBase(
      `INSERT INTO soutenances (stage_id, date, heure_debut, heure_fin, salle_id)
       VALUES (9, CURRENT_DATE + 7, '10:00', '11:00', 1)`
    );
  });

  it('déplacer la soutenance 1 sur 9 h 30-10 h 30 chevauche celle du stage 9 : 409, rien ne change', async () => {
    const jourPris = await dateDeLaSoutenance1();
    const avant = await compterHistoriqueSoutenances();
    const reponse = await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique',
      corpsModification(jourPris, { heure_debut: '09:30', heure_fin: '10:30', salle_id: 1 }));
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /Salle A101/);
    assert.match(reponse.json.error.message, /10:00/);

    const lignes = await aide.interrogerBase(
      `SELECT to_char(heure_debut, 'HH24:MI') AS heure_debut FROM soutenances WHERE id = 1`
    );
    assert.equal(lignes[0].heure_debut, '09:00');
    assert.equal(await compterHistoriqueSoutenances(), avant);
  });

  it('9 h-10 h reste accepté (la soutenance du stage 9 commence à 10 h)', async () => {
    const jourPris = await dateDeLaSoutenance1();
    const reponse = await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique',
      corpsModification(jourPris, { heure_debut: '09:00', heure_fin: '10:00', salle_id: 1 }));
    aide.verifierSucces(reponse, 200);
  });

  it('même heure dans une autre salle : accepté', async () => {
    const jourPris = await dateDeLaSoutenance1();
    const reponse = await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique',
      corpsModification(jourPris, { heure_debut: '10:00', heure_fin: '11:00', salle_id: 3 }));
    aide.verifierSucces(reponse, 200);
  });
});

// ===================== ANNULER =====================

describe('Étape 12k : annuler (PUT /:id/annuler) puis replanifier', () => {
  before(() => aide.reinitialiserBase());

  it('un autre département : 404 ; encadrant : 403 ; sans jeton : 401 ; identifiant invalide : 400', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminGestion', {}), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler', 'mamadou', {}), 403);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler', null, {}), 401);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/abc/annuler', 'adminInformatique', {}), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/999/annuler', 'adminInformatique', {}), 404);
  });

  it('un motif qui n\'est pas du texte (400)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', { motif: 123 }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', { motif: 'x'.repeat(501) }), 400);
  });

  it('une soutenance réalisée ne s\'annule pas (409)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/2/annuler', 'adminInformatique', {}), 409);
  });

  it('l\'admin annule la soutenance 1 avec un motif : annulee, historique, étudiant et encadrant prévenus', async () => {
    const reponse = await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', { motif: 'Salle indisponible.' });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'annulee');

    const ligne = await derniereLigneHistoriqueSoutenance(1);
    assert.equal(ligne.ancien_statut, 'planifiee');
    assert.equal(ligne.nouveau_statut, 'annulee');
    assert.equal(ligne.commentaire, 'Salle indisponible.');
    assert.equal(ligne.fait_par, 11);

    assert.match(await aide.dernierMessage(4), /Votre soutenance est annulée \(elle était prévue le \d{2}\/\d{2}\/\d{4}, Salle A101, de 9 h à 10 h\)\./);
    assert.match(await aide.dernierMessage(2), /La soutenance de Awa Diop est annulée/);
  });

  it('annuler une deuxième fois (409)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', {}), 409);
  });

  it('on replanifie le stage 10 : la ligne annulée est RÉUTILISÉE (même id, 201), l\'historique garde la trace', async () => {
    const jourPris = await dateDeLaSoutenance1();
    const reponse = await aide.appeler('POST', '/api/soutenances', 'adminInformatique',
      corpsPlanification(jourPris, { stage_id: 10, heure_debut: '09:00', heure_fin: '10:00', jury: [{ nom: 'Pr Aïda Diallo', qualite: 'president' }, RAPPORTEUR] }));
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.id, 1);
    assert.equal(reponse.json.data.statut, 'planifiee');
    assert.deepEqual(reponse.json.data.jury, [{ nom: 'Pr Aïda Diallo', qualite: 'president' }, RAPPORTEUR]);   // le nouveau jury remplace l'ancien
    assert.equal(await compterSoutenancesDuStage(10), 1);

    const ligne = await derniereLigneHistoriqueSoutenance(1);
    assert.equal(ligne.ancien_statut, 'annulee');
    assert.equal(ligne.nouveau_statut, 'planifiee');
  });

  it('annuler sans motif : le commentaire de l\'historique est vide', async () => {
    aide.verifierSucces(await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', {}), 200);
    const ligne = await derniereLigneHistoriqueSoutenance(1);
    assert.equal(ligne.commentaire, null);
  });
});

describe('Étape 12l : deux annulations en même temps', () => {
  before(() => aide.reinitialiserBase());

  it('une seule réussit (200), l\'autre est refusée (409), une seule ligne d\'historique', async () => {
    const avant = await compterHistoriqueSoutenances();
    const reponses = await Promise.all([
      aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', {}),
      aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', {}),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [200, 409]);
    assert.equal(await compterHistoriqueSoutenances(), avant + 1);
  });
});

// ===================== RÉALISER =====================

describe('Étape 12m : réaliser (PUT /:id/realiser)', () => {
  before(() => aide.reinitialiserBase());

  it('la soutenance 1 est dans le futur : 409', async () => {
    const reponse = await aide.appeler('PUT', '/api/soutenances/1/realiser', 'adminInformatique');
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /pas encore eu lieu/);
    const lignes = await aide.interrogerBase('SELECT statut FROM soutenances WHERE id = 1');
    assert.equal(lignes[0].statut, 'planifiee');
  });

  it('un autre département ou un autre encadrant : 404 ; étudiant, maître de stage : 403 ; sans jeton : 401 ; identifiant invalide : 400', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/realiser', 'adminGestion'), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/realiser', 'aissatou'), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/realiser', 'awa'), 403);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/realiser', 'ndeye'), 403);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/realiser', null), 401);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/abc/realiser', 'adminInformatique'), 400);
  });

  it('une soutenance déjà réalisée (2) : 409', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/2/realiser', 'adminInformatique'), 409);
  });

  it('on la déplace à aujourd\'hui, puis on la réalise : 200, historique', async () => {
    const aujourdhui = await dateDans(0);
    const deplacement = await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique', corpsModification(aujourdhui, { heure_debut: '09:00', heure_fin: '10:00' }));
    aide.verifierSucces(deplacement, 200);

    const reponse = await aide.appeler('PUT', '/api/soutenances/1/realiser', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'realisee');

    const ligne = await derniereLigneHistoriqueSoutenance(1);
    assert.equal(ligne.ancien_statut, 'planifiee');
    assert.equal(ligne.nouveau_statut, 'realisee');
    assert.equal(ligne.fait_par, 11);
  });

  it('réaliser une deuxième fois (409) ; annuler une soutenance réalisée (409) ; la modifier (409)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/realiser', 'adminInformatique'), 409);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler', 'adminInformatique', {}), 409);
    const date = await dateDans(14);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique', corpsModification(date)), 409);
  });
});

// ===================== ANNULER LA RÉALISATION =====================

describe('Étape 12n : annuler la réalisation (PUT /:id/annuler-realisation)', () => {
  before(async () => {
    aide.reinitialiserBase();
    // La soutenance 1 est marquée réalisée « par erreur » : on la met à aujourd'hui puis on la réalise
    const aujourdhui = await dateDans(0);
    await aide.appeler('PUT', '/api/soutenances/1', 'adminInformatique', corpsModification(aujourdhui, { heure_debut: '09:00', heure_fin: '10:00' }));
    await aide.appeler('PUT', '/api/soutenances/1/realiser', 'adminInformatique');
  });

  it('un autre département ou un autre encadrant : 404 ; étudiant : 403 ; sans jeton : 401 ; identifiant invalide : 400', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', 'adminGestion', {}), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', 'aissatou', {}), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', 'awa', {}), 403);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', null, {}), 401);
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/abc/annuler-realisation', 'adminInformatique', {}), 400);
  });

  it('un motif qui n\'est pas du texte (400)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', 'adminInformatique', { motif: 42 }), 400);
  });

  it('le stage de la soutenance 2 est clôturé : 409 « annulez d\'abord sa clôture »', async () => {
    const reponse = await aide.appeler('PUT', '/api/soutenances/2/annuler-realisation', 'adminInformatique', {});
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /clôturé/);
    const lignes = await aide.interrogerBase('SELECT statut FROM soutenances WHERE id = 2');
    assert.equal(lignes[0].statut, 'realisee');
  });

  it('stage 10 en cours : la réalisation est annulée, avec un motif facultatif (200)', async () => {
    const reponse = await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', 'adminInformatique', { motif: 'Marquée réalisée par erreur.' });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'planifiee');

    const ligne = await derniereLigneHistoriqueSoutenance(1);
    assert.equal(ligne.ancien_statut, 'realisee');
    assert.equal(ligne.nouveau_statut, 'planifiee');
    assert.equal(ligne.commentaire, 'Marquée réalisée par erreur.');
    assert.equal(ligne.fait_par, 11);
  });

  it('une soutenance déjà planifiée : 409 ; sans motif, le commentaire est vide', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', 'adminInformatique', {}), 409);

    aide.verifierSucces(await aide.appeler('PUT', '/api/soutenances/1/realiser', 'adminInformatique'), 200);
    aide.verifierSucces(await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', 'adminInformatique', {}), 200);
    const ligne = await derniereLigneHistoriqueSoutenance(1);
    assert.equal(ligne.commentaire, null);
  });

  it('l\'encadrant du stage (Mamadou) la marque réalisée, puis revient en arrière : 200, historique à son nom', async () => {
    const realisation = await aide.appeler('PUT', '/api/soutenances/1/realiser', 'mamadou');
    aide.verifierSucces(realisation, 200);
    assert.equal(realisation.json.data.statut, 'realisee');
    let ligne = await derniereLigneHistoriqueSoutenance(1);
    assert.equal(ligne.nouveau_statut, 'realisee');
    assert.equal(ligne.fait_par, 2);

    const retour = await aide.appeler('PUT', '/api/soutenances/1/annuler-realisation', 'mamadou', { motif: 'Erreur de clic.' });
    aide.verifierSucces(retour, 200);
    assert.equal(retour.json.data.statut, 'planifiee');
    ligne = await derniereLigneHistoriqueSoutenance(1);
    assert.equal(ligne.nouveau_statut, 'planifiee');
    assert.equal(ligne.fait_par, 2);
  });
});