// tests/conventions/etape4-etudiant.js
// Étape 4 : la partie de l'étudiant (créer, modifier, soumettre)

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

describe('Étape 4a : créer un brouillon (POST /api/conventions)', () => {
  before(() => aide.reinitialiserBase());

  it('Aminata crée le brouillon du stage 12 (201), champs vides à null', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions', 'aminata', {
      stage_id: 12,
      sujet: 'Outils numériques du bureau d\'études',
    });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.statut, 'brouillon');
    assert.equal(reponse.json.data.stage_id, 12);
    assert.equal(reponse.json.data.sujet, 'Outils numériques du bureau d\'études');
    assert.equal(reponse.json.data.missions, null);
  });

  it('la création d\'un brouillon n\'écrit rien dans l\'historique', async () => {
    const lignes = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM historique WHERE objet = 'convention' AND objet_id = $1`,
      [idConventionAminata()]
    );
    assert.equal(lignes[0].nombre, 0);
  });

  it('Aminata complète le brouillon : une gratification de 0 est acceptée (200)', async () => {
    const reponse = await aide.appeler('PUT', '/api/conventions/13', 'aminata', {
      missions: 'Analyser les besoins du bureau d\'études.',
      date_debut: '2027-01-05',
      date_fin: '2027-04-05',
      gratification: 0,
    });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.gratification, 0);
  });

  it('Aminata ne peut pas soumettre : son maître de stage n\'a pas de compte (409)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/13/soumettre', 'aminata');
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /maître de stage/);
  });

  it('Ousmane : une convention existe déjà pour son stage (409)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions', 'ousmane', { stage_id: 1 });
    aide.verifierRefus(reponse, 409);
  });

  it('Cheikh : son stage n\'est plus « déclaré » (409)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions', 'cheikh', { stage_id: 9 });
    aide.verifierRefus(reponse, 409);
  });

  it('Aminata : le stage 8 est annulé (409)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions', 'aminata', { stage_id: 8 });
    aide.verifierRefus(reponse, 409);
  });

  it('Cheikh ne peut pas créer sur le stage d\'Awa (404)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions', 'cheikh', { stage_id: 10 });
    aide.verifierRefus(reponse, 404);
  });

  it('stage_id absent, en texte ou négatif (400)', async () => {
    const corpsInvalides = [{}, { stage_id: '1' }, { stage_id: -1 }, { stage_id: 1.5 }];
    for (const corps of corpsInvalides) {
      const reponse = await aide.appeler('POST', '/api/conventions', 'ousmane', corps);
      aide.verifierRefus(reponse, 400);
    }
  });

  it('champs invalides à la création (400)', async () => {
    const corpsInvalides = [
      { stage_id: 1, sujet: '' },
      { stage_id: 1, date_debut: '2027-02-30' },
      { stage_id: 1, gratification: -5 },
    ];
    for (const corps of corpsInvalides) {
      const reponse = await aide.appeler('POST', '/api/conventions', 'ousmane', corps);
      aide.verifierRefus(reponse, 400);
    }
  });

  it('un maître de stage ne peut pas créer (403)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions', 'lamine', { stage_id: 1 });
    aide.verifierRefus(reponse, 403);
  });

  it('sans jeton (401)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions', null, { stage_id: 1 });
    aide.verifierRefus(reponse, 401);
  });
});

// Le brouillon d'Aminata est la 13e convention (le seed en crée 12).
function idConventionAminata() {
  return 13;
}

describe('Étape 4b : modifier et soumettre (PUT et POST /soumettre)', () => {
  before(() => aide.reinitialiserBase());

  it('Ousmane : soumettre une convention incomplète dit quel champ manque (400)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/1/soumettre', 'ousmane');
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.message, /missions/);
  });

  it('Ousmane : modifications invalides (400)', async () => {
    const corpsInvalides = [
      { date_debut: '2027-05-01', date_fin: '2027-04-01' },   // fin avant début
      { date_debut: '2027-02-30' },                            // date inexistante
      { date_fin: 'demain' },                                  // mauvais format
      { gratification: -5 },
      { gratification: 'beaucoup' },
      { sujet: '   ' },
      { missions: '' },
      {},                                                      // rien à modifier
    ];
    for (const corps of corpsInvalides) {
      const reponse = await aide.appeler('PUT', '/api/conventions/1', 'ousmane', corps);
      aide.verifierRefus(reponse, 400);
    }
  });

  it('Ousmane complète sa convention (200)', async () => {
    const reponse = await aide.appeler('PUT', '/api/conventions/1', 'ousmane', {
      missions: 'Concevoir le site et le maquetter.',
      date_debut: '2027-01-10',
      date_fin: '2027-04-10',
      gratification: 50000,
    });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.gratification, 50000);
    assert.equal(reponse.json.data.date_debut, '2027-01-10');
    assert.equal(reponse.json.data.sujet, 'Refonte du site vitrine');   // inchangé
  });

  it('un seul champ envoyé est comparé à la date déjà enregistrée (400)', async () => {
    const finAvantDebut = await aide.appeler('PUT', '/api/conventions/1', 'ousmane', { date_fin: '2027-01-01' });
    aide.verifierRefus(finAvantDebut, 400);
    const debutApresFin = await aide.appeler('PUT', '/api/conventions/1', 'ousmane', { date_debut: '2027-06-01' });
    aide.verifierRefus(debutApresFin, 400);
  });

  it('Ousmane soumet : statut soumise, historique et notification au maître de stage', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/1/soumettre', 'ousmane');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'soumise');

    const ligne = await aide.derniereLigneHistorique(1);
    assert.equal(ligne.ancien_statut, 'brouillon');
    assert.equal(ligne.nouveau_statut, 'soumise');
    assert.equal(ligne.fait_par, 15);

    const message = await aide.dernierMessage(9);
    assert.match(message, /convention de Ousmane Diallo est soumise/);
  });

  it('Ousmane : soumettre deux fois (409), modifier après soumission (409)', async () => {
    const deuxiemeSoumission = await aide.appeler('POST', '/api/conventions/1/soumettre', 'ousmane');
    aide.verifierRefus(deuxiemeSoumission, 409);
    const modification = await aide.appeler('PUT', '/api/conventions/1', 'ousmane', { sujet: 'Autre sujet' });
    aide.verifierRefus(modification, 409);
  });

  it('Abdoulaye corrige sa convention « à corriger » puis la soumet à nouveau', async () => {
    const modification = await aide.appeler('PUT', '/api/conventions/3', 'abdoulaye', { gratification: 60000 });
    aide.verifierSucces(modification, 200);

    const soumission = await aide.appeler('POST', '/api/conventions/3/soumettre', 'abdoulaye');
    aide.verifierSucces(soumission, 200);

    const ligne = await aide.derniereLigneHistorique(3);
    assert.equal(ligne.ancien_statut, 'a_corriger');   // le VRAI statut d'avant
    assert.equal(ligne.nouveau_statut, 'soumise');

    const message = await aide.dernierMessage(8);
    assert.match(message, /convention de Abdoulaye Gueye est soumise/);
  });

  it('Fatou : le contenu est figé après la génération (409)', async () => {
    const modification = await aide.appeler('PUT', '/api/conventions/6', 'fatou', { sujet: 'Autre' });
    aide.verifierRefus(modification, 409);
    const soumission = await aide.appeler('POST', '/api/conventions/6/soumettre', 'fatou');
    aide.verifierRefus(soumission, 409);
  });

  it('Cheikh ne touche pas à la convention d\'Awa (404)', async () => {
    const modification = await aide.appeler('PUT', '/api/conventions/10', 'cheikh', { sujet: 'x' });
    aide.verifierRefus(modification, 404);
    const soumission = await aide.appeler('POST', '/api/conventions/10/soumettre', 'cheikh');
    aide.verifierRefus(soumission, 404);
  });

  it('un maître de stage ne peut pas soumettre (403)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/1/soumettre', 'lamine');
    aide.verifierRefus(reponse, 403);
  });

  it('identifiant invalide (400), convention inexistante (404), sans jeton (401)', async () => {
    const invalide = await aide.appeler('POST', '/api/conventions/abc/soumettre', 'ousmane');
    aide.verifierRefus(invalide, 400);
    const inexistante = await aide.appeler('POST', '/api/conventions/999/soumettre', 'ousmane');
    aide.verifierRefus(inexistante, 404);
    const sansJeton = await aide.appeler('POST', '/api/conventions/1/soumettre', null);
    aide.verifierRefus(sansJeton, 401);
  });
});