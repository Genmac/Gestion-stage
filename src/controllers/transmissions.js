
const campagnesService = require("../services/campagnes");
const transmissionsService = require("../services/transmissions");
const { notifier } = require("../services/notifications");

// Réponse JSON uniforme pour les erreurs.
function repondreErreur(res, statut, code, message) {
  return res.status(statut).json({
    success: false,
    error: {
      code,
      message,
    },
  });
}

// Lit un identifiant positif.
function lireIdentifiant(value) {
  const id = Number(value);

  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }

  return id;
}

// Vérifie la liste des candidatures sélectionnées.
function verifierListeCandidatures(corps) {
  if (
    !corps ||
    !Array.isArray(corps.candidature_ids) ||
    corps.candidature_ids.length === 0
  ) {
    return "Sélectionnez au moins une candidature.";
  }

  if (
    corps.candidature_ids.length >
    transmissionsService.NOMBRE_MAX_CV
  ) {
    return "Vous ne pouvez pas transmettre plus de 20 CV à la fois.";
  }

  const ids = corps.candidature_ids;

  if (
    ids.some(
      (id) => !Number.isInteger(id) || id <= 0,
    )
  ) {
    return "La liste des candidatures contient un identifiant invalide.";
  }

  if (new Set(ids).size !== ids.length) {
    return "La liste contient des candidatures en double.";
  }

  return null;
}

// PUT /api/campagnes/:id/transmettre
async function transmettre(req, res, next) {
  try {
    // 1. Vérifier l'identifiant de la campagne.
    const campagneId = lireIdentifiant(req.params.id);

    if (campagneId === null) {
      return repondreErreur(
        res,
        400,
        "VALIDATION_ERROR",
        "Identifiant de campagne invalide.",
      );
    }

    // 2. Vérifier la liste des candidatures.
    const erreurListe = verifierListeCandidatures(req.body);

    if (erreurListe !== null) {
      return repondreErreur(
        res,
        400,
        "VALIDATION_ERROR",
        erreurListe,
      );
    }

    // 3. Vérifier que la campagne existe et appartient
    // au département de l'administrateur connecté.
    const campagne =
      await campagnesService.trouverCampagne(campagneId);

    if (
      campagne === null ||
      campagne.departement_id !== req.utilisateur.departement_id
    ) {
      return repondreErreur(
        res,
        404,
        "INTROUVABLE",
        "Cette campagne est introuvable.",
      );
    }

    // 4. Transmettre les CV.
    const resultat =
      await transmissionsService.transmettreCandidatures(
        campagneId,
        req.body.candidature_ids,
      );

    // 5. Traduire les erreurs du service en réponses HTTP.
    if (resultat.erreur) {
      const erreurs = {
        ENTREPRISE_SANS_EMAIL: [
          400,
          "VALIDATION_ERROR",
          "L'entreprise ne possède pas d'adresse e-mail.",
        ],

        CANDIDATURE_INVALIDE: [
          400,
          "VALIDATION_ERROR",
          "Une candidature est absente de cette campagne.",
        ],

        CANDIDATURE_NON_TRANSMISSIBLE: [
          400,
          "VALIDATION_ERROR",
          "Une candidature a déjà été transmise ou ne peut plus l'être.",
        ],

        CV_INVALIDE: [
          400,
          "VALIDATION_ERROR",
          "Un CV n'est pas au format PDF.",
        ],

        CV_INDISPONIBLE: [
          400,
          "VALIDATION_ERROR",
          "Un des CV sélectionnés n'est plus disponible.",
        ],

        CAMPAGNE_INTROUVABLE: [
          404,
          "INTROUVABLE",
          "Cette campagne est introuvable.",
        ],

        ECHEC_EMAIL: [
          500,
          "ERREUR_SERVEUR",
          "L'e-mail n'a pas pu être envoyé. Aucun statut n'a été modifié.",
        ],
      };

      const erreur = erreurs[resultat.erreur];

      if (erreur) {
        return repondreErreur(
          res,
          erreur[0],
          erreur[1],
          erreur[2],
        );
      }

      throw new Error("Erreur de transmission inconnue.");
    }

    // 6. La transaction est déjà validée.
    // Les notifications ne doivent jamais annuler une transmission réussie.
    for (const candidature of resultat.candidatures) {
      try {
        await notifier(
          candidature.etudiant_id,
          `Votre CV a été transmis à l'entreprise ${resultat.campagne.entreprise} pour la campagne « ${resultat.campagne.titre} ».`,
          "etudiant.html#obtenir-stage",
        );
      } catch (err) {
        console.error(
          `Erreur de notification pour l'étudiant ${candidature.etudiant_id} :`,
          err,
        );
      }
    }

    // 7. Réponse de succès.
    return res.json({
      success: true,
      data: {
        campagne_id: campagneId,
        nombre_transmis: resultat.nombre,
        statut: "transmise",
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  transmettre,
};
