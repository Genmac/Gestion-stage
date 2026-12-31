// tests/conventions/etape36-champs-formulaires.js
// Étape 36 : les autres champs des formulaires (31 décembre). Un texte sans lettre, un nom avec des chiffres,
// une date à plus de 5 ans, un texte trop long ou un nombre énorme : toujours 400, jamais 500.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');
const { nomDePersonneInvalide, texteSansLettre } = require('../../src/services/textes');
const { dateDuJour, calculerAnneeUniversitaire } = require('../../src/services/dates');

const ADMIN = 'adminInformatique';
const DATE_LOINTAINE = '2206-12-01';
const JURY = [{ nom: 'Pr Abdou Karim Ndoye', qualite: 'president' }, { nom: 'Dr Fall', qualite: 'rapporteur' }];
const FICHE = { nom: 'Camara', prenom: 'Moussa', email: 'moussa.essai@ecole.test', code_permanent: '401605', niveau: 'L3' };

// Chaque corps de la liste doit être refusé avec 400
async function toutRefuser(methode, chemin, corpsRefuses) {
  for (const corps of corpsRefuses) {
    const reponse = await aide.appeler(methode, chemin, ADMIN, corps);
    aide.verifierRefus(reponse, 400);
  }
}

describe('Étape 36 : les champs des formulaires', () => {
  let stageEnCours;

  before(async () => {
    aide.reinitialiserBase();
    const lignes = await aide.interrogerBase(
      "SELECT id FROM stages WHERE statut = 'en_cours' AND departement_id = 2 AND encadrant_id IS NOT NULL ORDER BY id LIMIT 1");
    stageEnCours = lignes[0].id;
  });

  it('les vrais noms passent, les chiffres et les symboles sont refusés', () => {
    for (const bon of ['Ndiaye', "N'Diaye", 'N’Diaye', 'Jean-Paul', 'El Hadji', 'Aïda', 'Pr A. Ndoye', 'Fall (RH)']) {
      assert.equal(nomDePersonneInvalide(bon), false, bon);
    }
    for (const mauvais of ['12345', 'Awa2', '@@@', '---', 'Awa <b>']) {
      assert.equal(nomDePersonneInvalide(mauvais), true, mauvais);
    }
    assert.equal(texteSansLettre('Paris 15'), false);
    assert.equal(texteSansLettre(''), false);
    assert.equal(texteSansLettre('123'), true);
  });

  it('compte : nom, prénom et filière', async () => {
    await toutRefuser('PUT', '/api/utilisateurs/5', [
      { ...FICHE, nom: '12345' }, { ...FICHE, prenom: '@@@' }, { ...FICHE, filiere: '123' }, { ...FICHE, nom: 'a\u0000b' },
    ]);
  });

  it('entreprise : raison sociale, secteur, ville et pays', async () => {
    const entreprise = { raison_sociale: 'Essai Champs', secteur_activite: 'Commerce' };
    await toutRefuser('POST', '/api/entreprises', [
      { ...entreprise, raison_sociale: '123' }, { ...entreprise, secteur_activite: '!!!' },
      { ...entreprise, ville: '123' }, { ...entreprise, pays: '456' },
    ]);
  });

  it('campagne : titre, date limite et nombre de places', async () => {
    const campagne = {
      type: 'envoi_cv', titre: 'Essai', date_limite: dateDuJour(), annee_universitaire: calculerAnneeUniversitaire(new Date()),
    };
    await toutRefuser('POST', '/api/campagnes', [
      { ...campagne, titre: '123' }, { ...campagne, date_limite: DATE_LOINTAINE }, { ...campagne, places: 99999999999 },
    ]);
  });

  it('suivi : jalon et visite', async () => {
    await toutRefuser('POST', '/api/stages/' + stageEnCours + '/jalons', [
      { libelle: '123', date_limite: dateDuJour() }, { libelle: 'Essai', date_limite: DATE_LOINTAINE },
    ]);
    await toutRefuser('POST', '/api/stages/' + stageEnCours + '/visites', [{ mode: 'sur_place', date_visite: DATE_LOINTAINE }]);
    const visite = await aide.appeler('POST', '/api/stages/' + stageEnCours + '/visites', ADMIN, { mode: 'sur_place', date_visite: dateDuJour() });
    aide.verifierSucces(visite, 201);
    await toutRefuser('PUT', '/api/visites/' + visite.json.data.id + '/annuler', [{ motif: 'x'.repeat(1001) }]);
    await toutRefuser('PUT', '/api/visites/' + visite.json.data.id + '/realiser', [{ compte_rendu: 'x'.repeat(4001) }]);
    await toutRefuser('PUT', '/api/stages/' + stageEnCours + '/annuler', [{ motif: 'x'.repeat(1001) }]);
  });

  it('convention (la n° 1 est un brouillon) : sujet, missions et dates ; vider une date reste possible', async () => {
    await toutRefuser('PUT', '/api/conventions/1', [
      { sujet: '123' }, { missions: 'x'.repeat(4001) }, { date_fin: DATE_LOINTAINE },
    ]);
    const videe = await aide.appeler('PUT', '/api/conventions/1', ADMIN, { date_fin: null });
    aide.verifierSucces(videe, 200);
  });

  it('soutenance : date et membres du jury', async () => {
    const lignes = await aide.interrogerBase(
      `SELECT soutenances.id FROM soutenances JOIN stages ON stages.id = soutenances.stage_id
       WHERE soutenances.statut = 'planifiee' AND stages.departement_id = 2 AND soutenances.date > CURRENT_DATE
       ORDER BY soutenances.id LIMIT 1`);
    const chemin = '/api/soutenances/' + lignes[0].id;
    const creneau = { heure_debut: '09:00', heure_fin: '10:00', salle_id: 1 };
    const lointaine = await aide.appeler('PUT', chemin, ADMIN, { ...creneau, date: DATE_LOINTAINE, jury: JURY });
    aide.verifierRefus(lointaine, 400);
    assert.match(lointaine.json.error.message, /trop lointaine/);
    const chiffres = await aide.appeler('PUT', chemin, ADMIN, {
      ...creneau, date: dateDuJour(), jury: [{ nom: '123', qualite: 'president' }, JURY[1]],
    });
    aide.verifierRefus(chiffres, 400);
    assert.match(chiffres.json.error.message, /ni chiffre/);
  });

  it('un identifiant énorme dans l\'adresse répond 400, pas 500', async () => {
    aide.verifierRefus(await aide.appeler('GET', '/api/stages/99999999999', ADMIN), 400);
    aide.verifierRefus(await aide.appeler('GET', '/api/utilisateurs/99999999999', ADMIN), 400);
  });
});
