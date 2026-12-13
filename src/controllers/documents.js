// Les documents : télécharger un fichier déposé, ou retirer un fichier déposé par erreur.
// C'est la SEULE façon de faire sortir un fichier de uploads/ (preuve d'acceptation, rapports, attestation, scan signé) :
// le dossier uploads/ n'est jamais servi directement. Le PDF de la convention garde sa propre route (/api/conventions/:id/pdf).

const fs = require('fs');
const path = require('path');
const documentsService = require('../services/documents');
const jalonsService = require('../services/jalons');
const { trouverStageAccessible } = require('../services/acces');
const {
  notifier,
  notifierAdminsDuDepartement,
  decrireAuteur,
} = require('../services/notifications');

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
    'INTROUVABLE',
    'Ce document est introuvable.',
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
  return cheminComplet.startsWith(path.resolve('uploads') + path.sep);
}

// GET /api/documents/:id   (tout rôle qui a le droit de voir le stage)
async function telecharger(req, res, next) {
  try {
    const documentId = lireIdentifiantDeLUrl(req);
    if (documentId === null) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Identifiant de document invalide.',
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
        'INTROUVABLE',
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

// Supprime le fichier du disque, APRÈS le COMMIT. Ne lève jamais d'erreur : un fichier déjà absent
// (les documents du seed n'existent pas sur le disque) n'est pas un problème, la réponse ne doit pas échouer.
async function supprimerFichierDuDisque(chemin) {
  const cheminComplet = path.resolve(chemin);
  if (!estDansUploads(cheminComplet)) {
    return;
  }
  try {
    await fs.promises.unlink(cheminComplet);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(
        'Fichier retiré non supprimé du disque :',
        cheminComplet,
        err.message,
      );
    }
  }
}

// Quelqu'un attendait ce fichier (jalon déposé) ou l'avait jugé (jalon validé) : on le prévient après le COMMIT.
// Attestation : les admins du département du stage. Sinon : l'encadrant du stage.
async function notifierRetrait(stage, jalon, auteur) {
  if (jalon.statut !== 'depose' && jalon.statut !== 'valide') {
    return;
  }
  const message = `${decrireAuteur(auteur)} a retiré le fichier de « ${jalon.libelle} » : un nouveau dépôt suivra.`;
  if (jalon.type === 'attestation') {
    await notifierAdminsDuDepartement(
      stage.etudiant_departement_id,
      message,
      'admin.html#stages',
    );
    return;
  }
  if (stage.encadrant_id !== null) {
    await notifier(stage.encadrant_id, message, 'encadrant.html#suivi');
  }
}

// L'admin retire le fichier de quelqu'un d'autre : la personne qui l'avait déposé est prévenue.
async function prevenirDeposant(document, jalon, auteur) {
  if (document.depose_par === auteur.id) {
    return;
  }
  await notifier(
    document.depose_par,
    `${decrireAuteur(auteur)} a retiré votre fichier « ${document.nom_original} » de « ${jalon.libelle} ».`,
    null,
  );
}

// Qui peut retirer ce fichier : celui qui l'a déposé, ou l'admin (à la place de n'importe qui, décidé le 12 décembre)
function peutRetirer(utilisateur, document) {
  return utilisateur.role === 'admin' || document.depose_par === utilisateur.id;
}

// DELETE /api/documents/:id   (la personne qui a déposé le fichier, ou l'admin)
// Permet de REMPLACER un fichier : on le retire, puis on dépose à nouveau sur le jalon.
// Même un jalon déjà validé peut perdre son fichier ; il revient alors à « a_faire » et attend une nouvelle décision.
async function retirer(req, res, next) {
  try {
    const documentId = lireIdentifiantDeLUrl(req);
    if (documentId === null) {
      return repondreErreur(
        res,
        400,
        'VALIDATION_ERROR',
        'Identifiant de document invalide.',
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

    if (!peutRetirer(req.utilisateur, document)) {
      return repondreErreur(
        res,
        403,
        'ACCES_REFUSE',
        'Seule la personne qui a déposé ce fichier (ou l\'administration) peut le retirer.',
      );
    }
    if (stage.statut !== 'en_cours') {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        "Le stage n'est pas en cours.",
      );
    }
    // Seul un fichier de jalon se retire : la preuve d'acceptation et le scan de la convention restent
    if (document.jalon_id === null) {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        'Ce document ne peut pas être retiré.',
      );
    }
    // Les versions plus anciennes (avant un « à revoir ») font partie de l'histoire du dossier
    // L'admin, lui, peut aussi retirer une ancienne version (document confidentiel, mauvais fichier)
    const dernierDocumentId =
      await documentsService.trouverDernierDocumentDuJalon(document.jalon_id);
    const estLeDernier = dernierDocumentId === document.id;
    if (!estLeDernier && req.utilisateur.role !== 'admin') {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        'Seul le dernier fichier déposé sur ce jalon peut être retiré.',
      );
    }

    const jalon = await jalonsService.lireJalon(document.jalon_id);
    let retire;
    if (estLeDernier) {
      retire = await documentsService.retirerDocument(document, jalon, req.utilisateur.id);
    } else {
      retire = await documentsService.retirerAncienneVersion(document, jalon, req.utilisateur.id);
    }
    if (!retire) {
      return repondreErreur(
        res,
        409,
        'CONFLIT',
        "Ce jalon vient d'être modifié par quelqu'un d'autre. Rechargez la page puis réessayez.",
      );
    }

    // Après le COMMIT seulement : si la base avait refusé, le fichier serait encore référencé par « documents »
    await supprimerFichierDuDisque(document.chemin);
    if (estLeDernier) {
      await notifierRetrait(stage, jalon, req.utilisateur);
    }
    await prevenirDeposant(document, jalon, req.utilisateur);

    const jalonMisAJour = await jalonsService.lireJalonComplet(jalon.id);
    return res.json({ success: true, data: jalonMisAJour });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  telecharger,
  retirer,
  supprimerFichierDuDisque,   // aussi utilisée par controllers/stages-annules.js
};
