// src/services/evaluations.js
// Requêtes SQL des deux notes de fin de stage : la note de stage (maître de stage)
// et la note du jury (saisie par l'encadrant après la soutenance), plus les listes « à saisir ».
// Ce fichier ne vérifie aucune règle métier et ne touche jamais à « res » :
// les vérifications sont dans controllers/evaluations.js.

const db = require('../config/db');

// ===================== LECTURE =====================

// Les critères du département du stage : les lignes du formulaire du maître de stage.
async function listerCriteresDuDepartement(departementId) {
  const resultat = await db.query(
    `SELECT id, libelle, ordre
     FROM criteres
     WHERE departement_id = $1
     ORDER BY ordre, id`,
    [departementId]
  );
  return resultat.rows;
}

// La note d'un type (« stage » ou « jury ») pour un stage, avec le nom de la personne
// qui l'a saisie. Renvoie null si elle n'est pas encore saisie.
async function lireEvaluation(stageId, type) {
  const resultat = await db.query(
    `SELECT e.id, e.note, e.appreciation, e.missions_realisees, e.titre_decerne, e.saisie_le,
            u.prenom || ' ' || u.nom AS saisie_par_nom
     FROM evaluations e
     JOIN utilisateurs u ON u.id = e.saisie_par
     WHERE e.stage_id = $1 AND e.type = $2`,
    [stageId, type]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Les notes de plusieurs stages, en une seule requête, sans le détail des critères.
// stageIds est un tableau, par exemple [9, 10, 11] ; « stage_id = ANY($1) » veut dire
// « stage_id est l'une des valeurs du tableau ».
async function listerEvaluationsDesStages(stageIds) {
  const resultat = await db.query(
    `SELECT e.id, e.stage_id, e.type, e.note, e.appreciation, e.titre_decerne, e.saisie_le,
            u.prenom || ' ' || u.nom AS saisie_par_nom
     FROM evaluations e
     JOIN utilisateurs u ON u.id = e.saisie_par
     WHERE e.stage_id = ANY($1)
     ORDER BY e.stage_id, e.type`,
    [stageIds]
  );
  return resultat.rows;
}

// Les niveaux de la note de stage, dans l'ordre de la fiche (colonne « ordre », fixée à la saisie).
// Le libellé est RECOPIÉ dans evaluation_niveaux : le LEFT JOIN sert seulement à savoir si le critère
// est dans la liste du département. « ajoute » vaut vrai sinon : c'est un critère ajouté par le maître
// de stage pour cette fiche (ou un critère que l'admin a supprimé depuis).
async function listerNiveaux(evaluationId, departementId) {
  const resultat = await db.query(
    `SELECT n.critere, n.niveau, (c.id IS NULL) AS ajoute
     FROM evaluation_niveaux n
     LEFT JOIN criteres c ON c.departement_id = $2 AND c.libelle = n.critere
     WHERE n.evaluation_id = $1
     ORDER BY n.ordre`,
    [evaluationId, departementId]
  );
  return resultat.rows;
}

// Le statut de la soutenance du stage (« planifiee », « realisee », « annulee »), ou null s'il n'y en a pas.
// La note du jury ne se saisit qu'après une soutenance réalisée.
async function lireStatutSoutenance(stageId) {
  const resultat = await db.query(
    'SELECT statut FROM soutenances WHERE stage_id = $1',
    [stageId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0].statut;
}

// ===================== ENREGISTREMENT =====================

// Crée OU modifie la note d'un type, en une seule transaction.
// champs : { note, appreciation, missionsRealisees, titreDecerne } (null pour ce qui ne concerne pas ce type).
// niveaux : la liste { critere, niveau } (note de stage seulement ; vide sinon).
// commentaire : le texte de la ligne d'historique, par exemple « Note de stage : 16/20 ».
//
// Renvoie null si le stage n'est pas (ou plus) « en_cours », sinon { evaluationId, creation }.
//
// - FOR SHARE : personne ne peut clôturer le stage pendant qu'on écrit la note (la clôture attendrait
//   notre COMMIT), mais deux notes peuvent s'écrire en même temps.
// - Double clic : deux envois en même temps peuvent tous les deux ne rien trouver, puis tenter deux INSERT.
//   L'index unique (stage_id, type) refuse le second avec le code 23505, que le contrôleur transforme en 409.
async function enregistrerNote(stageId, type, utilisateurId, champs, niveaux, commentaire) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const stage = await client.query(
      'SELECT statut FROM stages WHERE id = $1 FOR SHARE',
      [stageId]
    );
    if (stage.rows.length === 0 || stage.rows[0].statut !== 'en_cours') {
      await client.query('ROLLBACK');
      return null;
    }

    const existante = await client.query(
      'SELECT id FROM evaluations WHERE stage_id = $1 AND type = $2',
      [stageId, type]
    );

    let evaluationId;
    let creation;
    if (existante.rows.length === 0) {
      const insertion = await client.query(
        `INSERT INTO evaluations (stage_id, type, saisie_par, note, appreciation, missions_realisees, titre_decerne)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [stageId, type, utilisateurId, champs.note, champs.appreciation, champs.missionsRealisees, champs.titreDecerne]
      );
      evaluationId = insertion.rows[0].id;
      creation = true;
    } else {
      evaluationId = existante.rows[0].id;
      await client.query(
        `UPDATE evaluations
         SET note = $2, appreciation = $3, missions_realisees = $4, titre_decerne = $5,
             saisie_par = $6, saisie_le = NOW()
         WHERE id = $1`,
        [evaluationId, champs.note, champs.appreciation, champs.missionsRealisees, champs.titreDecerne, utilisateurId]
      );
      creation = false;
    }

    // Note de stage seulement : les niveaux sont remplacés en bloc (les libellés sont recopiés).
    // « ordre » : 1, 2, 3… dans l'ordre de la liste (critères du département, puis critères ajoutés).
    if (type === 'stage') {
      await client.query('DELETE FROM evaluation_niveaux WHERE evaluation_id = $1', [evaluationId]);
      let ordre = 1;
      for (const niveau of niveaux) {
        await client.query(
          'INSERT INTO evaluation_niveaux (evaluation_id, critere, ordre, niveau) VALUES ($1, $2, $3, $4)',
          [evaluationId, niveau.critere, ordre, niveau.niveau]
        );
        ordre = ordre + 1;
      }
    }

    // Création : pas d'ancien statut. Modification : la note existait déjà (« saisie »).
    let ancienStatut = null;
    let nouveauStatut = 'saisie';
    if (!creation) {
      ancienStatut = 'saisie';
      nouveauStatut = 'modifiee';
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'evaluation', $2, $3, $4, $5, $6)`,
      [stageId, evaluationId, ancienStatut, nouveauStatut, commentaire, utilisateurId]
    );

    await client.query('COMMIT');
    return { evaluationId: evaluationId, creation: creation };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ===================== LES NOTES « À SAISIR » =====================

// Maître de stage : ses stages en cours dont la fin est arrivée et qui n'ont pas de note de stage.
// La saisie est permise plus tôt, mais elle ne devient « à faire » qu'à la fin du stage :
// sinon la note apparaîtrait comme un retard dès le premier jour.
async function listerNotesAFaireMaitreStage(maitreStageId) {
  const resultat = await db.query(
    `SELECT s.id AS stage_id, ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise, s.poste, s.annee_universitaire,
            to_char(c.date_fin, 'YYYY-MM-DD') AS date_fin
     FROM stages s
     JOIN conventions c ON c.stage_id = s.id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     WHERE s.maitre_stage_id = $1
       AND s.statut = 'en_cours'
       AND c.date_fin <= CURRENT_DATE
       AND NOT EXISTS (SELECT 1 FROM evaluations e WHERE e.stage_id = s.id AND e.type = 'stage')
     ORDER BY c.date_fin, s.id`,
    [maitreStageId]
  );
  return resultat.rows;
}

// Encadrant : ses stages en cours dont la soutenance est réalisée et qui n'ont pas encore de note du jury.
async function listerNotesAFaireEncadrant(encadrantId) {
  const resultat = await db.query(
    `SELECT s.id AS stage_id, ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise, s.poste, s.annee_universitaire,
            to_char(c.date_fin, 'YYYY-MM-DD') AS date_fin
     FROM stages s
     JOIN conventions c ON c.stage_id = s.id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     WHERE s.encadrant_id = $1
       AND s.statut = 'en_cours'
       AND EXISTS (SELECT 1 FROM soutenances so WHERE so.stage_id = s.id AND so.statut = 'realisee')
       AND NOT EXISTS (SELECT 1 FROM evaluations e WHERE e.stage_id = s.id AND e.type = 'jury')
     ORDER BY c.date_fin, s.id`,
    [encadrantId]
  );
  return resultat.rows;
}

module.exports = {
  listerCriteresDuDepartement,
  lireEvaluation,
  listerEvaluationsDesStages,
  listerNiveaux,
  lireStatutSoutenance,
  enregistrerNote,
  listerNotesAFaireMaitreStage,
  listerNotesAFaireEncadrant,
};