// tests/conventions/aide.js
// Les petites fonctions communes aux tests des conventions :
// remise à zéro de la base, démarrage du serveur, connexion des comptes du seed,
// envoi d'une requête et vérification de la réponse.

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const assert = require('node:assert/strict');

const RACINE = path.resolve(__dirname, '../..');
const MOT_DE_PASSE = 'password123';
const DOSSIER_UPLOADS = path.join(RACINE, 'uploads');
const DOSSIER_PDF = path.join(DOSSIER_UPLOADS, 'conventions');

// Un nom court par compte du seed (tous ont le mot de passe password123)
const COMPTES = {
  adminTous: 'admin@ecole.test',
  adminInformatique: 'admin.informatique@ecole.test',
  adminGestion: 'admin.gestion@ecole.test',
  mamadou: 'mamadou.diagne@ecole.test',       // encadrant Informatique (id 2)
  aissatou: 'aissatou.kane@ecole.test',       // encadrante Informatique (id 13)
  seydou: 'seydou.cisse@ecole.test',          // encadrant Gestion (id 12)
  cheikh: 'cheikh.faye@ecole.test',           // étudiant (id 3)
  awa: 'awa.diop@ecole.test',                 // étudiante (id 4)
  moussa: 'moussa.camara@ecole.test',         // étudiant (id 5), stage 2025-2026 clôturé
  fatou: 'fatou.ndiaye@ecole.test',           // étudiante (id 6)
  ibrahima: 'ibrahima.ba@ecole.test',         // étudiant Gestion (id 7)
  aminata: 'aminata.sow@ecole.test',          // étudiante (id 14)
  ousmane: 'ousmane.diallo@ecole.test',       // étudiant (id 15)
  mariama: 'mariama.fall@ecole.test',         // étudiante (id 16)
  abdoulaye: 'abdoulaye.gueye@ecole.test',    // étudiant (id 17)
  khady: 'khady.mbaye@ecole.test',            // étudiante (id 18)
  pape: 'pape.diouf@ecole.test',              // étudiant (id 19)
  lamine: 'lamine.thiam@teranga-digital.test',   // maître de stage (id 8)
  ndeye: 'ndeye.seck@teranga-digital.test',      // maître de stage (id 9)
  babacar: 'babacar.niang@sahel-finance.test',   // maître de stage (id 10)
};

// Le code d'erreur attendu pour chaque statut d'erreur (règle de l'équipe)
const CODES_ERREUR = {
  400: 'VALIDATION_ERROR',
  401: 'NON_AUTHENTIFIE',
  403: 'ACCES_REFUSE',
  404: 'INTROUVABLE',
  409: 'CONFLIT',
  413: 'FICHIER_TROP_GROS',
  429: 'TROP_DE_TENTATIVES',
  500: 'ERREUR_SERVEUR',
};

let serveur = null;
let adresse = '';
const jetons = {};

// ----- Les PDF des conventions générées -----
// uploads/conventions/ contient aussi les PDF de la vraie base de développement : les tests ne doivent jamais
// vider ce dossier. Un test qui génère note les PDF présents AVANT, et supprime ensuite seulement les nouveaux.

function listerPdfConventions() {
  if (!fs.existsSync(DOSSIER_PDF)) {
    return [];
  }
  return fs.readdirSync(DOSSIER_PDF);
}

function listerNouveauxPdf(pdfAvant) {
  return listerPdfConventions().filter((nom) => !pdfAvant.includes(nom));
}

function supprimerNouveauxPdf(pdfAvant) {
  for (const nom of listerNouveauxPdf(pdfAvant)) {
    fs.unlinkSync(path.join(DOSSIER_PDF, nom));
  }
}

// ----- Les fichiers déposés par les tests -----
// Le serveur range chaque fichier déposé dans uploads/, à côté de ceux de la vraie base de développement.
// envoyerFichier note donc ce que chaque dépôt a ajouté, et arreterServeur supprime ces fichiers à la fin.
// On compare autour de CHAQUE dépôt, pas du début à la fin des tests : un fichier déposé par quelqu'un
// sur son propre serveur pendant ces deux minutes serait sinon supprimé avec les nôtres.

const fichiersDeposes = [];

function listerUploads() {
  if (!fs.existsSync(DOSSIER_UPLOADS)) {
    return [];
  }
  return fs.readdirSync(DOSSIER_UPLOADS);
}

function noterNouveauxFichiers(nomsAvant) {
  for (const nom of listerUploads()) {
    if (!nomsAvant.includes(nom)) {
      fichiersDeposes.push(nom);
    }
  }
}

// force : un fichier déjà supprimé par le serveur (dépôt refusé, fichier retiré) n'est pas une erreur
function supprimerFichiersDeposes() {
  for (const nom of fichiersDeposes) {
    fs.rmSync(path.join(DOSSIER_UPLOADS, nom), { force: true });
  }
}

// ----- Base de données -----

// Efface tout et réinsère les données de démonstration, dans un processus à part
// (db/schema.js et db/seed.js ferment la connexion en terminant : on ne les appelle pas directement).
function reinitialiserBase() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusé : ces tests effacent la base.');
  }
  // Sans les fichiers de démonstration : plus rapide, et les fichiers de uploads/demo/ ne bougent pas
  const environnement = { ...process.env, SEED_SANS_FICHIERS: '1' };
  execSync('node db/schema.js && node db/seed.js', { cwd: RACINE, stdio: 'pipe', env: environnement });
}

// Lance une requête SQL pour vérifier ce qui est réellement écrit en base.
async function interrogerBase(texteSql, parametres) {
  const db = require('../../src/config/db');
  const resultat = await db.query(texteSql, parametres);
  return resultat.rows;
}

// Les tests des campagnes font candidater Awa (compte 4). Dans le seed, son stage n° 10 est en cours (2025-2026) :
// avec la règle « un stage à la fois » (décidé le 20 décembre), elle ne pourrait pas candidater.
// On clôture donc son stage, directement en base, juste après reinitialiserBase().
async function cloturerLeStageDAwa() {
  await interrogerBase("UPDATE stages SET statut = 'cloture' WHERE id = 10");
}

// La dernière ligne d'historique d'une convention.
async function derniereLigneHistorique(conventionId) {
  const lignes = await interrogerBase(
    `SELECT ancien_statut, nouveau_statut, commentaire, fait_par
     FROM historique
     WHERE objet = 'convention' AND objet_id = $1
     ORDER BY id DESC LIMIT 1`,
    [conventionId]
  );
  return lignes[0];
}

// Le texte de la dernière notification reçue par un utilisateur (ou null s'il n'en a aucune).
async function dernierMessage(utilisateurId) {
  const lignes = await interrogerBase(
    'SELECT message FROM notifications WHERE utilisateur_id = $1 ORDER BY id DESC LIMIT 1',
    [utilisateurId]
  );
  if (lignes.length === 0) {
    return null;
  }
  return lignes[0].message;
}

// ----- Serveur -----

// Démarre le serveur sur un port libre (0 = le système choisit).
async function demarrerServeur() {
  const app = require('../../src/server');
  await new Promise((resolve) => {
    serveur = app.listen(0, resolve);
  });
  adresse = 'http://127.0.0.1:' + serveur.address().port;
}

async function arreterServeur() {
  await new Promise((resolve) => {
    serveur.close(resolve);
    serveur.closeAllConnections();
  });
  const db = require('../../src/config/db');
  await db.pool.end();
  supprimerFichiersDeposes();
}

// ----- Requêtes -----

function fabriquerEntetes(qui, avecCorps) {
  const entetes = {};
  if (qui !== null && qui !== undefined) {
    if (!jetons[qui]) {
      throw new Error('Compte inconnu dans les tests : ' + qui);
    }
    entetes.Authorization = 'Bearer ' + jetons[qui];
  }
  if (avecCorps) {
    entetes['Content-Type'] = 'application/json';
  }
  return entetes;
}

// Envoie une requête. qui : le nom d'un compte de COMPTES, ou null pour « sans jeton ».
// Renvoie { statut, json }.
async function appeler(methode, chemin, qui, corps) {
  const entetes = fabriquerEntetes(qui, corps !== undefined);

  let contenu;
  if (corps !== undefined) {
    contenu = JSON.stringify(corps);
  }

  const reponse = await fetch(adresse + chemin, { method: methode, headers: entetes, body: contenu });
  let json = null;
  try {
    json = await reponse.json();
  } catch (err) {
    json = null;
  }
  return { statut: reponse.status, json: json };
}

// Comme appeler, sans corps, avec un jeton donné au lieu d'un nom de compte.
async function appelerAvecJeton(methode, chemin, jeton) {
  const reponse = await fetch(adresse + chemin, { method: methode, headers: { Authorization: 'Bearer ' + jeton } });
  return { statut: reponse.status, json: await reponse.json() };
}

// Les en-têtes d'une réponse (une page ou l'API).
async function lireEntetes(chemin) {
  const reponse = await fetch(adresse + chemin);
  return reponse.headers;
}

// Comme appeler, mais pour une réponse qui peut être un fichier (le PDF) :
// renvoie { statut, typeContenu, disposition, octets, json }.
// json n'est rempli que si la réponse est du JSON (les erreurs).
async function appelerFichier(chemin, qui) {
  const entetes = fabriquerEntetes(qui, false);
  const reponse = await fetch(adresse + chemin, { method: 'GET', headers: entetes });

  const octets = Buffer.from(await reponse.arrayBuffer());
  const typeContenu = reponse.headers.get('content-type') || '';
  let json = null;
  if (typeContenu.includes('application/json')) {
    json = JSON.parse(octets.toString('utf8'));
  }
  return {
    statut: reponse.status,
    typeContenu: typeContenu,
    disposition: reponse.headers.get('content-disposition') || '',
    octets: octets,
    json: json,
  };
}

// Envoie un fichier comme le ferait un formulaire HTML (multipart), avec POST.
// fichier : { octets, nom, typeMime }, ou null pour n'envoyer aucun fichier.
// nomChamp : le nom du champ du formulaire (« fichier », ou « cv » pour une candidature).
// champs (facultatif) : les autres champs du formulaire, ex. { poste: 'Développeur' } (déclaration d'un stage).
// lettre (facultatif) : un second fichier, envoyé dans le champ « lettre » (lettre de motivation d'une candidature).
// Renvoie { statut, json }.
async function envoyerFichier(chemin, qui, fichier, nomChamp, champs, lettre) {
  const entetes = fabriquerEntetes(qui, false);   // pas de Content-Type : fetch le fabrique avec la bonne limite

  const formulaire = new FormData();
  if (champs) {
    for (const nom of Object.keys(champs)) {
      formulaire.append(nom, String(champs[nom]));
    }
  }
  if (fichier === null) {
    formulaire.append('commentaire', 'aucun fichier dans cette requête');
  } else {
    formulaire.append(nomChamp, new Blob([fichier.octets], { type: fichier.typeMime }), fichier.nom);
  }
  if (lettre) {
    formulaire.append('lettre', new Blob([lettre.octets], { type: lettre.typeMime }), lettre.nom);
  }

  const nomsAvant = listerUploads();
  const reponse = await fetch(adresse + chemin, { method: 'POST', headers: entetes, body: formulaire });
  noterNouveauxFichiers(nomsAvant);
  let json = null;
  try {
    json = await reponse.json();
  } catch (err) {
    json = null;
  }
  return { statut: reponse.status, json: json };
}

// Connecte chaque compte une seule fois : le jeton dépend de l'id et du mot de passe haché, que le seed remet
// toujours à la même valeur. Il reste donc valable après chaque remise à zéro de la base.
async function connecterTous() {
  const noms = Object.keys(COMPTES);
  for (const nom of noms) {
    const reponse = await appeler('POST', '/api/auth/connexion', null, {
      email: COMPTES[nom],
      mot_de_passe: MOT_DE_PASSE,
    });
    if (reponse.statut !== 200) {
      throw new Error('Connexion impossible pour ' + nom + ' (statut ' + reponse.statut + ')');
    }
    jetons[nom] = reponse.json.data.jeton;
  }
}

// ----- Dates -----

// Une date lointaine mais acceptée (la limite est de 5 ans) : dateDansDesAnnees(2, '12-31') → '2028-12-31' en 2026.
// Calculée, pour que les tests marchent encore dans quelques années.
function dateDansDesAnnees(nombre, moisEtJour) {
  return String(new Date().getFullYear() + nombre) + '-' + moisEtJour;
}

// ----- Vérifications -----

function verifierSucces(reponse, statut) {
  assert.equal(reponse.statut, statut, 'Réponse reçue : ' + reponse.statut + ' ' + JSON.stringify(reponse.json));
  assert.equal(reponse.json.success, true);
}

function verifierRefus(reponse, statut) {
  assert.equal(reponse.statut, statut, 'Réponse reçue : ' + reponse.statut + ' ' + JSON.stringify(reponse.json));
  assert.equal(reponse.json.success, false);
  assert.equal(reponse.json.error.code, CODES_ERREUR[statut]);
}

// Les id d'une liste, triés (pour ne pas dépendre de l'ordre d'affichage).
function listerIds(reponse) {
  return reponse.json.data.map((convention) => convention.id).sort((a, b) => a - b);
}

module.exports = {
  dateDansDesAnnees,
  listerPdfConventions,
  listerNouveauxPdf,
  supprimerNouveauxPdf,
  reinitialiserBase,
  interrogerBase,
  cloturerLeStageDAwa,
  derniereLigneHistorique,
  dernierMessage,
  demarrerServeur,
  arreterServeur,
  connecterTous,
  appeler,
  appelerAvecJeton,
  lireEntetes,
  appelerFichier,
  envoyerFichier,
  verifierSucces,
  verifierRefus,
  listerIds,
};