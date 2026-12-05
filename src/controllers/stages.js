// Les stages : lister ceux qu'on a le droit de voir, lire le détail d'un dossier, lire son historique,
// affecter l'encadrant, rattacher le maître de stage, annuler.
// Chaque fonction : lit la requête, vérifie, appelle le service, répond.
// La règle d'accès (qui voit quel stage) est dans services/acces.js : on l'appelle, on ne la réécrit pas.

const stagesService = require("../services/stages");
const { trouverStageAccessible } = require("../services/acces");
const { notifier } = require("../services/notifications");

function repondreIdentifiantInvalide(res) {
  return res.status(400).json({
    success: false,
    error: {
      code: "VALIDATION_ERROR",
      message: "Identifiant de stage invalide.",
    },
  });
}

// 404 aussi quand le stage existe mais que l'utilisateur n'a pas le droit de le voir :
// on ne révèle pas l'existence d'un dossier à quelqu'un qui n'a pas à le connaître
function repondreStageIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: { code: "INTROUVABLE", message: "Ce stage est introuvable." },
  });
}

// GET /api/stages
// Les stages visibles par l'utilisateur connecté (le service choisit la requête selon son rôle).
async function lister(req, res, next) {
  try {
    const stages = await stagesService.listerStages(req.utilisateur);
    return res.json({ success: true, data: stages });
  } catch (err) {
    next(err);
  }
}

// GET /api/stages/:id
async function detail(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }

    const stageAccessible = await trouverStageAccessible(
      req.utilisateur,
      stageId,
    );
    if (!stageAccessible) {
      return repondreStageIntrouvable(res);
    }

    const dossier = await stagesService.lireDetailStage(stageId);
    return res.json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

// GET /api/stages/:id/historique
async function historique(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }

    const stageAccessible = await trouverStageAccessible(
      req.utilisateur,
      stageId,
    );
    if (!stageAccessible) {
      return repondreStageIntrouvable(res);
    }

    const lignes = await stagesService.listerHistoriqueStage(stageId);
    return res.json({ success: true, data: lignes });
  } catch (err) {
    next(err);
  }
}

// ---------- Petits outils pour les écritures ----------

// Lit un identifiant envoyé dans le corps JSON : un nombre, ou un texte fait de chiffres.
// Renvoie un entier positif, ou null si la valeur est absente ou invalide.
function lireIdentifiantDuCorps(valeur) {
  if (typeof valeur !== "number" && typeof valeur !== "string") {
    return null;
  }
  const identifiant = Number(valeur);
  if (!Number.isInteger(identifiant) || identifiant <= 0) {
    return null;
  }
  return identifiant;
}

// Un stage « ouvert » est un stage dont le dossier vit encore : déclaré ou en cours.
// Annulé ou clôturé, il n'accepte plus de changement.
function stageEstOuvert(stage) {
  return stage.statut === "declare" || stage.statut === "en_cours";
}

function repondreStageModifieEntreTemps(res) {
  return res.status(409).json({
    success: false,
    error: {
      code: "CONFLIT",
      message:
        "Ce stage vient d'être modifié par quelqu'un d'autre. Rechargez la page puis réessayez.",
    },
  });
}

// Renvoie un message d'erreur en français, ou null si cet encadrant peut être affecté à ce stage
function verifierEncadrant(encadrant, stage) {
  if (!encadrant) {
    return "Cet encadrant est introuvable, ou son compte n'est pas actif.";
  }
  if (encadrant.departement_id !== stage.etudiant_departement_id) {
    return "Cet encadrant n'est pas du département de l'étudiant.";
  }
  return null;
}

// Renvoie un message d'erreur en français, ou null si ce maître de stage peut être rattaché à ce stage
function verifierMaitreStage(maitreStage, stage) {
  if (!maitreStage) {
    return "Ce maître de stage est introuvable, ou son compte n'est pas actif.";
  }
  if (maitreStage.entreprise_id !== stage.entreprise_id) {
    return "Ce maître de stage n'appartient pas à l'entreprise du stage.";
  }
  return null;
}

// ---------- Les écritures ----------

// PUT /api/stages/:id/encadrant   (admin)
// corps : { encadrant_id }
async function affecterEncadrant(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }
    const encadrantId = lireIdentifiantDuCorps(req.body.encadrant_id);
    if (!encadrantId) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "L'identifiant de l'encadrant est obligatoire.",
        },
      });
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (!stage) {
      return repondreStageIntrouvable(res);
    }
    if (!stageEstOuvert(stage)) {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message:
            "On ne peut affecter un encadrant qu'à un stage déclaré ou en cours.",
        },
      });
    }

    const encadrant = await stagesService.trouverEncadrantActif(encadrantId);
    const messageErreur = verifierEncadrant(encadrant, stage);
    if (messageErreur) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: messageErreur },
      });
    }

    // On lit le nom de l'étudiant AVANT la transaction : une erreur de lecture ne doit pas arriver après le COMMIT
    const etudiant = await stagesService.trouverIdentiteUtilisateur(
      stage.etudiant_id,
    );
    const affecte = await stagesService.affecterEncadrantAuStage(
      stageId,
      stage.statut,
      encadrant,
      req.utilisateur.id,
    );
    if (!affecte) {
      return repondreStageModifieEntreTemps(res);
    }

    // Les notifications partent APRÈS le COMMIT
    await notifier(
      encadrant.id,
      `Vous avez été désigné(e) encadrant du stage de ${etudiant.prenom} ${etudiant.nom}.`,
      "encadrant.html#etudiants",
    );
    await notifier(
      stage.etudiant_id,
      `${encadrant.prenom} ${encadrant.nom} a été affecté(e) comme encadrant de votre stage.`,
      "etudiant.html#stage",
    );

    const dossier = await stagesService.lireDetailStage(stageId);
    return res.json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

// PUT /api/stages/:id/maitre-stage   (admin)
// corps : { maitre_stage_id }
// L'admin a d'abord créé le compte du maître de stage ; il le rattache ensuite au stage.
// Sans ce rattachement, C refuse de soumettre la convention.
async function rattacherMaitreStage(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }
    const maitreStageId = lireIdentifiantDuCorps(req.body.maitre_stage_id);
    if (!maitreStageId) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "L'identifiant du maître de stage est obligatoire.",
        },
      });
    }

    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (!stage) {
      return repondreStageIntrouvable(res);
    }
    if (!stageEstOuvert(stage)) {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message:
            "On ne peut rattacher un maître de stage qu'à un stage déclaré ou en cours.",
        },
      });
    }

    const maitreStage =
      await stagesService.trouverMaitreStageActif(maitreStageId);
    const messageErreur = verifierMaitreStage(maitreStage, stage);
    if (messageErreur) {
      return res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message: messageErreur },
      });
    }

    const rattache = await stagesService.rattacherMaitreStageAuStage(
      stageId,
      stage.statut,
      maitreStage,
      req.utilisateur.id,
    );
    if (!rattache) {
      return repondreStageModifieEntreTemps(res);
    }

    await notifier(
      stage.etudiant_id,
      `Le compte de votre maître de stage (${maitreStage.prenom} ${maitreStage.nom}) a été rattaché à votre stage.`,
      "etudiant.html#stage",
    );

    const dossier = await stagesService.lireDetailStage(stageId);
    return res.json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

// PUT /api/stages/:id/annuler   (étudiant, admin)
// corps : { motif }
// L'étudiant renonce à SON stage tant qu'il est « declare » ; l'admin peut annuler un stage « declare » ou « en_cours ».
async function annuler(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondreIdentifiantInvalide(res);
    }
    if (typeof req.body.motif !== "string" || req.body.motif.trim() === "") {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Le motif d'annulation est obligatoire.",
        },
      });
    }
    const motif = req.body.motif.trim();

    // Pour un étudiant, trouverStageAccessible ne renvoie que SON stage : celui d'un autre donne 404
    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (!stage) {
      return repondreStageIntrouvable(res);
    }

    const estEtudiant = req.utilisateur.role === "etudiant";
    if (estEtudiant && stage.statut !== "declare") {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message:
            "Vous ne pouvez annuler que votre stage encore au statut déclaré. Pour un stage en cours, contactez l'administration.",
        },
      });
    }
    if (!estEtudiant && !stageEstOuvert(stage)) {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message: "Ce stage est déjà annulé ou clôturé.",
        },
      });
    }

    const annule = await stagesService.annulerStage(
      stageId,
      stage.statut,
      motif,
      req.utilisateur.id,
    );
    if (!annule) {
      return repondreStageModifieEntreTemps(res);
    }

    // Si l'étudiant annule lui-même, il le sait déjà : on ne le notifie que lorsque c'est l'admin
    if (!estEtudiant) {
      await notifier(
        stage.etudiant_id,
        `Votre stage a été annulé par l'administration. Motif : ${motif}`,
        "etudiant.html#stage",
      );
    }

    const dossier = await stagesService.lireDetailStage(stageId);
    return res.json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  lister,
  detail,
  historique,
  affecterEncadrant,
  rattacherMaitreStage,
  annuler,
};
