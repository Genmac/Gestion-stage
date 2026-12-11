// src/services/criteres.js
// Requêtes SQL des critères d'évaluation : la grille du maître de stage, définie par département.
// Ce fichier ne vérifie aucune règle métier et ne touche jamais à « res » :
// les vérifications sont dans controllers/criteres.js.

const db = require('../config/db');

// Renvoie { id, nom } du département, ou null s'il n'existe pas.
async function trouverDepartement(departementId) {
  const resultat = await db.query(
    'SELECT id, nom FROM departements WHERE id = $1',
    [departementId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Les critères d'UN département, dans l'ordre d'affichage du formulaire.
// Les deux listes (un département / tous) renvoient les mêmes colonnes : la page n'a qu'une forme à gérer.
async function listerCriteresDuDepartement(departementId) {
  const resultat = await db.query(
    `SELECT c.id, c.libelle, c.ordre, c.departement_id, d.nom AS departement
     FROM criteres c
     JOIN departements d ON d.id = c.departement_id
     WHERE c.departement_id = $1
     ORDER BY c.ordre, c.id`,
    [departementId]
  );
  return resultat.rows;
}

// Les critères de TOUS les départements (pour l'admin « ALL »), groupés par département.
async function listerTousLesCriteres() {
  const resultat = await db.query(
    `SELECT c.id, c.libelle, c.ordre, c.departement_id, d.nom AS departement
     FROM criteres c
     JOIN departements d ON d.id = c.departement_id
     ORDER BY d.nom, c.ordre, c.id`
  );
  return resultat.rows;
}

// Renvoie un critère avec le nom de son département, ou null s'il n'existe pas.
async function lireCritere(critereId) {
  const resultat = await db.query(
    `SELECT c.id, c.libelle, c.ordre, c.departement_id, d.nom AS departement
     FROM criteres c
     JOIN departements d ON d.id = c.departement_id
     WHERE c.id = $1`,
    [critereId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Renvoie l'id du critère créé.
// Un doublon (même libellé dans le même département) est refusé par la base : code 23505,
// que le contrôleur transforme en 409.
async function creerCritere(departementId, libelle, ordre) {
  const resultat = await db.query(
    `INSERT INTO criteres (departement_id, libelle, ordre)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [departementId, libelle, ordre]
  );
  return resultat.rows[0].id;
}

// Le département d'un critère ne change jamais : seuls le libellé et l'ordre se modifient.
// Renvoie true si le critère existait, false sinon.
async function modifierCritere(critereId, libelle, ordre) {
  const resultat = await db.query(
    'UPDATE criteres SET libelle = $2, ordre = $3 WHERE id = $1',
    [critereId, libelle, ordre]
  );
  return resultat.rowCount > 0;
}

// Supprimer un critère ne touche pas aux évaluations déjà faites : leur libellé est
// RECOPIÉ dans evaluation_niveaux, sans lien vers cette table.
// Renvoie true si le critère existait, false sinon.
async function supprimerCritere(critereId) {
  const resultat = await db.query(
    'DELETE FROM criteres WHERE id = $1',
    [critereId]
  );
  return resultat.rowCount > 0;
}

module.exports = {
  trouverDepartement,
  listerCriteresDuDepartement,
  listerTousLesCriteres,
  lireCritere,
  creerCritere,
  modifierCritere,
  supprimerCritere,
};