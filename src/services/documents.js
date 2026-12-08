// Requêtes SQL des documents : lecture d'un document (pour le téléchargement).
// Le service ne vérifie aucun droit : le contrôleur l'a déjà fait (voir services/acces.js).
// Un document n'a pas de statut : c'est le JALON qui est validé.

const db = require("../config/db");

// Le document tel qu'il est en base, y compris son chemin sur le disque. null s'il n'existe pas.
// Le chemin ne sort JAMAIS dans une réponse : seul le contrôleur du téléchargement l'utilise.
async function lireDocument(documentId) {
  const resultat = await db.query(
    `SELECT id, stage_id, jalon_id, type, nom_original, chemin, depose_par
     FROM documents
     WHERE id = $1`,
    [documentId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

module.exports = {
  lireDocument,
};
