// Requêtes SQL des candidatures : déposer, lister, retirer, retrouver une candidature avec sa campagne.
// Ce fichier ne vérifie aucune règle d'accès et ne touche jamais à « res » : les vérifications sont dans
// controllers/candidatures.js.

const db = require("../config/db");

// Une candidature vivante : ni retirée ni annulée (la même définition que l'index uq_candidature_active)
async function trouverCandidatureVivante(campagneId, etudiantId) {
  const resultat = await db.query(
    `SELECT  id, statut
     FROM candidatures
     WHERE campagne_id = $1
       AND etudiant_id = $2
       AND statut <> 'retiree'`,
    [campagneId, etudiantId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }

  return resultat.rows[0];
}

// Enregistre la candidature avec son CV et, s'il y en a une, sa lettre de motivation. Renvoie la ligne créée.
// cv et lettre : les fichiers reçus par multer (lettre vaut null s'il n'y en a pas).
// Si l'étudiant double-clique, l'index uq_candidature_active lève l'erreur 23505 : le contrôleur la traduit en 409.
async function creerCandidature(campagneId, etudiantId, cv, lettre) {
  // Sans lettre, les quatre colonnes de la lettre restent vides
  let lettreNom = null;
  let lettreChemin = null;
  let lettreType = null;
  let lettreTaille = null;
  if (lettre !== null) {
    lettreNom = lettre.originalname.slice(0, 255);
    lettreChemin = lettre.path;
    lettreType = lettre.mimetype.slice(0, 100);
    lettreTaille = lettre.size;
  }
  const resultat = await db.query(
    `INSERT INTO candidatures (campagne_id, etudiant_id, cv_nom_original, cv_chemin, cv_mime_type, cv_taille,
                               lettre_nom_original, lettre_chemin, lettre_mime_type, lettre_taille)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id, campagne_id, statut, cv_nom_original, lettre_nom_original, created_at`,
    [
      campagneId,
      etudiantId,
      cv.originalname.slice(0, 255),
      cv.path,
      cv.mimetype.slice(0, 100),
      cv.size,
      lettreNom,
      lettreChemin,
      lettreType,
      lettreTaille,
    ],
  );
  return resultat.rows[0];
}

// Les candidatures d'un étudiant, les plus récentes d'abord, avec ce qu'il faut pour les afficher
// (titre, type, entreprise et état de la campagne). Le chemin du CV n'est jamais renvoyé.
async function listerCandidaturesDeLEtudiant(etudiantId) {
  const resultat = await db.query(
    `SELECT ca.id, ca.campagne_id, c.titre AS campagne_titre, c.type AS campagne_type,
            en.raison_sociale AS entreprise, c.statut AS campagne_statut, c.date_limite AS campagne_date_limite,
            ca.statut, ca.cv_nom_original, ca.lettre_nom_original, ca.stage_id,
            ca.created_at, ca.transmise_le, ca.decidee_le
     FROM candidatures ca
     JOIN campagnes c ON c.id = ca.campagne_id
     LEFT JOIN entreprises en ON en.id = c.entreprise_id   -- un envoi de CV n'a pas d'entreprise
     WHERE ca.etudiant_id = $1
     ORDER BY ca.created_at DESC, ca.id DESC`,
    [etudiantId],
  );
  return resultat.rows;
}

// Une candidature avec le département et le titre de sa campagne (pour les règles d'accès), ou null
async function trouverCandidature(candidatureId) {
  const resultat = await db.query(
    `SELECT ca.id, ca.campagne_id, ca.etudiant_id, ca.statut,
            ca.cv_nom_original, ca.cv_chemin, ca.cv_mime_type,
            ca.lettre_nom_original, ca.lettre_chemin, ca.stage_id,
            c.departement_id AS campagne_departement_id, c.titre AS campagne_titre, u.prenom AS etudiant_prenom,
            u.nom AS etudiant_nom,
            u.email AS etudiant_email
     FROM candidatures ca
     JOIN campagnes c ON c.id = ca.campagne_id
     JOIN utilisateurs u ON u.id = ca.etudiant_id
     WHERE ca.id = $1`,
    [candidatureId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// envoyee ou transmise → retiree. Renvoie true si la candidature a été retirée, false si elle était déjà décidée,
// retirée ou annulée. « statut IN (...) » dans l'UPDATE : deux clics ensemble, un seul passe.
async function retirerCandidature(candidatureId, etudiantId) {
  const resultat = await db.query(
    `UPDATE candidatures SET statut = 'retiree'
     WHERE id = $1 AND etudiant_id = $2 AND statut IN ('envoyee', 'transmise')`,
    [candidatureId, etudiantId],
  );
  return resultat.rowCount === 1;
}

// ===================== RETENIR ET NE PAS RETENIR  =====================

// Crée le stage d'un étudiant retenu, dans la transaction de l'appelant (« client »).
// Le stage est « declare », comme après une déclaration, mais sans preuve d'acceptation : la décision de l'admin
// en tient lieu (campagnes-et-emails.md §4.5). On ne réutilise pas declarerStage, qui exige cette preuve.
// - departement_id : celui de l'étudiant aujourd'hui (comme à la déclaration), recopié puis figé ;
// - entreprise : celle de l'offre, ou celle choisie par l'admin pour un envoi de CV (décidé le 20 décembre) ;
// - origine : le type de la campagne ('offre' ou 'envoi_cv') ; campagne_id : la campagne ;
// - pas de maître de stage : l'admin le rattache ensuite, comme au parcours 1.
// Écrit aussi la première ligne d'historique (null → declare). Renvoie l'id du stage créé.
async function creerStageDepuisCandidature(
  client,
  candidature,
  campagne,
  entrepriseId,
  poste,
  auteurId,
) {
  const etudiant = await client.query(
    "SELECT departement_id FROM utilisateurs WHERE id = $1",
    [candidature.etudiant_id],
  );
  const resultat = await client.query(
    `INSERT INTO stages (etudiant_id, departement_id, annee_universitaire, entreprise_id, poste,
                         date_acceptation, origine, campagne_id)
     VALUES ($1, $2, $3, $4, $5, CURRENT_DATE, $6, $7)
     RETURNING id`,
    [
      candidature.etudiant_id,
      etudiant.rows[0].departement_id,
      campagne.annee_universitaire,
      entrepriseId,
      poste,
      campagne.type,
      campagne.id,
    ],
  );
  const stageId = resultat.rows[0].id;
  await client.query(
    `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
     VALUES ($1, 'stage', $1, NULL, 'declare', $2, $3)`,
    [stageId, "Retenu(e) sur la campagne « " + campagne.titre + " »", auteurId],
  );
  return stageId;
}

// Retenu une fois, les autres candidatures encore vivantes de l'étudiant (même année) sont retirées (décidé le 13 décembre)
async function retirerLesAutresCandidatures(
  client,
  candidature,
  anneeUniversitaire,
) {
  await client.query(
    `UPDATE candidatures SET statut = 'retiree'
     WHERE etudiant_id = $1 AND id <> $2 AND statut IN ('envoyee', 'transmise')
       AND campagne_id IN (SELECT id FROM campagnes WHERE annee_universitaire = $3)`,
    [candidature.etudiant_id, candidature.id, anneeUniversitaire],
  );
}

// Retient une candidature et crée le stage, en UNE transaction : ou tout est écrit, ou rien.
// Renvoie { retenue: true, stageId } ou { retenue: false, raison } avec raison :
//   'deja_decidee' : la candidature n'est plus envoyee ni transmise (double clic, retrait, annulation…) ;
//   'deja_un_stage' : l'étudiant a déjà un stage non annulé cette année, ou un stage pas fini d'une autre année.
// Si deux demandes arrivent ensemble, la seconde attend la première, relit la ligne et trouve rowCount = 0.
// L'erreur 23505 (index uq_stage_par_annee) peut sortir d'ici : le contrôleur la traduit en 409.
async function retenirCandidature(
  candidature,
  campagne,
  entrepriseId,
  poste,
  auteurId,
) {
  const client = await db.getTransactionClient();
  try {
    await client.query("BEGIN");
    const decision = await client.query(
      `UPDATE candidatures SET statut = 'retenue', decidee_par = $2, decidee_le = NOW()
       WHERE id = $1 AND statut IN ('envoyee', 'transmise')`,
      [candidature.id, auteurId],
    );
    if (decision.rowCount === 0) {
      await client.query("ROLLBACK");
      return { retenue: false, raison: "deja_decidee" };
    }
    // Deux raisons de refuser : un stage non annulé pour l'année de la campagne, ou un stage pas encore
    // fini (déclaré ou en cours) d'une autre année : « un stage à la fois » (décidé le 20 décembre)
    const stageExistant = await client.query(
      `SELECT id FROM stages
       WHERE etudiant_id = $1
         AND ((annee_universitaire = $2 AND statut <> 'annule') OR statut IN ('declare', 'en_cours'))`,
      [candidature.etudiant_id, campagne.annee_universitaire],
    );
    if (stageExistant.rows.length > 0) {
      await client.query("ROLLBACK");
      return { retenue: false, raison: "deja_un_stage" };
    }
    const stageId = await creerStageDepuisCandidature(
      client,
      candidature,
      campagne,
      entrepriseId,
      poste,
      auteurId,
    );
    await client.query("UPDATE candidatures SET stage_id = $2 WHERE id = $1", [
      candidature.id,
      stageId,
    ]);
    await retirerLesAutresCandidatures(
      client,
      candidature,
      campagne.annee_universitaire,
    );
    await client.query("COMMIT");
    return { retenue: true, stageId: stageId };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release(); // rend la connexion ; sans ça, le serveur finit par se bloquer
  }
}

// envoyee ou transmise → non_retenue. Renvoie true si la candidature a changé, false si elle était déjà
// décidée, retirée ou annulée (« statut IN (...) » dans l'UPDATE : deux clics ensemble, un seul passe).
async function refuserCandidature(candidatureId, auteurId) {
  const resultat = await db.query(
    `UPDATE candidatures SET statut = 'non_retenue', decidee_par = $2, decidee_le = NOW()
     WHERE id = $1 AND statut IN ('envoyee', 'transmise')`,
    [candidatureId, auteurId],
  );
  return resultat.rowCount === 1;
}

module.exports = {
  trouverCandidatureVivante,
  creerCandidature,
  listerCandidaturesDeLEtudiant,
  trouverCandidature,
  retirerCandidature,
  creerStageDepuisCandidature,
  retenirCandidature,
  refuserCandidature,
};
