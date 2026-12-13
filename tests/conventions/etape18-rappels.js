// tests/conventions/etape18-rappels.js
// Étape 18 : le rappel « échéance proche » (conception.md §7, décidé le 12 décembre).
// La fonction est appelée directement : les tests importent le serveur sans lancer les rappels automatiques.
// Le seed : le jalon 4 (Cheikh, « Fiche de présence signée ») a sa date limite dans 3 jours, pas encore rappelé.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');
const { envoyerRappelsEcheanceProche } = require('../../src/services/rappels');

async function compterNotifications(utilisateurId) {
  const lignes = await aide.interrogerBase('SELECT COUNT(*)::int AS nombre FROM notifications WHERE utilisateur_id = $1', [utilisateurId]);
  return lignes[0].nombre;
}

describe('Étape 18 : rappel « échéance proche »', () => {
  before(() => aide.reinitialiserBase());

  it('le seed : seule la fiche de présence de Cheikh est rappelée, et Cheikh est prévenu', async () => {
    const nombre = await envoyerRappelsEcheanceProche();
    assert.equal(nombre, 1);
    assert.match(await aide.dernierMessage(3), /Échéance proche : « Fiche de présence signée » est à déposer avant le/);
    const lignes = await aide.interrogerBase('SELECT rappel_envoye FROM jalons WHERE id = 4');
    assert.equal(lignes[0].rappel_envoye, true);
  });

  it('un jalon n\'est rappelé qu\'une fois', async () => {
    const avant = await compterNotifications(3);
    assert.equal(await envoyerRappelsEcheanceProche(), 0);
    assert.equal(await compterNotifications(3), avant);
  });

  it('une date limite changée repousse le rappel ; il repart quand l\'échéance revient à moins de 3 jours', async () => {
    const dans10Jours = await aide.interrogerBase("SELECT to_char(CURRENT_DATE + 10, 'YYYY-MM-DD') AS date");
    aide.verifierSucces(await aide.appeler('PUT', '/api/jalons/4/date-limite', 'mamadou', { date_limite: dans10Jours[0].date }), 200);
    assert.equal(await envoyerRappelsEcheanceProche(), 0);
    await aide.interrogerBase('UPDATE jalons SET date_limite = CURRENT_DATE + 1 WHERE id = 4');
    assert.equal(await envoyerRappelsEcheanceProche(), 1);
  });

  it('l\'attestation : l\'étudiant et le maître de stage sont prévenus', async () => {
    await aide.interrogerBase('UPDATE jalons SET date_limite = CURRENT_DATE + 2 WHERE id = 3');
    const avantMaitre = await compterNotifications(8);
    assert.equal(await envoyerRappelsEcheanceProche(), 1);
    assert.match(await aide.dernierMessage(3), /Attestation de fin de stage/);
    assert.equal(await compterNotifications(8), avantMaitre + 1);
    assert.match(await aide.dernierMessage(8), /l'attestation de fin de stage est à déposer/);
  });

  it('pas de rappel : date passée, jalon déposé, stage qui n\'est pas en cours', async () => {
    await aide.interrogerBase('UPDATE jalons SET date_limite = CURRENT_DATE - 1, rappel_envoye = FALSE WHERE id = 2');
    await aide.interrogerBase("UPDATE jalons SET date_limite = CURRENT_DATE + 1, rappel_envoye = FALSE, statut = 'depose' WHERE id = 1");
    await aide.interrogerBase('UPDATE jalons SET date_limite = CURRENT_DATE + 1, rappel_envoye = FALSE WHERE id = 10');
    assert.equal(await envoyerRappelsEcheanceProche(), 0);
  });
});
