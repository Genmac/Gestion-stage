// tests/conventions/etape33-test-utilisateur.js
// Étape 33 : les corrections décidées le 27 décembre après le test utilisateur.
// a) la convention : tous les champs manquants d'un coup, et pas de début avant l'année universitaire ;
// b) « à revoir » : nouvelle date limite obligatoire si l'ancienne est passée ;
// c) GET /api/indicateurs/a-traiter ; d) les fichiers de démonstration du seed.

const { describe, it, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const aide = require('./aide');

const RACINE = path.resolve(__dirname, '../..');

async function dateDansNJours(nombre) {
  const lignes = await aide.interrogerBase("SELECT to_char(CURRENT_DATE + $1::int, 'YYYY-MM-DD') AS date", [nombre]);
  return lignes[0].date;
}

describe('Étape 33a : remplir la convention', () => {
  before(() => aide.reinitialiserBase());

  it('soumettre une convention vide : 400, et le message cite tous les champs manquants', async () => {
    await aide.interrogerBase(
      'UPDATE conventions SET sujet = NULL, missions = NULL, date_debut = NULL, date_fin = NULL, gratification = NULL WHERE id = 1');
    const reponse = await aide.appeler('POST', '/api/conventions/1/soumettre', 'ousmane');
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.message, /date de début, la date de fin, le sujet, les missions, la gratification/);
  });

  it('un début avant le 1er septembre de l\'année du stage : 400 ; le 1er septembre : accepté', async () => {
    const avant = await aide.appeler('PUT', '/api/conventions/1', 'ousmane', { date_debut: '2026-08-31', date_fin: '2026-12-31' });
    aide.verifierRefus(avant, 400);
    assert.match(avant.json.error.message, /1er septembre 2026/);
    aide.verifierSucces(await aide.appeler('PUT', '/api/conventions/1', 'ousmane', { date_debut: '2026-09-01', date_fin: '2026-12-31' }), 200);
  });

  it('un champ envoyé à null est vidé, un champ non envoyé garde sa valeur', async () => {
    aide.verifierSucces(await aide.appeler('PUT', '/api/conventions/1', 'ousmane', {
      sujet: 'Site vitrine', missions: 'Développer', date_debut: '2026-10-01', date_fin: '2026-12-31', gratification: 50000,
    }), 200);
    const partiel = await aide.appeler('PUT', '/api/conventions/1', 'ousmane', { sujet: null, date_fin: null });
    aide.verifierSucces(partiel, 200);
    assert.equal(partiel.json.data.sujet, null);
    assert.equal(partiel.json.data.date_fin, null);
    assert.equal(partiel.json.data.missions, 'Développer');
    assert.equal(partiel.json.data.date_debut, '2026-10-01');
    assert.equal(Number(partiel.json.data.gratification), 50000);

    const reste = await aide.appeler('PUT', '/api/conventions/1', 'ousmane', { missions: null, date_debut: null, gratification: null });
    aide.verifierSucces(reste, 200);
    assert.equal(reste.json.data.missions, null);
    assert.equal(reste.json.data.date_debut, null);
    assert.equal(reste.json.data.gratification, null);
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/1/soumettre', 'ousmane'), 400);
  });

  it('même règle à la création', async () => {
    await aide.interrogerBase('DELETE FROM conventions WHERE id = 1');
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions', 'ousmane', { stage_id: 1, date_debut: '2020-01-06' }), 400);
    aide.verifierSucces(await aide.appeler('POST', '/api/conventions', 'ousmane', { stage_id: 1, date_debut: '2026-10-01' }), 201);
  });
});

describe('Étape 33b : « à revoir » après la date limite', () => {
  // Jalon 1 : le rapport intermédiaire de Cheikh, date limite passée depuis 15 jours
  beforeEach(async () => {
    aide.reinitialiserBase();
    await aide.interrogerBase("UPDATE jalons SET statut = 'depose', rappel_envoye = TRUE WHERE id = 1");
  });

  it('sans nouvelle date, ou avec une date passée : 400, le jalon ne change pas', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/1/a-revoir', 'mamadou', { commentaire: 'À compléter' }), 400);
    const hier = await dateDansNJours(-1);
    aide.verifierRefus(await aide.appeler('PUT', '/api/jalons/1/a-revoir', 'mamadou', { commentaire: 'À compléter', date_limite: hier }), 400);
    const lignes = await aide.interrogerBase('SELECT statut FROM jalons WHERE id = 1');
    assert.equal(lignes[0].statut, 'depose');
  });

  it('avec une nouvelle date : plus en retard, le rappel peut repartir, l\'étudiant connaît la date', async () => {
    const date = await dateDansNJours(7);
    const reponse = await aide.appeler('PUT', '/api/jalons/1/a-revoir', 'mamadou', { commentaire: 'À compléter', date_limite: date });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'a_revoir');
    assert.equal(reponse.json.data.date_limite, date);
    assert.equal(reponse.json.data.en_retard, false);
    const lignes = await aide.interrogerBase('SELECT rappel_envoye FROM jalons WHERE id = 1');
    assert.equal(lignes[0].rappel_envoye, false);
    assert.match(await aide.dernierMessage(3), /nouvelle date limite/);
  });

  it('date limite pas encore passée : la nouvelle date reste facultative ; valider ne demande jamais de date', async () => {
    await aide.interrogerBase("UPDATE jalons SET statut = 'depose' WHERE id = 2");
    aide.verifierSucces(await aide.appeler('PUT', '/api/jalons/2/a-revoir', 'mamadou', { commentaire: 'À compléter' }), 200);
    aide.verifierSucces(await aide.appeler('PUT', '/api/jalons/1/valider', 'mamadou', {}), 200);
  });
});

describe('Étape 33c : ce que l\'administration doit traiter', () => {
  before(() => aide.reinitialiserBase());

  it('l\'admin Informatique : les stages bloqués et les nombres de son département', async () => {
    const reponse = await aide.appeler('GET', '/api/indicateurs/a-traiter', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    const aTraiter = reponse.json.data;
    // Stage 1 (Ousmane) : pas d'encadrant. Stage 12 (Aminata) : ni encadrant, ni compte de maître de stage.
    assert.deepEqual(aTraiter.stages_sans_encadrant.map((stage) => stage.stage_id).sort((a, b) => a - b), [1, 12]);
    assert.deepEqual(aTraiter.stages_sans_maitre_de_stage.map((stage) => stage.stage_id), [12]);
    assert.equal(aTraiter.stages_sans_maitre_de_stage[0].entreprise_statut, 'a_valider');
    assert.equal(aTraiter.conventions_a_generer, 0);
    assert.equal(aTraiter.scans_a_verifier, 1);
    assert.equal(aTraiter.attestations_a_valider, 1);
    assert.equal(aTraiter.entreprises_a_valider, 1);
    assert.equal(aTraiter.soutenances_a_planifier, 0);
  });

  it('l\'admin Gestion ne voit que son département ; l\'administration générale voit tout, ou un département', async () => {
    const gestion = await aide.appeler('GET', '/api/indicateurs/a-traiter', 'adminGestion');
    assert.deepEqual(gestion.json.data.stages_sans_encadrant, []);
    assert.equal(gestion.json.data.conventions_a_generer, 1);
    const tous = await aide.appeler('GET', '/api/indicateurs/a-traiter', 'adminTous');
    assert.equal(tous.json.data.conventions_a_generer, 1);
    assert.equal(tous.json.data.scans_a_verifier, 1);
    const filtre = await aide.appeler('GET', '/api/indicateurs/a-traiter?departement_id=3', 'adminTous');
    assert.equal(filtre.json.data.scans_a_verifier, 0);
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs/a-traiter?departement_id=abc', 'adminTous'), 400);
  });

  it('un stage à clôturer apparaît quand la dernière condition est remplie, et disparaît une fois clôturé', async () => {
    async function lireStagesACloturer(compte) {
      const reponse = await aide.appeler('GET', '/api/indicateurs/a-traiter', compte);
      return reponse.json.data.stages_a_cloturer.map((stage) => stage.stage_id);
    }
    // Stage 13 (Astou) : il manque la soutenance réalisée et la note du jury
    assert.deepEqual(await lireStagesACloturer('adminInformatique'), []);
    aide.verifierSucces(await aide.appeler('PUT', '/api/soutenances/3/realiser', 'mamadou', {}), 200);
    assert.deepEqual(await lireStagesACloturer('adminInformatique'), []);
    const note = { note: 16, appreciation: 'Bon travail.', titre_decerne: 'Licence' };
    aide.verifierSucces(await aide.appeler('PUT', '/api/evaluations/13/note-jury', 'mamadou', note), 201);
    assert.deepEqual(await lireStagesACloturer('adminInformatique'), [13]);
    assert.deepEqual(await lireStagesACloturer('adminGestion'), []);
    // La liste dit vrai : la clôture est bien acceptée
    aide.verifierSucces(await aide.appeler('PUT', '/api/stages/13/cloturer', 'adminInformatique', {}), 200);
    assert.deepEqual(await lireStagesACloturer('adminInformatique'), []);
  });

  it('un encadrant ou un étudiant : 403', async () => {
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs/a-traiter', 'mamadou'), 403);
    aide.verifierRefus(await aide.appeler('GET', '/api/indicateurs/a-traiter', 'cheikh'), 403);
  });
});

describe('Étape 33d : les fichiers de démonstration', () => {
  it('après un vrai « db:reset », chaque fichier cité dans le seed existe, et l\'aperçu renvoie un PDF', async () => {
    const environnement = { ...process.env, SEED_SANS_FICHIERS: '' };
    execSync('node db/schema.js && node db/seed.js', { cwd: RACINE, stdio: 'pipe', env: environnement });
    const lignes = await aide.interrogerBase(
      `SELECT chemin FROM documents
       UNION SELECT chemin_pdf FROM conventions WHERE chemin_pdf IS NOT NULL
       UNION SELECT cv_chemin FROM candidatures
       UNION SELECT lettre_chemin FROM candidatures WHERE lettre_chemin IS NOT NULL`);
    assert.ok(lignes.length > 25);
    for (const ligne of lignes) {
      assert.ok(fs.existsSync(path.join(RACINE, ligne.chemin)), 'Fichier absent : ' + ligne.chemin);
    }
    const apercu = await aide.appelerFichier('/api/documents/9', 'cheikh');
    assert.equal(apercu.statut, 200);
    assert.equal(apercu.octets.slice(0, 5).toString(), '%PDF-');
  });
});
