// tests/conventions/etape35-coordonnees.js
// Étape 35 : la forme des téléphones et des e-mails est vérifiée par le serveur (décidé le 31 décembre).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');
const { telephoneInvalide, emailInvalide } = require('../../src/services/coordonnees');

describe('Étape 35 : téléphones et e-mails', () => {
  before(() => aide.reinitialiserBase());

  it('téléphone : les formes habituelles passent, le reste est refusé ; vide est accepté', () => {
    for (const bon of ['771234567', '77 123 45 67', '+221 77 123 45 67', '33.800.00.01', '+33 (0)1 23 45 67 89', '', null, undefined]) {
      assert.equal(telephoneInvalide(bon), false, String(bon));
    }
    for (const mauvais of ['abcdefi', '77 123 45 6a', '123', '1234567890123456', '77+1234567', '---', 771234567]) {
      assert.equal(telephoneInvalide(mauvais), true, String(mauvais));
    }
  });

  it('e-mail : une seule adresse complète', () => {
    assert.equal(emailInvalide('awa.fall@ecole.test'), false);
    for (const mauvais of ['@', 'awa@', '@ecole.test', 'awa@ecole', 'a wa@ecole.test', 'a@x.sn, b@y.sn', '', undefined]) {
      assert.equal(emailInvalide(mauvais), true, String(mauvais));
    }
  });

  it('compte : « abcdefi » et « @ » sont refusés, un vrai numéro est accepté', async () => {
    const fiche = { nom: 'Camara', prenom: 'Moussa', email: 'moussa.essai@ecole.test', code_permanent: '401605', niveau: 'L3' };
    const lettres = await aide.appeler('PUT', '/api/utilisateurs/5', 'adminInformatique', { ...fiche, telephone: 'abcdefi' });
    aide.verifierRefus(lettres, 400);
    const arobase = await aide.appeler('PUT', '/api/utilisateurs/5', 'adminInformatique', { ...fiche, email: '@' });
    aide.verifierRefus(arobase, 400);
    const correct = await aide.appeler('PUT', '/api/utilisateurs/5', 'adminInformatique', { ...fiche, telephone: '77 123 45 67' });
    aide.verifierSucces(correct, 200);
    assert.equal(correct.json.data.telephone, '77 123 45 67');
  });

  it('import CSV : la ligne fautive est indiquée', async () => {
    const contenu = 'nom;prenom;email;telephone;code_permanent;filiere;niveau\nEssai;Un;un.essai@ecole.test;abcdefi;900981;;L3';
    const reponse = await aide.appeler('POST', '/api/utilisateurs/import', 'adminInformatique', { contenu: contenu });
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.details[0], /^Ligne 2 : Le téléphone/);
  });

  it('entreprise : téléphone et e-mail vérifiés', async () => {
    const entreprise = { raison_sociale: 'Essai Coordonnées', secteur_activite: 'Commerce' };
    const lettres = await aide.appeler('POST', '/api/entreprises', 'adminInformatique', { ...entreprise, telephone: 'abcdefi' });
    aide.verifierRefus(lettres, 400);
    const arobase = await aide.appeler('POST', '/api/entreprises', 'adminInformatique', { ...entreprise, email: '@' });
    aide.verifierRefus(arobase, 400);
  });
});
