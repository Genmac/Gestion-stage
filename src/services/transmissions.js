// La transmission des CV, HORS plateforme (décidé le 20 décembre) : l'admin télécharge les CV, les envoie
// lui-même avec sa messagerie (un e-mail adapté à chaque entreprise), puis les marque « transmis » ici.
// Ici, la plateforme garde seulement le statut, pour que l'étudiant voie « CV transmis » et que la campagne
// ne puisse plus être annulée. (Depuis le 27 décembre, elle peut aussi envoyer les CV : services/envois-cv.js.)

const db = require("../config/db");

// Marque des candidatures de la campagne comme transmises (envoyee → transmise), en une transaction.
// FOR UPDATE verrouille la campagne et les candidatures : une annulation, un retrait ou un second clic
// envoyés au même moment attendent la fin de cette transaction.
// Renvoie { erreur: 'CAMPAGNE_INTROUVABLE' | 'CANDIDATURE_INVALIDE' | 'CANDIDATURE_NON_TRANSMISSIBLE' },
// ou { candidatures: [{ id, etudiant_id }] } : celles qui viennent d'être marquées (étudiants à prévenir).
async function marquerCommeTransmises(campagneId, candidatureIds) {
  const client = await db.getTransactionClient();
  try {
    await client.query("BEGIN");
    const campagne = await client.query(
      "SELECT id FROM campagnes WHERE id = $1 FOR UPDATE",
      [campagneId],
    );
    if (campagne.rows.length === 0) {
      await client.query("ROLLBACK");
      return { erreur: "CAMPAGNE_INTROUVABLE" };
    }

    // ORDER BY id : toujours le même ordre de verrouillage, pour que deux transactions ne s'attendent pas l'une l'autre
    const candidatures = await client.query(
      `SELECT id, statut FROM candidatures
       WHERE id = ANY($1::int[]) AND campagne_id = $2
       ORDER BY id
       FOR UPDATE`,
      [candidatureIds, campagneId],
    );
    // Une candidature inconnue, ou d'une autre campagne : on refuse tout, rien n'est marqué
    if (candidatures.rows.length !== candidatureIds.length) {
      await client.query("ROLLBACK");
      return { erreur: "CANDIDATURE_INVALIDE" };
    }
    const nonTransmissible = candidatures.rows.some(function (candidature) {
      return candidature.statut !== "envoyee";
    });
    if (nonTransmissible) {
      await client.query("ROLLBACK");
      return { erreur: "CANDIDATURE_NON_TRANSMISSIBLE" };
    }

    const marquees = await client.query(
      `UPDATE candidatures
       SET statut = 'transmise', transmise_le = CURRENT_TIMESTAMP
       WHERE id = ANY($1::int[]) AND campagne_id = $2 AND statut = 'envoyee'
       RETURNING id, etudiant_id`,
      [candidatureIds, campagneId],
    );
    await client.query("COMMIT");
    return { candidatures: marquees.rows };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  marquerCommeTransmises,
};
