// tests/conventions/etape7-pdf.js
// Étape 7 : le PDF numéroté (création dans /generer) et son téléchargement (GET /:id/pdf)

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { PDFDocument } = require('pdf-lib');
const aide = require('./aide');

const ANNEE = new Date().getFullYear();
const DOSSIER_PDF = path.resolve('uploads', 'conventions');
const MODELE = path.resolve('ressources', 'modele-convention.pdf');

// Supprime les PDF créés par ces tests (la base est remise à zéro : ils ne servent plus à rien).
function viderDossierPdf() {
  if (!fs.existsSync(DOSSIER_PDF)) {
    return;
  }
  for (const nom of fs.readdirSync(DOSSIER_PDF)) {
    fs.unlinkSync(path.join(DOSSIER_PDF, nom));
  }
}

function compterFichiersPdf() {
  if (!fs.existsSync(DOSSIER_PDF)) {
    return 0;
  }
  return fs.readdirSync(DOSSIER_PDF).length;
}

describe('Étape 7a : la génération crée le PDF, le téléchargement le sert', () => {
  before(() => {
    aide.reinitialiserBase();
    viderDossierPdf();
  });
  after(() => viderDossierPdf());

  it('avant la génération, le PDF n\'est pas disponible (404)', async () => {
    const reponse = await aide.appelerFichier('/api/conventions/4/pdf', 'khady');
    aide.verifierRefus(reponse, 404);
    assert.match(reponse.json.error.message, /pas encore disponible/);
  });

  it('l\'admin ALL génère la convention 5 : le PDF existe sur le disque', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.pdf_disponible, true);
    assert.equal('chemin_pdf' in reponse.json.data, false);   // le chemin ne sort jamais

    const lignes = await aide.interrogerBase('SELECT chemin_pdf FROM conventions WHERE id = 5');
    assert.match(lignes[0].chemin_pdf, /^uploads\/conventions\/[0-9a-f-]+\.pdf$/);
    assert.equal(fs.existsSync(path.resolve(lignes[0].chemin_pdf)), true);
  });

  it('l\'étudiant télécharge son PDF : un vrai PDF de 4 pages, nommé d\'après le numéro', async () => {
    const reponse = await aide.appelerFichier('/api/conventions/5/pdf', 'ibrahima');
    assert.equal(reponse.statut, 200);
    assert.match(reponse.typeContenu, /application\/pdf/);
    assert.match(reponse.disposition, new RegExp('CONV-' + ANNEE + '-0007\\.pdf'));
    assert.equal(reponse.octets.toString('latin1', 0, 4), '%PDF');

    const document = await PDFDocument.load(reponse.octets);
    assert.equal(document.getPageCount(), 4);
  });

  it('le maître de stage, l\'encadrant et les admins autorisés le téléchargent aussi (200)', async () => {
    for (const qui of ['babacar', 'seydou', 'adminGestion', 'adminTous']) {
      const reponse = await aide.appelerFichier('/api/conventions/5/pdf', qui);
      assert.equal(reponse.statut, 200, 'Refusé pour ' + qui);
    }
  });

  it('les autres n\'y ont pas accès (404) : admin d\'un autre département, autre étudiant, autre maître de stage', async () => {
    for (const qui of ['adminInformatique', 'cheikh', 'lamine', 'mamadou']) {
      const reponse = await aide.appelerFichier('/api/conventions/5/pdf', qui);
      aide.verifierRefus(reponse, 404);
    }
  });

  it('sans jeton (401), identifiant invalide (400), convention inexistante (404)', async () => {
    const sansJeton = await aide.appelerFichier('/api/conventions/5/pdf', null);
    aide.verifierRefus(sansJeton, 401);
    const invalide = await aide.appelerFichier('/api/conventions/abc/pdf', 'ibrahima');
    aide.verifierRefus(invalide, 400);
    const inexistante = await aide.appelerFichier('/api/conventions/999/pdf', 'ibrahima');
    aide.verifierRefus(inexistante, 404);
  });

  it('une convention dont le fichier n\'existe pas sur le disque : 404 propre', async () => {
    await aide.interrogerBase("UPDATE conventions SET chemin_pdf = 'uploads/demo/absent.pdf' WHERE id = 6");
    const reponse = await aide.appelerFichier('/api/conventions/6/pdf', 'fatou');
    aide.verifierRefus(reponse, 404);
    assert.match(reponse.json.error.message, /introuvable/);
  });

  it('après une demande de correction, le PDF est périmé : plus servi, pdf_disponible à false', async () => {
    const correction = await aide.appeler('POST', '/api/conventions/6/corriger', 'adminInformatique', { motif: 'Erreur dans l\'adresse.' });
    aide.verifierSucces(correction, 200);
    assert.equal(correction.json.data.pdf_disponible, false);

    const reponse = await aide.appelerFichier('/api/conventions/6/pdf', 'fatou');
    aide.verifierRefus(reponse, 404);
  });
});

describe('Étape 7b : régénération (le numéro est conservé, l\'ancien fichier est supprimé)', () => {
  before(() => {
    aide.reinitialiserBase();
    viderDossierPdf();
  });
  after(() => viderDossierPdf());

  it('la deuxième génération garde le numéro, change de fichier et supprime l\'ancien', async () => {
    const premiere = await aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion');
    aide.verifierSucces(premiere, 200);
    const avant = await aide.interrogerBase('SELECT numero, chemin_pdf FROM conventions WHERE id = 5');

    // On simule le retour à « validée par l'encadrant » (ce que fait le circuit après une correction)
    await aide.interrogerBase(`UPDATE conventions SET statut = 'validee_encadrant' WHERE id = 5`);

    const seconde = await aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion');
    aide.verifierSucces(seconde, 200);
    const apres = await aide.interrogerBase('SELECT numero, chemin_pdf FROM conventions WHERE id = 5');

    assert.equal(apres[0].numero, avant[0].numero);
    assert.notEqual(apres[0].chemin_pdf, avant[0].chemin_pdf);
    assert.equal(fs.existsSync(path.resolve(avant[0].chemin_pdf)), false);   // l'ancien est supprimé
    assert.equal(fs.existsSync(path.resolve(apres[0].chemin_pdf)), true);
    assert.equal(compterFichiersPdf(), 1);
  });
});

describe('Étape 7c : si la création du PDF échoue, rien ne change', () => {
  before(() => {
    aide.reinitialiserBase();
    viderDossierPdf();
  });
  after(() => viderDossierPdf());

  it('erreur 500, convention inchangée, aucun fichier ; le numéro consommé laisse un trou', async () => {
    // On cache le modèle le temps d'un appel. Le « finally » le remet toujours en place.
    // Si tu interromps les tests pile à ce moment : git restore ressources/modele-convention.pdf
    const modeleCache = MODELE + '.cache';
    fs.renameSync(MODELE, modeleCache);
    let reponse;
    try {
      reponse = await aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion');
    } finally {
      fs.renameSync(modeleCache, MODELE);
    }
    aide.verifierRefus(reponse, 500);
    assert.doesNotMatch(reponse.json.error.message, /ENOENT|modele|pdf/i);   // aucun détail technique

    const lignes = await aide.interrogerBase('SELECT statut, numero, chemin_pdf FROM conventions WHERE id = 5');
    assert.equal(lignes[0].statut, 'validee_encadrant');
    assert.equal(lignes[0].numero, null);
    assert.equal(lignes[0].chemin_pdf, null);

    const historique = await aide.interrogerBase(
      `SELECT COUNT(*)::int AS nombre FROM historique
       WHERE objet = 'convention' AND objet_id = 5 AND nouveau_statut = 'generee'`
    );
    assert.equal(historique[0].nombre, 0);
    assert.equal(compterFichiersPdf(), 0);
  });

  it('la génération suivante réussit : le numéro 0007 est perdu, elle reçoit 0008', async () => {
    const reponse = await aide.appeler('POST', '/api/conventions/5/generer', 'adminGestion');
    aide.verifierSucces(reponse, 200);
    assert.equal(reponse.json.data.numero, 'CONV-' + ANNEE + '-0008');
  });
});