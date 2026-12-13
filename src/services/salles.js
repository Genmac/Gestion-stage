// src/services/salles.js
// Requêtes SQL des salles de soutenance. Les salles sont communes à l'école :
// tout admin de département les ajoute, les renomme ou les retire (décidé le 12 décembre).

const db = require('../config/db');

async function listerSalles() {
  const resultat = await db.query('SELECT id, nom FROM salles ORDER BY nom');
  return resultat.rows;
}

// Renvoie la salle créée { id, nom }. Un nom déjà pris lève l'erreur 23505 (index unique) : le contrôleur répond 409.
async function creerSalle(nom) {
  const resultat = await db.query(
    'INSERT INTO salles (nom) VALUES ($1) RETURNING id, nom',
    [nom]
  );
  return resultat.rows[0];
}

// Renvoie la salle renommée, ou null si elle n'existe pas. Même erreur 23505 si le nom est pris.
async function renommerSalle(salleId, nom) {
  const resultat = await db.query(
    'UPDATE salles SET nom = $2 WHERE id = $1 RETURNING id, nom',
    [salleId, nom]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Le nombre de soutenances (passées, à venir ou annulées) qui utilisent cette salle.
// La base interdit de retirer une salle qui en a au moins une (ON DELETE RESTRICT) :
// on vérifie avant, pour répondre un message clair.
async function compterSoutenancesDeLaSalle(salleId) {
  const resultat = await db.query(
    'SELECT COUNT(*)::int AS nombre FROM soutenances WHERE salle_id = $1',
    [salleId]
  );
  return resultat.rows[0].nombre;
}

// Renvoie true si la salle a été retirée, false si elle n'existait pas.
async function supprimerSalle(salleId) {
  const resultat = await db.query('DELETE FROM salles WHERE id = $1', [salleId]);
  return resultat.rowCount === 1;
}

module.exports = {
  listerSalles,
  creerSalle,
  renommerSalle,
  compterSoutenancesDeLaSalle,
  supprimerSalle,
};
