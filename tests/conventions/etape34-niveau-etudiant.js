// tests/conventions/etape34-niveau-etudiant.js
// Étape 34 : le niveau d'un étudiant vient d'une liste fixe (décidé le 31 décembre).
// La liste déroulante de la page ne suffit pas : on peut la modifier avec l'inspecteur du navigateur.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

const MOUSSA = 5;

function ficheDeMoussa(niveau) {
  return {
    nom: 'Camara', prenom: 'Moussa', email: 'moussa.essai@ecole.test',
    code_permanent: '401605', filiere: 'Ingénierie informatique', niveau: niveau,
  };
}

async function lireNiveauDeMoussa() {
  const lignes = await aide.interrogerBase('SELECT niveau FROM etudiants WHERE utilisateur_id = ' + MOUSSA);
  return lignes[0].niveau;
}

describe('Étape 34 : le niveau d\'un étudiant', () => {
  before(() => aide.reinitialiserBase());

  it('modifier : un niveau hors de la liste est refusé (400) et rien ne change', async () => {
    for (const niveau of ['M4', 'l3', 'DIC2', 3, ['L3']]) {
      const reponse = await aide.appeler('PUT', '/api/utilisateurs/' + MOUSSA, 'adminInformatique', ficheDeMoussa(niveau));
      aide.verifierRefus(reponse, 400);
    }
    assert.equal(await lireNiveauDeMoussa(), 'L3');
  });

  it('modifier : un niveau de la liste est accepté, et le niveau peut rester vide', async () => {
    const master = await aide.appeler('PUT', '/api/utilisateurs/' + MOUSSA, 'adminInformatique', ficheDeMoussa('M1'));
    aide.verifierSucces(master, 200);
    assert.equal(await lireNiveauDeMoussa(), 'M1');
    const vide = await aide.appeler('PUT', '/api/utilisateurs/' + MOUSSA, 'adminInformatique', ficheDeMoussa(''));
    aide.verifierSucces(vide, 200);
    assert.equal(await lireNiveauDeMoussa(), null);
  });

  it('créer : un niveau hors de la liste est refusé (400)', async () => {
    const reponse = await aide.appeler('POST', '/api/utilisateurs', 'adminInformatique', {
      nom: 'Essai', prenom: 'Niveau', email: 'niveau.essai@ecole.test', role: 'etudiant', code_permanent: '900970', niveau: 'M4',
    });
    aide.verifierRefus(reponse, 400);
  });

  it('importer : la ligne fautive est indiquée et aucun compte n\'est créé', async () => {
    const contenu = 'nom;prenom;email;telephone;code_permanent;filiere;niveau\n'
      + 'Essai;Un;un.essai@ecole.test;;900971;Informatique;L3\n'
      + 'Essai;Deux;deux.essai@ecole.test;;900972;Informatique;M4';
    const reponse = await aide.appeler('POST', '/api/utilisateurs/import', 'adminInformatique', { contenu: contenu });
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.details[0], /^Ligne 3 : Le niveau/);
    const crees = await aide.interrogerBase("SELECT COUNT(*)::int AS nombre FROM etudiants WHERE code_permanent IN ('900971', '900972')");
    assert.equal(crees[0].nombre, 0);
  });
});
