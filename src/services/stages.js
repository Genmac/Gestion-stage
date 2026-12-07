// Requêtes SQL des stages : les listes (une requête écrite en entier par rôle),
// le détail d'un dossier, son historique, et les écritures (affecter l'encadrant,
// rattacher le maître de stage, annuler), chacune dans une transaction.
// Le service ne vérifie aucun droit : le contrôleur l'a déjà fait (voir services/acces.js).

const db = require('../config/db');

// ---------- Les listes de stages ----------
// Les cinq requêtes ont les mêmes colonnes ; seule la ligne WHERE change.
// On les répète volontairement plutôt que de fabriquer la requête morceau par morceau :
// chacune se lit seule, du début à la fin.
// LEFT JOIN : un stage peut n'avoir ni encadrant, ni convention (la ligne doit sortir quand même).
// Tri : les plus récents d'abord (l'id départage les stages créés à la même seconde).

async function listerStagesEtudiant(etudiantId) {
  const resultat = await db.query(
    `SELECT s.id, s.statut, s.annee_universitaire, s.poste,
            s.etudiant_id, u.nom AS etudiant_nom, u.prenom AS etudiant_prenom,
            s.entreprise_id, e.raison_sociale AS entreprise_raison_sociale,
            s.encadrant_id, enc.nom AS encadrant_nom, enc.prenom AS encadrant_prenom,
            c.statut AS convention_statut
     FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     JOIN entreprises e ON e.id = s.entreprise_id
     LEFT JOIN utilisateurs enc ON enc.id = s.encadrant_id
     LEFT JOIN conventions c ON c.stage_id = s.id
     WHERE s.etudiant_id = $1
     ORDER BY s.created_at DESC, s.id DESC`,
    [etudiantId],
  );
  return resultat.rows;
}

async function listerStagesMaitreStage(maitreStageId) {
  const resultat = await db.query(
    `SELECT s.id, s.statut, s.annee_universitaire, s.poste,
            s.etudiant_id, u.nom AS etudiant_nom, u.prenom AS etudiant_prenom,
            s.entreprise_id, e.raison_sociale AS entreprise_raison_sociale,
            s.encadrant_id, enc.nom AS encadrant_nom, enc.prenom AS encadrant_prenom,
            c.statut AS convention_statut
     FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     JOIN entreprises e ON e.id = s.entreprise_id
     LEFT JOIN utilisateurs enc ON enc.id = s.encadrant_id
     LEFT JOIN conventions c ON c.stage_id = s.id
     WHERE s.maitre_stage_id = $1
     ORDER BY s.created_at DESC, s.id DESC`,
    [maitreStageId],
  );
  return resultat.rows;
}

async function listerStagesEncadrant(encadrantId) {
  const resultat = await db.query(
    `SELECT s.id, s.statut, s.annee_universitaire, s.poste,
            s.etudiant_id, u.nom AS etudiant_nom, u.prenom AS etudiant_prenom,
            s.entreprise_id, e.raison_sociale AS entreprise_raison_sociale,
            s.encadrant_id, enc.nom AS encadrant_nom, enc.prenom AS encadrant_prenom,
            c.statut AS convention_statut
     FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     JOIN entreprises e ON e.id = s.entreprise_id
     LEFT JOIN utilisateurs enc ON enc.id = s.encadrant_id
     LEFT JOIN conventions c ON c.stage_id = s.id
     WHERE s.encadrant_id = $1
     ORDER BY s.created_at DESC, s.id DESC`,
    [encadrantId],
  );
  return resultat.rows;
}

// Admin d'un département : c'est le département du STAGE qui décide (figé à la déclaration),
// pas celui de l'étudiant aujourd'hui (« u » sert seulement à afficher son nom)
async function listerStagesDepartement(departementId) {
  const resultat = await db.query(
    `SELECT s.id, s.statut, s.annee_universitaire, s.poste,
            s.etudiant_id, u.nom AS etudiant_nom, u.prenom AS etudiant_prenom,
            s.entreprise_id, e.raison_sociale AS entreprise_raison_sociale,
            s.encadrant_id, enc.nom AS encadrant_nom, enc.prenom AS encadrant_prenom,
            c.statut AS convention_statut
     FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     JOIN entreprises e ON e.id = s.entreprise_id
     LEFT JOIN utilisateurs enc ON enc.id = s.encadrant_id
     LEFT JOIN conventions c ON c.stage_id = s.id
     WHERE s.departement_id = $1
     ORDER BY s.created_at DESC, s.id DESC`,
    [departementId],
  );
  return resultat.rows;
}

// Admin « ALL » : aucun filtre
async function listerTousLesStages() {
  const resultat = await db.query(
    `SELECT s.id, s.statut, s.annee_universitaire, s.poste,
            s.etudiant_id, u.nom AS etudiant_nom, u.prenom AS etudiant_prenom,
            s.entreprise_id, e.raison_sociale AS entreprise_raison_sociale,
            s.encadrant_id, enc.nom AS encadrant_nom, enc.prenom AS encadrant_prenom,
            c.statut AS convention_statut
     FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     JOIN entreprises e ON e.id = s.entreprise_id
     LEFT JOIN utilisateurs enc ON enc.id = s.encadrant_id
     LEFT JOIN conventions c ON c.stage_id = s.id
     ORDER BY s.created_at DESC, s.id DESC`,
  );
  return resultat.rows;
}

// Choisit la bonne requête selon l'utilisateur.
// Même règle que services/acces.js. Un rôle inconnu ne voit rien : en cas d'oubli, on refuse plutôt que d'ouvrir.
async function listerStages(utilisateur) {
  if (utilisateur.role === 'etudiant') {
    return listerStagesEtudiant(utilisateur.id);
  }
  if (utilisateur.role === 'maitre_stage') {
    return listerStagesMaitreStage(utilisateur.id);
  }
  if (utilisateur.role === 'encadrant') {
    return listerStagesEncadrant(utilisateur.id);
  }
  if (utilisateur.role === 'admin' && utilisateur.departement === 'ALL') {
    return listerTousLesStages();
  }
  if (utilisateur.role === 'admin') {
    return listerStagesDepartement(utilisateur.departement_id);
  }
  return [];
}

// ---------- Le détail d'un dossier ----------

// Le stage avec tout ce qui s'y rattache, en une seule requête.
// Tout est en LEFT JOIN sauf l'étudiant et l'entreprise (obligatoires) : le maître de stage
// peut n'avoir pas de compte, l'encadrant peut ne pas être affecté, la convention peut ne pas exister.
// On ne lit JAMAIS conventions.chemin_pdf ni documents.chemin : on ne montre pas où sont rangés les fichiers.
async function lireDossierStage(stageId) {
  const resultat = await db.query(
    `SELECT s.id, s.statut, s.annee_universitaire, s.poste, s.date_acceptation,
            s.motif_annulation, s.created_at,
            s.ms_nom, s.ms_email, s.ms_telephone,
            etu.id AS etudiant_id, etu.nom AS etudiant_nom, etu.prenom AS etudiant_prenom,
            etu.email AS etudiant_email, etu.telephone AS etudiant_telephone,
            profil.matricule AS etudiant_matricule, profil.filiere AS etudiant_filiere,
            profil.niveau AS etudiant_niveau, dep.nom AS etudiant_departement,
            e.id AS entreprise_id, e.raison_sociale AS entreprise_raison_sociale,
            e.secteur_activite AS entreprise_secteur_activite, e.adresse AS entreprise_adresse,
            e.ville AS entreprise_ville, e.email AS entreprise_email,
            e.telephone AS entreprise_telephone, e.statut AS entreprise_statut,
            ms.id AS maitre_stage_id, ms.nom AS maitre_stage_nom, ms.prenom AS maitre_stage_prenom,
            ms.email AS maitre_stage_email, ms.telephone AS maitre_stage_telephone,
            profil_ms.fonction AS maitre_stage_fonction,
            enc.id AS encadrant_id, enc.nom AS encadrant_nom, enc.prenom AS encadrant_prenom,
            enc.email AS encadrant_email, enc.telephone AS encadrant_telephone,
            profil_enc.specialite AS encadrant_specialite,
            c.id AS convention_id, c.statut AS convention_statut
     FROM stages s
     JOIN utilisateurs etu ON etu.id = s.etudiant_id
     JOIN etudiants profil ON profil.utilisateur_id = etu.id
     JOIN departements dep ON dep.id = etu.departement_id
     JOIN entreprises e ON e.id = s.entreprise_id
     LEFT JOIN utilisateurs ms ON ms.id = s.maitre_stage_id
     LEFT JOIN maitres_stage profil_ms ON profil_ms.utilisateur_id = ms.id
     LEFT JOIN utilisateurs enc ON enc.id = s.encadrant_id
     LEFT JOIN encadrants profil_enc ON profil_enc.utilisateur_id = enc.id
     LEFT JOIN conventions c ON c.stage_id = s.id
     WHERE s.id = $1`,
    [stageId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Les documents du dossier, SANS la colonne chemin
async function listerDocumentsStage(stageId) {
  const resultat = await db.query(
    `SELECT id, type, nom_original, mime_type, taille, jalon_id, depose_par, created_at
     FROM documents
     WHERE stage_id = $1
     ORDER BY created_at, id`,
    [stageId],
  );
  return resultat.rows;
}

// Range les colonnes à plat de la requête en un dossier bien organisé (étudiant, entreprise, etc.)
function construireDossier(ligne, documents) {
  let maitreStage;
  if (ligne.maitre_stage_id) {
    // Le maître de stage a un compte : on montre les informations du compte
    maitreStage = {
      a_un_compte: true,
      utilisateur_id: ligne.maitre_stage_id,
      nom: ligne.maitre_stage_nom,
      prenom: ligne.maitre_stage_prenom,
      email: ligne.maitre_stage_email,
      telephone: ligne.maitre_stage_telephone,
      fonction: ligne.maitre_stage_fonction,
    };
  } else {
    // Pas de compte : on montre les coordonnées que l'étudiant a saisies (ms_nom, ms_email, ms_telephone)
    maitreStage = {
      a_un_compte: false,
      utilisateur_id: null,
      nom: ligne.ms_nom,
      prenom: null,
      email: ligne.ms_email,
      telephone: ligne.ms_telephone,
      fonction: null,
    };
  }

  let encadrant = null;
  if (ligne.encadrant_id) {
    encadrant = {
      utilisateur_id: ligne.encadrant_id,
      nom: ligne.encadrant_nom,
      prenom: ligne.encadrant_prenom,
      email: ligne.encadrant_email,
      telephone: ligne.encadrant_telephone,
      specialite: ligne.encadrant_specialite,
    };
  }

  let convention = null;
  if (ligne.convention_id) {
    convention = { id: ligne.convention_id, statut: ligne.convention_statut };
  }

  return {
    id: ligne.id,
    statut: ligne.statut,
    annee_universitaire: ligne.annee_universitaire,
    poste: ligne.poste,
    date_acceptation: ligne.date_acceptation,
    motif_annulation: ligne.motif_annulation,
    created_at: ligne.created_at,
    etudiant: {
      id: ligne.etudiant_id,
      nom: ligne.etudiant_nom,
      prenom: ligne.etudiant_prenom,
      email: ligne.etudiant_email,
      telephone: ligne.etudiant_telephone,
      matricule: ligne.etudiant_matricule,
      filiere: ligne.etudiant_filiere,
      niveau: ligne.etudiant_niveau,
      departement: ligne.etudiant_departement,
    },
    entreprise: {
      id: ligne.entreprise_id,
      raison_sociale: ligne.entreprise_raison_sociale,
      secteur_activite: ligne.entreprise_secteur_activite,
      adresse: ligne.entreprise_adresse,
      ville: ligne.entreprise_ville,
      email: ligne.entreprise_email,
      telephone: ligne.entreprise_telephone,
      statut: ligne.entreprise_statut,
    },
    maitre_stage: maitreStage,
    encadrant: encadrant,
    convention: convention,
    documents: documents,
  };
}

// Le dossier complet d'un stage, ou null s'il n'existe pas
async function lireDetailStage(stageId) {
  const ligne = await lireDossierStage(stageId);
  if (!ligne) {
    return null;
  }
  const documents = await listerDocumentsStage(stageId);
  return construireDossier(ligne, documents);
}

// ---------- L'historique ----------

// Toutes les lignes du dossier, quel que soit l'objet (stage, convention, visite…) :
// l'historique est la mémoire de TOUT le dossier, pas seulement du stage.
// LEFT JOIN : la personne qui a agi a pu être supprimée depuis (fait_par vaut alors NULL).
async function listerHistoriqueStage(stageId) {
  const resultat = await db.query(
    `SELECT h.id, h.objet, h.objet_id, h.ancien_statut, h.nouveau_statut, h.commentaire,
            h.fait_par, u.prenom AS fait_par_prenom, u.nom AS fait_par_nom, h.fait_le
     FROM historique h
     LEFT JOIN utilisateurs u ON u.id = h.fait_par
     WHERE h.stage_id = $1
     ORDER BY h.fait_le, h.id`,
    [stageId],
  );
  return resultat.rows;
}

// ---------- Les personnes à vérifier avant une écriture ----------

// Nom et département d'une personne (pour écrire les notifications)
async function trouverIdentiteUtilisateur(utilisateurId) {
  const resultat = await db.query(
    `SELECT id, nom, prenom, departement_id
     FROM utilisateurs
     WHERE id = $1`,
    [utilisateurId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Un encadrant dont le compte est actif. Renvoie null si l'identifiant n'est pas celui d'un encadrant,
// ou si le compte est désactivé : dans les deux cas, on ne peut pas l'affecter.
async function trouverEncadrantActif(encadrantId) {
  const resultat = await db.query(
    `SELECT id, nom, prenom, departement_id
     FROM utilisateurs
     WHERE id = $1 AND role = 'encadrant' AND statut = 'actif'`,
    [encadrantId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Un maître de stage dont le compte est actif, avec l'entreprise où il travaille
async function trouverMaitreStageActif(maitreStageId) {
  const resultat = await db.query(
    `SELECT u.id, u.nom, u.prenom, m.entreprise_id
     FROM utilisateurs u
     JOIN maitres_stage m ON m.utilisateur_id = u.id
     WHERE u.id = $1 AND u.role = 'maitre_stage' AND u.statut = 'actif'`,
    [maitreStageId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// ---------- Les écritures : chacune = une transaction (mise à jour + ligne d'historique) ----------
// Les trois fonctions suivantes se ressemblent volontairement : chacune se lit seule, du début à la fin.
// « AND statut = $3 » : $3 est le statut que le contrôleur a lu juste avant. Si quelqu'un a changé le stage
// entre-temps (double clic, deux admins en même temps), rien n'est modifié, rowCount vaut 0,
// et on renvoie false : le contrôleur répondra 409.
// L'ancien statut écrit dans l'historique est ce vrai statut d'avant, jamais une valeur écrite en dur.

// Affecte (ou change) l'encadrant. Le statut du stage ne change pas : ancien et nouveau statut sont identiques.
async function affecterEncadrantAuStage(
  stageId,
  statutActuel,
  encadrant,
  auteurId,
) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE stages SET encadrant_id = $2
       WHERE id = $1 AND statut = $3`,
      [stageId, encadrant.id, statutActuel],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'stage', $1, $2, $2, $3, $4)`,
      [
        stageId,
        statutActuel,
        `Encadrant affecté : ${encadrant.prenom} ${encadrant.nom}`,
        auteurId,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release(); // rend la connexion ; sans ça, le serveur finit par se bloquer
  }
}

// Rattache le compte du maître de stage. On GARDE ms_nom, ms_email, ms_telephone :
// c'est la trace de ce que l'étudiant avait saisi à la déclaration.
async function rattacherMaitreStageAuStage(
  stageId,
  statutActuel,
  maitreStage,
  auteurId,
) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE stages SET maitre_stage_id = $2
       WHERE id = $1 AND statut = $3`,
      [stageId, maitreStage.id, statutActuel],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'stage', $1, $2, $2, $3, $4)`,
      [
        stageId,
        statutActuel,
        `Maître de stage rattaché : ${maitreStage.prenom} ${maitreStage.nom}`,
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

// Annule le stage. Ici le statut CHANGE : ancien_statut vaut 'declare' ou 'en_cours' selon le cas.
// On ne touche pas à la convention : un stage annulé suffit à tout bloquer.
async function annulerStage(stageId, statutActuel, motif, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE stages SET statut = 'annule', motif_annulation = $2
       WHERE id = $1 AND statut = $3`,
      [stageId, motif, statutActuel],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'stage', $1, $2, 'annule', $3, $4)`,
      [stageId, statutActuel, motif, auteurId],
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

// ---------- La déclaration ----------

// Le stage non annulé de cet étudiant pour cette année, ou null s'il n'en a pas.
// « Non annulé » : un étudiant dont le stage a été annulé peut en déclarer un autre (comme l'index uq_stage_par_annee).
async function trouverStageNonAnnule(etudiantId, anneeUniversitaire) {
  const resultat = await db.query(
    `SELECT id, statut
     FROM stages
     WHERE etudiant_id = $1 AND annee_universitaire = $2 AND statut <> 'annule'`,
    [etudiantId, anneeUniversitaire]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Crée le dossier : le stage, la preuve d'acceptation (table documents) et la première ligne d'historique.
// Les trois ensemble, ou rien : un stage sans sa preuve ne doit jamais exister.
// departementId : celui de l'étudiant aujourd'hui. Il est recopié dans le stage, puis ne change plus.
// donnees : { entrepriseId, poste, dateAcceptation, maitreStageId, msNom, msEmail, msTelephone, anneeUniversitaire }
// fichier : req.file (rempli par multer). Renvoie l'id du stage créé.
async function declarerStage(etudiantId, departementId, donnees, fichier) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `INSERT INTO stages (etudiant_id, departement_id, annee_universitaire, entreprise_id, poste, date_acceptation,
                           maitre_stage_id, ms_nom, ms_email, ms_telephone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [etudiantId, departementId, donnees.anneeUniversitaire, donnees.entrepriseId, donnees.poste, donnees.dateAcceptation,
        donnees.maitreStageId, donnees.msNom, donnees.msEmail, donnees.msTelephone]
    );
    const stageId = resultat.rows[0].id;

    // slice : le nom choisi par l'utilisateur peut dépasser la taille des colonnes (VARCHAR(255) et (100))
    await client.query(
      `INSERT INTO documents (stage_id, type, nom_original, chemin, mime_type, taille, depose_par)
       VALUES ($1, 'preuve_acceptation', $2, $3, $4, $5, $6)`,
      [stageId, fichier.originalname.slice(0, 255), fichier.path, fichier.mimetype.slice(0, 100), fichier.size, etudiantId]
    );
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'stage', $1, NULL, 'declare', 'Stage déclaré', $2)`,
      [stageId, etudiantId]
    );
    await client.query('COMMIT');
    return stageId;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  trouverStageNonAnnule,
  declarerStage,
  listerStages,
  lireDetailStage,
  listerHistoriqueStage,
  trouverIdentiteUtilisateur,
  trouverEncadrantActif,
  trouverMaitreStageActif,
  affecterEncadrantAuStage,
  rattacherMaitreStageAuStage,
  annulerStage,
};
