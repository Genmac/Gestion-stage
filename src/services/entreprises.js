// Requêtes SQL des entreprises : recherche, propositions des étudiants,
// validation ou rejet par l'admin, et maîtres de stage d'une entreprise.
// Le service ne vérifie rien : le contrôleur a déjà vérifié, ici on parle seulement à la base.

const db = require('../config/db');

// ---------- Lecture ----------

// Toutes les entreprises validées, par ordre alphabétique
async function listerEntreprisesValidees() {
  const resultat = await db.query(
    `SELECT id, raison_sociale, secteur_activite, adresse, ville, pays, email, telephone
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
    `SELECT id, raison_sociale, secteur_activite, adresse, ville, pays, email, telephone
     FROM entreprises
     WHERE statut = 'validee' AND raison_sociale ILIKE $1
     ORDER BY raison_sociale`,
    ['%' + texte + '%'],
  );
  return resultat.rows;
}

// Toutes les entreprises à valider : elles sont communes à l'école, tout admin les voit (décidé le 12 décembre).
// LEFT JOIN : l'étudiant qui l'a proposée a pu être supprimé (proposee_par vaut alors NULL).
async function listerEntreprisesAValider() {
  const resultat = await db.query(
    `SELECT e.id, e.raison_sociale, e.secteur_activite, e.adresse, e.ville, e.pays, e.email, e.telephone,
            e.created_at, e.proposee_par,
            u.prenom AS proposee_par_prenom, u.nom AS proposee_par_nom
     FROM entreprises e
     LEFT JOIN utilisateurs u ON u.id = e.proposee_par
     WHERE e.statut = 'a_valider'
     ORDER BY e.created_at, e.id`,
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

// Enregistre une entreprise. Proposée par un étudiant : statut 'a_valider' (un admin doit la valider) ;
// créée par un admin : statut 'validee' tout de suite (décidé le 12 décembre).
// donnees : { raisonSociale, secteurActivite, adresse, ville, pays, email, telephone } déjà vérifiées et nettoyées.
// connexion : db, ou le client d'une transaction (proposerEntreprise).
async function enregistrerEntreprise(connexion, donnees, auteurId, statut) {
  const resultat = await connexion.query(
    `INSERT INTO entreprises (raison_sociale, secteur_activite, adresse, ville, pays, email, telephone, statut, proposee_par)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, raison_sociale, secteur_activite, adresse, ville, pays, email, telephone, statut, proposee_par, created_at`,
    [
      donnees.raisonSociale,
      donnees.secteurActivite,
      donnees.adresse,
      donnees.ville,
      donnees.pays,
      donnees.email,
      donnees.telephone,
      statut,
      auteurId,
    ],
  );
  return resultat.rows[0];
}

// L'admin crée une entreprise, validée tout de suite
async function creerEntrepriseValidee(donnees, adminId) {
  return enregistrerEntreprise(db, donnees, adminId, 'validee');
}

// Un étudiant propose une entreprise, sauf s'il en a déjà « maximum » en attente (décidé le 31 décembre).
// Renvoie l'entreprise, ou null si la limite est atteinte. FOR UPDATE verrouille le compte de l'étudiant :
// cent propositions envoyées en même temps passent l'une après l'autre, et chacune compte les précédentes.
async function proposerEntreprise(donnees, etudiantId, maximum) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM utilisateurs WHERE id = $1 FOR UPDATE', [etudiantId]);
    const enAttente = await client.query(
      `SELECT COUNT(*)::int AS nombre
       FROM entreprises
       WHERE proposee_par = $1 AND statut = 'a_valider'`,
      [etudiantId],
    );
    if (enAttente.rows[0].nombre >= maximum) {
      await client.query('ROLLBACK');
      return null;
    }
    const entreprise = await enregistrerEntreprise(client, donnees, etudiantId, 'a_valider');
    await client.query('COMMIT');
    return entreprise;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// L'admin corrige les informations d'une entreprise (faute, déménagement). Le statut ne change pas.
// Renvoie l'entreprise modifiée, ou null si elle n'existe pas.
async function modifierEntreprise(entrepriseId, donnees) {
  const resultat = await db.query(
    `UPDATE entreprises
     SET raison_sociale = $2, secteur_activite = $3, adresse = $4, ville = $5, pays = $6, email = $7, telephone = $8
     WHERE id = $1
     RETURNING id, raison_sociale, secteur_activite, adresse, ville, pays, email, telephone, statut, proposee_par, created_at`,
    [
      entrepriseId,
      donnees.raisonSociale,
      donnees.secteurActivite,
      donnees.adresse,
      donnees.ville,
      donnees.pays,
      donnees.email,
      donnees.telephone,
    ],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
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
  trouverEntreprisesParNom,
  trouverEntrepriseParId,
  listerMaitresStageActifs,
  creerEntrepriseValidee,
  proposerEntreprise,
  modifierEntreprise,
  validerEntreprise,
  rejeterEntreprise,
};
