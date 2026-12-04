// src/controllers/conventions.js
// Le circuit de la convention. Chaque fonction : lit la requête, vérifie,
// appelle le service, répond. Aucun SQL ici.

const conventionsService = require('../services/conventions');
const { trouverStageAccessible } = require('../services/acces');

// ----- Petites fonctions communes -----

function repondreIdentifiantInvalide(res) {
  return res.status(400).json({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: 'Identifiant de convention invalide.' },
  });
}

// Même réponse si la convention n'existe pas ou si l'utilisateur n'a pas le droit de la voir :
// on ne révèle pas l'existence d'une convention à quelqu'un qui ne peut pas la voir.
function repondreConventionIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: { code: 'INTROUVABLE', message: 'Cette convention est introuvable.' },
  });
}

// Met en forme la ligne SQL (à plat) en un objet plus lisible pour le client.
function presenterConvention(ligne) {
  let gratification = null;
  if (ligne.gratification !== null) {
    // PostgreSQL renvoie les NUMERIC sous forme de texte (« 75000.00 ») : on en fait un nombre
    gratification = Number(ligne.gratification);
  }

  let maitreStage = null;
  if (ligne.maitre_stage_id !== null) {
    maitreStage = {
      id: ligne.maitre_stage_id,
      nom: ligne.maitre_stage_nom,
      prenom: ligne.maitre_stage_prenom,
      fonction: ligne.maitre_stage_fonction,
    };
  }

  let encadrant = null;
  if (ligne.encadrant_id !== null) {
    encadrant = {
      id: ligne.encadrant_id,
      nom: ligne.encadrant_nom,
      prenom: ligne.encadrant_prenom,
    };
  }

  return {
    id: ligne.id,
    stage_id: ligne.stage_id,
    sujet: ligne.sujet,
    missions: ligne.missions,
    date_debut: ligne.date_debut,
    date_fin: ligne.date_fin,
    gratification: gratification,
    statut: ligne.statut,
    motif: ligne.motif,
    numero: ligne.numero,
    pdf_disponible: ligne.pdf_disponible,
    created_at: ligne.created_at,
    stage: {
      statut: ligne.stage_statut,
      poste: ligne.poste,
      annee_universitaire: ligne.annee_universitaire,
    },
    etudiant: {
      id: ligne.etudiant_id,
      nom: ligne.etudiant_nom,
      prenom: ligne.etudiant_prenom,
      matricule: ligne.etudiant_matricule,
      filiere: ligne.etudiant_filiere,
      niveau: ligne.etudiant_niveau,
    },
    entreprise: {
      id: ligne.entreprise_id,
      raison_sociale: ligne.entreprise_raison_sociale,
      ville: ligne.entreprise_ville,
    },
    maitre_stage: maitreStage,
    encadrant: encadrant,
  };
}

// ----- Lectures -----

// GET /api/conventions/a-traiter
// Les conventions qui attendent une action de la personne connectée.
// Le rôle « etudiant » n'arrive jamais ici : exigerRole le refuse dans la route (403).
async function listerATraiter(req, res, next) {
  try {
    const utilisateur = req.utilisateur;
    let conventions = [];

    if (utilisateur.role === 'maitre_stage') {
      conventions = await conventionsService.listerATraiterMaitreStage(utilisateur.id);
    } else if (utilisateur.role === 'encadrant') {
      conventions = await conventionsService.listerATraiterEncadrant(utilisateur.id);
    } else if (utilisateur.role === 'admin' && utilisateur.departement === 'ALL') {
      conventions = await conventionsService.listerATraiterAdminTous();
    } else if (utilisateur.role === 'admin') {
      conventions = await conventionsService.listerATraiterAdminDepartement(utilisateur.departement_id);
    }

    return res.json({ success: true, data: conventions });
  } catch (err) {
    next(err);
  }
}

// GET /api/conventions/:id
async function lire(req, res, next) {
  try {
    const conventionId = Number(req.params.id);
    if (!Number.isInteger(conventionId) || conventionId <= 0) {
      return repondreIdentifiantInvalide(res);
    }

    const stageId = await conventionsService.trouverStageIdDeLaConvention(conventionId);
    if (stageId === null) {
      return repondreConventionIntrouvable(res);
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (stage === null) {
      return repondreConventionIntrouvable(res);
    }

    const ligne = await conventionsService.lireConventionComplete(conventionId);
    return res.json({ success: true, data: presenterConvention(ligne) });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listerATraiter,
  lire,
};