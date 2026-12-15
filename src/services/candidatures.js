// Requêtes SQL des candidatures : déposer, lister, retirer, retrouver une candidature avec sa campagne.
// Ce fichier ne vérifie aucune règle d'accès et ne touche jamais à « res » : les vérifications sont dans
// controllers/candidatures.js.

const db = require("../config/db");

// Une candidature vivante : ni retirée ni annulée (la même définition que l'index uq_candidature_active)
async function trouverCandidatureVivante(campagneId, etudiantId) {
  const resultat = await db.query(
    `SELECT id, statut
     FROM candidatures
     WHERE campagne_id = $1 AND etudiant_id = $2 AND statut NOT IN ('retiree', 'annulee')`,
    [campagneId, etudiantId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Enregistre la candidature avec son CV. Renvoie la ligne créée.
// donnees : { campagneId, etudiantId, message }. fichier : req.file (rempli par multer).
// Si l'étudiant double-clique, l'index uq_candidature_active lève l'erreur 23505 : le contrôleur la traduit en 409.
async function creerCandidature(donnees, fichier) {
  const resultat = await db.query(
    `INSERT INTO candidatures (campagne_id, etudiant_id, message, cv_nom_original, cv_chemin, cv_mime_type, cv_taille)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, campagne_id, statut, message, cv_nom_original, created_at`,
    [
      donnees.campagneId,
      donnees.etudiantId,
      donnees.message,
      fichier.originalname.slice(0, 255),
      fichier.path,
      fichier.mimetype.slice(0, 100),
      fichier.size,
    ],
  );
  return resultat.rows[0];
}

// Les candidatures d'un étudiant, les plus récentes d'abord, avec ce qu'il faut pour les afficher
// (titre, type, entreprise et état de la campagne). Le chemin du CV n'est jamais renvoyé.
async function listerCandidaturesDeLEtudiant(etudiantId) {
  const resultat = await db.query(
    `SELECT ca.id, ca.campagne_id, c.titre AS campagne_titre, c.type AS campagne_type,
            en.raison_sociale AS entreprise, c.statut AS campagne_statut, c.date_limite AS campagne_date_limite,
            ca.statut, ca.message, ca.cv_nom_original, ca.stage_id,
            ca.created_at, ca.transmise_le, ca.decidee_le
     FROM candidatures ca
     JOIN campagnes c ON c.id = ca.campagne_id
     JOIN entreprises en ON en.id = c.entreprise_id
     WHERE ca.etudiant_id = $1
     ORDER BY ca.created_at DESC, ca.id DESC`,
    [etudiantId],
  );
  return resultat.rows;
}

// Une candidature avec le département et le titre de sa campagne (pour les règles d'accès), ou null
async function trouverCandidature(candidatureId) {
  const resultat = await db.query(
    `SELECT ca.id, ca.campagne_id, ca.etudiant_id, ca.statut, ca.message,
            ca.cv_nom_original, ca.cv_chemin, ca.cv_mime_type, ca.stage_id,
            c.departement_id AS campagne_departement_id, c.titre AS campagne_titre
     FROM candidatures ca
     JOIN campagnes c ON c.id = ca.campagne_id
     WHERE ca.id = $1`,
    [candidatureId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// envoyee ou transmise → retiree. Renvoie true si la candidature a été retirée, false si elle était déjà décidée,
// retirée ou annulée. « statut IN (...) » dans l'UPDATE : deux clics ensemble, un seul passe.
async function retirerCandidature(candidatureId, etudiantId) {
  const resultat = await db.query(
    `UPDATE candidatures SET statut = 'retiree'
     WHERE id = $1 AND etudiant_id = $2 AND statut IN ('envoyee', 'transmise')`,
    [candidatureId, etudiantId],
  );
  return resultat.rowCount === 1;
}

module.exports = {
  trouverCandidatureVivante,
  creerCandidature,
  listerCandidaturesDeLEtudiant,
  trouverCandidature,
  retirerCandidature,
};
