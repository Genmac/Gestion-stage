// src/controllers/notifications.js
// La cloche de chaque utilisateur : lire ses notifications, en marquer une ou toutes comme lues.
// Chaque fonction : lit la requête, vérifie, appelle le service, répond.
// Pas de règle d'accès aux stages ici : une notification appartient à une personne,
// et le service filtre toujours sur req.utilisateur.id.

const notificationsService = require('../services/notifications');

// GET /api/notifications
// data : { non_lues: 3, notifications: [ { id, message, lien, lu, created_at }, ... ] }
async function lister(req, res, next) {
  try {
    const utilisateurId = req.utilisateur.id;
    const notifications = await notificationsService.listerMesNotifications(utilisateurId);
    const nonLues = await notificationsService.compterNonLues(utilisateurId);
    return res.json({ success: true, data: { non_lues: nonLues, notifications: notifications } });
  } catch (err) {
    next(err);
  }
}

// PUT /api/notifications/:id/lue
async function marquerLue(req, res, next) {
  try {
    const notificationId = Number(req.params.id);
    if (!Number.isInteger(notificationId) || notificationId <= 0) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Identifiant de notification invalide.' },
      });
    }

    // 404 aussi si la notification est celle de quelqu'un d'autre : on ne révèle pas qu'elle existe
    const marquee = await notificationsService.marquerCommeLue(notificationId, req.utilisateur.id);
    if (!marquee) {
      return res.status(404).json({
        success: false,
        error: { code: 'INTROUVABLE', message: 'Cette notification est introuvable.' },
      });
    }
    return res.json({ success: true, data: { id: notificationId, lu: true } });
  } catch (err) {
    next(err);
  }
}

// PUT /api/notifications/lues
// data : { marquees: 3 } (le nombre de notifications qui étaient encore non lues)
async function marquerToutesLues(req, res, next) {
  try {
    const nombre = await notificationsService.marquerToutesCommeLues(req.utilisateur.id);
    return res.json({ success: true, data: { marquees: nombre } });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  lister,
  marquerLue,
  marquerToutesLues,
};
