// db/schema.js
// Recrée toute la structure de la base à partir de db/schema.sql.
// ATTENTION : schema.sql commence par des DROP TABLE, donc ce script EFFACE toutes les données.
// Utilisation : npm run db:schema

const fs = require('fs');
const path = require('path');
const db = require('../src/config/db');

async function executerSchema() {
  const cheminFichier = path.join(__dirname, 'schema.sql');
  const contenuSql = fs.readFileSync(cheminFichier, 'utf8');

  try {
    // PostgreSQL l'exécute comme un seul bloc : si une instruction échoue, rien n'est appliqué.
    await db.query(contenuSql);
    console.log('Structure de la base créée.');
  } catch (err) {
    console.error('Erreur pendant la création de la structure :', err.message);
    process.exitCode = 1;
  } finally {
    // Sans cela, la connexion reste ouverte et le script ne se termine jamais
    await db.pool.end();
  }
}

executerSchema();
