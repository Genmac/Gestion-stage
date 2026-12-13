// src/controllers/salles.js
// Les salles de soutenance : la liste (pour planifier), et leur gestion par l'admin de département.
// Chaque fonction : lit la requête, vérifie, appelle le service, répond. Aucun SQL ici.

const sallesService = require('../services/salles');

const LONGUEUR_MAXIMALE_NOM = 50;   // voir salles.nom dans db/schema.sql

function repondreErreur(res, statut, code, message) {
  return res.status(statut).json({ success: false, error: { code: code, message: message } });
}

// Renvoie l'identifiant (entier positif) ou null
function lireIdentifiant(req) {
  const salleId = Number(req.params.id);
  if (!Number.isInteger(salleId) || salleId <= 0) {
    return null;
  }
  return salleId;
}

// Renvoie un message d'erreur en français, ou null si le nom est bon
function verifierNom(nom) {
  if (typeof nom !== 'string' || nom.trim() === '') {
    return 'Le nom de la salle est obligatoire.';
  }
  if (nom.trim().length > LONGUEUR_MAXIMALE_NOM) {
    return 'Le nom de la salle est trop long (50 caractères au maximum).';
  }
  return null;
}

// GET /api/salles   (admin)
async function lister(req, res, next) {
  try {
    const salles = await sallesService.listerSalles();
    return res.json({ success: true, data: salles });
  } catch (err) {
    next(err);
  }
}

// POST /api/salles   (admin de département)   corps : { nom }
async function creer(req, res, next) {
  try {
    const messageErreur = verifierNom(req.body.nom);
    if (messageErreur) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', messageErreur);
    }
    const salle = await sallesService.creerSalle(req.body.nom.trim());
    return res.status(201).json({ success: true, data: salle });
  } catch (err) {
    // 23505 : violation d'unicité, une salle porte déjà ce nom
    if (err.code === '23505') {
      return repondreErreur(res, 409, 'CONFLIT', 'Une salle porte déjà ce nom.');
    }
    next(err);
  }
}

// PUT /api/salles/:id   (admin de département)   corps : { nom }
async function renommer(req, res, next) {
  try {
    const salleId = lireIdentifiant(req);
    if (!salleId) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', 'Identifiant de salle invalide.');
    }
    const messageErreur = verifierNom(req.body.nom);
    if (messageErreur) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', messageErreur);
    }
    const salle = await sallesService.renommerSalle(salleId, req.body.nom.trim());
    if (!salle) {
      return repondreErreur(res, 404, 'INTROUVABLE', 'Cette salle est introuvable.');
    }
    return res.json({ success: true, data: salle });
  } catch (err) {
    if (err.code === '23505') {
      return repondreErreur(res, 409, 'CONFLIT', 'Une salle porte déjà ce nom.');
    }
    next(err);
  }
}

// DELETE /api/salles/:id   (admin de département)
// Une salle qui a déjà servi reste en base (les soutenances passées gardent leur salle) : on peut la renommer.
async function supprimer(req, res, next) {
  try {
    const salleId = lireIdentifiant(req);
    if (!salleId) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', 'Identifiant de salle invalide.');
    }
    const nombre = await sallesService.compterSoutenancesDeLaSalle(salleId);
    if (nombre > 0) {
      return repondreErreur(res, 409, 'CONFLIT',
        'Cette salle est utilisée par au moins une soutenance : elle ne peut pas être retirée.');
    }
    const supprimee = await sallesService.supprimerSalle(salleId);
    if (!supprimee) {
      return repondreErreur(res, 404, 'INTROUVABLE', 'Cette salle est introuvable.');
    }
    return res.json({ success: true, data: { id: salleId } });
  } catch (err) {
    next(err);
  }
}

module.exports = { lister, creer, renommer, supprimer };
