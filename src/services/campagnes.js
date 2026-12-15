// Requêtes SQL des campagnes (offres d'entreprise et envois de CV) : lecture, création, modification,
// fermeture, annulation, et la liste des étudiants visés (utilisée par C pour l'annonce).
// Ce fichier ne vérifie aucune règle d'accès et ne touche jamais à « res » :
// les vérifications sont dans controllers/campagnes.js.
// Les fonctions qui écrivent plusieurs tables (créer, modifier, annuler) font TOUT dans une transaction.

const db = require("../config/db");

// Les colonnes communes aux listes et au détail. « ouverte_aux_candidatures » (décidé le 13 décembre) :
// la campagne est ouverte ET sa date limite n'est pas passée. C'est un calcul sur la date : aucune tâche
// automatique ne change le statut quand la date limite passe.
// ARRAY(...) : la liste des filières visées, vide = toutes les filières du département.
// COLONNES_CAMPAGNE_ETUDIANT : ce que voit un étudiant. COLONNES_CAMPAGNE : celles de l'admin, avec « creee_par ».
const COLONNES_CAMPAGNE_ETUDIANT = `
  c.id, c.type, c.departement_id, c.entreprise_id, en.raison_sociale AS entreprise,
  c.titre, c.description, c.niveau, c.places, c.date_limite, c.annee_universitaire,
  c.statut, c.motif_annulation, c.created_at,
  (c.statut = 'ouverte' AND c.date_limite >= CURRENT_DATE) AS ouverte_aux_candidatures,
  ARRAY(SELECT cf.filiere FROM campagne_filieres cf WHERE cf.campagne_id = c.id ORDER BY cf.filiere) AS filieres`;

const COLONNES_CAMPAGNE =
  COLONNES_CAMPAGNE_ETUDIANT +
  `,
  c.creee_par`;

const JOINTURES_CAMPAGNE = `
  FROM campagnes c
  JOIN entreprises en ON en.id = c.entreprise_id`;

// ===================== LECTURE =====================

// La date du jour VUE PAR LA BASE ('AAAA-MM-JJ') : la même que CURRENT_DATE dans les requêtes ci-dessus,
// pour ne pas dépendre du fuseau horaire du serveur Node.
async function lireDateDuJour() {
  const resultat = await db.query(
    `SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS date_du_jour`,
  );
  return resultat.rows[0].date_du_jour;
}

// Les campagnes d'un département (departementId = null : toute l'école, pour l'administration générale),
// les plus récentes d'abord, avec le nombre de candidatures reçues (les retirées ne comptent pas)
// et le nombre de retenus.
async function listerCampagnes(departementId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_CAMPAGNE},
            (SELECT COUNT(*)::int FROM candidatures ca
              WHERE ca.campagne_id = c.id AND ca.statut <> 'retiree') AS nombre_candidatures,
            (SELECT COUNT(*)::int FROM candidatures ca
              WHERE ca.campagne_id = c.id AND ca.statut = 'retenue') AS nombre_retenues
     ${JOINTURES_CAMPAGNE}
     WHERE ($1::int IS NULL OR c.departement_id = $1)
     ORDER BY c.created_at DESC, c.id DESC`,
    [departementId],
  );
  return resultat.rows;
}

// Une campagne avec ses filières et son entreprise (nom, ville, pays, e-mail), ou null
async function trouverCampagne(campagneId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_CAMPAGNE},
            en.ville AS entreprise_ville, en.pays AS entreprise_pays, en.email AS entreprise_email
     ${JOINTURES_CAMPAGNE}
     WHERE c.id = $1`,
    [campagneId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Les candidatures d'une campagne avec l'étudiant (pour la fenêtre de détail de l'admin).
// Les retirées restent dans la liste : l'admin voit tout l'historique, la page les range en bas.
async function listerCandidaturesDeLaCampagne(campagneId) {
  const resultat = await db.query(
    `SELECT ca.id, ca.etudiant_id, u.prenom AS etudiant_prenom, u.nom AS etudiant_nom,
            et.matricule, et.filiere, et.niveau,
            ca.statut, ca.message, ca.cv_nom_original, ca.stage_id,
            ca.created_at, ca.transmise_le, ca.decidee_le
     FROM candidatures ca
     JOIN utilisateurs u ON u.id = ca.etudiant_id
     JOIN etudiants et ON et.utilisateur_id = ca.etudiant_id
     WHERE ca.campagne_id = $1
     ORDER BY ca.created_at, ca.id`,
    [campagneId],
  );
  return resultat.rows;
}

// Les filières et les niveaux qui EXISTENT chez les étudiants actifs d'un département (null : toute l'école).
// L'admin les coche au lieu de les taper : pas de faute de frappe (décidé le 13 décembre).
async function listerFilieresEtNiveaux(departementId) {
  const filieres = await db.query(
    `SELECT DISTINCT et.filiere
     FROM etudiants et
     JOIN utilisateurs u ON u.id = et.utilisateur_id
     WHERE u.statut = 'actif' AND et.filiere IS NOT NULL AND et.filiere <> ''
       AND ($1::int IS NULL OR u.departement_id = $1)
     ORDER BY et.filiere`,
    [departementId],
  );
  const niveaux = await db.query(
    `SELECT DISTINCT et.niveau
     FROM etudiants et
     JOIN utilisateurs u ON u.id = et.utilisateur_id
     WHERE u.statut = 'actif' AND et.niveau IS NOT NULL AND et.niveau <> ''
       AND ($1::int IS NULL OR u.departement_id = $1)
     ORDER BY et.niveau`,
    [departementId],
  );
  return {
    filieres: filieres.rows.map((ligne) => ligne.filiere),
    niveaux: niveaux.rows.map((ligne) => ligne.niveau),
  };
}

// Les étudiants VISÉS par une campagne : actifs, du département de la campagne, de l'une des filières visées
// (aucune filière = toutes) et du bon niveau (aucun niveau = tous). Même règle que « qui voit une campagne »
// (campagnes-et-emails.md §4.2), sans la date limite. Écrite par B pour C (annonce de la campagne).
// Renvoie [{ id, nom, prenom, email }].
async function listerEtudiantsVises(campagneId) {
  const resultat = await db.query(
    `SELECT u.id, u.nom, u.prenom, u.email
     FROM campagnes c
     JOIN utilisateurs u ON u.departement_id = c.departement_id AND u.role = 'etudiant' AND u.statut = 'actif'
     JOIN etudiants et ON et.utilisateur_id = u.id
     WHERE c.id = $1
       AND (c.niveau IS NULL OR et.niveau = c.niveau)
       AND (NOT EXISTS (SELECT 1 FROM campagne_filieres cf WHERE cf.campagne_id = c.id)
            OR EXISTS (SELECT 1 FROM campagne_filieres cf WHERE cf.campagne_id = c.id AND cf.filiere = et.filiere))
     ORDER BY u.nom, u.prenom, u.id`,
    [campagneId],
  );
  return resultat.rows;
}

// ===================== LECTURE PAR UN ÉTUDIANT (campagnes-et-emails.md §4.2) =====================

// Le profil dont dépend ce qu'un étudiant voit : son département, sa filière, son niveau. null si ce n'est pas
// un étudiant actif.
async function trouverProfilEtudiant(etudiantId) {
  const resultat = await db.query(
    `SELECT u.id, u.departement_id, et.filiere, et.niveau
     FROM utilisateurs u
     JOIN etudiants et ON et.utilisateur_id = u.id
     WHERE u.id = $1 AND u.role = 'etudiant' AND u.statut = 'actif'`,
    [etudiantId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Les campagnes qu'un étudiant voit : celles où il a déjà une candidature (même fermées ou annulées,
// pour suivre ses candidatures), et celles de son département qui sont ouvertes aux candidatures et visent
// sa filière (ou aucune) et son niveau (ou aucun).
// ma_candidature : { id, statut } de sa candidature vivante, sinon de la plus récente (par exemple « retiree »),
// sinon null. La ville et le pays de l'entreprise y sont, jamais son e-mail (les CV passent par l'école).
// campagneId : une seule campagne (null = toutes). Les plus récentes d'abord.
async function listerCampagnesPourEtudiant(profil, campagneId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_CAMPAGNE_ETUDIANT},
            en.ville AS entreprise_ville, en.pays AS entreprise_pays,
            (SELECT json_build_object('id', ca.id, 'statut', ca.statut)
             FROM candidatures ca
             WHERE ca.campagne_id = c.id AND ca.etudiant_id = $1
             ORDER BY (ca.statut IN ('retiree', 'annulee')), ca.id DESC
             LIMIT 1) AS ma_candidature
     ${JOINTURES_CAMPAGNE}
     WHERE ($5::int IS NULL OR c.id = $5)
       AND (EXISTS (SELECT 1 FROM candidatures ca WHERE ca.campagne_id = c.id AND ca.etudiant_id = $1)
            OR (c.departement_id = $2
                AND c.statut = 'ouverte' AND c.date_limite >= CURRENT_DATE
                AND (c.niveau IS NULL OR c.niveau = $4)
                AND (NOT EXISTS (SELECT 1 FROM campagne_filieres cf WHERE cf.campagne_id = c.id)
                     OR EXISTS (SELECT 1 FROM campagne_filieres cf WHERE cf.campagne_id = c.id AND cf.filiere = $3))))
     ORDER BY c.created_at DESC, c.id DESC`,
    [
      profil.id,
      profil.departement_id,
      profil.filiere,
      profil.niveau,
      campagneId,
    ],
  );
  return resultat.rows;
}

// Une campagne, si cet étudiant a le droit de la voir (mêmes règles), sinon null
async function trouverCampagnePourEtudiant(profil, campagneId) {
  const campagnes = await listerCampagnesPourEtudiant(profil, campagneId);
  if (campagnes.length === 0) {
    return null;
  }
  return campagnes[0];
}

// ===================== ÉCRITURE =====================

// Remplace les filières visées par la liste donnée (dans la transaction de l'appelant)
async function enregistrerFilieres(client, campagneId, filieres) {
  await client.query("DELETE FROM campagne_filieres WHERE campagne_id = $1", [
    campagneId,
  ]);
  for (const filiere of filieres) {
    await client.query(
      "INSERT INTO campagne_filieres (campagne_id, filiere) VALUES ($1, $2)",
      [campagneId, filiere],
    );
  }
}

// Crée la campagne et ses filières, en une transaction. Renvoie l'id de la campagne.
// donnees : { type, departementId, entrepriseId, titre, description, niveau, places, dateLimite,
//             anneeUniversitaire, filieres }
async function creerCampagne(donnees, adminId) {
  const client = await db.getTransactionClient();
  try {
    await client.query("BEGIN");
    const resultat = await client.query(
      `INSERT INTO campagnes (type, departement_id, entreprise_id, titre, description, niveau, places,
                              date_limite, annee_universitaire, creee_par)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        donnees.type,
        donnees.departementId,
        donnees.entrepriseId,
        donnees.titre,
        donnees.description,
        donnees.niveau,
        donnees.places,
        donnees.dateLimite,
        donnees.anneeUniversitaire,
        adminId,
      ],
    );
    const campagneId = resultat.rows[0].id;
    await enregistrerFilieres(client, campagneId, donnees.filieres);
    await client.query("COMMIT");
    return campagneId;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Modifie les champs modifiables et les filières, en une transaction. Le type et l'entreprise ne changent jamais.
// « statut <> 'annulee' » dans l'UPDATE : si la campagne vient d'être annulée par quelqu'un d'autre, rien ne change.
// Renvoie true si la campagne a été modifiée, false si elle est annulée.
async function modifierCampagne(campagneId, donnees) {
  const client = await db.getTransactionClient();
  try {
    await client.query("BEGIN");
    const resultat = await client.query(
      `UPDATE campagnes
       SET titre = $2, description = $3, niveau = $4, places = $5, date_limite = $6
       WHERE id = $1 AND statut <> 'annulee'`,
      [
        campagneId,
        donnees.titre,
        donnees.description,
        donnees.niveau,
        donnees.places,
        donnees.dateLimite,
      ],
    );
    if (resultat.rowCount === 0) {
      await client.query("ROLLBACK");
      return false;
    }
    await enregistrerFilieres(client, campagneId, donnees.filieres);
    await client.query("COMMIT");
    return true;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// ouverte → fermee. Renvoie true si elle était ouverte, false sinon.
async function fermerCampagne(campagneId) {
  const resultat = await db.query(
    `UPDATE campagnes SET statut = 'fermee' WHERE id = $1 AND statut = 'ouverte'`,
    [campagneId],
  );
  return resultat.rowCount === 1;
}

// ouverte ou fermee → annulee, et les candidatures « envoyee » ou « transmise » passent « annulee »,
// dans la MÊME transaction. Les candidatures déjà retenues ne bougent pas (leur stage existe).
// Renvoie { annulee: false } si la campagne n'était ni ouverte ni fermée,
// sinon { annulee: true, etudiantIds } : les étudiants dont la candidature vient d'être annulée (à prévenir).
async function annulerCampagne(campagneId, motif) {
  const client = await db.getTransactionClient();
  try {
    await client.query("BEGIN");
    const campagne = await client.query(
      `UPDATE campagnes SET statut = 'annulee', motif_annulation = $2
       WHERE id = $1 AND statut IN ('ouverte', 'fermee')`,
      [campagneId, motif],
    );
    if (campagne.rowCount === 0) {
      await client.query("ROLLBACK");
      return { annulee: false, etudiantIds: [] };
    }
    const candidatures = await client.query(
      `UPDATE candidatures SET statut = 'annulee'
       WHERE campagne_id = $1 AND statut IN ('envoyee', 'transmise')
       RETURNING etudiant_id`,
      [campagneId],
    );
    await client.query("COMMIT");
    return {
      annulee: true,
      etudiantIds: candidatures.rows.map((ligne) => ligne.etudiant_id),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  lireDateDuJour,
  listerCampagnes,
  trouverCampagne,
  listerCandidaturesDeLaCampagne,
  listerFilieresEtNiveaux,
  listerEtudiantsVises,
  trouverProfilEtudiant,
  listerCampagnesPourEtudiant,
  trouverCampagnePourEtudiant,
  creerCampagne,
  modifierCampagne,
  fermerCampagne,
  annulerCampagne,
};
