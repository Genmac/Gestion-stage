// tests/conventions/etape29-supprimer-declaration.js
// Décidé le 21 décembre : un étudiant SUPPRIME le stage qu'il a déclaré par erreur
// (DELETE /api/stages/:id/declaration), tant que :
// - le stage est encore « déclaré » et qu'il l'a déclaré lui-même (origine « individuelle ») ;
// - la convention n'existe pas, ou n'est pas encore confirmée par le maître de stage
//   (brouillon, soumise, à corriger). Un encadrant affecté n'empêche rien.
// Tout disparaît (base et preuve sur le disque) ; les admins du département, l'encadrant
// et le maître de stage sont prévenus.
// Compte du seed : Moussa (5) a un stage 2025-2026 clôturé ; il déclare un nouveau stage pour l'année en cours.

const { describe, it, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const aide = require('./aide');
const { listerAnneesUniversitairesPossibles } = require('../../src/services/dates');

const RACINE = path.resolve(__dirname, '../..');
const ANNEE_EN_COURS = listerAnneesUniversitairesPossibles(new Date())[1];
const UN_PDF = {
  octets: Buffer.from('%PDF-1.4\n% faux fichier pour les tests\n'),
  nom: 'preuve.pdf',
  typeMime: 'application/pdf',
};

// Moussa déclare un stage chez Teranga Digital (1), avec Lamine (8) comme maître de stage.
// Renvoie l'identifiant du nouveau stage.
async function declarerPourMoussa() {
  const reponse = await aide.envoyerFichier('/api/stages', 'moussa', UN_PDF, 'fichier', {
    entreprise_id: 1,
    poste: 'Développeur',
    date_acceptation: '2026-12-01',
    annee_universitaire: ANNEE_EN_COURS,
    maitre_stage_id: 8,
  });
  aide.verifierSucces(reponse, 201);
  return reponse.json.data.id;
}

function supprimer(stageId, compte) {
  return aide.appeler('DELETE', '/api/stages/' + stageId + '/declaration', compte);
}

async function stageExiste(stageId) {
  const lignes = await aide.interrogerBase('SELECT id FROM stages WHERE id = $1', [stageId]);
  return lignes.length === 1;
}

// Donne au stage une convention au statut voulu (directement en base : seul le statut compte ici)
async function ajouterConvention(stageId, statut) {
  await aide.interrogerBase('INSERT INTO conventions (stage_id, statut) VALUES ($1, $2)', [stageId, statut]);
}

describe('Étape 29a : supprimer un stage déclaré par erreur', () => {
  let stageId;

  before(() => aide.reinitialiserBase());
  beforeEach(async () => {
    // Chaque test part d'un nouveau stage : l'ancien, s'il reste, est effacé à la main
    await aide.interrogerBase(
      'DELETE FROM stages WHERE etudiant_id = 5 AND annee_universitaire = $1',
      [ANNEE_EN_COURS],
    );
    stageId = await declarerPourMoussa();
  });

  it('sans convention, avec un encadrant affecté : 200, le stage et sa preuve disparaissent, les personnes sont prévenues', async () => {
    aide.verifierSucces(await aide.appeler('PUT', '/api/stages/' + stageId + '/encadrant', 'adminInformatique', { encadrant_id: 2 }), 200);
    const preuves = await aide.interrogerBase('SELECT chemin FROM documents WHERE stage_id = $1', [stageId]);
    const cheminPreuve = path.join(RACINE, preuves[0].chemin);
    assert.ok(fs.existsSync(cheminPreuve));

    aide.verifierSucces(await supprimer(stageId, 'moussa'), 200);

    assert.equal(await stageExiste(stageId), false);
    assert.equal(fs.existsSync(cheminPreuve), false);
    for (const utilisateurId of [11, 2, 8]) {   // admin Informatique, encadrant, maître de stage
      assert.match(await aide.dernierMessage(utilisateurId), /a supprimé le stage déclaré par erreur chez Teranga Digital/);
    }
    // Il peut de nouveau déclarer un stage pour la même année
    await declarerPourMoussa();
  });

  it('convention en brouillon, soumise ou à corriger : 200', async () => {
    await ajouterConvention(stageId, 'brouillon');
    aide.verifierSucces(await supprimer(stageId, 'moussa'), 200);
    for (const statut of ['soumise', 'a_corriger']) {
      const autreStageId = await declarerPourMoussa();
      await ajouterConvention(autreStageId, statut);
      aide.verifierSucces(await supprimer(autreStageId, 'moussa'), 200);
      assert.equal(await stageExiste(autreStageId), false);
    }
  });

  it('convention confirmée par le maître de stage : 409, rien n\'est supprimé', async () => {
    await ajouterConvention(stageId, 'confirmee');
    const reponse = await supprimer(stageId, 'moussa');
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /déjà confirmé la convention/);
    assert.equal(await stageExiste(stageId), true);
  });

  it('stage créé par l\'école après une campagne : 409', async () => {
    await aide.interrogerBase('UPDATE stages SET origine = \'offre\' WHERE id = $1', [stageId]);
    const reponse = await supprimer(stageId, 'moussa');
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /contactez l'administration/);
    assert.equal(await stageExiste(stageId), true);
  });

  it('stage qui n\'est plus « déclaré » (en cours, clôturé) : 409', async () => {
    await aide.interrogerBase('UPDATE stages SET statut = \'en_cours\' WHERE id = $1', [stageId]);
    aide.verifierRefus(await supprimer(stageId, 'moussa'), 409);
    aide.verifierRefus(await supprimer(11, 'moussa'), 409);   // son stage 2025-2026 clôturé
    assert.equal(await stageExiste(stageId), true);
  });

  it('le stage d\'un autre étudiant : 404 ; un admin, un encadrant : 403 ; identifiant invalide : 400', async () => {
    aide.verifierRefus(await supprimer(stageId, 'awa'), 404);
    aide.verifierRefus(await supprimer(stageId, 'adminInformatique'), 403);
    aide.verifierRefus(await supprimer(stageId, 'mamadou'), 403);
    aide.verifierRefus(await supprimer('abc', 'moussa'), 400);
    assert.equal(await stageExiste(stageId), true);
  });
});
