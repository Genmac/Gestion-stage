// tests/conventions/etape19-deploiement.js
// Étape 19 : ce qu'il faut pour servir toute l'école (décidé le 12 décembre) :
//   - la limite de connexion compte les échecs par adresse e-mail (le Wi-Fi de l'école partage une seule IP) ;
//   - les listes longues (comptes, stages de l'admin) sont découpées en pages de 50 ;
//   - l'import CSV des étudiants (tout ou rien).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const aide = require('./aide');

describe('Étape 19a : limite de connexion par e-mail', () => {
  before(() => aide.reinitialiserBase());

  it('10 échecs sur un e-mail le bloquent (429), même avec le bon mot de passe', async () => {
    for (let essai = 1; essai <= 10; essai++) {
      const reponse = await aide.appeler('POST', '/api/auth/connexion', null, { email: 'fatou.ndiaye@ecole.test', mot_de_passe: 'faux' });
      assert.equal(reponse.statut, 401);
    }
    const bloque = await aide.appeler('POST', '/api/auth/connexion', null, { email: 'Fatou.Ndiaye@ecole.test ', mot_de_passe: 'password123' });
    aide.verifierRefus(bloque, 429);
  });

  it('depuis la même adresse IP, les autres comptes se connectent toujours', async () => {
    const autre = await aide.appeler('POST', '/api/auth/connexion', null, { email: 'khady.mbaye@ecole.test', mot_de_passe: 'password123' });
    aide.verifierSucces(autre, 200);
  });
});

describe('Étape 19b : les listes de l\'admin découpées en pages de 50', () => {
  before(async () => {
    aide.reinitialiserBase();
    // 60 étudiants de plus en Informatique (département 2), nommés « Zz Essai 01 » à « Zz Essai 60 »
    await aide.interrogerBase(
      `INSERT INTO utilisateurs (nom, prenom, email, mot_de_passe, role, departement_id)
       SELECT 'Zz Essai ' || lpad(n::text, 2, '0'), 'Page', 'essai' || n || '@ecole.test', 'x', 'etudiant', 2
       FROM generate_series(1, 60) AS n`);
  });

  it('comptes : page 1 = 50 comptes, page 2 = la suite ; le total compte tout', async () => {
    const page1 = await aide.appeler('GET', '/api/utilisateurs?page=1&recherche=Zz Essai', 'adminInformatique');
    aide.verifierSucces(page1, 200);
    assert.equal(page1.json.data.total, 60);
    assert.equal(page1.json.data.par_page, 50);
    assert.equal(page1.json.data.comptes.length, 50);
    const page2 = await aide.appeler('GET', '/api/utilisateurs?page=2&recherche=Zz Essai', 'adminInformatique');
    assert.equal(page2.json.data.comptes.length, 10);
    assert.equal(page2.json.data.comptes[9].nom, 'Zz Essai 60');
  });

  it('comptes : le filtre « Département » de l\'administration générale (les maîtres de stage restent)', async () => {
    const gestion = await aide.appeler('GET', '/api/utilisateurs?page=1&departement_id=3', 'adminTous');
    aide.verifierSucces(gestion, 200);
    const attendus = await aide.interrogerBase(
      "SELECT COUNT(*)::int AS nombre FROM utilisateurs WHERE departement_id = 3 OR role = 'maitre_stage'");
    assert.equal(gestion.json.data.total, attendus[0].nombre);
    for (const compte of gestion.json.data.comptes) {
      assert.ok(compte.departement_id === 3 || compte.role === 'maitre_stage');
    }
    // L'admin d'un département reste dans sa portée, même s'il demande un autre département
    const ignore = await aide.appeler('GET', '/api/utilisateurs?page=1&departement_id=3&role=etudiant', 'adminInformatique');
    assert.ok(ignore.json.data.comptes.every((compte) => compte.departement_id === 2));
  });

  it('comptes : sans « page », la liste reste un tableau (les autres écrans) ; page invalide = 400', async () => {
    const liste = await aide.appeler('GET', '/api/utilisateurs?role=encadrant', 'adminInformatique');
    assert.ok(Array.isArray(liste.json.data));
    aide.verifierRefus(await aide.appeler('GET', '/api/utilisateurs?page=0', 'adminInformatique'), 400);
    aide.verifierRefus(await aide.appeler('GET', '/api/utilisateurs?page=abc', 'adminInformatique'), 400);
  });

  it('stages : une page, filtrée par statut, recherche (étudiant ou entreprise) et département', async () => {
    const tous = await aide.appeler('GET', '/api/stages?page=1', 'adminInformatique');
    aide.verifierSucces(tous, 200);
    const attendus = await aide.interrogerBase('SELECT COUNT(*)::int AS nombre FROM stages WHERE departement_id = 2');
    assert.equal(tous.json.data.total, attendus[0].nombre);
    const enCours = await aide.appeler('GET', '/api/stages?page=1&statut=en_cours', 'adminInformatique');
    assert.ok(enCours.json.data.stages.every((stage) => stage.statut === 'en_cours'));
    const cheikh = await aide.appeler('GET', '/api/stages?page=1&recherche=faye', 'adminInformatique');
    assert.deepEqual(cheikh.json.data.stages.map((stage) => stage.etudiant_id), [3]);
    const gestion = await aide.appeler('GET', '/api/stages?page=1&departement_id=3', 'adminTous');
    assert.equal(gestion.json.data.total, 1);
    aide.verifierRefus(await aide.appeler('GET', '/api/stages?page=1&statut=perdu', 'adminInformatique'), 400);
    // Les autres rôles ne sont pas concernés : leur liste reste un tableau
    const encadrant = await aide.appeler('GET', '/api/stages?page=1', 'mamadou');
    assert.ok(Array.isArray(encadrant.json.data));
  });
});

describe('Étape 19c : import CSV des étudiants (tout ou rien)', () => {
  before(() => aide.reinitialiserBase());

  const ENTETE = 'nom;prénom;email;telephone;code_permanent;filière;niveau';

  it('un fichier correct : les comptes sont créés dans le département de l\'admin, sans pouvoir se connecter', async () => {
    const contenu = '﻿' + ENTETE + '\r\n'
      + 'Diallo;Aïda;Aida.Diallo@ecole.test;771112233;900900;Informatique;L3\r\n'
      + '"Sy";"Moussa";moussa.sy@ecole.test;;900901;;\r\n\r\n';
    const reponse = await aide.appeler('POST', '/api/utilisateurs/import', 'adminInformatique', { contenu: contenu });
    aide.verifierSucces(reponse, 201);
    assert.equal(reponse.json.data.crees, 2);
    const comptes = await aide.interrogerBase(
      `SELECT u.email, u.role, u.departement_id, u.premiere_connexion, e.code_permanent, e.filiere
       FROM utilisateurs u JOIN etudiants e ON e.utilisateur_id = u.id
       WHERE e.code_permanent IN ('900900', '900901') ORDER BY e.code_permanent`);
    assert.deepEqual(comptes.map((c) => [c.email, c.role, c.departement_id, c.premiere_connexion, c.filiere]),
      [['aida.diallo@ecole.test', 'etudiant', 2, true, 'Informatique'], ['moussa.sy@ecole.test', 'etudiant', 2, true, null]]);
    // Personne ne connaît leur mot de passe : il faudra leur envoyer leurs accès
    const connexion = await aide.appeler('POST', '/api/auth/connexion', null, { email: 'aida.diallo@ecole.test', mot_de_passe: 'password123' });
    assert.equal(connexion.statut, 401);
  });

  it('une seule erreur : rien n\'est créé, et chaque erreur dit sa ligne', async () => {
    const contenu = ENTETE + '\n'
      + 'Ndiaye;Fanta;fanta.ndiaye@ecole.test;;900950;Informatique;L3\n'
      + 'Ba;;sans.prenom@ecole.test;;900951;;\n'
      + 'Kane;Ali;aida.diallo@ecole.test;;900952;;\n'
      + 'Fall;Awa;awa.fall@ecole.test;;900950;;\n'
      + 'Sow;Ndeye;pas-un-email;;900953;;\n';
    const reponse = await aide.appeler('POST', '/api/utilisateurs/import', 'adminInformatique', { contenu: contenu });
    aide.verifierRefus(reponse, 400);
    const details = reponse.json.error.details;
    assert.ok(details.some((d) => /^Ligne 3 : Le prénom est obligatoire/.test(d)));
    assert.ok(details.some((d) => /^Ligne 6 : L'email est obligatoire/.test(d)));
    // Les lignes 3 et 6 empêchent déjà l'import : les doublons ne sont cherchés que sur un fichier lisible
    const corrige = contenu.replace('Ba;;', 'Ba;Ali;').replace('pas-un-email', 'ndeye.sow@ecole.test');
    const deuxieme = await aide.appeler('POST', '/api/utilisateurs/import', 'adminInformatique', { contenu: corrige });
    aide.verifierRefus(deuxieme, 400);
    assert.deepEqual(deuxieme.json.error.details, [
      'Ligne 5 : le code permanent 900950 est déjà à la ligne 2.',
      'Ligne 4 : l\'e-mail aida.diallo@ecole.test est déjà utilisé par un compte.',
    ]);
    const crees = await aide.interrogerBase("SELECT COUNT(*)::int AS nombre FROM etudiants WHERE code_permanent LIKE '90095%'");
    assert.equal(crees[0].nombre, 0);
  });

  it('code permanent : exactement 6 chiffres, le premier n\'est pas 0 (décidé le 21 décembre)', async () => {
    const contenu = ENTETE + '\n'
      + 'Diop;Ami;ami.diop@ecole.test;;PD-2025-0001;;\n'
      + 'Diop;Abdou;abdou.diop@ecole.test;;012345;;\n'
      + 'Diop;Alioune;alioune.diop@ecole.test;;50169;;\n'
      + 'Diop;Astou;astou.diop@ecole.test;;5016990;;\n'
      + 'Diop;Awa;awa.diop2@ecole.test;;601777;;\n';
    const reponse = await aide.appeler('POST', '/api/utilisateurs/import', 'adminInformatique', { contenu: contenu });
    aide.verifierRefus(reponse, 400);
    const lignesRefusees = reponse.json.error.details.map((d) => d.slice(0, 8));
    assert.deepEqual(lignesRefusees, ['Ligne 2 ', 'Ligne 3 ', 'Ligne 4 ', 'Ligne 5 ']);   // la ligne 6 (601777) est bonne
    assert.match(reponse.json.error.details[0], /Le code permanent est obligatoire pour un étudiant : 6 chiffres/);
    // La même règle à la création d'un compte, un par un
    const compte = await aide.appeler('POST', '/api/utilisateurs', 'adminInformatique',
      { nom: 'Diop', prenom: 'Ami', email: 'ami.diop@ecole.test', role: 'etudiant', code_permanent: 'PD-2025-0001' });
    aide.verifierRefus(compte, 400);
    assert.match(compte.json.error.message, /code permanent/);
  });

  it('en-tête faux, fichier vide, mauvais nombre de colonnes : refusés', async () => {
    const mauvaisEntete = await aide.appeler('POST', '/api/utilisateurs/import', 'adminInformatique', { contenu: 'nom;email\nA;b@c.d' });
    aide.verifierRefus(mauvaisEntete, 400);
    assert.match(mauvaisEntete.json.error.details[0], /La première ligne doit être/);
    aide.verifierRefus(await aide.appeler('POST', '/api/utilisateurs/import', 'adminInformatique', { contenu: '' }), 400);
    const colonnes = await aide.appeler('POST', '/api/utilisateurs/import', 'adminInformatique', { contenu: ENTETE + '\nA;B;c@d.e' });
    assert.match(colonnes.json.error.details[0], /^Ligne 2 : 7 colonnes attendues, 3 trouvées/);
  });

  it('l\'administration générale choisit le département ; les autres rôles n\'importent pas', async () => {
    const contenu = ENTETE + '\nGueye;Bineta;bineta.gueye@ecole.test;;900960;Gestion;L3';
    const sansDepartement = await aide.appeler('POST', '/api/utilisateurs/import', 'adminTous', { contenu: contenu });
    aide.verifierRefus(sansDepartement, 400);
    const avec = await aide.appeler('POST', '/api/utilisateurs/import', 'adminTous', { contenu: contenu, departement_id: 3 });
    aide.verifierSucces(avec, 201);
    const compte = await aide.interrogerBase("SELECT departement_id FROM utilisateurs WHERE email = 'bineta.gueye@ecole.test'");
    assert.equal(compte[0].departement_id, 3);
    aide.verifierRefus(await aide.appeler('POST', '/api/utilisateurs/import', 'mamadou', { contenu: contenu }), 403);
  });
});
