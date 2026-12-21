// tests/conventions/etape15-admin.js
// Étape 15 : les pouvoirs de l'admin (décidé le 12 décembre, conception.md §11 point 14).
//   - l'admin d'un département fait, sur les stages de son département, ce que font les autres
//     (étudiant, maître de stage, encadrant), et la personne concernée est toujours prévenue ;
//   - il gère les entreprises et les salles, communes à l'école ;
//   - l'admin « ALL » consulte seulement (sauf les comptes).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');
const { listerAnneesUniversitairesPossibles } = require('../../src/services/dates');

// L'année du stage est choisie à la déclaration (décidé le 20 décembre)
const ANNEE_EN_COURS = listerAnneesUniversitairesPossibles(new Date())[1];

const PDF_VALIDE = Buffer.from('%PDF-1.4\n% faux fichier pour les tests\n');
const UN_PDF = { octets: PDF_VALIDE, nom: 'document.pdf', typeMime: 'application/pdf' };

const LIBELLES = [
  'Assiduité et ponctualité',
  'Comportement',
  'Intégration dans le milieu professionnel',
  'Relations avec les collègues',
  'Compétences techniques',
  'Autonomie et initiative',
];

function fabriquerNiveaux(niveau) {
  return LIBELLES.map((libelle) => ({ critere: libelle, niveau: niveau }));
}

// ===================== L'admin « ALL » consulte seulement =====================

describe('Étape 15a : l\'admin « ALL » lit tout, mais n\'écrit rien (sauf les comptes)', () => {
  before(() => aide.reinitialiserBase());

  it('il lit les départements et les salles (200)', async () => {
    const departements = await aide.appeler('GET', '/api/departements', 'adminTous');
    aide.verifierSucces(departements, 200);
    const noms = departements.json.data.map((departement) => departement.nom).sort();
    assert.deepEqual(noms, ['ALL', 'Gestion', 'Informatique']);
    aide.verifierSucces(await aide.appeler('GET', '/api/salles', 'adminTous'), 200);
  });

  it('il gère les salles, communes à l\'école (201, puis 200)', async () => {
    const creation = await aide.appeler('POST', '/api/salles', 'adminTous', { nom: 'Salle Z' });
    aide.verifierSucces(creation, 201);
    aide.verifierSucces(await aide.appeler('PUT', '/api/salles/' + creation.json.data.id, 'adminTous', { nom: 'Salle Z (rez-de-chaussée)' }), 200);
    aide.verifierSucces(await aide.appeler('DELETE', '/api/salles/' + creation.json.data.id, 'adminTous'), 200);
  });

  it('ses autres écritures sont refusées (403) : critère, entreprise, jalon, encadrant', async () => {
    const reponses = [
      await aide.appeler('POST', '/api/criteres', 'adminTous', { libelle: 'Créativité', ordre: 7 }),
      await aide.appeler('PUT', '/api/entreprises/1', 'adminTous', { raison_sociale: 'X', secteur_activite: 'Y' }),
      await aide.appeler('POST', '/api/stages/9/jalons', 'adminTous', { libelle: 'Bilan', date_limite: '2027-01-10' }),
      await aide.appeler('PUT', '/api/stages/9/encadrant', 'adminTous', { encadrant_id: 13 }),
    ];
    for (const reponse of reponses) {
      aide.verifierRefus(reponse, 403);
      assert.match(reponse.json.error.message, /consulte seulement/);
    }
  });

  it('les départements sont réservés aux admins (403 pour un encadrant, 401 sans jeton)', async () => {
    aide.verifierRefus(await aide.appeler('GET', '/api/departements', 'mamadou'), 403);
    aide.verifierRefus(await aide.appeler('GET', '/api/departements', null), 401);
  });
});

// ===================== Les salles =====================

describe('Étape 15b : l\'admin de département gère les salles', () => {
  before(() => aide.reinitialiserBase());

  it('ajouter (201), puis le même nom une seconde fois (409), un nom vide (400)', async () => {
    const reponse = await aide.appeler('POST', '/api/salles', 'adminInformatique', { nom: '  Salle C301  ' });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.nom, 'Salle C301');
    aide.verifierRefus(await aide.appeler('POST', '/api/salles', 'adminGestion', { nom: 'Salle C301' }), 409);
    aide.verifierRefus(await aide.appeler('POST', '/api/salles', 'adminInformatique', { nom: '   ' }), 400);
  });

  it('renommer (200), vers un nom déjà pris (409), une salle qui n\'existe pas (404)', async () => {
    const reponse = await aide.appeler('PUT', '/api/salles/3', 'adminInformatique', { nom: 'Amphi B (grand)' });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.nom, 'Amphi B (grand)');
    aide.verifierRefus(await aide.appeler('PUT', '/api/salles/3', 'adminInformatique', { nom: 'Salle A101' }), 409);
    aide.verifierRefus(await aide.appeler('PUT', '/api/salles/999', 'adminInformatique', { nom: 'Ailleurs' }), 404);
  });

  it('retirer : une salle qui a déjà servi reste (409) ; une salle neuve part (200)', async () => {
    const utilisee = await aide.appeler('DELETE', '/api/salles/2', 'adminInformatique');
    aide.verifierRefus(utilisee, 409);
    assert.match(utilisee.json.error.message, /soutenance/);

    const nouvelle = await aide.appeler('POST', '/api/salles', 'adminInformatique', { nom: 'Salle à retirer' });
    const salleId = nouvelle.json.data.id;
    aide.verifierSucces(await aide.appeler('DELETE', '/api/salles/' + salleId, 'adminInformatique'), 200);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/salles/' + salleId, 'adminInformatique'), 404);
  });

  it('un étudiant ou un encadrant ne gère pas les salles (403) ; identifiant invalide (400)', async () => {
    aide.verifierRefus(await aide.appeler('POST', '/api/salles', 'cheikh', { nom: 'Ma salle' }), 403);
    aide.verifierRefus(await aide.appeler('DELETE', '/api/salles/1', 'mamadou'), 403);
    aide.verifierRefus(await aide.appeler('PUT', '/api/salles/abc', 'adminInformatique', { nom: 'X' }), 400);
  });
});

// ===================== Les entreprises =====================

describe('Étape 15c : l\'admin crée et corrige les entreprises', () => {
  before(() => aide.reinitialiserBase());

  it('créée par un admin : directement validée (201)', async () => {
    const reponse = await aide.appeler('POST', '/api/entreprises', 'adminInformatique',
      { raison_sociale: 'Partenaire École', secteur_activite: 'Conseil', ville: 'Thiès' });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.entreprise.statut, 'validee');
    assert.equal(reponse.json.data.entreprise.pays, 'Sénégal');
  });

  it('proposée par un étudiant : reste à valider, et tout admin de département peut la valider', async () => {
    const proposee = await aide.appeler('POST', '/api/entreprises', 'cheikh',
      { raison_sociale: 'Start-up Dakar', secteur_activite: 'Numérique' });
    aide.verifierSucces(proposee, 201);
    const entreprise = proposee.json.data.entreprise;
    assert.equal(entreprise.statut, 'a_valider');

    // L'admin de Gestion la voit et la valide, même si l'étudiant est en Informatique
    const aValider = await aide.appeler('GET', '/api/entreprises/a-valider', 'adminGestion');
    assert.ok(aValider.json.data.some((ligne) => ligne.id === entreprise.id));
    aide.verifierSucces(await aide.appeler('PUT', '/api/entreprises/' + entreprise.id + '/valider', 'adminGestion'), 200);
  });

  it('modifier (200) : les doublons ne contiennent pas l\'entreprise elle-même', async () => {
    const reponse = await aide.appeler('PUT', '/api/entreprises/1', 'adminInformatique',
      { raison_sociale: 'Teranga Digital', secteur_activite: 'Numérique', ville: 'Saint-Louis', pays: 'Sénégal' });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.entreprise.ville, 'Saint-Louis');
    assert.deepEqual(reponse.json.data.entreprisesSimilaires, []);
    const lignes = await aide.interrogerBase('SELECT ville FROM entreprises WHERE id = 1');
    assert.equal(lignes[0].ville, 'Saint-Louis');
  });

  it('modifier : champ obligatoire vide (400), entreprise inconnue (404), étudiant (403)', async () => {
    aide.verifierRefus(await aide.appeler('PUT', '/api/entreprises/1', 'adminInformatique',
      { raison_sociale: '', secteur_activite: 'Numérique' }), 400);
    aide.verifierRefus(await aide.appeler('PUT', '/api/entreprises/999', 'adminInformatique',
      { raison_sociale: 'X', secteur_activite: 'Y' }), 404);
    aide.verifierRefus(await aide.appeler('PUT', '/api/entreprises/1', 'cheikh',
      { raison_sociale: 'X', secteur_activite: 'Y' }), 403);
  });
});

// ===================== La convention à la place des autres =====================

describe('Étape 15d : l\'admin confirme et valide une convention à la place des autres', () => {
  before(() => aide.reinitialiserBase());

  it('il confirme à la place du maître de stage (Babacar est prévenu), puis valide à la place de l\'encadrant', async () => {
    const confirmee = await aide.appeler('POST', '/api/conventions/2/confirmer', 'adminInformatique');
    aide.verifierSucces(confirmee, 200);
    assert.equal(confirmee.json.data.statut, 'confirmee');
    const ligne = await aide.derniereLigneHistorique(2);
    assert.equal(ligne.fait_par, 11);
    assert.match(await aide.dernierMessage(10), /L'administration/);

    const validee = await aide.appeler('POST', '/api/conventions/2/valider', 'adminInformatique');
    aide.verifierSucces(validee, 200);
    assert.equal(validee.json.data.statut, 'validee_encadrant');
    assert.match(await aide.dernierMessage(2), /L'administration/);   // Mamadou, l'encadrant du stage 2
  });

  it('jamais hors de son département : l\'admin de Gestion ne voit pas la convention 1 (404)', async () => {
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/1/soumettre', 'adminGestion'), 404);
  });
});

// ===================== Jalons, dépôts, retraits =====================

describe('Étape 15e : l\'admin organise les jalons, dépose et retire des fichiers', () => {
  before(() => aide.reinitialiserBase());

  it('il ajoute un jalon et change une date : l\'étudiant et l\'encadrant sont prévenus', async () => {
    const ajoute = await aide.appeler('POST', '/api/stages/9/jalons', 'adminInformatique',
      { libelle: 'Bilan à mi-parcours', date_limite: '2027-01-05' });
    aide.verifierSucces(ajoute, 201);
    assert.match(await aide.dernierMessage(3), /L'administration/);   // Cheikh
    assert.match(await aide.dernierMessage(2), /L'administration/);   // Mamadou

    aide.verifierSucces(await aide.appeler('PUT', '/api/jalons/1/date-limite', 'adminInformatique',
      { date_limite: '2027-01-20' }), 200);
    const lignes = await aide.interrogerBase('SELECT date_limite FROM jalons WHERE id = 1');
    assert.equal(lignes[0].date_limite, '2027-01-20');
  });

  it('il retire le fichier déposé par l\'étudiant : le jalon revient « à faire » et l\'étudiant est prévenu', async () => {
    const depot = await aide.envoyerFichier('/api/jalons/4/depot', 'cheikh', UN_PDF, 'fichier');
    aide.verifierSucces(depot, 200);
    const documents = await aide.interrogerBase('SELECT id FROM documents WHERE jalon_id = 4');
    const documentId = documents[0].id;

    aide.verifierSucces(await aide.appeler('DELETE', '/api/documents/' + documentId, 'adminInformatique'), 200);
    const jalons = await aide.interrogerBase('SELECT statut FROM jalons WHERE id = 4');
    assert.equal(jalons[0].statut, 'a_faire');
    assert.match(await aide.dernierMessage(3), /L'administration/);
  });

  it('il dépose à la place de l\'étudiant (l\'étudiant est prévenu), puis valide le rapport', async () => {
    const depot = await aide.envoyerFichier('/api/jalons/1/depot', 'adminInformatique', UN_PDF, 'fichier');
    aide.verifierSucces(depot, 200);
    const documents = await aide.interrogerBase('SELECT depose_par FROM documents WHERE jalon_id = 1');
    assert.equal(documents[0].depose_par, 11);
    assert.match(await aide.dernierMessage(3), /L'administration/);

    aide.verifierSucces(await aide.appeler('PUT', '/api/jalons/1/valider', 'adminInformatique'), 200);
  });
});

// ===================== Visites et notes =====================

describe('Étape 15f : l\'admin planifie une visite et saisit les notes', () => {
  before(() => aide.reinitialiserBase());

  it('la visite est enregistrée pour l\'encadrant du stage, qui est prévenu', async () => {
    const reponse = await aide.appeler('POST', '/api/stages/9/visites', 'adminInformatique',
      { date_visite: '2027-01-08', mode: 'sur_place' });
    aide.verifierSucces(reponse, 201);
    const lignes = await aide.interrogerBase('SELECT encadrant_id FROM visites WHERE id = $1', [reponse.json.data.id]);
    assert.equal(lignes[0].encadrant_id, 2);
    assert.match(await aide.dernierMessage(2), /L'administration/);
  });

  it('pas de visite sur un stage en cours sans encadrant (409)', async () => {
    // Le seed n'a pas de stage en cours sans encadrant : on retire celui du stage 13 pour ce test
    await aide.interrogerBase('UPDATE stages SET encadrant_id = NULL WHERE id = 13');
    const reponse = await aide.appeler('POST', '/api/stages/13/visites', 'adminInformatique',
      { date_visite: '2027-01-08', mode: 'sur_place' });
    aide.verifierRefus(reponse, 409);
    assert.match(reponse.json.error.message, /encadrant/);
    await aide.interrogerBase('UPDATE stages SET encadrant_id = 2 WHERE id = 13');
  });

  it('il saisit la note de stage à la place du maître de stage (Lamine est prévenu)', async () => {
    const reponse = await aide.appeler('PUT', '/api/evaluations/9/note-stage', 'adminInformatique',
      { note: 15, appreciation: 'Fiche reçue sur papier.', niveaux: fabriquerNiveaux('bien') });
    aide.verifierSucces(reponse, 201);
    const lignes = await aide.interrogerBase(
      'SELECT saisie_par FROM evaluations WHERE stage_id = 9 AND type = \'stage\'');
    assert.equal(lignes[0].saisie_par, 11);
    assert.match(await aide.dernierMessage(8), /L'administration/);
  });

  it('il marque la soutenance réalisée et saisit la note du jury (Mamadou est prévenu)', async () => {
    aide.verifierSucces(await aide.appeler('PUT', '/api/soutenances/3/realiser', 'adminInformatique'), 200);
    const reponse = await aide.appeler('PUT', '/api/evaluations/13/note-jury', 'adminInformatique',
      { note: 16.5, titre_decerne: 'Licence en informatique', appreciation: 'Très bonne soutenance.' });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.mention, 'Très bien');
    assert.match(await aide.dernierMessage(2), /L'administration/);
  });
});

// ===================== Encadrant et déclaration =====================

describe('Étape 15g : l\'admin change l\'encadrant et déclare un stage à la place de l\'étudiant', () => {
  before(() => aide.reinitialiserBase());

  it('changer l\'encadrant (200) : l\'ancien est prévenu ; le même encadrant une seconde fois (409)', async () => {
    aide.verifierSucces(await aide.appeler('PUT', '/api/stages/9/encadrant', 'adminInformatique', { encadrant_id: 13 }), 200);
    const lignes = await aide.interrogerBase('SELECT encadrant_id FROM stages WHERE id = 9');
    assert.equal(lignes[0].encadrant_id, 13);
    assert.match(await aide.dernierMessage(2), /Cheikh Faye/);   // Mamadou, l'ancien encadrant
    aide.verifierRefus(await aide.appeler('PUT', '/api/stages/9/encadrant', 'adminInformatique', { encadrant_id: 13 }), 409);
    // Mamadou ne voit plus le stage
    aide.verifierRefus(await aide.appeler('GET', '/api/stages/9', 'mamadou'), 404);
  });

  it('déclarer : l\'étudiant est obligatoire (400), et doit être de son département (404)', async () => {
    const champs = { entreprise_id: 1, poste: 'Développeur', date_acceptation: '2026-12-01', annee_universitaire: ANNEE_EN_COURS, maitre_stage_id: 8 };
    aide.verifierRefus(await aide.envoyerFichier('/api/stages', 'adminInformatique', UN_PDF, 'fichier', champs), 400);
    const autreDepartement = Object.assign({ etudiant_id: 7 }, champs);   // Ibrahima est en Gestion
    aide.verifierRefus(await aide.envoyerFichier('/api/stages', 'adminInformatique', UN_PDF, 'fichier', autreDepartement), 404);
  });

  it('déclarer pour Binta (201) : le stage est à elle, la preuve et l\'historique portent l\'admin, elle est prévenue', async () => {
    const champs = { etudiant_id: 22, entreprise_id: 1, poste: 'Développeuse', date_acceptation: '2026-12-01', annee_universitaire: ANNEE_EN_COURS, maitre_stage_id: 8 };
    const reponse = await aide.envoyerFichier('/api/stages', 'adminInformatique', UN_PDF, 'fichier', champs);
    aide.verifierSucces(reponse, 201);
    const stages = await aide.interrogerBase('SELECT id, etudiant_id, departement_id FROM stages WHERE etudiant_id = 22');
    assert.equal(stages.length, 1);
    assert.equal(stages[0].departement_id, 2);
    const preuves = await aide.interrogerBase('SELECT depose_par FROM documents WHERE stage_id = $1', [stages[0].id]);
    assert.equal(preuves[0].depose_par, 11);
    assert.match(await aide.dernierMessage(22), /L'administration/);
  });
});
