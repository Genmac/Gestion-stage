// Requêtes SQL des stages : les listes (une requête par rôle),
// le détail d'un dossier, son historique, et les écritures (affecter l'encadrant,
// rattacher le maître de stage, annuler), chacune dans une transaction.
// Le service ne vérifie aucun droit : le contrôleur l'a déjà fait (voir services/acces.js).

const db = require('../config/db');

// ---------- Les listes de stages ----------
// Les cinq requêtes (une par rôle) ont les mêmes colonnes et les mêmes jointures ; seule la ligne WHERE change.
// Colonnes et jointures sont donc écrites une seule fois, dans deux textes fixes, jamais une donnée de
// l'utilisateur (même exception que COLONNES_SOUTENANCE dans services/soutenances.js).
// Elles donnent assez d'informations pour afficher une carte par stagiaire (filière, maître de stage,
// dates et sujet de la convention) sans demander ensuite le détail de chaque stage.
// « u » est l'étudiant, « ms » le maître de stage s'il a un compte (sinon s.ms_nom), « c » la convention.
// LEFT JOIN : un stage peut n'avoir ni encadrant, ni maître de stage avec compte, ni convention
// (la ligne doit sortir quand même).
// Tri : les plus récents d'abord (l'id départage les stages créés à la même seconde).


const COLONNES_LISTE_STAGES = `s.id, s.statut, s.annee_universitaire, s.departement_id, s.poste,
            s.origine, camp.titre AS campagne_titre,
            s.etudiant_id, u.nom AS etudiant_nom, u.prenom AS etudiant_prenom,
            profil.filiere AS etudiant_filiere, profil.niveau AS etudiant_niveau,
            s.entreprise_id, e.raison_sociale AS entreprise_raison_sociale,
            s.encadrant_id, enc.nom AS encadrant_nom, enc.prenom AS encadrant_prenom,
            s.maitre_stage_id, ms.nom AS maitre_stage_nom, ms.prenom AS maitre_stage_prenom, s.ms_nom,
            c.id AS convention_id, c.statut AS convention_statut,
            c.date_debut AS convention_date_debut, c.date_fin AS convention_date_fin,
            c.sujet AS convention_sujet`;



const JOINTURES_LISTE_STAGES = `FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     JOIN etudiants profil ON profil.utilisateur_id = s.etudiant_id
     JOIN entreprises e ON e.id = s.entreprise_id
     LEFT JOIN utilisateurs enc ON enc.id = s.encadrant_id
     LEFT JOIN utilisateurs ms ON ms.id = s.maitre_stage_id
     LEFT JOIN conventions c ON c.stage_id = s.id
     LEFT JOIN campagnes camp ON camp.id = s.campagne_id`;


async function listerStagesEtudiant(etudiantId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_LISTE_STAGES}
     ${JOINTURES_LISTE_STAGES}
     WHERE s.etudiant_id = $1
     ORDER BY s.created_at DESC, s.id DESC`,
    [etudiantId],
  );
  return resultat.rows;
}

async function listerStagesMaitreStage(maitreStageId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_LISTE_STAGES}
     ${JOINTURES_LISTE_STAGES}
     WHERE s.maitre_stage_id = $1
     ORDER BY s.created_at DESC, s.id DESC`,
    [maitreStageId],
  );
  return resultat.rows;
}

async function listerStagesEncadrant(encadrantId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_LISTE_STAGES}
     ${JOINTURES_LISTE_STAGES}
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
    `SELECT ${COLONNES_LISTE_STAGES}
     ${JOINTURES_LISTE_STAGES}
     WHERE s.departement_id = $1
     ORDER BY s.created_at DESC, s.id DESC`,
    [departementId],
  );
  return resultat.rows;
}

// Admin « ALL » : aucun filtre
async function listerTousLesStages() {
  const resultat = await db.query(
    `SELECT ${COLONNES_LISTE_STAGES}
     ${JOINTURES_LISTE_STAGES}
     ORDER BY s.created_at DESC, s.id DESC`,
  );
  return resultat.rows;
}

// ---------- Une page de stages (onglet Stages de l'admin) ----------
// Comme pour les comptes : les conditions sont écrites une fois, en texte fixe, tout passe par $1…$3.
//   $1 : le département (celui de l'admin, ou le filtre de l'administration générale ; null = toute l'école) ;
//   $2 : le statut du stage ; $3 : la recherche sur le nom de l'étudiant ou de l'entreprise (null = pas de filtre).
const CONDITIONS_PAGE_STAGES = `
  WHERE ($1::int IS NULL OR s.departement_id = $1)
    AND ($2::text IS NULL OR s.statut = $2)
    AND ($3::text IS NULL OR u.nom ILIKE $3 OR u.prenom ILIKE $3 OR e.raison_sociale ILIKE $3)`;

// recherche : { departementId, statut, recherche }
async function compterStagesAdmin(recherche) {
  const resultat = await db.query(
    `SELECT COUNT(*)::int AS total ${JOINTURES_LISTE_STAGES} ${CONDITIONS_PAGE_STAGES}`,
    [recherche.departementId, recherche.statut, recherche.recherche]
  );
  return resultat.rows[0].total;
}

async function listerPageDeStagesAdmin(recherche, nombre, decalage) {
  const resultat = await db.query(
    `SELECT ${COLONNES_LISTE_STAGES} ${JOINTURES_LISTE_STAGES} ${CONDITIONS_PAGE_STAGES}
     ORDER BY s.created_at DESC, s.id DESC
     LIMIT $4 OFFSET $5`,
    [recherche.departementId, recherche.statut, recherche.recherche, nombre, decalage]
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

// Les identifiants des stages que l'utilisateur a le droit de voir, par exemple [9, 10, 11].
// Les listes « tous les jalons », « toutes les visites » et « toutes les notes » s'en servent :
// la règle d'accès reste écrite à un seul endroit (listerStages ci-dessus).
async function listerIdentifiantsStagesVisibles(utilisateur) {
  const stages = await listerStages(utilisateur);
  return stages.map(function (stage) {
    return stage.id;
  });
}

// ---------- Le détail d'un dossier ----------

// Le stage avec tout ce qui s'y rattache, en une seule requête.
// Tout est en LEFT JOIN sauf l'étudiant et l'entreprise (obligatoires) : le maître de stage
// peut n'avoir pas de compte, l'encadrant peut ne pas être affecté, la convention peut ne pas exister.
// On ne lit JAMAIS conventions.chemin_pdf ni documents.chemin : on ne montre pas où sont rangés les fichiers.
async function lireDossierStage(stageId) {
  const resultat = await db.query(
    `SELECT s.id, s.statut, s.annee_universitaire, s.poste, s.date_acceptation,
            s.origine, camp.titre AS campagne_titre,
            s.motif_annulation, s.created_at,
            s.ms_nom, s.ms_email, s.ms_telephone,
            etu.id AS etudiant_id, etu.nom AS etudiant_nom, etu.prenom AS etudiant_prenom,
            etu.email AS etudiant_email, etu.telephone AS etudiant_telephone,
            profil.code_permanent AS etudiant_code_permanent, profil.filiere AS etudiant_filiere,
            profil.niveau AS etudiant_niveau, dep.nom AS etudiant_departement,
            e.id AS entreprise_id, e.raison_sociale AS entreprise_raison_sociale,
            e.secteur_activite AS entreprise_secteur_activite, e.adresse AS entreprise_adresse,
            e.ville AS entreprise_ville, e.pays AS entreprise_pays, e.email AS entreprise_email,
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
     LEFT JOIN campagnes camp ON camp.id = s.campagne_id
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
    origine: ligne.origine,
    campagne_titre: ligne.campagne_titre,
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
      code_permanent: ligne.etudiant_code_permanent,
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
      pays: ligne.entreprise_pays,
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
// Mais une soutenance planifiée est annulée dans la même transaction :
// sinon elle continuerait d'occuper sa salle.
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
    await annulerSoutenancePlanifiee(client, stageId, auteurId);
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Dans la transaction de l'annulation du stage : sa soutenance « planifiee », s'il en a une, passe
// « annulee », avec sa ligne d'historique. Une soutenance déjà réalisée ou annulée ne change pas.
async function annulerSoutenancePlanifiee(client, stageId, auteurId) {
  const resultat = await client.query(
    `UPDATE soutenances SET statut = 'annulee'
     WHERE stage_id = $1 AND statut = 'planifiee'
     RETURNING id`,
    [stageId],
  );
  if (resultat.rows.length === 0) {
    return;
  }
  await client.query(
    `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
     VALUES ($1, 'soutenance', $2, 'planifiee', 'annulee', 'Soutenance annulée avec le stage', $3)`,
    [stageId, resultat.rows[0].id, auteurId],
  );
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

// Le stage pas encore fini de cet étudiant (déclaré ou en cours), quelle que soit l'année, ou null.
// Règle « un stage à la fois » (décidé le 20 décembre) : tant qu'il en a un, il ne déclare pas d'autre stage
// et ne candidate pas ; un stage clôturé ou annulé ne bloque plus.
async function trouverStageNonTermine(etudiantId) {
  const resultat = await db.query(
    `SELECT id, statut, annee_universitaire
     FROM stages
     WHERE etudiant_id = $1 AND statut IN ('declare', 'en_cours')`,
    [etudiantId]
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
// L'étudiant pour qui l'admin déclare un stage : un compte étudiant actif, avec son département. null sinon.
async function trouverEtudiantActif(etudiantId) {
  const resultat = await db.query(
    `SELECT id, nom, prenom, departement_id
     FROM utilisateurs
     WHERE id = $1 AND role = 'etudiant' AND statut = 'actif'`,
    [etudiantId],
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// auteurId : l'étudiant lui-même, ou l'admin qui déclare à sa place (décidé le 12 décembre).
// La preuve et l'historique gardent le nom de celui qui a vraiment fait la déclaration.
// Renvoie l'id du stage, ou null si l'étudiant a déjà un stage pas fini. Le contrôleur l'a déjà vérifié, mais deux
// déclarations envoyées en même temps passeraient toutes les deux : FOR UPDATE les met l'une après l'autre.
async function declarerStage(etudiantId, departementId, donnees, fichier, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM utilisateurs WHERE id = $1 FOR UPDATE', [etudiantId]);
    const nonTermine = await client.query(
      `SELECT id FROM stages WHERE etudiant_id = $1 AND statut IN ('declare', 'en_cours')`,
      [etudiantId]
    );
    if (nonTermine.rows.length > 0) {
      await client.query('ROLLBACK');
      return null;
    }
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
      [stageId, fichier.originalname.slice(0, 255), fichier.path, fichier.mimetype.slice(0, 100), fichier.size, auteurId]
    );
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'stage', $1, NULL, 'declare', 'Stage déclaré', $2)`,
      [stageId, auteurId]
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

// ---------- Un stage annulé : le rouvrir ou le supprimer (admin du département, décidé le 12 décembre) ----------

// Le statut du stage juste avant son annulation (lu dans l'historique), ou 'declare' s'il n'est pas écrit
async function lireStatutAvantAnnulation(stageId) {
  const resultat = await db.query(
    `SELECT ancien_statut
     FROM historique
     WHERE stage_id = $1 AND objet = 'stage' AND nouveau_statut = 'annule'
     ORDER BY fait_le DESC, id DESC
     LIMIT 1`,
    [stageId],
  );
  if (resultat.rows.length === 0 || resultat.rows[0].ancien_statut === null) {
    return 'declare';
  }
  return resultat.rows[0].ancien_statut;
}

// Dans la transaction de la réouverture : une convention refusée repasse « à corriger », pour que
// l'étudiant la corrige et la soumette de nouveau (le motif du refus reste visible jusqu'à la validation).
// Renvoie true si la convention a changé.
async function rouvrirConventionRefusee(client, stageId, auteurId) {
  const resultat = await client.query(
    `UPDATE conventions SET statut = 'a_corriger'
     WHERE stage_id = $1 AND statut = 'refusee'
     RETURNING id`,
    [stageId],
  );
  if (resultat.rows.length === 0) {
    return false;
  }
  await client.query(
    `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
     VALUES ($1, 'convention', $2, 'refusee', 'a_corriger', 'Convention rouverte avec le stage', $3)`,
    [stageId, resultat.rows[0].id, auteurId],
  );
  return true;
}

// Le stage annulé reprend son statut d'avant (« declare » ou « en_cours »), en une transaction.
// Renvoie { rouvert, conventionRouverte }. Lève l'erreur 23505 si l'étudiant a déjà un autre stage
// non annulé cette année (index uq_stage_par_annee) : le contrôleur répond 409.
async function rouvrirStage(stageId, statutRetour, auteurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE stages SET statut = $2, motif_annulation = NULL
       WHERE id = $1 AND statut = 'annule'`,
      [stageId, statutRetour],
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return { rouvert: false, conventionRouverte: false };
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'stage', $1, 'annule', $2, 'Stage rouvert par l''administration', $3)`,
      [stageId, statutRetour, auteurId],
    );
    const conventionRouverte = await rouvrirConventionRefusee(client, stageId, auteurId);
    await client.query('COMMIT');
    return { rouvert: true, conventionRouverte: conventionRouverte };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Les fichiers du stage sur le disque : documents déposés et PDF de la convention.
// Lus AVANT la suppression, pour les effacer du disque APRÈS (la base ne les connaîtra plus).
async function listerFichiersDuStage(stageId) {
  const documents = await db.query('SELECT chemin FROM documents WHERE stage_id = $1', [stageId]);
  const conventions = await db.query(
    'SELECT chemin_pdf FROM conventions WHERE stage_id = $1 AND chemin_pdf IS NOT NULL',
    [stageId],
  );
  const chemins = [];
  for (const ligne of documents.rows) {
    chemins.push(ligne.chemin);
  }
  for (const ligne of conventions.rows) {
    chemins.push(ligne.chemin_pdf);
  }
  return chemins;
}

// Supprime le stage annulé. Les tables qui dépendent du stage (convention, jalons, documents, visites,
// notes, soutenance, historique) sont effacées avec lui : leurs clés étrangères ont ON DELETE CASCADE.
// Renvoie true si le stage a été supprimé (false s'il n'est plus annulé : modifié entre-temps).
async function supprimerStageAnnule(stageId) {
  const resultat = await db.query(`DELETE FROM stages WHERE id = $1 AND statut = 'annule'`, [stageId]);
  return resultat.rowCount === 1;
}

// Les statuts de convention qui permettent encore à l'étudiant de supprimer sa déclaration :
// le maître de stage n'a pas (ou plus) confirmé les informations (décidé le 21 décembre).
const STATUTS_CONVENTION_AVANT_CONFIRMATION = ['brouillon', 'soumise', 'a_corriger'];

// Supprime un stage déclaré par erreur par l'étudiant, avec tout ce qui en dépend (ON DELETE CASCADE).
// Dans une transaction, on VERROUILLE le stage puis sa convention (FOR UPDATE) et on revérifie :
// si le maître de stage confirme au même moment, l'un des deux attend l'autre, et l'action
// arrivée en second voit l'état à jour (pas de suppression d'une convention confirmée).
// Renvoie true si le stage a été supprimé, false s'il a changé entre-temps.
async function supprimerStageDeclare(stageId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const stage = await client.query(
      'SELECT statut, origine FROM stages WHERE id = $1 FOR UPDATE',
      [stageId],
    );
    if (stage.rows.length === 0 || stage.rows[0].statut !== 'declare' || stage.rows[0].origine !== 'individuelle') {
      await client.query('ROLLBACK');
      return false;
    }
    const convention = await client.query(
      'SELECT statut FROM conventions WHERE stage_id = $1 FOR UPDATE',
      [stageId],
    );
    if (convention.rows.length === 1 && !STATUTS_CONVENTION_AVANT_CONFIRMATION.includes(convention.rows[0].statut)) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query('DELETE FROM stages WHERE id = $1', [stageId]);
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
  STATUTS_CONVENTION_AVANT_CONFIRMATION,
  supprimerStageDeclare,
  compterStagesAdmin,
  listerPageDeStagesAdmin,
  trouverStageNonAnnule,
  trouverStageNonTermine,
  trouverEtudiantActif,
  declarerStage,
  listerStages,
  listerIdentifiantsStagesVisibles,
  lireDetailStage,
  listerHistoriqueStage,
  trouverIdentiteUtilisateur,
  trouverEncadrantActif,
  trouverMaitreStageActif,
  affecterEncadrantAuStage,
  rattacherMaitreStageAuStage,
  annulerStage,
  lireStatutAvantAnnulation,
  rouvrirStage,
  listerFichiersDuStage,
  supprimerStageAnnule,
};
