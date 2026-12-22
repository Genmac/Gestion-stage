// src/services/import-etudiants.js
// Les requêtes SQL de l'import CSV des étudiants (décidé le 12 décembre) : chercher les doublons dans la base,
// puis créer tous les comptes dans UNE transaction (tout ou rien).

const db = require('../config/db');

// Les e-mails de la liste qui existent déjà (en minuscules, comme ils sont enregistrés)
async function listerEmailsExistants(emails) {
  const resultat = await db.query('SELECT email FROM utilisateurs WHERE email = ANY($1)', [emails]);
  return resultat.rows.map((ligne) => ligne.email);
}

async function listerCodesPermanentsExistants(codesPermanents) {
  const resultat = await db.query('SELECT code_permanent FROM etudiants WHERE code_permanent = ANY($1)', [codesPermanents]);
  return resultat.rows.map((ligne) => ligne.code_permanent);
}

// etudiants : [{ nom, prenom, email, telephone, code_permanent, filiere, niveau }]
// Tous reçoivent la même empreinte d'un secret que personne ne connaît : aucun ne peut se connecter
// avant de recevoir ses accès (réinitialisation par l'admin, ou plus tard par e-mail).
// Une seule erreur (doublon envoyé entre-temps…) annule tout : ROLLBACK.
async function creerEtudiants(etudiants, departementId, empreinte) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    for (const etudiant of etudiants) {
      const resultat = await client.query(
        `INSERT INTO utilisateurs (nom, prenom, email, telephone, mot_de_passe, role, departement_id, premiere_connexion)
         VALUES ($1, $2, $3, $4, $5, 'etudiant', $6, TRUE)
         RETURNING id`,
        [etudiant.nom, etudiant.prenom, etudiant.email, etudiant.telephone, empreinte, departementId]
      );
      await client.query(
        'INSERT INTO etudiants (utilisateur_id, code_permanent, filiere, niveau) VALUES ($1, $2, $3, $4)',
        [resultat.rows[0].id, etudiant.code_permanent, etudiant.filiere, etudiant.niveau]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { listerEmailsExistants, listerCodesPermanentsExistants, creerEtudiants };
