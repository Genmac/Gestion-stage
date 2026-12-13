// src/controllers/stages-annules.js
// Un stage annulé : l'admin de son département peut le rouvrir, ou le supprimer définitivement (décidé le 12 décembre).
// - Rouvrir : le stage reprend l'étape où il était avant l'annulation (déclaré ou en cours) ;
//   une convention refusée repasse « à corriger ». Refusé si l'étudiant a déjà un autre stage cette année.
//   La soutenance annulée avec le stage n'est pas replanifiée : l'admin la planifie de nouveau s'il le faut.
// - Supprimer : tout le dossier disparaît (base et fichiers sur le disque). C'est irréversible.
// L'étudiant est prévenu dans les deux cas. L'admin « ALL » consulte seulement (refusé dans authentifier).

const stagesService = require('../services/stages');
const { trouverStageAccessible } = require('../services/acces');
const { notifier, decrireAuteur } = require('../services/notifications');
const { supprimerFichierDuDisque } = require('./documents');

const LIBELLES_STATUT = { declare: 'déclaré', en_cours: 'en cours' };

function repondre(res, statut, code, message) {
  return res.status(statut).json({ success: false, error: { code: code, message: message } });
}

// L'identifiant de l'URL, puis le stage visible et annulé. Renvoie { stage } ou { reponse } (déjà envoyée).
async function trouverStageAnnule(req, res) {
  const stageId = Number(req.params.id);
  if (!Number.isInteger(stageId) || stageId <= 0) {
    return { reponse: repondre(res, 400, 'VALIDATION_ERROR', 'L\'identifiant du stage doit être un nombre entier positif.') };
  }
  const stage = await trouverStageAccessible(req.utilisateur, stageId);
  if (!stage) {
    return { reponse: repondre(res, 404, 'INTROUVABLE', 'Ce stage est introuvable.') };
  }
  if (stage.statut !== 'annule') {
    return { reponse: repondre(res, 409, 'CONFLIT', 'Seul un stage annulé peut être rouvert ou supprimé.') };
  }
  return { stage: stage };
}

// PUT /api/stages/:id/rouvrir   (admin)
async function rouvrir(req, res, next) {
  try {
    const recherche = await trouverStageAnnule(req, res);
    if (recherche.reponse) {
      return recherche.reponse;
    }
    const stage = recherche.stage;
    const statutRetour = await stagesService.lireStatutAvantAnnulation(stage.id);

    let resultat;
    try {
      resultat = await stagesService.rouvrirStage(stage.id, statutRetour, req.utilisateur.id);
    } catch (err) {
      if (err.code === '23505') {
        return repondre(res, 409, 'CONFLIT', 'L\'étudiant a déjà un autre stage cette année : celui-ci ne peut pas être rouvert.');
      }
      throw err;
    }
    if (!resultat.rouvert) {
      return repondre(res, 409, 'CONFLIT', 'Ce stage vient d\'être modifié par quelqu\'un d\'autre. Rechargez la page puis réessayez.');
    }

    let message = decrireAuteur(req.utilisateur) + ' a rouvert votre stage : il est de nouveau ' + LIBELLES_STATUT[statutRetour] + '.';
    if (resultat.conventionRouverte) {
      message = message + ' Votre convention est à corriger, puis à soumettre de nouveau.';
    }
    await notifier(stage.etudiant_id, message, 'etudiant.html#vue-ensemble');

    const dossier = await stagesService.lireDetailStage(stage.id);
    return res.json({ success: true, data: dossier });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/stages/:id   (admin)
async function supprimer(req, res, next) {
  try {
    const recherche = await trouverStageAnnule(req, res);
    if (recherche.reponse) {
      return recherche.reponse;
    }
    const stage = recherche.stage;
    const dossier = await stagesService.lireDetailStage(stage.id);   // pour le message à l'étudiant
    const chemins = await stagesService.listerFichiersDuStage(stage.id);

    const supprime = await stagesService.supprimerStageAnnule(stage.id);
    if (!supprime) {
      return repondre(res, 409, 'CONFLIT', 'Ce stage vient d\'être modifié par quelqu\'un d\'autre. Rechargez la page puis réessayez.');
    }

    // Après la suppression en base : les fichiers du disque (un fichier déjà absent n'est pas une erreur)
    for (const chemin of chemins) {
      await supprimerFichierDuDisque(chemin);
    }
    await notifier(stage.etudiant_id,
      decrireAuteur(req.utilisateur) + ' a supprimé votre stage annulé chez ' + dossier.entreprise.raison_sociale + ' (' + stage.annee_universitaire + ').',
      'etudiant.html#vue-ensemble');

    return res.json({ success: true, data: { id: stage.id } });
  } catch (err) {
    next(err);
  }
}

module.exports = { rouvrir, supprimer };
