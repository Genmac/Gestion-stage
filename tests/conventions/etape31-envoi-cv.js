// tests/conventions/etape31-envoi-cv.js
// Étape 31 : envoyer des CV à une entreprise par e-mail (POST /api/campagnes/:id/envois, décidé le 27 décembre).
// Pendant les tests, aucun e-mail ne part : ils sont rangés dans emailsDesTests.
// Awa (4) et Fatou (6) candidatent : le stage d'Awa est clôturé et celui de Fatou annulé au début de chaque test.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const aide = require('./aide');
const db = require('../../src/config/db');
const { emailsDesTests } = require('../../src/services/emails');
const { listerAnneesUniversitairesPossibles } = require('../../src/services/dates');

const CV = { octets: Buffer.from('%PDF-1.4\n% CV de test\n'), nom: 'cv_final2.pdf', typeMime: 'application/pdf' };
const LETTRE = { octets: Buffer.from('%PDF-1.4\n% Lettre de test\n'), nom: 'lettre.pdf', typeMime: 'application/pdf' };
const COURRIEL = { destinataire: 'rh@entreprise.test', objet: 'Nos étudiants', texte: 'Bonjour,\nVoici les CV.' };

async function creerCampagne(type) {
  const reponse = await aide.appeler('POST', '/api/campagnes', 'adminInformatique', {
    type: type,
    entreprise_id: type === 'offre' ? 1 : null,
    titre: 'Campagne de test',
    filieres: [],
    niveau: null,
    date_limite: aide.dateDansDesAnnees(2, '12-31'),
    annee_universitaire: listerAnneesUniversitairesPossibles(new Date())[1],
  });
  aide.verifierSucces(reponse, 201);
  return reponse.json.data;
}

async function candidater(campagneId, compte, lettre) {
  const reponse = await aide.envoyerFichier('/api/campagnes/' + campagneId + '/candidatures', compte, CV, 'cv', {}, lettre);
  aide.verifierSucces(reponse, 201);
  return reponse.json.data;
}

// changements : ce qui remplace une partie du courriel, ex. { objet: '' }
function envoyer(campagneId, ids, changements, compte) {
  return aide.appeler('POST', '/api/campagnes/' + campagneId + '/envois',
    compte === undefined ? 'adminInformatique' : compte,
    { candidature_ids: ids, ...COURRIEL, ...changements });
}

async function lireStatut(candidatureId) {
  const lignes = await aide.interrogerBase('SELECT statut FROM candidatures WHERE id = $1', [candidatureId]);
  return lignes[0].statut;
}

async function compterEnvois() {
  const lignes = await aide.interrogerBase('SELECT COUNT(*)::int AS nombre FROM envois_cv');
  return lignes[0].nombre;
}

async function compterNotificationsTransmis(etudiantId) {
  const lignes = await aide.interrogerBase(
    "SELECT COUNT(*)::int AS nombre FROM notifications WHERE utilisateur_id = $1 AND message LIKE '%transmis%'", [etudiantId]);
  return lignes[0].nombre;
}

describe('Étape 31 : envoyer des CV par e-mail', () => {
  beforeEach(async () => {
    aide.reinitialiserBase();
    await aide.cloturerLeStageDAwa();
    await aide.interrogerBase("UPDATE stages SET statut = 'annule' WHERE etudiant_id = 6");
    emailsDesTests.length = 0;
  });

  afterEach(() => {
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = '';
  });

  it('un e-mail avec les CV et la lettre, bien nommés ; réponses et copie à l\'admin ; statuts et liste des envois', async () => {
    const campagne = await creerCampagne('offre');
    const awa = await candidater(campagne.id, 'awa', LETTRE);
    const fatou = await candidater(campagne.id, 'fatou');
    emailsDesTests.length = 0;

    const reponse = await envoyer(campagne.id, [awa.id, fatou.id]);
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.nombre_envoyes, 2);

    assert.equal(emailsDesTests.length, 1);
    const email = emailsDesTests[0];
    assert.deepEqual(email.destinataires, ['rh@entreprise.test']);
    assert.equal(email.objet, COURRIEL.objet);
    assert.equal(email.texte, COURRIEL.texte);
    assert.equal(email.repondreA, 'admin.informatique@ecole.test');
    assert.equal(email.copieA, 'admin.informatique@ecole.test');
    assert.deepEqual(email.piecesJointes.map((piece) => piece.nom),
      ['CV_Awa_Diop.pdf', 'Lettre_Awa_Diop.pdf', 'CV_Fatou_Ndiaye.pdf']);
    for (const piece of email.piecesJointes) {
      assert.ok(fs.existsSync(piece.chemin));
    }

    assert.equal(await lireStatut(awa.id), 'transmise');
    assert.equal(await lireStatut(fatou.id), 'transmise');
    assert.equal(await compterNotificationsTransmis(4), 1);

    const detail = await aide.appeler('GET', '/api/campagnes/' + campagne.id, 'adminInformatique');
    assert.equal(detail.json.data.envois.length, 1);
    assert.equal(detail.json.data.envois[0].destinataire, 'rh@entreprise.test');
    assert.deepEqual(detail.json.data.envois[0].etudiants, ['Awa Diop', 'Fatou Ndiaye']);
    const vuParAwa = await aide.appeler('GET', '/api/campagnes/' + campagne.id, 'awa');
    assert.equal(vuParAwa.json.data.envois, undefined);
  });

  it('un CV déjà transmis repart à une autre entreprise, sans prévenir l\'étudiant une deuxième fois', async () => {
    const campagne = await creerCampagne('envoi_cv');
    const awa = await candidater(campagne.id, 'awa');
    aide.verifierSucces(await envoyer(campagne.id, [awa.id]), 201);
    aide.verifierSucces(await envoyer(campagne.id, [awa.id], { destinataire: 'contact@autre.test' }), 201);
    assert.equal(await compterEnvois(), 2);
    assert.equal(await compterNotificationsTransmis(4), 1);
  });

  it('l\'e-mail ne part pas : 500, rien n\'est enregistré, le statut ne change pas', async () => {
    const campagne = await creerCampagne('envoi_cv');
    const awa = await candidater(campagne.id, 'awa');
    process.env.EMAIL_ECHEC_POUR_LES_TESTS = '1';
    const reponse = await envoyer(campagne.id, [awa.id]);
    aide.verifierRefus(reponse, 500);
    assert.match(reponse.json.error.message, /rien n'a été enregistré/);
    assert.equal(await lireStatut(awa.id), 'envoyee');
    assert.equal(await compterEnvois(), 0);
    assert.equal(await compterNotificationsTransmis(4), 0);
  });

  it('plus de 18 Mo : 413, et le message propose l\'envoi hors plateforme ; 18 Mo exactement : accepté', async () => {
    const campagne = await creerCampagne('envoi_cv');
    const awa = await candidater(campagne.id, 'awa');
    emailsDesTests.length = 0;
    const limite = 18 * 1024 * 1024;
    await aide.interrogerBase('UPDATE candidatures SET cv_taille = $2 WHERE id = $1', [awa.id, limite + 1]);
    const reponse = await envoyer(campagne.id, [awa.id]);
    aide.verifierRefus(reponse, 413);
    assert.match(reponse.json.error.message, /hors plateforme.*Marquer comme transmis/);
    assert.equal(emailsDesTests.length, 0);
    assert.equal(await lireStatut(awa.id), 'envoyee');

    await aide.interrogerBase('UPDATE candidatures SET cv_taille = $2 WHERE id = $1', [awa.id, limite]);
    aide.verifierSucces(await envoyer(campagne.id, [awa.id]), 201);
  });

  it('un fichier absent du disque : 409, aucun e-mail', async () => {
    await aide.interrogerBase("UPDATE candidatures SET cv_chemin = 'uploads/demo/absent.pdf' WHERE id = 1");
    const reponse = await envoyer(1, [1]);
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /CV_Moussa_Camara\.pdf/);
    assert.equal(emailsDesTests.length, 0);
  });

  it('candidature retirée : 409 ; d\'une autre campagne : 400', async () => {
    const campagne = await creerCampagne('envoi_cv');
    const awa = await candidater(campagne.id, 'awa');
    aide.verifierRefus(await envoyer(campagne.id, [awa.id, 1]), 400);
    aide.verifierSucces(await aide.appeler('PUT', '/api/candidatures/' + awa.id + '/retirer', 'awa', {}), 200);
    aide.verifierRefus(await envoyer(campagne.id, [awa.id]), 409);
  });

  it('champs invalides : 400 (adresse absente, fausse ou double ; objet, texte ou liste vides ; trop long)', async () => {
    const cas = [
      { destinataire: '' }, { destinataire: 'pas-une-adresse' }, { destinataire: 'a@x.sn, b@y.sn' }, { destinataire: 'a@x.sn;b@y.sn' },
      { objet: ' ' }, { objet: 'x'.repeat(151) }, { texte: '' }, { texte: 'x'.repeat(5001) }, { candidature_ids: [] },
    ];
    for (const changements of cas) {
      aide.verifierRefus(await envoyer(1, [1], changements), 400);
    }
    aide.verifierRefus(await envoyer('abc', [1]), 400);
  });

  it('double clic : la seconde demande est refusée (409) pendant que la première est en cours', async () => {
    const campagne = await creerCampagne('envoi_cv');
    const awa = await candidater(campagne.id, 'awa');
    emailsDesTests.length = 0;
    // On verrouille la candidature : le premier envoi doit attendre, comme avec un vrai serveur d'e-mails (lent)
    const client = await db.getTransactionClient();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM candidatures WHERE id = $1 FOR UPDATE', [awa.id]);
      const premierEnvoi = envoyer(campagne.id, [awa.id]);
      await new Promise((resolve) => setTimeout(resolve, 300));
      aide.verifierRefus(await envoyer(campagne.id, [awa.id]), 409);
      await client.query('COMMIT');
      aide.verifierSucces(await premierEnvoi, 201);
    } finally {
      client.release();
    }
    assert.equal(emailsDesTests.length, 1);
  });

  it('autre département : 404 ; étudiant et administration générale : 403 ; non connecté : 401', async () => {
    aide.verifierRefus(await envoyer(1, [1], {}, 'adminGestion'), 404);
    aide.verifierRefus(await envoyer(1, [1], {}, 'awa'), 403);
    aide.verifierRefus(await envoyer(1, [1], {}, 'adminTous'), 403);
    aide.verifierRefus(await envoyer(1, [1], {}, null), 401);
  });
});
