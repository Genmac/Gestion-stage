// src/services/notifications.js
// Crée les notifications internes (la cloche de chaque utilisateur).
// Règle de l'équipe : une notification ne bloque jamais l'action qui l'a déclenchée.
// Si l'écriture échoue, on le note dans la console et on renvoie null, sans lever d'erreur :
// la convention reste confirmée, le stage reste déclaré et l'action reste visible
// dans une liste « à traiter », car une notification n'est jamais le seul moyen de savoir.
// À appeler APRÈS le commit d'une transaction, jamais dedans.

const db = require('../config/db');

// Prévient une personne. Renvoie l'id de la notification créée, ou null en cas d'échec.
// lien : la page à ouvrir quand on clique, par exemple 'etudiant.html#convention' (facultatif).
async function notifier(utilisateurId, message, lien) {
  try {
    const resultat = await db.query(
      `INSERT INTO notifications (utilisateur_id, message, lien)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [utilisateurId, message, lien]
    );
    return resultat.rows[0].id;
  } catch (err) {
    console.error(`Notification non créée pour l'utilisateur ${utilisateurId} :`, err.message);
    return null;
  }
}

// Prévient tous les admins actifs d'un département, en une seule requête :
// le SELECT trouve les admins, et l'INSERT crée une notification pour chacun d'eux.
// Renvoie le nombre de notifications créées (0 si le département n'a pas d'admin), ou null en cas d'échec.
async function notifierAdminsDuDepartement(departementId, message, lien) {
  try {
    const resultat = await db.query(
      `INSERT INTO notifications (utilisateur_id, message, lien)
       SELECT id, $2, $3
       FROM utilisateurs
       WHERE role = 'admin' AND statut = 'actif' AND departement_id = $1`,
      [departementId, message, lien]
    );
    return resultat.rowCount;
  } catch (err) {
    console.error(`Notification non créée pour les admins du département ${departementId} :`, err.message);
    return null;
  }
}

module.exports = {
  notifier,
  notifierAdminsDuDepartement,
};
