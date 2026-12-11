// src/controllers/criteres.js
// Les critères d'évaluation (grille du maître de stage), gérés par les admins.
// Chaque fonction : lit la requête, vérifie, appelle le service, répond. Aucun SQL ici.

const criteresService = require('../services/criteres');

const LONGUEUR_MAXIMALE_LIBELLE = 100;
const ORDRE_MAXIMAL = 1000000;   // bien en dessous de la limite d'un entier PostgreSQL

// ----- Petites fonctions communes -----

function repondreIdentifiantInvalide(res) {
  return res.status(400).json({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: 'Identifiant de critère invalide.' },
  });
}

function repondreErreurValidation(res, message) {
  return res.status(400).json({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: message },
  });
}

// Même réponse si le critère n'existe pas ou s'il est d'un autre département :
// on ne révèle pas l'existence d'un critère à un admin qui ne peut pas le voir.
function repondreCritereIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: { code: 'INTROUVABLE', message: 'Ce critère est introuvable.' },
  });
}

function repondreDoublon(res) {
  return res.status(409).json({
    success: false,
    error: { code: 'CONFLIT', message: 'Ce critère existe déjà dans ce département.' },
  });
}

// Lit l'identifiant de l'URL. Renvoie l'entier, ou null s'il est invalide.
function lireIdentifiantCritere(req) {
  const critereId = Number(req.params.id);
  if (!Number.isInteger(critereId) || critereId <= 0) {
    return null;
  }
  return critereId;
}

// L'admin « ALL » gère tous les critères ; un admin de département, ceux du sien seulement.
function peutGererCritere(utilisateur, critere) {
  if (utilisateur.departement === 'ALL') {
    return true;
  }
  return critere.departement_id === utilisateur.departement_id;
}

// ----- Vérification des champs -----
// Chaque fonction renvoie un message d'erreur en français, ou null si tout va bien.

function verifierLibelle(corps) {
  if (typeof corps.libelle !== 'string' || corps.libelle.trim() === '') {
    return 'Le libellé est obligatoire.';
  }
  if (corps.libelle.trim().length > LONGUEUR_MAXIMALE_LIBELLE) {
    return 'Le libellé ne doit pas dépasser 100 caractères.';
  }
  return null;
}

// L'ordre est facultatif : « undefined » veut dire « non envoyé ».
function verifierOrdre(corps) {
  if (corps.ordre === undefined) {
    return null;
  }
  const valeur = corps.ordre;
  if (typeof valeur !== 'number' || !Number.isInteger(valeur) || valeur < 0 || valeur > ORDRE_MAXIMAL) {
    return 'L\'ordre doit être un nombre entier positif ou nul.';
  }
  return null;
}

function verifierChampsCritere(corps) {
  const erreurLibelle = verifierLibelle(corps);
  if (erreurLibelle !== null) {
    return erreurLibelle;
  }
  return verifierOrdre(corps);
}

// ----- Les routes -----

// GET /api/criteres
// Admin de département : les critères du sien. Admin « ALL » : tous, avec le nom du département.
async function lister(req, res, next) {
  try {
    let criteres;
    if (req.utilisateur.departement === 'ALL') {
      criteres = await criteresService.listerTousLesCriteres();
    } else {
      criteres = await criteresService.listerCriteresDuDepartement(req.utilisateur.departement_id);
    }
    return res.json({ success: true, data: criteres });
  } catch (err) {
    next(err);
  }
}

// POST /api/criteres   corps : { libelle, ordre?, departement_id? }
// Un admin de département crée TOUJOURS dans le sien : son departement_id n'est jamais lu dans le corps.
// L'admin « ALL » doit dire dans quel département, et ce doit être un vrai département.
async function creer(req, res, next) {
  try {
    const corps = req.body;

    const messageErreur = verifierChampsCritere(corps);
    if (messageErreur !== null) {
      return repondreErreurValidation(res, messageErreur);
    }

    let departementId = req.utilisateur.departement_id;
    if (req.utilisateur.departement === 'ALL') {
      const departementDemande = corps.departement_id;
      if (typeof departementDemande !== 'number' || !Number.isInteger(departementDemande) || departementDemande <= 0) {
        return repondreErreurValidation(res, 'Précisez le département du critère (departement_id).');
      }
      const departement = await criteresService.trouverDepartement(departementDemande);
      if (departement === null) {
        return repondreErreurValidation(res, 'Ce département n\'existe pas.');
      }
      if (departement.nom === 'ALL') {
        return repondreErreurValidation(res, 'Choisissez un département précis : « ALL » désigne toute l\'école.');
      }
      departementId = departement.id;
    }

    let ordre = 0;
    if (corps.ordre !== undefined) {
      ordre = corps.ordre;
    }

    const critereId = await criteresService.creerCritere(departementId, corps.libelle.trim(), ordre);
    const critere = await criteresService.lireCritere(critereId);
    return res.status(201).json({ success: true, data: critere });
  } catch (err) {
    // 23505 : violation d'unicité (departement_id, libelle) : le critère existe déjà
    if (err.code === '23505') {
      return repondreDoublon(res);
    }
    next(err);
  }
}

// PUT /api/criteres/:id   corps : { libelle, ordre? }
// Si l'ordre n'est pas envoyé, le critère garde le sien.
async function modifier(req, res, next) {
  try {
    const critereId = lireIdentifiantCritere(req);
    if (critereId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const corps = req.body;
    const messageErreur = verifierChampsCritere(corps);
    if (messageErreur !== null) {
      return repondreErreurValidation(res, messageErreur);
    }

    const critere = await criteresService.lireCritere(critereId);
    if (critere === null || !peutGererCritere(req.utilisateur, critere)) {
      return repondreCritereIntrouvable(res);
    }

    let ordre = critere.ordre;
    if (corps.ordre !== undefined) {
      ordre = corps.ordre;
    }

    await criteresService.modifierCritere(critereId, corps.libelle.trim(), ordre);
    const critereModifie = await criteresService.lireCritere(critereId);
    return res.json({ success: true, data: critereModifie });
  } catch (err) {
    if (err.code === '23505') {
      return repondreDoublon(res);
    }
    next(err);
  }
}

// DELETE /api/criteres/:id
// Les évaluations déjà faites ne changent pas : leur libellé est recopié dans evaluation_niveaux.
async function supprimer(req, res, next) {
  try {
    const critereId = lireIdentifiantCritere(req);
    if (critereId === null) {
      return repondreIdentifiantInvalide(res);
    }

    const critere = await criteresService.lireCritere(critereId);
    if (critere === null || !peutGererCritere(req.utilisateur, critere)) {
      return repondreCritereIntrouvable(res);
    }

    const supprime = await criteresService.supprimerCritere(critereId);
    if (!supprime) {
      // Quelqu'un l'a supprimé entre-temps (double clic) : il n'existe plus
      return repondreCritereIntrouvable(res);
    }
    return res.json({ success: true, data: { message: 'Critère supprimé.' } });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  lister,
  creer,
  modifier,
  supprimer,
};