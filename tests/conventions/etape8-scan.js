// tests/conventions/etape8-scan.js
// Étape 8 : déposer le scan signé, le valider (le stage démarre, 3 jalons) ou le refuser.

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const aide = require('./aide');

const DOSSIER_UPLOADS = path.resolve('uploads');
const DOSSIER_PDF = path.resolve('uploads', 'conventions');
const PDF_VALIDE = Buffer.from('%PDF-1.4\n% faux scan pour les tests\n');
const UNE_JOURNEE = 24 * 60 * 60 * 1000;

// ----- Petites aides -----

// Les fichiers déposés directement dans uploads/ (les scans), sans les sous-dossiers.
function listerFichiersUploads() {
  if (!fs.existsSync(DOSSIER_UPLOADS)) {
    return [];
  }
  const elements = fs.readdirSync(DOSSIER_UPLOADS, { withFileTypes: true });
  return elements.filter((element) => element.isFile()).map((element) => element.name);
}

// Supprime les fichiers créés pendant les tests (la base est remise à zéro : ils ne servent plus).
function supprimerNouveauxFichiers(fichiersAvant) {
  for (const nom of listerFichiersUploads()) {
    if (!fichiersAvant.includes(nom)) {
      fs.unlinkSync(path.join(DOSSIER_UPLOADS, nom));
    }
  }
  if (fs.existsSync(DOSSIER_PDF)) {
    for (const nom of fs.readdirSync(DOSSIER_PDF)) {
      fs.unlinkSync(path.join(DOSSIER_PDF, nom));
    }
  }
}

// Dépose un vrai (petit) PDF sur la convention.
function deposerScan(conventionId, qui) {
  const fichier = { octets: PDF_VALIDE, nom: 'scan_signe.pdf', typeMime: 'application/pdf' };
  return aide.envoyerFichier('/api/conventions/' + conventionId + '/scan', qui, fichier, 'fichier');
}

function ajouterJours(dateIso, nombreDeJours) {
  const date = new Date(dateIso + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + nombreDeJours);
  return date.toISOString().slice(0, 10);
}

function compterJoursEntre(dateDebut, dateFin) {
  return Math.round((new Date(dateFin + 'T00:00:00Z') - new Date(dateDebut + 'T00:00:00Z')) / UNE_JOURNEE);
}

async function listerJalons(stageId) {
  return aide.interrogerBase(
    `SELECT type, libelle, to_char(date_limite, 'YYYY-MM-DD') AS date_limite, statut
     FROM jalons WHERE stage_id = $1 ORDER BY id`,
    [stageId]
  );
}

// ===================== 8a : DÉPOSER LE SCAN =====================

describe('Étape 8a : déposer le scan signé (POST /:id/scan)', () => {
  let fichiersAvant = [];
  before(() => {
    aide.reinitialiserBase();
    fichiersAvant = listerFichiersUploads();
  });
  after(() => supprimerNouveauxFichiers(fichiersAvant));

  it('sans fichier (400)', async () => {
    const reponse = await aide.envoyerFichier('/api/conventions/6/scan', 'fatou', null, 'fichier');
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.message, /fichier est obligatoire/);
  });

  it('mauvais nom de champ (400)', async () => {
    const fichier = { octets: PDF_VALIDE, nom: 'scan_signe.pdf', typeMime: 'application/pdf' };
    const reponse = await aide.envoyerFichier('/api/conventions/6/scan', 'fatou', fichier, 'autre');
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.message, /un seul fichier/);
  });

  it('un faux PDF : le contenu ne correspond pas à l\'extension (400)', async () => {
    const fichier = { octets: Buffer.from('ceci est du texte, pas un PDF'), nom: 'faux.pdf', typeMime: 'application/pdf' };
    const reponse = await aide.envoyerFichier('/api/conventions/6/scan', 'fatou', fichier, 'fichier');
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.message, /ne correspond pas/);
  });

  it('une extension non autorisée (400)', async () => {
    const fichier = { octets: Buffer.from('des notes'), nom: 'notes.txt', typeMime: 'text/plain' };
    const reponse = await aide.envoyerFichier('/api/conventions/6/scan', 'fatou', fichier, 'fichier');
    aide.verifierRefus(reponse, 400);
    assert.match(reponse.json.error.message, /Type de fichier refusé/);
  });

  it('plus de 10 Mo (413)', async () => {
    const octets = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(10 * 1024 * 1024 + 2048)]);
    const fichier = { octets: octets, nom: 'gros.pdf', typeMime: 'application/pdf' };
    const reponse = await aide.envoyerFichier('/api/conventions/6/scan', 'fatou', fichier, 'fichier');
    assert.equal(reponse.statut, 413);
    assert.equal(reponse.json.error.code, 'FICHIER_TROP_GROS');
  });

  it('mauvais rôle (403) et sans jeton (401) ; l\'admin « ALL » consulte seulement', async () => {
    for (const qui of ['babacar', 'mamadou', 'adminTous']) {
      const reponse = await deposerScan(6, qui);
      aide.verifierRefus(reponse, 403);
    }
    const sansJeton = await deposerScan(6, null);
    aide.verifierRefus(sansJeton, 401);
  });

  it('chaque refus supprime le fichier déjà écrit : uploads/ ne change pas', async () => {
    const nombreAvant = listerFichiersUploads().length;

    aide.verifierRefus(await deposerScan(1, 'ousmane'), 409);     // brouillon
    aide.verifierRefus(await deposerScan(7, 'pape'), 409);        // déjà signée
    aide.verifierRefus(await deposerScan(9, 'cheikh'), 409);      // validée
    aide.verifierRefus(await deposerScan(6, 'cheikh'), 404);      // la convention d'une autre
    aide.verifierRefus(await deposerScan('abc', 'fatou'), 400);   // identifiant invalide
    aide.verifierRefus(await deposerScan(999, 'fatou'), 404);     // inexistante

    const fauxPdf = { octets: Buffer.from('pas un pdf'), nom: 'faux.pdf', typeMime: 'application/pdf' };
    aide.verifierRefus(await aide.envoyerFichier('/api/conventions/6/scan', 'fatou', fauxPdf, 'fichier'), 400);

    assert.equal(listerFichiersUploads().length, nombreAvant);
  });

  it('Fatou dépose son scan : statut signee, document, historique, notification', async () => {
    const nombreAvant = listerFichiersUploads().length;

    const reponse = await deposerScan(6, 'fatou');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'signee');
    assert.equal(reponse.json.data.stage.statut, 'declare');   // le stage ne démarre qu'à la validation du scan

    const documents = await aide.interrogerBase(
      `SELECT nom_original, chemin, mime_type, taille, depose_par FROM documents
       WHERE stage_id = 6 AND type = 'convention_signee'`
    );
    assert.equal(documents.length, 1);
    assert.equal(documents[0].nom_original, 'scan_signe.pdf');
    assert.equal(documents[0].mime_type, 'application/pdf');
    assert.equal(documents[0].taille, PDF_VALIDE.length);
    assert.equal(documents[0].depose_par, 6);
    assert.equal(fs.existsSync(path.resolve(documents[0].chemin)), true);
    assert.equal(listerFichiersUploads().length, nombreAvant + 1);

    const ligne = await aide.derniereLigneHistorique(6);
    assert.equal(ligne.ancien_statut, 'generee');
    assert.equal(ligne.nouveau_statut, 'signee');
    assert.equal(ligne.fait_par, 6);

    const message = await aide.dernierMessage(11);
    assert.match(message, /scan signé de la convention de Fatou Ndiaye est déposé/);
  });

  it('l\'admin Informatique voit maintenant les conventions 6 et 7 à traiter', async () => {
    const reponse = await aide.appeler('GET', '/api/conventions/a-traiter', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.deepEqual(aide.listerIds(reponse), [6, 7]);
  });

  it('déposer une deuxième fois (409) : le fichier est supprimé et rien n\'est ajouté', async () => {
    const nombreAvant = listerFichiersUploads().length;
    const reponse = await deposerScan(6, 'fatou');
    aide.verifierRefus(reponse, 409);
    assert.equal(listerFichiersUploads().length, nombreAvant);

    const documents = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM documents WHERE stage_id = 6 AND type = 'convention_signee'`
    );
    assert.equal(documents[0].nombre, 1);
  });
});

// ===================== 8b : VALIDER LE SCAN =====================

describe('Étape 8b : valider le scan (POST /:id/valider-scan) : le stage démarre', () => {
  before(() => aide.reinitialiserBase());

  it('mauvais rôle (403) : étudiant, encadrant, maître de stage', async () => {
    for (const qui of ['pape', 'mamadou', 'lamine']) {
      const reponse = await aide.appeler('POST', '/api/conventions/7/valider-scan', qui);
      aide.verifierRefus(reponse, 403);
    }
  });

  it('l\'admin Gestion ne peut pas valider un étudiant d\'Informatique (404)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/7/valider-scan', 'adminGestion');
    aide.verifierRefus(reponse, 404);
  });

  it('mauvais statut : générée (6), validée (9), refusée (8) (409)', async () => {
    for (const conventionId of [6, 9, 8]) {
      const reponse = await aide.appeler('POST', '/api/conventions/' + conventionId + '/valider-scan', 'adminInformatique');
      aide.verifierRefus(reponse, 409);
    }
  });

  it('identifiant invalide (400), inexistante (404), sans jeton (401)', async () => {
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/abc/valider-scan', 'adminInformatique'), 400);
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/999/valider-scan', 'adminInformatique'), 404);
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/7/valider-scan', null), 401);
  });

  it('l\'admin Informatique valide le scan de Pape : convention validée, stage en cours', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/7/valider-scan', 'adminInformatique');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'validee');
    assert.equal(reponse.json.data.stage.statut, 'en_cours');
  });

  it('deux lignes d\'historique : la convention puis le stage', async () => {
    const ligneConvention = await aide.derniereLigneHistorique(7);
    assert.equal(ligneConvention.ancien_statut, 'signee');
    assert.equal(ligneConvention.nouveau_statut, 'validee');
    assert.equal(ligneConvention.fait_par, 11);

    const lignesStage = await aide.interrogerBase(
      `SELECT ancien_statut, nouveau_statut, fait_par FROM historique
       WHERE objet = 'stage' AND objet_id = 7 ORDER BY id DESC LIMIT 1`
    );
    assert.equal(lignesStage[0].ancien_statut, 'declare');
    assert.equal(lignesStage[0].nouveau_statut, 'en_cours');
    assert.equal(lignesStage[0].fait_par, 11);
  });

  it('trois jalons, aux bonnes dates : milieu, fin + 7 jours, fin + 14 jours', async () => {
    const convention = await aide.appeler('GET', '/api/conventions/7', 'adminInformatique');
    const dateDebut = convention.json.data.date_debut;
    const dateFin = convention.json.data.date_fin;
    const moitie = Math.floor(compterJoursEntre(dateDebut, dateFin) / 2);

    const jalons = await listerJalons(7);
    assert.equal(jalons.length, 3);

    assert.equal(jalons[0].type, 'rapport_intermediaire');
    assert.equal(jalons[0].libelle, 'Rapport intermédiaire');
    assert.equal(jalons[0].date_limite, ajouterJours(dateDebut, moitie));

    assert.equal(jalons[1].type, 'rapport_final');
    assert.equal(jalons[1].libelle, 'Rapport final');
    assert.equal(jalons[1].date_limite, ajouterJours(dateFin, 7));

    assert.equal(jalons[2].type, 'attestation');
    assert.equal(jalons[2].libelle, 'Attestation de fin de stage');
    assert.equal(jalons[2].date_limite, ajouterJours(dateFin, 14));

    for (const jalon of jalons) {
      assert.equal(jalon.statut, 'a_faire');
    }
  });

  it('l\'étudiant, le maître de stage et l\'encadrant sont prévenus', async () => {
    assert.match(await aide.dernierMessage(19), /votre stage chez Sahel Finance a démarré/);
    assert.match(await aide.dernierMessage(10), /Le stage de Pape Diouf chez Sahel Finance a démarré/);
    assert.match(await aide.dernierMessage(13), /Le stage de Pape Diouf chez Sahel Finance a démarré/);
  });

  it('statut final : plus aucune action possible (409), et toujours 3 jalons', async () => {
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/7/valider-scan', 'adminInformatique'), 409);
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/7/refuser-scan', 'adminInformatique', { motif: 'Test.' }), 409);
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/7/corriger', 'adminInformatique', { motif: 'Test.' }), 409);
    assert.equal((await listerJalons(7)).length, 3);
  });
});

// ===================== 8c : REFUSER LE SCAN =====================

describe('Étape 8c : refuser le scan (POST /:id/refuser-scan)', () => {
  let fichiersAvant = [];
  before(() => {
    aide.reinitialiserBase();
    fichiersAvant = listerFichiersUploads();
  });
  after(() => supprimerNouveauxFichiers(fichiersAvant));

  it('motif absent, vide ou pas du texte (400)', async () => {
    for (const corps of [{}, { motif: '   ' }, { motif: 123 }]) {
      const reponse = await aide.appeler('POST', '/api/conventions/7/refuser-scan', 'adminInformatique', corps);
      aide.verifierRefus(reponse, 400);
    }
  });

  it('mauvais rôle (403)', async () => {
    for (const qui of ['pape', 'mamadou', 'lamine']) {
      const reponse = await aide.appeler('POST', '/api/conventions/7/refuser-scan', qui, { motif: 'Test.' });
      aide.verifierRefus(reponse, 403);
    }
  });

  it('mauvais département (404) et mauvais statut : générée (6), validée (9) (409)', async () => {
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/7/refuser-scan', 'adminGestion', { motif: 'Test.' }), 404);
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/6/refuser-scan', 'adminInformatique', { motif: 'Test.' }), 409);
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/9/refuser-scan', 'adminInformatique', { motif: 'Test.' }), 409);
  });

  it('identifiant invalide (400), inexistante (404), sans jeton (401)', async () => {
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/abc/refuser-scan', 'adminInformatique', { motif: 'Test.' }), 400);
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/999/refuser-scan', 'adminInformatique', { motif: 'Test.' }), 404);
    aide.verifierRefus(await aide.appeler('POST', '/api/conventions/7/refuser-scan', null, { motif: 'Test.' }), 401);
  });

  it('l\'admin refuse le scan de Pape : retour à « generee », motif, historique, notification', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/7/refuser-scan', 'adminInformatique', {
      motif: 'Le cachet de l\'entreprise est illisible.',
    });
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'generee');
    assert.equal(reponse.json.data.motif, 'Le cachet de l\'entreprise est illisible.');
    assert.equal(reponse.json.data.stage.statut, 'declare');   // le stage ne démarre pas

    const ligne = await aide.derniereLigneHistorique(7);
    assert.equal(ligne.ancien_statut, 'signee');
    assert.equal(ligne.nouveau_statut, 'generee');
    assert.equal(ligne.commentaire, 'Le cachet de l\'entreprise est illisible.');
    assert.equal(ligne.fait_par, 11);

    const message = await aide.dernierMessage(19);
    assert.match(message, /Le cachet de l'entreprise est illisible\./);
    assert.match(message, /Déposez un nouveau scan/);
  });

  it('le scan refusé reste dans « documents » (trace), aucun jalon n\'est créé', async () => {
    const documents = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM documents WHERE stage_id = 7 AND type = 'convention_signee'`
    );
    assert.equal(documents[0].nombre, 1);
    assert.equal((await listerJalons(7)).length, 0);
  });

  it('refuser une deuxième fois (409)', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/7/refuser-scan', 'adminInformatique', { motif: 'Encore.' });
    aide.verifierRefus(reponse, 409);
  });

  it('Pape redépose un scan : un deuxième document s\'ajoute, la convention est de nouveau « signee »', async () => {
    const reponse = await deposerScan(7, 'pape');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.statut, 'signee');

    const documents = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM documents WHERE stage_id = 7 AND type = 'convention_signee'`
    );
    assert.equal(documents[0].nombre, 2);
  });
});

// ===================== 8d : TOUT OU RIEN, ET DOUBLE CLIC =====================

describe('Étape 8d : valider le scan, tout ou rien', () => {
  before(() => aide.reinitialiserBase());

  it('si le stage n\'est plus « déclaré », rien ne change (409) : ni convention, ni jalon', async () => {
    await aide.interrogerBase(`UPDATE stages SET statut = 'annule' WHERE id = 7`);

    const reponse = await aide.appeler('POST', '/api/conventions/7/valider-scan', 'adminInformatique');
    aide.verifierRefus(reponse, 409);

    const conventions = await aide.interrogerBase('SELECT statut FROM conventions WHERE id = 7');
    assert.equal(conventions[0].statut, 'signee');
    assert.equal((await listerJalons(7)).length, 0);
  });
});

describe('Étape 8d : deux validations en même temps (double clic)', () => {
  before(() => aide.reinitialiserBase());

  it('une seule réussit (200), l\'autre est refusée (409) : 3 jalons, une seule ligne d\'historique', async () => {
    const reponses = await Promise.all([
      aide.appeler('POST', '/api/conventions/7/valider-scan', 'adminInformatique'),
      aide.appeler('POST', '/api/conventions/7/valider-scan', 'adminInformatique'),
    ]);
    const statuts = reponses.map((reponse) => reponse.statut).sort();
    assert.deepEqual(statuts, [200, 409]);

    assert.equal((await listerJalons(7)).length, 3);
    const lignes = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM historique
       WHERE objet = 'convention' AND objet_id = 7 AND nouveau_statut = 'validee'`
    );
    assert.equal(lignes[0].nombre, 1);
  });
});

// ===================== 8e : LE CIRCUIT COMPLET =====================

describe('Étape 8e : le circuit complet, de « soumise » au stage en cours', () => {
  let fichiersAvant = [];
  before(() => {
    aide.reinitialiserBase();
    fichiersAvant = listerFichiersUploads();
  });
  after(() => supprimerNouveauxFichiers(fichiersAvant));

  it('Mariama (convention 2) : confirmer, valider, générer, déposer, valider le scan', async () => {
    aide.verifierSucces(await aide.appeler('POST', '/api/conventions/2/confirmer', 'babacar'), 200);
    aide.verifierSucces(await aide.appeler('POST', '/api/conventions/2/valider', 'mamadou'), 200);

    const generation = await aide.appeler('POST', '/api/conventions/2/generer', 'adminInformatique');
    aide.verifierSucces(generation, 200);
    assert.match(generation.json.data.numero, /^CONV-\d{4}-0007$/);

    aide.verifierSucces(await deposerScan(2, 'mariama'), 200);
    aide.verifierSucces(await aide.appeler('POST', '/api/conventions/2/valider-scan', 'adminInformatique'), 200);

    const convention = await aide.appeler('GET', '/api/conventions/2', 'mariama');
    aide.verifierSucces(convention, 200);
    assert.equal(convention.json.data.statut, 'validee');
    assert.equal(convention.json.data.stage.statut, 'en_cours');
    assert.equal(convention.json.data.pdf_disponible, true);
  });

  it('l\'historique raconte tout le circuit, dans l\'ordre', async () => {
    const lignes = await aide.interrogerBase(
      `SELECT nouveau_statut FROM historique
       WHERE objet = 'convention' AND objet_id = 2 ORDER BY id`
    );
    const statuts = lignes.map((ligne) => ligne.nouveau_statut);
    assert.deepEqual(statuts, ['soumise', 'confirmee', 'validee_encadrant', 'generee', 'signee', 'validee']);
  });

  it('le stage a ses trois jalons, et l\'étudiante télécharge toujours son PDF', async () => {
    assert.equal((await listerJalons(2)).length, 3);
    const pdf = await aide.appelerFichier('/api/conventions/2/pdf', 'mariama');
    assert.equal(pdf.statut, 200);
    assert.equal(pdf.octets.toString('latin1', 0, 4), '%PDF');
  });
});