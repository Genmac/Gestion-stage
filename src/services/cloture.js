// src/services/cloture.js
// Requêtes SQL de la clôture d'un stage et de son annulation (la « déclôture »).
// Ce fichier ne vérifie aucune règle d'accès et ne touche jamais à « res » :
// les vérifications d'accès et les messages sont dans controllers/cloture.js.

const db = require('../config/db');

// Ce qui manque pour clôturer : une liste de codes, vide si tout est en ordre.
// Les 6 conditions de la clôture (conception 4.6, revue le 12 décembre) : convention validée,
// rapport final validé, attestation validée, note de stage saisie, soutenance réalisée, note du jury saisie.
// « client » est la connexion de la transaction en cours : on lit ces conditions APRÈS avoir verrouillé le stage.
async function listerManques(client, stageId) {
  const resultat = await client.query(
    `SELECT
       EXISTS (SELECT 1 FROM conventions c WHERE c.stage_id = $1 AND c.statut = 'validee') AS convention_validee,
       EXISTS (SELECT 1 FROM jalons j WHERE j.stage_id = $1 AND j.type = 'rapport_final' AND j.statut = 'valide') AS rapport_final_valide,
       EXISTS (SELECT 1 FROM jalons j WHERE j.stage_id = $1 AND j.type = 'attestation' AND j.statut = 'valide') AS attestation_validee,
       EXISTS (SELECT 1 FROM evaluations e WHERE e.stage_id = $1 AND e.type = 'stage') AS note_stage_saisie,
       EXISTS (SELECT 1 FROM soutenances so WHERE so.stage_id = $1 AND so.statut = 'realisee') AS soutenance_realisee,
       EXISTS (SELECT 1 FROM evaluations e WHERE e.stage_id = $1 AND e.type = 'jury') AS note_jury_saisie`,
    [stageId]
  );
  const situation = resultat.rows[0];

  const manques = [];
  if (!situation.convention_validee) {
    manques.push('convention');
  }
  if (!situation.rapport_final_valide) {
    manques.push('rapport_final');
  }
  if (!situation.attestation_validee) {
    manques.push('attestation');
  }
  if (!situation.note_stage_saisie) {
    manques.push('note_stage');
  }
  if (!situation.soutenance_realisee) {
    manques.push('soutenance');
  }
  if (!situation.note_jury_saisie) {
    manques.push('note_jury');
  }
  return manques;
}

async function ecrireHistorique(client, stageId, ancienStatut, nouveauStatut, commentaire, utilisateurId) {
  await client.query(
    `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
     VALUES ($1, 'stage', $1, $2, $3, $4, $5)`,
    [stageId, ancienStatut, nouveauStatut, commentaire, utilisateurId]
  );
}

// Clôture le stage, en une seule transaction.
// Renvoie { resultat: 'ok' }, { resultat: 'statut_change' } (le stage n'est plus « en_cours » : double clic)
// ou { resultat: 'conditions', manques } (il manque quelque chose : rien n'est écrit).
//
// FOR UPDATE sur le stage : les notes et les soutenances le verrouillent en FOR SHARE pendant qu'elles écrivent.
// Notre verrou attend qu'elles aient fini, puis les empêche de commencer pendant qu'on vérifie
// et qu'on clôture : les conditions lues ici sont encore vraies au COMMIT.
async function cloturerStage(stageId, utilisateurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const stage = await client.query('SELECT statut FROM stages WHERE id = $1 FOR UPDATE', [stageId]);
    if (stage.rows.length === 0 || stage.rows[0].statut !== 'en_cours') {
      await client.query('ROLLBACK');
      return { resultat: 'statut_change' };
    }

    const manques = await listerManques(client, stageId);
    if (manques.length > 0) {
      await client.query('ROLLBACK');
      return { resultat: 'conditions', manques: manques };
    }

    await client.query(`UPDATE stages SET statut = 'cloture' WHERE id = $1`, [stageId]);
    await ecrireHistorique(client, stageId, 'en_cours', 'cloture', null, utilisateurId);
    await client.query('COMMIT');
    return { resultat: 'ok' };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Annule la clôture (clôturé par erreur) : le stage redevient « en_cours ».
// « AND statut = 'cloture' » : si quelqu'un l'a déjà fait (double clic), rien n'est modifié.
// motif : facultatif (null s'il n'y en a pas), recopié dans l'historique.
// Renvoie true si le stage a été rouvert, false sinon.
async function decloturerStage(stageId, utilisateurId, motif) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const modification = await client.query(
      `UPDATE stages SET statut = 'en_cours' WHERE id = $1 AND statut = 'cloture'`,
      [stageId]
    );
    if (modification.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    await ecrireHistorique(client, stageId, 'cloture', 'en_cours', motif, utilisateurId);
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
  cloturerStage,
  decloturerStage,
};