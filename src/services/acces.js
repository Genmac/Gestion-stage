// src/services/acces.js
// La règle d'accès aux stages pour tout le projet.
// Toute route qui touche un stage (ou ce qui s'y accroche : convention, documents…)
// appelle trouverStageAccessible avant d'agir.
//
// Qui voit quel stage :
//   étudiant         → son stage                      (stages.etudiant_id)
//   maître de stage  → les stages qu'il suit          (stages.maitre_stage_id)
//   encadrant        → les stages qu'il encadre       (stages.encadrant_id)
//   admin            → les stages des étudiants de SON département
//   admin « ALL »    → tous les stages
//
// Les listes de stages n'utilisent pas cette fonction : chacune a sa requête SQL
// écrite en entier par rôle, avec la même règle (voir services/stages.js).

const db = require('../config/db');

// Renvoie le stage si l'utilisateur a le droit de le voir, sinon null.
// null veut dire « n'existe pas » OU « pas le droit » : le contrôleur répond 404 dans les deux cas.
async function trouverStageAccessible(utilisateur, stageId) {
  // On lit aussi le département de l'étudiant : c'est lui qui décide pour les admins
  const resultat = await db.query(
    `SELECT s.id, s.etudiant_id, u.departement_id AS etudiant_departement_id,
            s.entreprise_id, s.maitre_stage_id, s.encadrant_id,
            s.statut, s.annee_universitaire
     FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     WHERE s.id = $1`,
    [stageId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }

  const stage = resultat.rows[0];
  if (!peutVoirStage(utilisateur, stage)) {
    return null;
  }
  return stage;
}

// rôle par rôle. Un rôle inconnu ne voit rien :
// en cas d'oubli, on refuse plutôt que d'ouvrir.
function peutVoirStage(utilisateur, stage) {
  if (utilisateur.role === 'etudiant') {
    return stage.etudiant_id === utilisateur.id;
  }
  if (utilisateur.role === 'maitre_stage') {
    return stage.maitre_stage_id === utilisateur.id;
  }
  if (utilisateur.role === 'encadrant') {
    return stage.encadrant_id === utilisateur.id;
  }
  if (utilisateur.role === 'admin') {
    if (utilisateur.departement === 'ALL') {
      return true;
    }
    return stage.etudiant_departement_id === utilisateur.departement_id;
  }
  return false;
}

module.exports = {
  trouverStageAccessible,
};
