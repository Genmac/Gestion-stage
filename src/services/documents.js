// Requêtes SQL des documents : lecture (pour le téléchargement) et retrait d'un fichier déposé par erreur.
// Le service ne vérifie aucun droit : le contrôleur l'a déjà fait (voir services/acces.js).
// Un document n'a pas de statut : c'est le JALON qui est validé.

const db = require('../config/db');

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

// L'id du dernier fichier déposé sur ce jalon (le plus récent), ou null s'il n'y en a aucun.
// L'id départage deux dépôts faits dans la même seconde.
async function trouverDernierDocumentDuJalon(jalonId) {
  const resultat = await db.query(
    `SELECT id
     FROM documents
     WHERE jalon_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT 1`,
    [jalonId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0].id;
}

// Retire le fichier : le document est supprimé de la base, le jalon revient TOUJOURS à « a_faire »
// (il faudra un nouveau dépôt, puis une nouvelle décision : personne ne garde la validation d'un fichier qu'il n'a pas vu).
// On ne touche ni à jalons.commentaire, ni aux lignes d'historique déjà écrites.
// « AND statut = $3 » : le statut que le contrôleur a lu ; s'il a changé entre-temps, rien n'est fait (false, donc 409).
// Le fichier sur le disque n'est PAS supprimé ici : c'est le contrôleur qui le fait APRÈS le COMMIT.
async function retirerDocument(document, jalon, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE jalons SET statut = 'a_faire'
       WHERE id = $1 AND statut = $2`,
      [jalon.id, jalon.statut],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `DELETE FROM documents
       WHERE id = $1`,
      [document.id],
    );
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'jalon', $2, $3, 'a_faire', $4, $5)`,
      [
        jalon.stage_id,
        jalon.id,
        jalon.statut,
        `Fichier retiré : ${document.nom_original}`,
        auteurId,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Retirer une ANCIENNE version d'un jalon (pas la dernière) : seul l'admin le peut (document confidentiel,
// mauvais fichier). Le jalon garde son statut, puisque son dernier fichier ne change pas.
async function retirerAncienneVersion(document, jalon, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    await client.query(
      `DELETE FROM documents
       WHERE id = $1`,
      [document.id],
    );
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'jalon', $2, $3, $3, $4, $5)`,
      [
        jalon.stage_id,
        jalon.id,
        jalon.statut,
        `Ancienne version retirée : ${document.nom_original}`,
        auteurId,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  lireDocument,
  trouverDernierDocumentDuJalon,
  retirerDocument,
  retirerAncienneVersion,
};
