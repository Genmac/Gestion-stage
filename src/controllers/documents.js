// Les documents : télécharger un fichier déposé.
// C'est la SEULE façon de faire sortir un fichier de uploads/ (preuve d'acceptation, rapports, attestation, scan signé) :
// le dossier uploads/ n'est jamais servi directement. Le PDF de la convention garde sa propre route (/api/conventions/:id/pdf).

const fs = require("fs");
const path = require("path");
const documentsService = require("../services/documents");
const { trouverStageAccessible } = require("../services/acces");

function repondreErreur(res, statut, code, message) {
  return res
    .status(statut)
    .json({ success: false, error: { code: code, message: message } });
}

// 404 aussi quand le document existe mais que l'utilisateur ne peut pas voir son stage
function repondreDocumentIntrouvable(res) {
  return repondreErreur(
    res,
    404,
    "INTROUVABLE",
    "Ce document est introuvable.",
  );
}

function lireIdentifiantDeLUrl(req) {
  const identifiant = Number(req.params.id);
  if (!Number.isInteger(identifiant) || identifiant <= 0) {
    return null;
  }
  return identifiant;
}

// Le fichier existe-t-il vraiment sur le disque ? (les documents du seed pointent vers uploads/demo/…,
// qui n'existe pas ; un fichier peut aussi avoir été supprimé à la main)
async function fichierExiste(chemin) {
  try {
    await fs.promises.access(chemin);
    return true;
  } catch (err) {
    return false;
  }
}

// Le chemin est-il bien DANS le dossier uploads/ ? Garde-fou : on ne sert, et on ne supprime, rien d'autre.
function estDansUploads(cheminComplet) {
  return cheminComplet.startsWith(path.resolve("uploads") + path.sep);
}

// GET /api/documents/:id   (tout rôle qui a le droit de voir le stage)
async function telecharger(req, res, next) {
  try {
    const documentId = lireIdentifiantDeLUrl(req);
    if (documentId === null) {
      return repondreErreur(
        res,
        400,
        "VALIDATION_ERROR",
        "Identifiant de document invalide.",
      );
    }

    const document = await documentsService.lireDocument(documentId);
    if (document === null) {
      return repondreDocumentIntrouvable(res);
    }
    const stage = await trouverStageAccessible(
      req.utilisateur,
      document.stage_id,
    );
    if (stage === null) {
      return repondreDocumentIntrouvable(res);
    }

    const cheminComplet = path.resolve(document.chemin);
    if (
      !estDansUploads(cheminComplet) ||
      !(await fichierExiste(cheminComplet))
    ) {
      return repondreErreur(
        res,
        404,
        "INTROUVABLE",
        "Ce fichier n'est plus disponible.",
      );
    }

    // Le fichier téléchargé garde le nom que l'utilisateur lui avait donné
    return res.download(cheminComplet, document.nom_original, function (err) {
      if (err && !res.headersSent) {
        next(err);
      }
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  telecharger,
};
