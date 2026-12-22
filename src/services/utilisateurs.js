// src/services/utilisateurs.js
// Les requêtes SQL des comptes (gérés par les admins) et la règle « quel admin gère quel compte ».
//
// Portée d'un admin (conception 4.7, décidé le 7 décembre) :
//   admin « ALL »           → tous les comptes
//   admin d'un département  → les étudiants et encadrants de SON département, et tous les maîtres de stage
//                             (ils n'ont pas de département). Il peut CRÉER un admin de son département,
//                             mais pas le gérer ensuite : les admins restent hors de sa portée.
// Un compte hors de la portée est traité comme introuvable (le contrôleur répond 404).

const db = require("../config/db");

// Les colonnes renvoyées pour un compte : l'identité, le département, et les champs des trois profils.
// Les LEFT JOIN laissent à NULL les colonnes des profils que le compte n'a pas.
const COLONNES_COMPTE = `
  u.id, u.nom, u.prenom, u.email, u.telephone, u.role, u.statut,
  u.premiere_connexion, u.derniere_connexion, u.acces_envoyes_le, u.created_at,
  u.departement_id, d.nom AS departement,
  e.code_permanent, e.filiere, e.niveau,
  en.specialite,
  ms.entreprise_id, ent.raison_sociale AS entreprise, ms.fonction`;

const JOINTURES_COMPTE = `
  FROM utilisateurs u
  LEFT JOIN departements d ON d.id = u.departement_id
  LEFT JOIN etudiants e ON e.utilisateur_id = u.id
  LEFT JOIN encadrants en ON en.utilisateur_id = u.id
  LEFT JOIN maitres_stage ms ON ms.utilisateur_id = u.id
  LEFT JOIN entreprises ent ON ent.id = ms.entreprise_id`;

function estAdminGeneral(admin) {
  return admin.departement === "ALL";
}

// ---------- La portée ----------

// L'admin peut-il gérer ce compte ? Un rôle inconnu : non (en cas d'oubli, on refuse plutôt que d'ouvrir).
function peutGererCompte(admin, compte) {
  if (estAdminGeneral(admin)) {
    return true;
  }
  if (compte.role === "maitre_stage") {
    return true;
  }
  if (compte.role === "etudiant" || compte.role === "encadrant") {
    return compte.departement_id === admin.departement_id;
  }
  return false;
}

// Le compte avec son profil, SANS vérifier la portée (ou null).
// Utilisé seul uniquement pour relire un compte qu'on vient de créer.
async function trouverCompteParId(compteId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_COMPTE} ${JOINTURES_COMPTE} WHERE u.id = $1`,
    [compteId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Renvoie le compte s'il est dans la portée de l'admin, sinon null (« n'existe pas » ou « pas le droit »)
async function trouverCompteGerable(admin, compteId) {
  const compte = await trouverCompteParId(compteId);
  if (!compte) {
    return null;
  }
  if (!peutGererCompte(admin, compte)) {
    return null;
  }
  return compte;
}

// ---------- Les listes ----------
// Les filtres sont facultatifs. « $2::text IS NULL OR u.role = $2 » veut dire :
// si on ne donne pas de rôle (null), la condition est vraie pour tous ; sinon, on garde ce rôle.
// La requête reste écrite en entier, sans être fabriquée morceau par morceau.

// Admin « ALL » : tous les comptes
async function listerTousLesComptes(filtres) {
  const resultat = await db.query(
    `SELECT ${COLONNES_COMPTE} ${JOINTURES_COMPTE}
     WHERE ($1::text IS NULL OR u.role = $1)
       AND ($2::text IS NULL OR u.statut = $2)
       AND ($3::text IS NULL OR u.nom ILIKE $3 OR u.prenom ILIKE $3 OR u.email ILIKE $3 OR e.code_permanent ILIKE $3)
     ORDER BY u.nom, u.prenom, u.id
     LIMIT 500`,
    [filtres.role, filtres.statut, filtres.recherche],
  );
  return resultat.rows;
}

// Admin d'un département : ses étudiants et encadrants, et tous les maîtres de stage
async function listerComptesDuDepartement(departementId, filtres) {
  const resultat = await db.query(
    `SELECT ${COLONNES_COMPTE} ${JOINTURES_COMPTE}
     WHERE (u.role = 'maitre_stage'
            OR (u.role IN ('etudiant', 'encadrant') AND u.departement_id = $1))
       AND ($2::text IS NULL OR u.role = $2)
       AND ($3::text IS NULL OR u.statut = $3)
       AND ($4::text IS NULL OR u.nom ILIKE $4 OR u.prenom ILIKE $4 OR u.email ILIKE $4 OR e.code_permanent ILIKE $4)
     ORDER BY u.nom, u.prenom, u.id
     LIMIT 500`,
    [departementId, filtres.role, filtres.statut, filtres.recherche],
  );
  return resultat.rows;
}

// ---------- Une page de comptes (onglet Utilisateurs de l'admin) ----------
// Les mêmes conditions servent à compter et à lire la page : elles sont écrites une fois, en texte fixe
// (même exception que COLONNES_COMPTE : aucune donnée de l'utilisateur n'y est collée, tout passe par $1…$5).
//   $1 : le département de l'admin de département (null pour l'administration générale = tous les comptes) ;
//   $2 : le filtre « Département » de l'administration générale (null = tous ; les maîtres de stage restent) ;
//   $3 rôle, $4 statut, $5 recherche (null = pas de filtre).
const CONDITIONS_PAGE_COMPTES = `
  WHERE ($1::int IS NULL OR u.role = 'maitre_stage'
         OR (u.role IN ('etudiant', 'encadrant') AND u.departement_id = $1))
    AND ($2::int IS NULL OR u.role = 'maitre_stage' OR u.departement_id = $2)
    AND ($3::text IS NULL OR u.role = $3)
    AND ($4::text IS NULL OR u.statut = $4)
    AND ($5::text IS NULL OR u.nom ILIKE $5 OR u.prenom ILIKE $5 OR u.email ILIKE $5 OR e.code_permanent ILIKE $5)`;

// recherche : { portee, departementChoisi, role, statut, recherche }
function parametresPageComptes(recherche) {
  return [
    recherche.portee,
    recherche.departementChoisi,
    recherche.role,
    recherche.statut,
    recherche.recherche,
  ];
}

async function compterComptes(recherche) {
  const resultat = await db.query(
    `SELECT COUNT(*)::int AS total ${JOINTURES_COMPTE} ${CONDITIONS_PAGE_COMPTES}`,
    parametresPageComptes(recherche),
  );
  return resultat.rows[0].total;
}

async function listerPageDeComptes(recherche, nombre, decalage) {
  const resultat = await db.query(
    `SELECT ${COLONNES_COMPTE} ${JOINTURES_COMPTE} ${CONDITIONS_PAGE_COMPTES}
     ORDER BY u.nom, u.prenom, u.id
     LIMIT $6 OFFSET $7`,
    parametresPageComptes(recherche).concat([nombre, decalage]),
  );
  return resultat.rows;
}

// ---------- Petites lectures utilisées par les vérifications ----------

async function trouverDepartement(departementId) {
  const resultat = await db.query(
    "SELECT id, nom FROM departements WHERE id = $1",
    [departementId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

async function trouverEntreprise(entrepriseId) {
  const resultat = await db.query(
    "SELECT id, raison_sociale, statut FROM entreprises WHERE id = $1",
    [entrepriseId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Le compte est-il lié à un stage, quel que soit son rôle dans ce stage ?
async function compteEstLieAUnStage(compteId) {
  const resultat = await db.query(
    `SELECT 1 FROM stages
     WHERE etudiant_id = $1 OR maitre_stage_id = $1 OR encadrant_id = $1
     LIMIT 1`,
    [compteId],
  );
  return resultat.rows.length > 0;
}

// L'étudiant a-t-il un stage en cours de route (déclaré ou en cours) ?
async function etudiantAUnStageActif(etudiantId) {
  const resultat = await db.query(
    `SELECT 1 FROM stages
     WHERE etudiant_id = $1 AND statut IN ('declare', 'en_cours')
     LIMIT 1`,
    [etudiantId],
  );
  return resultat.rows.length > 0;
}

// ---------- Les profils (utilisés dans les transactions) ----------
// « client » est la connexion de la transaction en cours : tout est annulé ensemble en cas d'erreur.

async function insererProfil(client, compteId, role, profil) {
  if (role === "etudiant") {
    await client.query(
      "INSERT INTO etudiants (utilisateur_id, code_permanent, filiere, niveau) VALUES ($1, $2, $3, $4)",
      [compteId, profil.code_permanent, profil.filiere, profil.niveau],
    );
  }
  if (role === "encadrant") {
    await client.query(
      "INSERT INTO encadrants (utilisateur_id, specialite) VALUES ($1, $2)",
      [compteId, profil.specialite],
    );
  }
  if (role === "maitre_stage") {
    await client.query(
      "INSERT INTO maitres_stage (utilisateur_id, entreprise_id, fonction) VALUES ($1, $2, $3)",
      [compteId, profil.entreprise_id, profil.fonction],
    );
  }
  // admin : pas de profil
}

async function modifierProfil(client, compteId, role, profil) {
  if (role === "etudiant") {
    await client.query(
      "UPDATE etudiants SET code_permanent = $2, filiere = $3, niveau = $4 WHERE utilisateur_id = $1",
      [compteId, profil.code_permanent, profil.filiere, profil.niveau],
    );
  }
  if (role === "encadrant") {
    await client.query(
      "UPDATE encadrants SET specialite = $2 WHERE utilisateur_id = $1",
      [compteId, profil.specialite],
    );
  }
  if (role === "maitre_stage") {
    await client.query(
      "UPDATE maitres_stage SET entreprise_id = $2, fonction = $3 WHERE utilisateur_id = $1",
      [compteId, profil.entreprise_id, profil.fonction],
    );
  }
}

// ---------- Les écritures ----------

// Crée le compte et son profil dans une même transaction. Renvoie l'id du compte.
// Une erreur 23505 (email ou code permanent déjà pris) remonte au contrôleur, qui répond 409.
async function creerCompte(
  identite,
  role,
  departementId,
  profil,
  empreinteMotDePasse,
) {
  const client = await db.getTransactionClient();
  try {
    await client.query("BEGIN");
    const resultat = await client.query(
      `INSERT INTO utilisateurs (nom, prenom, email, telephone, mot_de_passe, role, departement_id, premiere_connexion)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
       RETURNING id`,
      [
        identite.nom,
        identite.prenom,
        identite.email,
        identite.telephone,
        empreinteMotDePasse,
        role,
        departementId,
      ],
    );
    const compteId = resultat.rows[0].id;
    await insererProfil(client, compteId, role, profil);
    await client.query("COMMIT");
    return compteId;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Modifie l'identité, le département et le profil (le rôle ne change pas ici)
async function modifierCompte(compteId, role, identite, departementId, profil) {
  const client = await db.getTransactionClient();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE utilisateurs SET nom = $2, prenom = $3, email = $4, telephone = $5, departement_id = $6
       WHERE id = $1`,
      [
        compteId,
        identite.nom,
        identite.prenom,
        identite.email,
        identite.telephone,
        departementId,
      ],
    );
    await modifierProfil(client, compteId, role, profil);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Change le rôle : on retire l'ancien profil, on change le rôle et le département, on crée le nouveau profil.
// Tout dans une transaction : un compte ne reste jamais sans profil ou avec deux profils.
// On revérifie « aucun stage » DANS la transaction, au cas où un stage serait déclaré entre-temps.
// Renvoie false si le compte est maintenant lié à un stage.
async function changerRoleCompte(compteId, nouveauRole, departementId, profil) {
  const client = await db.getTransactionClient();
  try {
    await client.query("BEGIN");
    const lie = await client.query(
      `SELECT 1 FROM stages
       WHERE etudiant_id = $1 OR maitre_stage_id = $1 OR encadrant_id = $1
       LIMIT 1`,
      [compteId],
    );
    if (lie.rows.length > 0) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query("DELETE FROM etudiants WHERE utilisateur_id = $1", [
      compteId,
    ]);
    await client.query("DELETE FROM encadrants WHERE utilisateur_id = $1", [
      compteId,
    ]);
    await client.query("DELETE FROM maitres_stage WHERE utilisateur_id = $1", [
      compteId,
    ]);
    await client.query(
      "UPDATE utilisateurs SET role = $2, departement_id = $3 WHERE id = $1",
      [compteId, nouveauRole, departementId],
    );
    await insererProfil(client, compteId, nouveauRole, profil);
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Change le statut seulement s'il est bien l'ancien statut attendu (double clic : le second ne fait rien).
// Renvoie true si le statut a changé.
async function changerStatut(compteId, ancienStatut, nouveauStatut) {
  const resultat = await db.query(
    "UPDATE utilisateurs SET statut = $3 WHERE id = $1 AND statut = $2",
    [compteId, ancienStatut, nouveauStatut],
  );
  return resultat.rowCount === 1;
}

// Nouveau mot de passe provisoire : la personne devra le changer à sa prochaine connexion
async function reinitialiserMotDePasse(compteId, empreinteMotDePasse) {
  await db.query(
    "UPDATE utilisateurs SET mot_de_passe = $2, premiere_connexion = TRUE WHERE id = $1",
    [compteId, empreinteMotDePasse],
  );
}
// ---------- Les comptes qui n'ont jamais reçu leurs accès (comptes importés) ----------
// Même portée que les listes de comptes : $1 = le département de l'admin de département
// (null pour l'administration générale = tous les comptes). Seuls les comptes actifs, jamais connectés,
// qui n'ont jamais reçu d'e-mail d'accès. $2 : l'admin lui-même, jamais concerné.
const CONDITIONS_COMPTES_SANS_ACCES = `
  FROM utilisateurs u
  WHERE u.statut = 'actif'
    AND u.acces_envoyes_le IS NULL
    AND u.derniere_connexion IS NULL
    AND u.id <> $2
    AND ($1::int IS NULL OR u.role = 'maitre_stage'
         OR (u.role IN ('etudiant', 'encadrant') AND u.departement_id = $1))`;

// Les premiers comptes (par ordre d'id), au plus « limite »
async function listerComptesSansAcces(portee, adminId, limite) {
  const resultat = await db.query(
    `SELECT u.id, u.nom, u.prenom, u.email ${CONDITIONS_COMPTES_SANS_ACCES}
     ORDER BY u.id
     LIMIT $3`,
    [portee, adminId, limite],
  );
  return resultat.rows;
}

async function compterComptesSansAcces(portee, adminId) {
  const resultat = await db.query(
    `SELECT COUNT(*)::int AS total ${CONDITIONS_COMPTES_SANS_ACCES}`,
    [portee, adminId],
  );
  return resultat.rows[0].total;
}
module.exports = {
  compterComptes,
  listerPageDeComptes,
  estAdminGeneral,
  trouverCompteParId,
  trouverCompteGerable,
  listerTousLesComptes,
  listerComptesDuDepartement,
  trouverDepartement,
  trouverEntreprise,
  compteEstLieAUnStage,
  etudiantAUnStageActif,
  creerCompte,
  modifierCompte,
  changerRoleCompte,
  changerStatut,
  reinitialiserMotDePasse,
  listerComptesSansAcces,
  compterComptesSansAcces,
};
