// db/fichiers-demo.js
// Crée les fichiers de démonstration cités dans seed.sql (uploads/demo/…), pour que « Voir » et « Télécharger »
// montrent un vrai document (décidé le 27 décembre). Appelé par seed.js, après l'insertion des données.
// Les conventions générées sont de vraies conventions, faites avec le modèle de l'école.
// Les autres documents (preuves, rapports, CV…) sont une page simple avec leur nom.

const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const db = require('../src/config/db');
const { lireDonneesPourPdf } = require('../src/services/conventions');
const { creerPdfConvention } = require('../src/services/pdf-convention');

const RACINE = path.join(__dirname, '..');
const DOSSIER_IMAGES = path.join(RACINE, 'public', 'images');

// Les titres des documents, selon leur type en base
const TITRES = {
  preuve_acceptation: 'Preuve d\'acceptation du stage',
  convention_signee: 'Convention signée (scan)',
  rapport_intermediaire: 'Rapport intermédiaire de stage',
  rapport_final: 'Rapport final de stage',
  attestation: 'Attestation de fin de stage',
};

// Une page A4 avec un titre et le nom de l'étudiant
async function creerPdfSimple(titre, etudiant) {
  const pdf = await PDFDocument.create();
  const police = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595, 842]);
  page.drawText(titre, { x: 60, y: 740, size: 22, font: police });
  page.drawText(etudiant, { x: 60, y: 705, size: 14, font: police });
  page.drawText('Document de démonstration : son contenu n\'est pas réel.', { x: 60, y: 670, size: 11, font: police });
  return pdf.save();
}

function ecrireFichier(chemin, octets) {
  fs.writeFileSync(path.join(RACINE, chemin), octets);
}

// Deux preuves du seed sont des images (.png, .jpg) : on recopie une image de l'application
async function creerFichierDocument(document) {
  if (document.mime_type === 'image/png') {
    fs.copyFileSync(path.join(DOSSIER_IMAGES, 'embleme-uam.png'), path.join(RACINE, document.chemin));
    return;
  }
  if (document.mime_type === 'image/jpeg') {
    fs.copyFileSync(path.join(DOSSIER_IMAGES, 'batiment-uam.jpg'), path.join(RACINE, document.chemin));
    return;
  }
  ecrireFichier(document.chemin, await creerPdfSimple(TITRES[document.type], document.etudiant));
}

async function creerFichiersDesDocuments() {
  const resultat = await db.query(
    `SELECT d.type, d.chemin, d.mime_type, u.prenom || ' ' || u.nom AS etudiant
     FROM documents d
     JOIN stages s ON s.id = d.stage_id
     JOIN utilisateurs u ON u.id = s.etudiant_id
     WHERE d.chemin LIKE 'uploads/demo/%'`,
  );
  for (const document of resultat.rows) {
    await creerFichierDocument(document);
  }
}

async function creerFichiersDesConventions() {
  const resultat = await db.query(
    `SELECT id, numero, chemin_pdf FROM conventions WHERE chemin_pdf LIKE 'uploads/demo/%'`,
  );
  for (const convention of resultat.rows) {
    const donnees = await lireDonneesPourPdf(db, convention.id);
    ecrireFichier(convention.chemin_pdf, await creerPdfConvention(convention.numero, donnees));
  }
}

async function creerFichiersDesCandidatures() {
  const resultat = await db.query(
    `SELECT c.cv_chemin, c.lettre_chemin, u.prenom || ' ' || u.nom AS etudiant
     FROM candidatures c
     JOIN utilisateurs u ON u.id = c.etudiant_id
     WHERE c.cv_chemin LIKE 'uploads/demo/%'`,
  );
  for (const candidature of resultat.rows) {
    ecrireFichier(candidature.cv_chemin, await creerPdfSimple('Curriculum vitae', candidature.etudiant));
    if (candidature.lettre_chemin !== null) {
      ecrireFichier(candidature.lettre_chemin, await creerPdfSimple('Lettre de motivation', candidature.etudiant));
    }
  }
}

async function creerFichiersDeDemonstration() {
  fs.mkdirSync(path.join(RACINE, 'uploads', 'demo'), { recursive: true });
  await creerFichiersDesDocuments();
  await creerFichiersDesConventions();
  await creerFichiersDesCandidatures();
}

module.exports = { creerFichiersDeDemonstration };
