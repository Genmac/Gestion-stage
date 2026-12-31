// tests/conventions/etape37-attaques.js
// Étape 37 : ce qu'un étudiant pourrait tenter contre la plateforme (31 décembre).

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');
const { calculerAnneeUniversitaire, dateDuJour } = require('../../src/services/dates');
const { verifierNouveauMotDePasse } = require('../../src/services/mots-de-passe');

const PDF = { octets: Buffer.from('%PDF-1.4 essai'), nom: 'preuve.pdf', typeMime: 'application/pdf' };

async function seConnecter(email, motDePasse) {
  return aide.appeler('POST', '/api/auth/connexion', null, { email: email, mot_de_passe: motDePasse });
}

function changerMotDePasse(qui, ancien, nouveau) {
  return aide.appeler('PUT', '/api/auth/mot-de-passe', qui, { ancien_mot_de_passe: ancien, nouveau_mot_de_passe: nouveau });
}

function compterStatuts(reponses, statut) {
  return reponses.filter((reponse) => reponse.statut === statut).length;
}

describe('Étape 37 : les attaques possibles', () => {
  before(() => aide.reinitialiserBase());
  after(() => {
    delete process.env.LIMITES_POUR_LES_TESTS;
  });

  it('mots de passe : les trop simples sont refusés', () => {
    for (const mauvais of ['court1', '12345678', 'abcdefgh', 'password123', 'Azerty123', 'a1' + 'x'.repeat(71), undefined]) {
      assert.notEqual(verifierNouveauMotDePasse(mauvais), null, String(mauvais));
    }
    assert.equal(verifierNouveauMotDePasse('teranga-2026'), null);
  });

  it('un étudiant n\'ouvre et ne modifie aucun stage d\'un autre', async () => {
    const stages = await aide.interrogerBase('SELECT id FROM stages WHERE etudiant_id <> 3');
    assert.ok(stages.length > 0);
    for (const stage of stages) {
      aide.verifierRefus(await aide.appeler('GET', '/api/stages/' + stage.id, 'cheikh'), 404);
      aide.verifierRefus(await aide.appeler('DELETE', '/api/stages/' + stage.id + '/declaration', 'cheikh'), 404);
      aide.verifierRefus(await aide.appeler('PUT', '/api/evaluations/' + stage.id + '/note-stage', 'cheikh', { note: 20 }), 403);
    }
  });

  it('entreprises : 20 propositions envoyées en même temps, 3 seulement sont enregistrées', async () => {
    const envois = [];
    for (let numero = 1; numero <= 20; numero++) {
      envois.push(aide.appeler('POST', '/api/entreprises', 'cheikh', { raison_sociale: 'Essai ' + numero, secteur_activite: 'Commerce' }));
    }
    const reponses = await Promise.all(envois);
    assert.equal(compterStatuts(reponses, 201), 3);
    assert.equal(compterStatuts(reponses, 409), 17);
  });

  it('deux déclarations en même temps, pour deux années : une seule passe', async () => {
    await aide.interrogerBase("UPDATE stages SET statut = 'annule' WHERE etudiant_id = 3");
    const annee = calculerAnneeUniversitaire(new Date());
    const premiere = Number(annee.slice(0, 4));
    const champs = { entreprise_id: 1, maitre_stage_id: 8, poste: 'Développeur', date_acceptation: dateDuJour() };
    const reponses = await Promise.all([
      aide.envoyerFichier('/api/stages', 'cheikh', PDF, 'fichier', { ...champs, annee_universitaire: annee }),
      aide.envoyerFichier('/api/stages', 'cheikh', PDF, 'fichier', { ...champs, annee_universitaire: (premiere - 1) + '-' + premiere }),
    ]);
    assert.equal(compterStatuts(reponses, 201), 1);
    assert.equal(compterStatuts(reponses, 409), 1);
  });

  it('un formulaire avec des centaines de champs est refusé', async () => {
    const champs = {};
    for (let numero = 1; numero <= 300; numero++) {
      champs['champ' + numero] = 'x';
    }
    aide.verifierRefus(await aide.envoyerFichier('/api/stages', 'cheikh', PDF, 'fichier', champs), 400);
  });

  it('un compte qui écrit trop vite est ralenti (429), pas les autres', async () => {
    process.env.LIMITES_POUR_LES_TESTS = '1';
    const envois = [];
    for (let numero = 1; numero <= 130; numero++) {
      envois.push(aide.appeler('PUT', '/api/notifications/lues', 'awa'));
    }
    const reponses = await Promise.all(envois);
    assert.equal(compterStatuts(reponses, 200), 120);
    assert.equal(compterStatuts(reponses, 429), 10);
    aide.verifierSucces(await aide.appeler('PUT', '/api/notifications/lues', 'fatou'), 200);
    aide.verifierSucces(await aide.appeler('GET', '/api/notifications', 'awa'), 200); // lire reste possible
    delete process.env.LIMITES_POUR_LES_TESTS;
  });

  it('un étudiant dépose au plus 30 fichiers par heure', async () => {
    process.env.LIMITES_POUR_LES_TESTS = '1';
    const reponses = [];
    for (let numero = 1; numero <= 31; numero++) {
      reponses.push(await aide.envoyerFichier('/api/stages', 'khady', PDF, 'fichier', {}));
    }
    assert.equal(compterStatuts(reponses, 400), 30); // champs manquants : refusés, mais comptés
    assert.equal(reponses[30].statut, 429);
    delete process.env.LIMITES_POUR_LES_TESTS;
  });

  it('changer de mot de passe : les anciens jetons ne marchent plus, le nouveau marche', async () => {
    const change = await changerMotDePasse('pape', 'password123', 'teranga-2026');
    aide.verifierSucces(change, 200);
    assert.equal(typeof change.json.data.jeton, 'string');
    aide.verifierRefus(await aide.appeler('GET', '/api/auth/profil', 'pape'), 401);
    aide.verifierSucces(await aide.appelerAvecJeton('GET', '/api/auth/profil', change.json.data.jeton), 200);
  });

  it('l\'ancien mot de passe : 10 essais faux, puis 429', async () => {
    for (let essai = 1; essai <= 10; essai++) {
      aide.verifierRefus(await changerMotDePasse('mariama', 'faux' + essai, 'teranga-2026'), 400);
    }
    aide.verifierRefus(await changerMotDePasse('mariama', 'password123', 'teranga-2026'), 429);
  });

  it('un e-mail inconnu prend autant de temps qu\'un mauvais mot de passe', async () => {
    async function mesurer(email) {
      const debut = performance.now();
      aide.verifierRefus(await seConnecter(email, 'faux-mot-de-passe'), 401);
      return performance.now() - debut;
    }
    const connu = await mesurer('ousmane.diallo@ecole.test');
    const inconnu = await mesurer('personne.inconnue@ecole.test');
    assert.ok(inconnu > connu / 4, 'inconnu : ' + inconnu + ' ms, connu : ' + connu + ' ms');
  });

  it('chaque réponse porte les en-têtes de sécurité', async () => {
    const page = await aide.lireEntetes('/login.html');
    assert.match(page.get('content-security-policy'), /script-src 'self'/);
    assert.equal(page.get('x-frame-options'), 'DENY');
    assert.equal(page.get('x-content-type-options'), 'nosniff');
    assert.equal(page.get('x-powered-by'), null);
    const api = await aide.lireEntetes('/api/sante');
    assert.equal(api.get('cache-control'), 'no-store');
  });
});
