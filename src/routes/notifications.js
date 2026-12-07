// src/routes/notifications.js
// Les URL de la cloche. Branché dans server.js sous /api/notifications.
// Pas d'exigerRole : les 4 rôles ont une cloche, et chacun ne touche qu'à SES notifications.

const express = require('express');
const { authentifier } = require('../middleware/authentifier');
const notificationsController = require('../controllers/notifications');

const router = express.Router();

router.get('/', authentifier, notificationsController.lister);
router.put('/lues', authentifier, notificationsController.marquerToutesLues);
router.put('/:id/lue', authentifier, notificationsController.marquerLue);

module.exports = router;
