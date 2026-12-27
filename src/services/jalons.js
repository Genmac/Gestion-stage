// Requêtes SQL des jalons : lecture, ajout, modification, suppression, dépôt d'un fichier, décision de l'encadrant.
// Le service ne vérifie aucun droit : le contrôleur l'a déjà fait (voir services/acces.js).
// « En retard » n'est pas un statut en base : on le calcule dans la requête (date_limite dépassée et jalon non validé).

const db = require('../config/db');

// ---------- Lecture ----------

// Les jalons de plusieurs stages, en deux requêtes quel que soit le nombre de stages.
// stageIds est un tableau, par exemple [9, 10, 11] ; « stage_id = ANY($1) » veut dire
// « stage_id est l'une des valeurs du tableau » (pg transforme lui-même le tableau JavaScript).
// Triés par stage, puis par date limite ; chacun avec ses documents (sans la colonne chemin).
async function listerJalonsDesStages(stageIds) {
  const resultat = await db.query(
    `SELECT j.id, j.stage_id, j.type, j.libelle, j.date_limite, j.statut, j.commentaire,
            (j.date_limite < CURRENT_DATE AND j.statut IN ('a_faire', 'a_revoir')) AS en_retard
     FROM jalons j
     WHERE j.stage_id = ANY($1)
     ORDER BY j.stage_id, j.date_limite, j.id`,
    [stageIds],
  );
  const documents = await db.query(
    `SELECT id, jalon_id, nom_original, created_at, depose_par
     FROM documents
     WHERE stage_id = ANY($1) AND jalon_id IS NOT NULL
     ORDER BY created_at, id`,
    [stageIds],
  );
  return rattacherDocuments(resultat.rows, documents.rows);
}

// Les jalons d'un seul stage : la même lecture, avec un tableau d'un seul identifiant
async function listerJalonsDuStage(stageId) {
  return listerJalonsDesStages([stageId]);
}

// Un jalon avec ses documents, ou null s'il n'existe pas
async function lireJalonComplet(jalonId) {
  const resultat = await db.query(
    `SELECT j.id, j.stage_id, j.type, j.libelle, j.date_limite, j.statut, j.commentaire,
            (j.date_limite < CURRENT_DATE AND j.statut IN ('a_faire', 'a_revoir')) AS en_retard
     FROM jalons j
     WHERE j.id = $1`,
    [jalonId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  const documents = await db.query(
    `SELECT id, jalon_id, nom_original, created_at, depose_par
     FROM documents
     WHERE jalon_id = $1
     ORDER BY created_at, id`,
    [jalonId],
  );
  return rattacherDocuments(resultat.rows, documents.rows)[0];
}

// Met chaque document dans la liste « documents » de son jalon
function rattacherDocuments(jalons, documents) {
  return jalons.map(function (jalon) {
    const sesDocuments = documents.filter(function (document) {
      return document.jalon_id === jalon.id;
    });
    return { ...jalon, documents: sesDocuments };
  });
}

// Le jalon tel qu'il est en base, pour les vérifications du contrôleur. null s'il n'existe pas.
async function lireJalon(jalonId) {
  const resultat = await db.query(
    `SELECT id, stage_id, type, libelle, date_limite, statut, commentaire
     FROM jalons
     WHERE id = $1`,
    [jalonId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// ---------- Les listes « à traiter » ----------
// Trois requêtes écrites en entier, une par cas : seule la ligne WHERE change.
// Un jalon « depose » attend une décision : celle de l'encadrant (rapports et jalons « autre »)
// ou celle de l'admin (attestation).

async function listerATraiterEncadrant(encadrantId) {
  const resultat = await db.query(
    `SELECT j.id, j.type, j.libelle, j.date_limite, j.stage_id, s.departement_id,
            etu.nom AS etudiant_nom, etu.prenom AS etudiant_prenom,
            (SELECT MAX(d.created_at) FROM documents d WHERE d.jalon_id = j.id) AS dernier_depot
     FROM jalons j
     JOIN stages s ON s.id = j.stage_id
     JOIN utilisateurs etu ON etu.id = s.etudiant_id
     WHERE j.statut = 'depose' AND j.type <> 'attestation' AND s.encadrant_id = $1
     ORDER BY j.date_limite, j.id`,
    [encadrantId],
  );
  return resultat.rows;
}

// « s » est le STAGE : c'est le département du stage qui décide, pas celui de l'étudiant
async function listerATraiterAdminDepartement(departementId) {
  const resultat = await db.query(
    `SELECT j.id, j.type, j.libelle, j.date_limite, j.stage_id, s.departement_id,
            etu.nom AS etudiant_nom, etu.prenom AS etudiant_prenom,
            (SELECT MAX(d.created_at) FROM documents d WHERE d.jalon_id = j.id) AS dernier_depot
     FROM jalons j
     JOIN stages s ON s.id = j.stage_id
     JOIN utilisateurs etu ON etu.id = s.etudiant_id
     WHERE j.statut = 'depose' AND j.type = 'attestation' AND s.departement_id = $1
     ORDER BY j.date_limite, j.id`,
    [departementId],
  );
  return resultat.rows;
}

async function listerATraiterAdminTous() {
  const resultat = await db.query(
    `SELECT j.id, j.type, j.libelle, j.date_limite, j.stage_id, s.departement_id,
            etu.nom AS etudiant_nom, etu.prenom AS etudiant_prenom,
            (SELECT MAX(d.created_at) FROM documents d WHERE d.jalon_id = j.id) AS dernier_depot
     FROM jalons j
     JOIN stages s ON s.id = j.stage_id
     JOIN utilisateurs etu ON etu.id = s.etudiant_id
     WHERE j.statut = 'depose' AND j.type = 'attestation'
     ORDER BY j.date_limite, j.id`,
  );
  return resultat.rows;
}

// ---------- Écriture ----------
// Chaque changement de statut = une transaction : la mise à jour ET la ligne d'historique, ensemble ou rien.
// « AND statut = $n » : $n est le statut que le contrôleur a lu juste avant. Si quelqu'un a changé le jalon
// entre-temps (double clic), rien n'est modifié, rowCount vaut 0 et on renvoie false : le contrôleur répondra 409.

// Ajoute un jalon de type « autre ». Renvoie l'id du jalon créé.
async function ajouterJalon(stageId, libelle, dateLimite, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `INSERT INTO jalons (stage_id, type, libelle, date_limite, statut)
       VALUES ($1, 'autre', $2, $3, 'a_faire')
       RETURNING id`,
      [stageId, libelle, dateLimite],
    );
    const jalonId = resultat.rows[0].id;
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'jalon', $2, NULL, 'a_faire', $3, $4)`,
      [stageId, jalonId, `Jalon ajouté : ${libelle}`, auteurId],
    );
    await client.query('COMMIT');
    return jalonId;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Change la date limite. rappel_envoye repasse à FALSE : sans cela, le rappel « échéance proche »
// ne repartirait jamais pour la nouvelle date. Le statut ne change pas : pas de ligne d'historique.
// Un jalon validé ne change plus de date : rowCount vaut 0, on renvoie false.
async function changerDateLimite(jalonId, dateLimite) {
  const resultat = await db.query(
    `UPDATE jalons
     SET date_limite = $2, rappel_envoye = FALSE
     WHERE id = $1 AND statut <> 'valide'`,
    [jalonId, dateLimite],
  );
  return resultat.rowCount > 0;
}

// Change le libellé et la date limite d'un jalon ajouté (type « autre »).
// Le rappel « échéance proche » déjà envoyé n'est oublié que si la date change : un simple changement
// de nom ne doit pas renvoyer un rappel. (Dans SET, « date_limite = $3 » compare avec l'ANCIENNE date.)
// Un jalon validé ne change plus : rowCount vaut 0, on renvoie false.
async function modifierJalon(jalonId, libelle, dateLimite) {
  const resultat = await db.query(
    `UPDATE jalons
     SET libelle = $2,
         date_limite = $3,
         rappel_envoye = (rappel_envoye AND date_limite = $3)
     WHERE id = $1 AND type = 'autre' AND statut <> 'valide'`,
    [jalonId, libelle, dateLimite],
  );
  return resultat.rowCount > 0;
}

// Vrai si au moins un fichier est déposé sur ce jalon (même une ancienne version)
async function jalonADesDocuments(jalonId) {
  const resultat = await db.query(
    `SELECT id FROM documents WHERE jalon_id = $1 LIMIT 1`,
    [jalonId],
  );
  return resultat.rows.length > 0;
}

// Supprime un jalon ajouté (type « autre »). La ligne d'historique garde la trace de son nom.
// « AND statut = $2 » : si l'étudiant dépose un fichier au même moment, le statut a changé,
// rien n'est supprimé et on renvoie false (409).
async function supprimerJalon(jalon, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `DELETE FROM jalons
       WHERE id = $1 AND statut = $2 AND type = 'autre'`,
      [jalon.id, jalon.statut],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'jalon', $2, $3, 'supprime', $4, $5)`,
      [
        jalon.stage_id,
        jalon.id,
        jalon.statut,
        `Jalon supprimé : ${jalon.libelle}`,
        auteurId,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Dépose un fichier sur un jalon : le document, le passage à « depose » et l'historique, ensemble.
// fichier : { nomOriginal, chemin, typeMime, taille }. Un nouveau dépôt après « a_revoir » AJOUTE un document :
// l'ancien reste, il fait partie de l'histoire du dossier.
async function deposerDocument(jalon, fichier, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE jalons SET statut = 'depose'
       WHERE id = $1 AND statut = $2`,
      [jalon.id, jalon.statut],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO documents (stage_id, jalon_id, type, nom_original, chemin, mime_type, taille, depose_par)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        jalon.stage_id,
        jalon.id,
        jalon.type,
        fichier.nomOriginal,
        fichier.chemin,
        fichier.typeMime,
        fichier.taille,
        auteurId,
      ],
    );
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'jalon', $2, $3, 'depose', $4, $5)`,
      [
        jalon.stage_id,
        jalon.id,
        jalon.statut,
        `Document déposé : ${fichier.nomOriginal}`,
        auteurId,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// La décision sur un jalon déposé : nouveauStatut vaut 'valide' ou 'a_revoir'.
// Le commentaire va dans le jalon ET dans l'historique. Sans commentaire (validation), le commentaire
// déjà présent sur le jalon est conservé. nouvelleDate : la nouvelle date limite (« à revoir »), ou null ;
// avec une nouvelle date, le rappel « échéance proche » doit pouvoir repartir.
async function deciderJalon(jalon, nouveauStatut, commentaire, nouvelleDate, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE jalons SET statut = $2, commentaire = COALESCE($3, commentaire)
       WHERE id = $1 AND statut = 'depose'`,
      [jalon.id, nouveauStatut, commentaire],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'jalon', $2, 'depose', $3, $4, $5)`,
      [jalon.stage_id, jalon.id, nouveauStatut, commentaire, auteurId],
    );
    if (nouvelleDate !== null) {
      await client.query(
        'UPDATE jalons SET date_limite = $2, rappel_envoye = FALSE WHERE id = $1',
        [jalon.id, nouvelleDate],
      );
    }
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  listerJalonsDesStages,
  listerJalonsDuStage,
  lireJalonComplet,
  lireJalon,
  listerATraiterEncadrant,
  listerATraiterAdminDepartement,
  listerATraiterAdminTous,
  ajouterJalon,
  changerDateLimite,
  modifierJalon,
  jalonADesDocuments,
  supprimerJalon,
  deposerDocument,
  deciderJalon,
};
