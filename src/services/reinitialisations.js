// Les liens « mot de passe oublié » : créer un lien (valable 1 heure, à usage unique) et l'utiliser.
// En base, seule l'EMPREINTE du jeton est gardée (SHA-256) : si la base fuit, les liens ne servent à rien.
// Le jeton lui-même n'existe que dans l'e-mail envoyé.

const crypto = require('crypto');
const db = require('../config/db');

// Un jeton au hasard (fait pour la sécurité) : 32 octets = 64 caractères hexadécimaux
function fabriquerJeton() {
  return crypto.randomBytes(32).toString('hex');
}

function calculerEmpreinteDuJeton(jeton) {
  return crypto.createHash('sha256').update(jeton).digest('hex');
}

// Crée un lien pour ce compte : ses anciens liens non utilisés deviennent inutilisables (un seul lien valable
// à la fois), puis le nouveau est enregistré, valable 1 heure. Une seule transaction.
async function creerLien(utilisateurId, empreinteJeton) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE reinitialisations_mot_de_passe
       SET utilise_le = CURRENT_TIMESTAMP
       WHERE utilisateur_id = $1 AND utilise_le IS NULL`,
      [utilisateurId]
    );
    await client.query(
      `INSERT INTO reinitialisations_mot_de_passe (utilisateur_id, empreinte_jeton, expire_le)
       VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '1 hour')`,
      [utilisateurId, empreinteJeton]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Utilise un lien : si le jeton est connu, pas encore utilisé et pas expiré, le compte reçoit son nouveau mot de
// passe (premiere_connexion = FALSE : la personne vient de le choisir elle-même). Une seule transaction.
// « utilise_le IS NULL » dans l'UPDATE : si deux clics arrivent ensemble, un seul passe.
// Renvoie true si le mot de passe a été changé, false si le lien n'est pas valable
// (inconnu, déjà utilisé, expiré, ou compte désactivé depuis).
async function utiliserLien(empreinteJeton, empreinteMotDePasse) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const lien = await client.query(
      `UPDATE reinitialisations_mot_de_passe
       SET utilise_le = CURRENT_TIMESTAMP
       WHERE empreinte_jeton = $1 AND utilise_le IS NULL AND expire_le > CURRENT_TIMESTAMP
       RETURNING utilisateur_id`,
      [empreinteJeton]
    );
    if (lien.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    const compte = await client.query(
      `UPDATE utilisateurs
       SET mot_de_passe = $2, premiere_connexion = FALSE
       WHERE id = $1 AND statut = 'actif'`,
      [lien.rows[0].utilisateur_id, empreinteMotDePasse]
    );
    if (compte.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { fabriquerJeton, calculerEmpreinteDuJeton, creerLien, utiliserLien };