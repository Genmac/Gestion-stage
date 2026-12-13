// src/services/departements.js
// Requête SQL des départements (formulaires de l'admin : comptes, filtres).

const db = require('../config/db');

// Tous les départements, « ALL » compris (il sert aux comptes de l'administration générale)
async function listerDepartements() {
  const resultat = await db.query('SELECT id, nom FROM departements ORDER BY nom');
  return resultat.rows;
}

// Un département choisi dans un filtre, ou null s'il n'existe pas
async function trouverDepartement(departementId) {
  const resultat = await db.query('SELECT id, nom FROM departements WHERE id = $1', [departementId]);
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

module.exports = { listerDepartements, trouverDepartement };
