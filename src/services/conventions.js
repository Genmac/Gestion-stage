// src/services/conventions.js
// Requêtes SQL des conventions (et, plus tard, leurs transactions).
// Ce fichier ne vérifie aucune règle métier et ne touche jamais à « res » :
// les vérifications sont dans controllers/conventions.js.

const db = require('../config/db');

// ===================== LECTURE D'UNE CONVENTION =====================

// Renvoie le stage_id d'une convention, ou null si la convention n'existe pas.
// Le contrôleur en a besoin pour appeler trouverStageAccessible AVANT de lire le détail :
// on ne charge jamais les informations d'une convention que l'utilisateur n'a pas le droit de voir.
async function trouverStageIdDeLaConvention(conventionId) {
  const resultat = await db.query(
    'SELECT stage_id FROM conventions WHERE id = $1',
    [conventionId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0].stage_id;
}

// Renvoie la convention avec l'étudiant, l'entreprise, le maître de stage,
// l'encadrant et le statut du stage, ou null si elle n'existe pas.
//
// - LEFT JOIN pour le maître de stage et l'encadrant : tous deux peuvent être absents.
// - to_char sur les dates : sans cela, le serveur renvoie des dates avec une heure
//   et un fuseau (« 2026-12-04T00:00:00.000Z ») qui peuvent afficher la veille.
// - chemin_pdf n'est JAMAIS sélectionné : on ne montre pas où est rangé un fichier.
//   On calcule seulement un booléen pdf_disponible.
async function lireConventionComplete(conventionId) {
  const resultat = await db.query(
    `SELECT c.id, c.stage_id, c.sujet, c.missions,
            to_char(c.date_debut, 'YYYY-MM-DD') AS date_debut,
            to_char(c.date_fin, 'YYYY-MM-DD') AS date_fin,
            c.gratification, c.statut, c.motif, c.numero,
            (c.chemin_pdf IS NOT NULL) AS pdf_disponible,
            c.created_at,
            s.statut AS stage_statut, s.poste, s.annee_universitaire,
            ue.id AS etudiant_id, ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            et.matricule AS etudiant_matricule, et.filiere AS etudiant_filiere,
            et.niveau AS etudiant_niveau,
            en.id AS entreprise_id, en.raison_sociale AS entreprise_raison_sociale,
            en.ville AS entreprise_ville,
            um.id AS maitre_stage_id, um.nom AS maitre_stage_nom,
            um.prenom AS maitre_stage_prenom, ms.fonction AS maitre_stage_fonction,
            ua.id AS encadrant_id, ua.nom AS encadrant_nom, ua.prenom AS encadrant_prenom
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN etudiants et ON et.utilisateur_id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     LEFT JOIN utilisateurs um ON um.id = s.maitre_stage_id
     LEFT JOIN maitres_stage ms ON ms.utilisateur_id = s.maitre_stage_id
     LEFT JOIN utilisateurs ua ON ua.id = s.encadrant_id
     WHERE c.id = $1`,
    [conventionId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// ===================== LISTES « À TRAITER » =====================
// Une requête par cas, écrite en entier (la règle d'accès est la même que celle de
// services/acces.js). Les plus anciennes d'abord : ce sont celles qui attendent depuis le plus longtemps.

// Maître de stage : les conventions soumises sur ses stages (c'est à lui de confirmer).
async function listerATraiterMaitreStage(maitreStageId) {
  const resultat = await db.query(
    `SELECT c.id, c.statut, c.created_at,
            ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     WHERE c.statut = 'soumise' AND s.maitre_stage_id = $1
     ORDER BY c.created_at, c.id`,
    [maitreStageId]
  );
  return resultat.rows;
}

// Encadrant : les conventions confirmées sur les stages qu'il encadre (c'est à lui de valider).
async function listerATraiterEncadrant(encadrantId) {
  const resultat = await db.query(
    `SELECT c.id, c.statut, c.created_at,
            ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     WHERE c.statut = 'confirmee' AND s.encadrant_id = $1
     ORDER BY c.created_at, c.id`,
    [encadrantId]
  );
  return resultat.rows;
}

// Admin d'un département : à générer (validee_encadrant) ou à vérifier (signee),
// pour les étudiants de SON département seulement.
async function listerATraiterAdminDepartement(departementId) {
  const resultat = await db.query(
    `SELECT c.id, c.statut, c.created_at,
            ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     WHERE c.statut IN ('validee_encadrant', 'signee') AND ue.departement_id = $1
     ORDER BY c.created_at, c.id`,
    [departementId]
  );
  return resultat.rows;
}

// Admin « ALL » : comme l'admin de département, mais pour tous les départements.
async function listerATraiterAdminTous() {
  const resultat = await db.query(
    `SELECT c.id, c.statut, c.created_at,
            ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     WHERE c.statut IN ('validee_encadrant', 'signee')
     ORDER BY c.created_at, c.id`
  );
  return resultat.rows;
}

module.exports = {
  trouverStageIdDeLaConvention,
  lireConventionComplete,
  listerATraiterMaitreStage,
  listerATraiterEncadrant,
  listerATraiterAdminDepartement,
  listerATraiterAdminTous,
};