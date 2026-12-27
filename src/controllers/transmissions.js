// « Marquer comme transmis » (décidé le 20 décembre) : l'admin a envoyé les CV lui-même, hors plateforme ;
// il l'enregistre ici. (L'envoi par la plateforme est dans controllers/envois-cv.js, qui réutilise trois fonctions d'ici.)
// Lit la requête, vérifie, appelle le service, répond. Aucun SQL ici.

const campagnesService = require("../services/campagnes");
const transmissionsService = require("../services/transmissions");
const { notifier } = require("../services/notifications");

function repondreErreur(res, statut, code, message) {
  return res.status(statut).json({
    success: false,
    error: { code: code, message: message },
  });
}

// Lit l'identifiant de l'URL. Renvoie l'entier, ou null s'il est invalide.
function lireIdentifiantCampagne(req) {
  const campagneId = Number(req.params.id);
  if (!Number.isInteger(campagneId) || campagneId <= 0) {
    return null;
  }
  return campagneId;
}

// La liste des candidatures cochées : au moins une, des entiers positifs, sans doublon.
// Renvoie un message d'erreur, ou null.
function verifierListeCandidatures(corps) {
  const ids = corps.candidature_ids;
  if (!Array.isArray(ids) || ids.length === 0) {
    return "Cochez au moins une candidature.";
  }
  for (const id of ids) {
    if (!Number.isInteger(id) || id <= 0) {
      return "La liste des candidatures contient un identifiant invalide.";
    }
  }
  if (new Set(ids).size !== ids.length) {
    return "La liste contient des candidatures en double.";
  }
  return null;
}

// Le message de l'étudiant : une offre a son entreprise, un envoi de CV n'en a pas
function composerMessage(campagne) {
  if (campagne.entreprise === null) {
    return `Votre CV (campagne « ${campagne.titre} ») a été transmis aux entreprises par l'école.`;
  }
  return `Votre CV a été transmis à l'entreprise ${campagne.entreprise} pour la campagne « ${campagne.titre} ».`;
}

// PUT /api/campagnes/:id/transmettre   corps : { candidature_ids: [1, 2, …] }   (admin du département)
// Les candidatures passent de « envoyee » à « transmise » ; leurs étudiants sont prévenus APRÈS le COMMIT.
async function transmettre(req, res, next) {
  try {
    const campagneId = lireIdentifiantCampagne(req);
    if (campagneId === null) {
      return repondreErreur(res, 400, "VALIDATION_ERROR", "Identifiant de campagne invalide.");
    }
    const erreurListe = verifierListeCandidatures(req.body);
    if (erreurListe !== null) {
      return repondreErreur(res, 400, "VALIDATION_ERROR", erreurListe);
    }
    const campagne = await campagnesService.trouverCampagne(campagneId);
    if (campagne === null || campagne.departement_id !== req.utilisateur.departement_id) {
      return repondreErreur(res, 404, "INTROUVABLE", "Cette campagne est introuvable.");
    }

    const resultat = await transmissionsService.marquerCommeTransmises(
      campagneId,
      req.body.candidature_ids,
    );
    if (resultat.erreur === "CAMPAGNE_INTROUVABLE") {
      return repondreErreur(res, 404, "INTROUVABLE", "Cette campagne est introuvable.");
    }
    if (resultat.erreur === "CANDIDATURE_INVALIDE") {
      return repondreErreur(res, 400, "VALIDATION_ERROR", "Une des candidatures cochées n'est pas dans cette campagne.");
    }
    if (resultat.erreur === "CANDIDATURE_NON_TRANSMISSIBLE") {
      return repondreErreur(res, 409, "CONFLIT", "Une des candidatures cochées est déjà transmise, décidée ou retirée.");
    }

    const message = composerMessage(campagne);
    for (const candidature of resultat.candidatures) {
      await notifier(candidature.etudiant_id, message, "etudiant.html#obtenir-stage");
    }
    return res.json({
      success: true,
      data: {
        campagne_id: campagneId,
        nombre_transmis: resultat.candidatures.length,
        statut: "transmise",
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  transmettre,
  lireIdentifiantCampagne,
  verifierListeCandidatures,
  composerMessage,
};
