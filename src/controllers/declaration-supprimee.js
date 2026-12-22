// src/controllers/declaration-supprimee.js
// Un étudiant supprime le stage qu'il a déclaré par erreur (décidé le 21 décembre).
// Permis seulement :
// - pour SON stage, encore « déclaré », qu'il a déclaré lui-même (origine « individuelle ») :
//   un stage créé par l'école avec « Retenir » (après une campagne) passe par l'administration ;
// - tant que le maître de stage n'a pas confirmé la convention (pas de convention, ou brouillon,
//   soumise, à corriger). Un encadrant déjà affecté n'empêche pas la suppression.
// Tout disparaît (base et fichiers sur le disque) : ce n'est pas une annulation, il n'en reste aucune trace.
// Sont prévenus : les admins du département, et l'encadrant et le maître de stage s'ils sont rattachés.

const stagesService = require('../services/stages');
const { trouverStageAccessible } = require('../services/acces');
const { notifier, notifierAdminsDuDepartement } = require('../services/notifications');
const { supprimerFichierDuDisque } = require('../middleware/upload');

function repondre(res, statut, code, message) {
  return res.status(statut).json({ success: false, error: { code: code, message: message } });
}

// Les vérifications, avec un message clair pour chaque cas. Renvoie le message du refus, ou null.
// (Le service les refait sous verrou, au cas où le dossier change entre-temps.)
function trouverRaisonDuRefus(dossier) {
  if (dossier.statut !== 'declare') {
    return 'Seul un stage encore au statut « déclaré » peut être supprimé.';
  }
  if (dossier.origine !== 'individuelle') {
    return 'Ce stage a été créé par l\'école après une campagne : pour le retirer, contactez l\'administration.';
  }
  if (dossier.convention !== null
    && !stagesService.STATUTS_CONVENTION_AVANT_CONFIRMATION.includes(dossier.convention.statut)) {
    return 'Votre maître de stage a déjà confirmé la convention : le stage ne peut plus être supprimé. Contactez l\'administration.';
  }
  return null;
}

// Après le COMMIT : prévenir ceux qui connaissaient ce stage. Ne bloque jamais (notifier journalise).
async function prevenirDeLaSuppression(stage, dossier) {
  const nomEtudiant = dossier.etudiant.prenom + ' ' + dossier.etudiant.nom;
  const message = nomEtudiant + ' a supprimé le stage déclaré par erreur chez '
    + dossier.entreprise.raison_sociale + ' (' + dossier.annee_universitaire + ').';
  await notifierAdminsDuDepartement(stage.etudiant_departement_id, message, 'admin.html#stages');
  if (dossier.encadrant !== null) {
    await notifier(dossier.encadrant.utilisateur_id, message, 'encadrant.html#etudiants');
  }
  if (dossier.maitre_stage.a_un_compte) {
    await notifier(dossier.maitre_stage.utilisateur_id, message, 'maitre-stage.html#stagiaires');
  }
}

// DELETE /api/stages/:id/declaration   (étudiant)
async function supprimerDeclaration(req, res, next) {
  try {
    const stageId = Number(req.params.id);
    if (!Number.isInteger(stageId) || stageId <= 0) {
      return repondre(res, 400, 'VALIDATION_ERROR', 'L\'identifiant du stage doit être un nombre entier positif.');
    }
    // Pour un étudiant, trouverStageAccessible ne renvoie que SON stage : celui d'un autre donne 404
    const stage = await trouverStageAccessible(req.utilisateur, stageId);
    if (!stage) {
      return repondre(res, 404, 'INTROUVABLE', 'Ce stage est introuvable.');
    }
    const dossier = await stagesService.lireDetailStage(stageId);   // pour les vérifications et les messages
    const raisonDuRefus = trouverRaisonDuRefus(dossier);
    if (raisonDuRefus !== null) {
      return repondre(res, 409, 'CONFLIT', raisonDuRefus);
    }

    const chemins = await stagesService.listerFichiersDuStage(stageId);
    const supprime = await stagesService.supprimerStageDeclare(stageId);
    if (!supprime) {
      return repondre(res, 409, 'CONFLIT', 'Ce stage vient d\'être modifié par quelqu\'un d\'autre. Rechargez la page puis réessayez.');
    }

    // Après le COMMIT : les fichiers du disque (la preuve d'acceptation), puis les notifications
    for (const chemin of chemins) {
      await supprimerFichierDuDisque(chemin);
    }
    await prevenirDeLaSuppression(stage, dossier);
    return res.json({ success: true, data: { id: stageId } });
  } catch (err) {
    next(err);
  }
}

module.exports = { supprimerDeclaration };
