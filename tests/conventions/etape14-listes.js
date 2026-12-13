// tests/conventions/etape14-listes.js
// Étape 14 : les listes qui évitent un appel par stagiaire (décidé le 12 décembre, voir listes-serveur.md) :
//   - GET /api/stages donne aussi la filière, le maître de stage et le résumé de la convention ;
//   - GET /api/jalons, GET /api/visites, GET /api/evaluations : tout ce qui concerne les stages
//     que l'utilisateur peut voir, en une seule réponse.
// La règle à vérifier avant tout : chacun ne reçoit QUE les éléments de ses stages.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

// Les stages_id d'une liste, sans doublon, triés
function listerStagesDe(reponse) {
  const stageIds = [];
  for (const element of reponse.json.data) {
    if (!stageIds.includes(element.stage_id)) {
      stageIds.push(element.stage_id);
    }
  }
  return stageIds.sort((a, b) => a - b);
}

// ===================== GET /api/stages : les colonnes ajoutées =====================

describe('Étape 14a : la liste des stages suffit pour afficher une carte', () => {
  before(() => aide.reinitialiserBase());

  it('stage 9 (vu par Lamine) : filière, niveau, maître de stage avec compte, résumé de la convention', async () => {
    const reponse = await aide.appeler('GET', '/api/stages', 'lamine');
    aide.verifierSucces(reponse, 200);
    const stage = reponse.json.data.find((ligne) => ligne.id === 9);
    assert.equal(stage.etudiant_filiere, 'Ingénierie informatique');
    assert.equal(stage.etudiant_niveau, 'L3');
    assert.equal(stage.maitre_stage_id, 8);
    assert.equal(stage.maitre_stage_nom, 'Thiam');
    assert.equal(stage.maitre_stage_prenom, 'Lamine');
    assert.equal(stage.convention_id, 9);
    assert.equal(stage.convention_statut, 'validee');
    assert.match(stage.convention_date_debut, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(stage.convention_date_fin, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(stage.convention_sujet, 'Plateforme de réservation en ligne');
  });

  it('un stage sans convention : les colonnes de la convention sont null (la ligne sort quand même)', async () => {
    const reponse = await aide.appeler('GET', '/api/stages', 'adminTous');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.length, 13);
    const sansConvention = reponse.json.data.filter((ligne) => ligne.convention_id === null);
    assert.ok(sansConvention.length > 0);
    for (const ligne of sansConvention) {
      assert.equal(ligne.convention_date_debut, null);
      assert.equal(ligne.convention_sujet, null);
    }
  });
});

// ===================== GET /api/jalons =====================

describe('Étape 14b : tous les jalons de mes stages (GET /api/jalons)', () => {
  before(() => aide.reinitialiserBase());

  it('Cheikh : les 4 jalons de son stage 9, triés par date limite, avec en_retard et documents', async () => {
    const reponse = await aide.appeler('GET', '/api/jalons', 'cheikh');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(listerStagesDe(reponse), [9]);
    assert.equal(reponse.json.data.length, 4);
    const dates = reponse.json.data.map((jalon) => jalon.date_limite);
    assert.deepEqual(dates, [...dates].sort());
    assert.equal(reponse.json.data[0].en_retard, true);
    assert.deepEqual(reponse.json.data[0].documents, []);
  });

  it('Mamadou (encadrant) : les jalons de ses stages seulement, sans le chemin des fichiers', async () => {
    const reponse = await aide.appeler('GET', '/api/jalons', 'mamadou');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(listerStagesDe(reponse), [9, 10, 11, 13]);
    assert.equal(reponse.json.data.length, 13);
    const jalonAvecFichier = reponse.json.data.find((jalon) => jalon.documents.length > 0);
    assert.equal('chemin' in jalonAvecFichier.documents[0], false);
  });

  it('Lamine (maître de stage) : seulement le stage 9 ; Aïssatou et l\'admin Gestion : aucun jalon', async () => {
    const lamine = await aide.appeler('GET', '/api/jalons', 'lamine');
    assert.deepEqual(listerStagesDe(lamine), [9]);
    for (const qui of ['aissatou', 'adminGestion']) {
      const reponse = await aide.appeler('GET', '/api/jalons', qui);
      aide.verifierSucces(reponse, 200);
      assert.deepEqual(reponse.json.data, [], 'Liste non vide pour ' + qui);
    }
  });

  it('l\'admin « ALL » voit tout ; sans jeton : 401 ; /a-traiter n\'est pas pris pour un identifiant', async () => {
    const reponse = await aide.appeler('GET', '/api/jalons', 'adminTous');
    assert.equal(reponse.json.data.length, 13);
    aide.verifierRefus(await aide.appeler('GET', '/api/jalons', null), 401);
    aide.verifierSucces(await aide.appeler('GET', '/api/jalons/a-traiter', 'mamadou'), 200);
  });
});

// ===================== GET /api/visites =====================

describe('Étape 14c : toutes les visites de mes stages (GET /api/visites)', () => {
  before(() => aide.reinitialiserBase());

  it('Mamadou : les visites de ses stages (9, 10, 11), avec le nom de l\'encadrant', async () => {
    const reponse = await aide.appeler('GET', '/api/visites', 'mamadou');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(listerStagesDe(reponse), [9, 10, 11]);
    assert.equal(reponse.json.data.length, 4);
    assert.equal(reponse.json.data[0].encadrant_nom, 'Diagne');
  });

  it('Cheikh et Lamine : seulement le stage 9 ; Ndeye : seulement le stage 10', async () => {
    assert.deepEqual(listerStagesDe(await aide.appeler('GET', '/api/visites', 'cheikh')), [9]);
    assert.deepEqual(listerStagesDe(await aide.appeler('GET', '/api/visites', 'lamine')), [9]);
    assert.deepEqual(listerStagesDe(await aide.appeler('GET', '/api/visites', 'ndeye')), [10]);
  });

  it('Aïssatou : aucune visite ; sans jeton : 401', async () => {
    const reponse = await aide.appeler('GET', '/api/visites', 'aissatou');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(reponse.json.data, []);
    aide.verifierRefus(await aide.appeler('GET', '/api/visites', null), 401);
  });
});

// ===================== GET /api/evaluations =====================

describe('Étape 14d : toutes les notes de mes stages (GET /api/evaluations)', () => {
  before(() => aide.reinitialiserBase());

  it('Mamadou : les notes de ses stages, la note du jury avec sa mention, sans le détail des critères', async () => {
    const reponse = await aide.appeler('GET', '/api/evaluations', 'mamadou');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(listerStagesDe(reponse), [10, 11, 13]);
    const noteJury = reponse.json.data.find((note) => note.stage_id === 11 && note.type === 'jury');
    assert.equal(noteJury.note, 14.5);
    assert.equal(noteJury.mention, 'Bien');
    assert.equal(noteJury.titre_decerne, 'Licence en informatique, parcours génie logiciel');
    const noteStage = reponse.json.data.find((note) => note.stage_id === 10 && note.type === 'stage');
    assert.equal(noteStage.note, 16);
    assert.equal(noteStage.saisie_par_nom, 'Ndeye Seck');
    assert.equal('niveaux' in noteStage, false);
    assert.equal('mention' in noteStage, false);
  });

  it('Ndeye : seulement le stage 10 ; Cheikh et Aïssatou : aucune note', async () => {
    assert.deepEqual(listerStagesDe(await aide.appeler('GET', '/api/evaluations', 'ndeye')), [10]);
    for (const qui of ['cheikh', 'aissatou']) {
      const reponse = await aide.appeler('GET', '/api/evaluations', qui);
      aide.verifierSucces(reponse, 200);
      assert.deepEqual(reponse.json.data, [], 'Liste non vide pour ' + qui);
    }
  });

  it('sans jeton : 401 ; /a-traiter et /:stageId répondent toujours', async () => {
    aide.verifierRefus(await aide.appeler('GET', '/api/evaluations', null), 401);
    aide.verifierSucces(await aide.appeler('GET', '/api/evaluations/a-traiter', 'mamadou'), 200);
    aide.verifierSucces(await aide.appeler('GET', '/api/evaluations/10', 'mamadou'), 200);
  });
});
