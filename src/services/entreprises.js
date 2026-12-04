// Requêtes SQL des entreprises : recherche, propositions des étudiants,
// validation ou rejet par l'admin, et maîtres de stage d'une entreprise.
// Le service ne vérifie rien : le contrôleur a déjà vérifié, ici on parle seulement à la base.

const db = require("../config/db");

// ---------- Lecture ----------

// Toutes les entreprises validées, par ordre alphabétique
async function listerEntreprisesValidees() {
  const resultat = await db.query(
    `SELECT id, raison_sociale, secteur_activite, adresse, ville, email, telephone
     FROM entreprises
     WHERE statut = 'validee'
     ORDER BY raison_sociale`,
  );
  return resultat.rows;
}

// Les entreprises validées dont le nom contient le texte (ILIKE : sans tenir compte des majuscules).
// Le texte est passé en paramètre ($1), jamais collé dans la requête : pas d'injection SQL possible.
async function rechercherEntreprisesValidees(texte) {
  const resultat = await db.query(
    `SELECT id, raison_sociale, secteur_activite, adresse, ville, email, telephone
     FROM entreprises
     WHERE statut = 'validee' AND raison_sociale ILIKE $1
     ORDER BY raison_sociale`,
    ["%" + texte + "%"],
  );
  return resultat.rows;
}

// Pour l'admin « ALL » : toutes les entreprises à valider.
// LEFT JOIN : l'étudiant qui l'a proposée a pu être supprimé (proposee_par vaut alors NULL).
async function listerEntreprisesAValider() {
  const resultat = await db.query(
    `SELECT e.id, e.raison_sociale, e.secteur_activite, e.adresse, e.ville, e.email, e.telephone,
            e.created_at, e.proposee_par,
            u.prenom AS proposee_par_prenom, u.nom AS proposee_par_nom
     FROM entreprises e
     LEFT JOIN utilisateurs u ON u.id = e.proposee_par
     WHERE e.statut = 'a_valider'
     ORDER BY e.created_at, e.id`,
  );
  return resultat.rows;
}

// Pour l'admin d'un département : seulement les entreprises proposées par un étudiant de son département.
// JOIN (et pas LEFT JOIN) : sans étudiant proposeur, on ne peut pas savoir de quel département elle vient.
async function listerEntreprisesAValiderDuDepartement(departementId) {
  const resultat = await db.query(
    `SELECT e.id, e.raison_sociale, e.secteur_activite, e.adresse, e.ville, e.email, e.telephone,
            e.created_at, e.proposee_par,
            u.prenom AS proposee_par_prenom, u.nom AS proposee_par_nom
     FROM entreprises e
     JOIN utilisateurs u ON u.id = e.proposee_par
     WHERE e.statut = 'a_valider' AND u.departement_id = $1
     ORDER BY e.created_at, e.id`,
    [departementId],
  );
  return resultat.rows;
}

// Les entreprises qui portent déjà ce nom, sans tenir compte des majuscules, quel que soit leur statut.
// Sert à alerter l'étudiant d'un doublon possible (on ne bloque pas).
async function trouverEntreprisesParNom(raisonSociale) {
  const resultat = await db.query(
    `SELECT id, raison_sociale
     FROM entreprises
     WHERE LOWER(raison_sociale) = LOWER($1)
     ORDER BY id`,
    [raisonSociale],
  );
  return resultat.rows;
}

// Une entreprise, sans aucun filtre. Renvoie null si elle n'existe pas.
async function trouverEntrepriseParId(entrepriseId) {
  const resultat = await db.query(
    `SELECT id, raison_sociale, statut, proposee_par
     FROM entreprises
     WHERE id = $1`,
    [entrepriseId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Une entreprise, mais seulement si elle a été proposée par un étudiant de ce département.
// Renvoie null si elle n'existe pas OU si elle vient d'un autre département.
async function trouverEntrepriseProposeeDansDepartement(
  entrepriseId,
  departementId,
) {
  const resultat = await db.query(
    `SELECT e.id, e.raison_sociale, e.statut, e.proposee_par
     FROM entreprises e
     JOIN utilisateurs u ON u.id = e.proposee_par
     WHERE e.id = $1 AND u.departement_id = $2`,
    [entrepriseId, departementId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Les comptes de maîtres de stage actifs d'une entreprise.
// Pas d'email ni de téléphone : l'étudiant n'en a pas besoin pour choisir.
async function listerMaitresStageActifs(entrepriseId) {
  const resultat = await db.query(
    `SELECT u.id AS utilisateur_id, u.nom, u.prenom, m.fonction
     FROM maitres_stage m
     JOIN utilisateurs u ON u.id = m.utilisateur_id
     WHERE m.entreprise_id = $1 AND u.statut = 'actif'
     ORDER BY u.nom, u.prenom`,
    [entrepriseId],
  );
  return resultat.rows;
}

// ---------- Écriture ----------

// Enregistre une entreprise proposée par un étudiant : elle attend la validation d'un admin.
// donnees : { raisonSociale, secteurActivite, adresse, ville, email, telephone } déjà vérifiées et nettoyées.
async function creerEntreprise(donnees, etudiantId) {
  const resultat = await db.query(
    `INSERT INTO entreprises (raison_sociale, secteur_activite, adresse, ville, email, telephone, statut, proposee_par)
     VALUES ($1, $2, $3, $4, $5, $6, 'a_valider', $7)
     RETURNING id, raison_sociale, secteur_activite, adresse, ville, email, telephone, statut, proposee_par, created_at`,
    [
      donnees.raisonSociale,
      donnees.secteurActivite,
      donnees.adresse,
      donnees.ville,
      donnees.email,
      donnees.telephone,
      etudiantId,
    ],
  );
  return resultat.rows[0];
}

// « AND statut = 'a_valider' » : si quelqu'un d'autre a traité l'entreprise entre-temps
// (deux admins en même temps, double clic), rien n'est modifié et on renvoie null.
// Un seul UPDATE est déjà « tout ou rien » : pas besoin de transaction,
// et pas d'historique (il ne concerne que les dossiers de stage).
async function validerEntreprise(entrepriseId) {
  const resultat = await db.query(
    `UPDATE entreprises
     SET statut = 'validee'
     WHERE id = $1 AND statut = 'a_valider'
     RETURNING id, raison_sociale, statut`,
    [entrepriseId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Même chose pour le rejet
async function rejeterEntreprise(entrepriseId) {
  const resultat = await db.query(
    `UPDATE entreprises
     SET statut = 'rejetee'
     WHERE id = $1 AND statut = 'a_valider'
     RETURNING id, raison_sociale, statut`,
    [entrepriseId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

module.exports = {
  listerEntreprisesValidees,
  rechercherEntreprisesValidees,
  listerEntreprisesAValider,
  listerEntreprisesAValiderDuDepartement,
  trouverEntreprisesParNom,
  trouverEntrepriseParId,
  trouverEntrepriseProposeeDansDepartement,
  listerMaitresStageActifs,
  creerEntreprise,
  validerEntreprise,
  rejeterEntreprise,
};
