// Requêtes SQL des visites de suivi de l'encadrant : lecture, planification, réalisation, annulation.
// Le service ne vérifie aucun droit : le contrôleur l'a déjà fait (voir services/acces.js).
// Une visite n'a que sa date et son mode (sur place ou à distance).

const db = require('../config/db');

// Les visites de plusieurs stages, en une seule requête, les plus récentes d'abord, avec le nom de
// l'encadrant qui les a faites (si l'encadrant du stage change, ses anciennes visites gardent leur
// encadrant : c'est ce qui s'est passé).
// stageIds est un tableau, par exemple [9, 10, 11] ; « stage_id = ANY($1) » veut dire
// « stage_id est l'une des valeurs du tableau ».
async function listerVisitesDesStages(stageIds) {
  const resultat = await db.query(
    `SELECT v.id, v.stage_id, v.encadrant_id, enc.nom AS encadrant_nom, enc.prenom AS encadrant_prenom,
            v.date_visite, v.mode, v.statut, v.compte_rendu
     FROM visites v
     JOIN utilisateurs enc ON enc.id = v.encadrant_id
     WHERE v.stage_id = ANY($1)
     ORDER BY v.date_visite DESC, v.id DESC`,
    [stageIds],
  );
  return resultat.rows;
}

// Les visites d'un seul stage : la même lecture, avec un tableau d'un seul identifiant
async function listerVisitesDuStage(stageId) {
  return listerVisitesDesStages([stageId]);
}

// Une visite telle qu'elle est en base. null si elle n'existe pas.
async function lireVisite(visiteId) {
  const resultat = await db.query(
    `SELECT v.id, v.stage_id, v.encadrant_id, enc.nom AS encadrant_nom, enc.prenom AS encadrant_prenom,
            v.date_visite, v.mode, v.statut, v.compte_rendu
     FROM visites v
     JOIN utilisateurs enc ON enc.id = v.encadrant_id
     WHERE v.id = $1`,
    [visiteId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// ---------- Écriture ----------
// Chaque changement de statut, création comprise, = une transaction : la visite ET la ligne d'historique.

// Planifie une visite. Renvoie l'id de la visite créée.
// La visite appartient à l'encadrant du stage (c'est lui qui se déplace) ; auteurId est celui qui l'enregistre :
// l'encadrant lui-même, ou l'admin à sa place (décidé le 12 décembre). L'historique garde l'auteur.
async function planifierVisite(stageId, dateVisite, mode, encadrantId, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `INSERT INTO visites (stage_id, encadrant_id, date_visite, mode, statut)
       VALUES ($1, $2, $3, $4, 'planifiee')
       RETURNING id`,
      [stageId, encadrantId, dateVisite, mode],
    );
    const visiteId = resultat.rows[0].id;
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'visite', $2, NULL, 'planifiee', $3, $4)`,
      [
        stageId,
        visiteId,
        `Visite planifiée le ${dateVisite} (${mode})`,
        auteurId,
      ],
    );
    await client.query('COMMIT');
    return visiteId;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// planifiee → realisee, avec le compte rendu. Une visite réalisée est figée : « AND statut = 'planifiee' »
// refuse de la modifier une seconde fois (rowCount 0, donc false, donc 409).
async function realiserVisite(visite, compteRendu, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE visites SET statut = 'realisee', compte_rendu = $2
       WHERE id = $1 AND statut = 'planifiee'`,
      [visite.id, compteRendu],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'visite', $2, 'planifiee', 'realisee', $3, $4)`,
      [
        visite.stage_id,
        visite.id,
        `Visite réalisée le ${visite.date_visite}`,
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

// planifiee → annulee. Le motif (facultatif) va dans l'historique.
async function annulerVisite(visite, motif, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE visites SET statut = 'annulee'
       WHERE id = $1 AND statut = 'planifiee'`,
      [visite.id],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'visite', $2, 'planifiee', 'annulee', $3, $4)`,
      [visite.stage_id, visite.id, motif, auteurId],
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
  listerVisitesDesStages,
  listerVisitesDuStage,
  lireVisite,
  planifierVisite,
  realiserVisite,
  annulerVisite,
};
