// src/services/notifications.js
// Crée les notifications internes (la cloche de chaque utilisateur).
// Règle de l'équipe : une notification ne bloque jamais l'action qui l'a déclenchée.
// Si l'écriture échoue, on le note dans logs/erreur.log et on renvoie null, sans lever d'erreur :
// la convention reste confirmée, le stage reste déclaré et l'action reste visible
// dans une liste « à traiter », car une notification n'est jamais le seul moyen de savoir.
// À appeler APRÈS le commit d'une transaction, jamais dedans.

const db = require('../config/db');
const { noterErreur } = require('./journal');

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
    noterErreur(`Notification non créée pour l'utilisateur ${utilisateurId} :`, err);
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
    noterErreur(`Notification non créée pour les admins du département ${departementId} :`, err);
    return null;
  }
}

// ---------- La cloche : lire et marquer comme lues (routes /api/notifications) ----------
// Ces fonctions-ci lèvent les erreurs normalement : le contrôleur les passe à next(err).
// Chacune filtre sur utilisateur_id : on ne lit et ne modifie jamais les notifications d'un autre.

// Les notifications d'une personne : non lues d'abord (FALSE se range avant TRUE), puis les plus récentes.
// LIMIT 50 : la cloche n'affiche pas tout l'historique, seulement le plus utile.
// Qui a fait l'action, dans le texte d'une notification : « L'administration (Awa Fall) » pour un admin,
// sinon le prénom et le nom. L'admin agit souvent à la place de quelqu'un (décidé le 12 décembre) :
// la personne prévenue doit savoir que c'est l'administration.
function decrireAuteur(utilisateur) {
  const nom = utilisateur.prenom + ' ' + utilisateur.nom;
  if (utilisateur.role === 'admin') {
    return 'L\'administration (' + nom + ')';
  }
  return nom;
}

async function listerMesNotifications(utilisateurId) {
  const resultat = await db.query(
    `SELECT id, message, lien, lu, created_at
     FROM notifications
     WHERE utilisateur_id = $1
     ORDER BY lu ASC, created_at DESC, id DESC
     LIMIT 50`,
    [utilisateurId]
  );
  return resultat.rows;
}

// Le nombre de notifications non lues (la pastille sur la cloche), même au-delà des 50 affichées
async function compterNonLues(utilisateurId) {
  const resultat = await db.query(
    `SELECT COUNT(*) AS nombre
     FROM notifications
     WHERE utilisateur_id = $1 AND lu = FALSE`,
    [utilisateurId]
  );
  // COUNT(*) arrive en texte (c'est un très grand entier pour PostgreSQL) : on le convertit
  return Number(resultat.rows[0].nombre);
}

// Marque UNE notification comme lue, seulement si elle appartient à cette personne.
// Renvoie false si elle n'existe pas ou appartient à quelqu'un d'autre.
async function marquerCommeLue(notificationId, utilisateurId) {
  const resultat = await db.query(
    `UPDATE notifications SET lu = TRUE
     WHERE id = $1 AND utilisateur_id = $2`,
    [notificationId, utilisateurId]
  );
  return resultat.rowCount === 1;
}

// Marque toutes les notifications non lues de cette personne. Renvoie combien ont changé.
async function marquerToutesCommeLues(utilisateurId) {
  const resultat = await db.query(
    `UPDATE notifications SET lu = TRUE
     WHERE utilisateur_id = $1 AND lu = FALSE`,
    [utilisateurId]
  );
  return resultat.rowCount;
}

module.exports = {
  notifier,
  notifierAdminsDuDepartement,
  decrireAuteur,
  listerMesNotifications,
  compterNonLues,
  marquerCommeLue,
  marquerToutesCommeLues,
};
