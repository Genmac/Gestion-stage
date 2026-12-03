// src/services/auth.js
// Requêtes SQL de l'authentification : retrouver un utilisateur, noter sa connexion, changer son mot de passe.
// c'est le service qui parle à la base de données.

const db = require('../config/db');

// Pour la connexion : on a besoin de l'empreinte du mot de passe pour la comparer.
// Renvoie null si aucun compte n'a cet email.
async function trouverUtilisateurParEmail(email) {
  const resultat = await db.query(
    `SELECT id, nom, prenom, email, mot_de_passe, role, statut, premiere_connexion
     FROM utilisateurs
     WHERE email = $1`,
    [email]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Pour authentifier et pour le profil : l'utilisateur avec le nom de son département.
// LEFT JOIN, car le maître de stage n'a pas de département (il serait sinon absent du résultat).
// Le mot de passe n'est PAS sélectionné : cette ligne peut être renvoyée telle quelle au client.
async function trouverUtilisateurParId(id) {
  const resultat = await db.query(
    `SELECT u.id, u.nom, u.prenom, u.email, u.telephone, u.role, u.statut,
            u.premiere_connexion, u.derniere_connexion,
            u.departement_id, d.nom AS departement
     FROM utilisateurs u
     LEFT JOIN departements d ON d.id = u.departement_id
     WHERE u.id = $1`,
    [id]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Pour le changement de mot de passe : l'empreinte actuelle, pour vérifier l'ancien mot de passe.
async function trouverMotDePasse(id) {
  const resultat = await db.query(
    'SELECT mot_de_passe FROM utilisateurs WHERE id = $1',
    [id]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0].mot_de_passe;
}

async function enregistrerConnexion(id) {
  await db.query(
    'UPDATE utilisateurs SET derniere_connexion = CURRENT_TIMESTAMP WHERE id = $1',
    [id]
  );
}

// Reçoit l'empreinte déjà calculée (bcrypt), jamais le mot de passe en clair.
// Le mot de passe donné par l'admin a été remplacé : la première connexion est terminée.
async function changerMotDePasse(id, nouvelleEmpreinte) {
  await db.query(
    `UPDATE utilisateurs
     SET mot_de_passe = $2, premiere_connexion = FALSE
     WHERE id = $1`,
    [id, nouvelleEmpreinte]
  );
}

module.exports = {
  trouverUtilisateurParEmail,
  trouverUtilisateurParId,
  trouverMotDePasse,
  enregistrerConnexion,
  changerMotDePasse,
};
