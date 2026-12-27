// tests/conventions/etape30-modifier-jalon.js
// Étape 30 : modifier (nom et date) ou supprimer un jalon ajouté (décidé le 27 décembre).
// Le seed : stage 9 (Cheikh, encadrant Mamadou). Jalon 1 = rapport intermédiaire (automatique, en retard),
// jalon 4 = « Fiche de présence signée » (type « autre », aucun fichier).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

const UN_PDF = { octets: Buffer.from('%PDF-1.4\n%%EOF'), nom: 'document.pdf', typeMime: 'application/pdf' };

async function lireJalon(jalonId) {
  const lignes = await aide.interrogerBase('SELECT * FROM jalons WHERE id = $1', [jalonId]);
  return lignes[0];
}

async function dateDansNJours(nombre) {
  const lignes = await aide.interrogerBase("SELECT to_char(CURRENT_DATE + $1::int, 'YYYY-MM-DD') AS date", [nombre]);
  return lignes[0].date;
}

describe('Étape 30a : modifier un jalon ajouté', () => {
  before(() => aide.reinitialiserBase());

  it('l\'encadrant change le nom et la date : l\'étudiant est prévenu', async () => {
    const date = await dateDansNJours(20);
    const reponse = await aide.appeler('PUT', '/api/jalons/4', 'mamadou', { libelle: '  Fiche de présence de janvier ', date_limite: date });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.libelle, 'Fiche de présence de janvier');
    assert.equal(reponse.json.data.date_limite, date);
    assert.match(await aide.dernierMessage(3), /Fiche de présence de janvier/);
  });

  it('un jalon en retard se renomme sans changer sa date, et le rappel déjà envoyé n\'est pas oublié', async () => {
    await aide.interrogerBase('UPDATE jalons SET date_limite = CURRENT_DATE - 2, rappel_envoye = TRUE WHERE id = 4');
    const date = await dateDansNJours(-2);
    aide.verifierSucces(await aide.appeler('PUT', '/api/jalons/4', 'mamadou', { libelle: 'Fiche signée', date_limite: date }), 200);
    assert.equal((await lireJalon(4)).rappel_envoye, true);
  });

  it('une nouvelle date fait repartir le rappel', async () => {
    const date = await dateDansNJours(10);
    aide.verifierSucces(await aide.appeler('PUT', '/api/jalons/4', 'mamadou', { libelle: 'Fiche signée', date_limite: date }), 200);
    assert.equal((await lireJalon(4)).rappel_envoye, false);
  });

  it('refus 400 : nom vide ou trop long, date passée ou absente, identifiant invalide', async () => {
    const date = await dateDansNJours(10);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/4', 'mamadou', { libelle: '  ', date_limite: date }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/4', 'mamadou', { libelle: 'x'.repeat(151), date_limite: date }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/4', 'mamadou', { libelle: 'Fiche', date_limite: await dateDansNJours(-1) }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/4', 'mamadou', { libelle: 'Fiche' }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/abc', 'mamadou', { libelle: 'Fiche', date_limite: date }), 400);
  });

  it('refus : jalon automatique (409), autre encadrant (404), étudiant (403)', async () => {
    const corps = { libelle: 'Autre nom', date_limite: await dateDansNJours(10) };
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/1', 'mamadou', corps), 409);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/4', 'aissatou', corps), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/4', 'cheikh', corps), 403);
  });

  it('l\'admin du département renomme : l\'étudiant et l\'encadrant sont prévenus', async () => {
    const corps = { libelle: 'Fiche vue par l\'admin', date_limite: await dateDansNJours(10) };
    aide.verifierSucces(await aide.appeler('PUT', '/api/jalons/4', 'adminInformatique', corps), 200);
    assert.match(await aide.dernierMessage(3), /L'administration.*a renommé/);
    assert.match(await aide.dernierMessage(2), /L'administration.*a renommé/);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/4', 'adminTous', corps), 403);
  });
});

describe('Étape 30b : supprimer un jalon ajouté', () => {
  before(() => aide.reinitialiserBase());

  it('refus : jalon automatique (409), autre encadrant (404), étudiant (403), admin ALL (403)', async () => {
    aide.verifierRefus(await aide.appeler('DELETE', '/api/jalons/1', 'mamadou'), 409);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/jalons/4', 'aissatou'), 404);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/jalons/4', 'cheikh'), 403);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/jalons/4', 'adminTous'), 403);
  });

  it('refus 409 tant qu\'un fichier est déposé, et une fois le jalon validé', async () => {
    aide.verifierSucces(await aide.envoyerFichier('/api/jalons/4/depot', 'cheikh', UN_PDF, 'fichier'), 200);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/jalons/4', 'mamadou'), 409);
    aide.verifierSucces(await aide.appeler('PUT', '/api/jalons/4/valider', 'mamadou', {}), 200);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/jalons/4', 'mamadou'), 409);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/4', 'mamadou', { libelle: 'Fiche', date_limite: await dateDansNJours(10) }), 409);
  });

  it('le fichier retiré, l\'encadrant supprime : historique écrit, étudiant prévenu, puis 404', async () => {
    const documents = await aide.interrogerBase('SELECT id FROM documents WHERE jalon_id = 4');
    aide.verifierSucces(await aide.appeler('DELETE', '/api/documents/' + documents[0].id, 'cheikh'), 200);
    aide.verifierSucces(await aide.appeler('DELETE', '/api/jalons/4', 'mamadou'), 200);
    assert.equal(await lireJalon(4), undefined);
    const historique = await aide.interrogerBase("SELECT commentaire, fait_par FROM historique WHERE objet = 'jalon' AND objet_id = 4 AND nouveau_statut = 'supprime'");
    assert.deepEqual(historique, [{ commentaire: 'Jalon supprimé : Fiche de présence signée', fait_par: 2 }]);
    assert.match(await aide.dernierMessage(3), /a supprimé le jalon « Fiche de présence signée »/);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/jalons/4', 'mamadou'), 404);
  });

  it('l\'encadrant supprime aussi un jalon ajouté par l\'admin', async () => {
    const ajout = await aide.appeler('POST', '/api/stages/9/jalons', 'adminInformatique', { libelle: 'Bilan', date_limite: await dateDansNJours(5) });
    aide.verifierSucces(ajout, 201);
    aide.verifierSucces(await aide.appeler('DELETE', '/api/jalons/' + ajout.json.data.id, 'mamadou'), 200);
  });
});
