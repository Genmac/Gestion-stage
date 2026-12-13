// src/controllers/departements.js
// La liste des départements, pour les formulaires de la page admin.

const departementsService = require('../services/departements');

// GET /api/departements   (admin)
async function lister(req, res, next) {
  try {
    const departements = await departementsService.listerDepartements();
    return res.json({ success: true, data: departements });
  } catch (err) {
    next(err);
  }
}

module.exports = { lister };
