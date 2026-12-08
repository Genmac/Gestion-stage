// src/services/evaluations.js
// Requêtes SQL des deux notes de fin de stage : la note de stage (maître de stage)
// et la note de rapport (encadrant), plus les listes « à saisir ».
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

// La note d'un type (« stage » ou « rapport ») pour un stage, avec le nom de la personne
// qui l'a saisie. Renvoie null si elle n'est pas encore saisie.
async function lireEvaluation(stageId, type) {
  const resultat = await db.query(
    `SELECT e.id, e.note, e.appreciation, e.saisie_le,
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

// Les niveaux de la note de stage, dans l'ordre du formulaire.
// Le libellé est RECOPIÉ dans evaluation_niveaux : le LEFT JOIN ne sert qu'à retrouver l'ordre.
// Un critère supprimé depuis n'a plus d'ordre : il passe en dernier (NULLS LAST) mais reste affiché.
async function listerNiveaux(evaluationId, departementId) {
  const resultat = await db.query(
    `SELECT n.critere, n.niveau
     FROM evaluation_niveaux n
     LEFT JOIN criteres c ON c.departement_id = $2 AND c.libelle = n.critere
     WHERE n.evaluation_id = $1
     ORDER BY c.ordre NULLS LAST, n.critere`,
    [evaluationId, departementId]
  );
  return resultat.rows;
}

// Le statut du jalon « rapport final » du stage (« valide », « depose »…), ou null s'il n'y en a pas.
async function lireStatutRapportFinal(stageId) {
  const resultat = await db.query(
    `SELECT statut FROM jalons WHERE stage_id = $1 AND type = 'rapport_final'`,
    [stageId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0].statut;
}

// ===================== ENREGISTREMENT =====================

// Crée OU modifie la note d'un type, en une seule transaction.
// niveaux : la liste { critere, niveau } (note de stage seulement ; vide sinon).
// commentaire : le texte de la ligne d'historique, par exemple « Note de stage : 16/20 ».
//
// Renvoie null si le stage n'est pas (ou plus) « en_cours », sinon { evaluationId, creation, lesDeuxNotesSaisies }.
//
// - FOR SHARE : personne ne peut clôturer le stage pendant qu'on écrit la note (la clôture attendrait
//   notre COMMIT), mais deux notes peuvent s'écrire en même temps.
// - Double clic : deux envois en même temps peuvent tous les deux ne rien trouver, puis tenter deux INSERT.
//   L'index unique (stage_id, type) refuse le second avec le code 23505, que le contrôleur transforme en 409.
async function enregistrerNote(stageId, type, utilisateurId, note, appreciation, niveaux, commentaire) {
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
        `INSERT INTO evaluations (stage_id, type, saisie_par, note, appreciation)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [stageId, type, utilisateurId, note, appreciation]
      );
      evaluationId = insertion.rows[0].id;
      creation = true;
    } else {
      evaluationId = existante.rows[0].id;
      await client.query(
        `UPDATE evaluations
         SET note = $2, appreciation = $3, saisie_par = $4, saisie_le = NOW()
         WHERE id = $1`,
        [evaluationId, note, appreciation, utilisateurId]
      );
      creation = false;
    }

    // Note de stage seulement : les niveaux sont remplacés en bloc (les libellés sont recopiés)
    if (type === 'stage') {
      await client.query('DELETE FROM evaluation_niveaux WHERE evaluation_id = $1', [evaluationId]);
      for (const niveau of niveaux) {
        await client.query(
          'INSERT INTO evaluation_niveaux (evaluation_id, critere, niveau) VALUES ($1, $2, $3)',
          [evaluationId, niveau.critere, niveau.niveau]
        );
      }
    }

    // À la création de la deuxième note, les deux sont saisies : on le dit pour prévenir les admins
    let lesDeuxNotesSaisies = false;
    if (creation) {
      const nombre = await client.query(
        'SELECT COUNT(*)::int AS nombre FROM evaluations WHERE stage_id = $1',
        [stageId]
      );
      lesDeuxNotesSaisies = nombre.rows[0].nombre === 2;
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
    return { evaluationId: evaluationId, creation: creation, lesDeuxNotesSaisies: lesDeuxNotesSaisies };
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
            en.raison_sociale AS entreprise, s.poste,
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

// Encadrant : ses stages en cours dont le rapport final est validé et qui n'ont pas de note de rapport.
async function listerNotesAFaireEncadrant(encadrantId) {
  const resultat = await db.query(
    `SELECT s.id AS stage_id, ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise, s.poste,
            to_char(c.date_fin, 'YYYY-MM-DD') AS date_fin
     FROM stages s
     JOIN conventions c ON c.stage_id = s.id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     WHERE s.encadrant_id = $1
       AND s.statut = 'en_cours'
       AND EXISTS (SELECT 1 FROM jalons j WHERE j.stage_id = s.id AND j.type = 'rapport_final' AND j.statut = 'valide')
       AND NOT EXISTS (SELECT 1 FROM evaluations e WHERE e.stage_id = s.id AND e.type = 'rapport')
     ORDER BY c.date_fin, s.id`,
    [encadrantId]
  );
  return resultat.rows;
}

module.exports = {
  listerCriteresDuDepartement,
  lireEvaluation,
  listerNiveaux,
  lireStatutRapportFinal,
  enregistrerNote,
  listerNotesAFaireMaitreStage,
  listerNotesAFaireEncadrant,
};