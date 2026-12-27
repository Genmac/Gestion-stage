// db/seed.js
// Remplit la base avec les données de démonstration de db/seed.sql.
// À lancer APRÈS db/schema.js (les tables doivent exister).
// Utilisation : npm run db:seed

const fs = require('fs');
const path = require('path');
const db = require('../src/config/db');
const { creerFichiersDeDemonstration } = require('./fichiers-demo');

async function executerSeed() {
  // Pas de données de démonstration en production.
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusé : pas de données de démonstration en production.');
    process.exitCode = 1;
    await db.pool.end();
    return;
  }

  const cheminFichier = path.join(__dirname, 'seed.sql');
  const contenuSql = fs.readFileSync(cheminFichier, 'utf8');

  if (contenuSql.trim() === '') {
    console.log('seed.sql est vide : rien à insérer.');
    await db.pool.end();
    return;
  }

  try {
    //un seul bloc, tout passe ou rien ne passe
    await db.query(contenuSql);
    // Les tests automatiques relancent le seed des dizaines de fois et n'ont pas besoin des fichiers
    if (process.env.SEED_SANS_FICHIERS !== '1') {
      await creerFichiersDeDemonstration();
    }
    console.log('Données de démonstration insérées.');
  } catch (err) {
    console.error('Erreur pendant l\'insertion des données :', err.message);
    process.exitCode = 1;
  } finally {
    await db.pool.end();
  }
}

executerSeed();
