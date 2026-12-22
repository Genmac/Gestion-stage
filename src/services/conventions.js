
// src/services/conventions.js
// Requêtes SQL des conventions (et leurs transactions).
// Ce fichier ne vérifie aucune règle métier et ne touche jamais à « res » :
// les vérifications sont dans controllers/conventions.js.

const fs = require('fs');
const crypto = require('crypto');
const db = require('../config/db');
const { creerPdfConvention } = require('./pdf-convention');

const DOSSIER_PDF = 'uploads/conventions';

// ===================== LECTURE D'UNE CONVENTION =====================

// Renvoie le stage_id d'une convention, ou null si la convention n'existe pas.
// Le contrôleur en a besoin pour appeler trouverStageAccessible AVANT de lire le détail :
// on ne charge jamais les informations d'une convention que l'utilisateur n'a pas le droit de voir.
async function trouverStageIdDeLaConvention(conventionId) {
  const resultat = await db.query(
    'SELECT stage_id FROM conventions WHERE id = $1',
    [conventionId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0].stage_id;
}

// Renvoie la convention avec l'étudiant, l'entreprise, le maître de stage,
// l'encadrant et le statut du stage, ou null si elle n'existe pas.
//
// - LEFT JOIN pour le maître de stage et l'encadrant : tous deux peuvent être absents.
// - to_char sur les dates : sans cela, le serveur renvoie des dates avec une heure
//   et un fuseau (« 2026-12-04T00:00:00.000Z ») qui peuvent afficher la veille.
// - chemin_pdf n'est JAMAIS sélectionné : on ne montre pas où est rangé un fichier.
//   On calcule seulement un booléen pdf_disponible : après une demande de correction,
//   le PDF existe encore mais il est périmé, donc il n'est plus « disponible ».
async function lireConventionComplete(conventionId) {
  const resultat = await db.query(
    `SELECT c.id, c.stage_id, c.sujet, c.missions,
            to_char(c.date_debut, 'YYYY-MM-DD') AS date_debut,
            to_char(c.date_fin, 'YYYY-MM-DD') AS date_fin,
            c.gratification, c.statut, c.motif, c.numero,
            (c.chemin_pdf IS NOT NULL AND c.statut IN ('generee', 'signee', 'validee')) AS pdf_disponible,
            c.created_at,
            s.statut AS stage_statut, s.poste, s.annee_universitaire,
            ue.id AS etudiant_id, ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            et.code_permanent AS etudiant_code_permanent, et.filiere AS etudiant_filiere,
            et.niveau AS etudiant_niveau,
            en.id AS entreprise_id, en.raison_sociale AS entreprise_raison_sociale,
            en.ville AS entreprise_ville, en.pays AS entreprise_pays,
            um.id AS maitre_stage_id, um.nom AS maitre_stage_nom,
            um.prenom AS maitre_stage_prenom, ms.fonction AS maitre_stage_fonction,
            ua.id AS encadrant_id, ua.nom AS encadrant_nom, ua.prenom AS encadrant_prenom
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN etudiants et ON et.utilisateur_id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     LEFT JOIN utilisateurs um ON um.id = s.maitre_stage_id
     LEFT JOIN maitres_stage ms ON ms.utilisateur_id = s.maitre_stage_id
     LEFT JOIN utilisateurs ua ON ua.id = s.encadrant_id
     WHERE c.id = $1`,
    [conventionId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// La convention « brute » : seulement ses propres colonnes, sans les jointures.
// Sert aux vérifications des actions (statut actuel, champs remplis, dates actuelles).
// Renvoie null si elle n'existe pas.
async function lireConventionBrute(conventionId) {
  const resultat = await db.query(
    `SELECT id, stage_id, sujet, missions,
            to_char(date_debut, 'YYYY-MM-DD') AS date_debut,
            to_char(date_fin, 'YYYY-MM-DD') AS date_fin,
            gratification, statut
     FROM conventions
     WHERE id = $1`,
    [conventionId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Ce qu'il faut pour servir le PDF : le statut, le numéro (nom du fichier téléchargé)
// et le chemin sur le disque. Ce chemin ne sort JAMAIS vers le client.
// Renvoie null si la convention n'existe pas.
async function lireInfosPdf(conventionId) {
  const resultat = await db.query(
    'SELECT statut, numero, chemin_pdf FROM conventions WHERE id = $1',
    [conventionId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// ===================== LISTES « À TRAITER » =====================
// Une requête par cas, écrite en entier (la règle d'accès est la même que celle de
// services/acces.js). Les plus anciennes d'abord : ce sont celles qui attendent depuis le plus longtemps.

// Maître de stage : les conventions soumises sur ses stages (c'est à lui de confirmer).
async function listerATraiterMaitreStage(maitreStageId) {
  const resultat = await db.query(
    `SELECT c.id, c.statut, c.created_at,
            ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise, s.annee_universitaire,
            s.origine, camp.titre AS campagne_titre
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     LEFT JOIN campagnes camp ON camp.id = s.campagne_id
     WHERE c.statut = 'soumise' AND s.maitre_stage_id = $1
     ORDER BY c.created_at, c.id`,
    [maitreStageId]
  );
  return resultat.rows;
}

// Encadrant : les conventions confirmées sur les stages qu'il encadre (c'est à lui de valider).
async function listerATraiterEncadrant(encadrantId) {
  const resultat = await db.query(
    `SELECT c.id, c.statut, c.created_at,
            ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise, s.annee_universitaire,
            s.origine, camp.titre AS campagne_titre
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     LEFT JOIN campagnes camp ON camp.id = s.campagne_id
     WHERE c.statut = 'confirmee' AND s.encadrant_id = $1
     ORDER BY c.created_at, c.id`,
    [encadrantId]
  );
  return resultat.rows;
}

// Admin d'un département : à générer (validee_encadrant) ou à vérifier (signee),
// pour les stages de SON département seulement (stages.departement_id, figé à la déclaration).
async function listerATraiterAdminDepartement(departementId) {
  const resultat = await db.query(
    `SELECT c.id, c.statut, c.created_at,
            ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise, s.annee_universitaire,
            s.origine, camp.titre AS campagne_titre
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     LEFT JOIN campagnes camp ON camp.id = s.campagne_id
     WHERE c.statut IN ('validee_encadrant', 'signee') AND s.departement_id = $1
     ORDER BY c.created_at, c.id`,
    [departementId]
  );
  return resultat.rows;
}

// Admin « ALL » : comme l'admin de département, mais pour tous les départements.
async function listerATraiterAdminTous() {
  const resultat = await db.query(
    `SELECT c.id, c.statut, c.created_at,
            ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise, s.annee_universitaire,
            s.origine, camp.titre AS campagne_titre
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     LEFT JOIN campagnes camp ON camp.id = s.campagne_id
     WHERE c.statut IN ('validee_encadrant', 'signee')
     ORDER BY c.created_at, c.id`
  );
  return resultat.rows;
}

// ===================== PARTIE DE L'ÉTUDIANT =====================

// Une convention existe-t-elle déjà pour ce stage ? (une seule par stage)
async function conventionExistePourStage(stageId) {
  const resultat = await db.query(
    'SELECT 1 FROM conventions WHERE stage_id = $1',
    [stageId]
  );
  return resultat.rows.length > 0;
}

// Crée le brouillon. Les champs absents valent null : un brouillon peut être incomplet.
// Renvoie l'id de la convention créée.
// La création d'un brouillon n'est pas un changement de statut : pas de ligne d'historique.
async function creerBrouillon(stageId, champs) {
  const resultat = await db.query(
    `INSERT INTO conventions (stage_id, sujet, missions, date_debut, date_fin, gratification)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [stageId, champs.sujet, champs.missions, champs.date_debut, champs.date_fin, champs.gratification]
  );
  return resultat.rows[0].id;
}

// Modifie seulement les champs fournis : COALESCE garde l'ancienne valeur quand le nouveau est null.
// « AND statut IN (...) » : si la convention a changé de statut entre-temps (soumise par
// un autre onglet, par exemple), rien n'est modifié.
// Renvoie true si la modification a eu lieu, false sinon (le contrôleur répondra 409).
async function modifierBrouillon(conventionId, champs) {
  const resultat = await db.query(
    `UPDATE conventions
     SET sujet = COALESCE($2::varchar, sujet),
         missions = COALESCE($3::text, missions),
         date_debut = COALESCE($4::date, date_debut),
         date_fin = COALESCE($5::date, date_fin),
         gratification = COALESCE($6::numeric, gratification)
     WHERE id = $1 AND statut IN ('brouillon', 'a_corriger')`,
    [conventionId, champs.sujet, champs.missions, champs.date_debut, champs.date_fin, champs.gratification]
  );
  return resultat.rowCount > 0;
}

// brouillon (ou a_corriger) → soumise, avec la ligne d'historique, en une seule transaction.
// ancienStatut : le VRAI statut d'avant, qui sert à la fois à la condition du UPDATE
// et à l'historique.
// Renvoie true si c'est fait, false si le statut a changé entre-temps (le contrôleur répondra 409).
async function soumettreConvention(conventionId, stageId, ancienStatut, utilisateurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE conventions SET statut = 'soumise' WHERE id = $1 AND statut = $2`,
      [conventionId, ancienStatut]
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'convention', $2, $3, 'soumise', NULL, $4)`,
      [stageId, conventionId, ancienStatut, utilisateurId]
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();   // rend la connexion ; sans ça, le serveur finit par se bloquer
  }
}

// ===================== LE CIRCUIT DES VALIDATEURS =====================

// soumise → confirmee (par le maître de stage).
// « AND statut = 'soumise' » : si le statut a changé entre-temps (double clic, deux personnes
// en même temps), rien n'est modifié et rowCount vaut 0.
// Renvoie true si c'est fait, false sinon (le contrôleur répondra 409).
async function confirmerConvention(conventionId, stageId, utilisateurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE conventions SET statut = 'confirmee' WHERE id = $1 AND statut = 'soumise'`,
      [conventionId]
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'convention', $2, 'soumise', 'confirmee', NULL, $3)`,
      [stageId, conventionId, utilisateurId]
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

// confirmee → validee_encadrant (par l'encadrant).
// Renvoie true si c'est fait, false si le statut a changé entre-temps.
// Le motif d'une correction ou d'un refus passé disparaît : la convention est maintenant jugée conforme.
async function validerConvention(conventionId, stageId, utilisateurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE conventions SET statut = 'validee_encadrant', motif = NULL WHERE id = $1 AND statut = 'confirmee'`,
      [conventionId]
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'convention', $2, 'confirmee', 'validee_encadrant', NULL, $3)`,
      [stageId, conventionId, utilisateurId]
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

// N'importe quel statut corrigeable → a_corriger, avec le motif.
// ancienStatut sert à la condition du UPDATE et à l'historique ; le motif est gardé dans
// conventions.motif (le dernier seulement) ET dans l'historique (tous, dans l'ordre).
// Renvoie true si c'est fait, false si le statut a changé entre-temps.
async function corrigerConvention(conventionId, stageId, ancienStatut, motif, utilisateurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const resultat = await client.query(
      `UPDATE conventions SET statut = 'a_corriger', motif = $3 WHERE id = $1 AND statut = $2`,
      [conventionId, ancienStatut, motif]
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'convention', $2, $3, 'a_corriger', $4, $5)`,
      [stageId, conventionId, ancienStatut, motif, utilisateurId]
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

// ===================== LA PARTIE DE L'ADMIN =====================

// validee_encadrant → refusee ET stage declare → annule, dans UNE transaction :
// ou les deux changent, ou aucun. Deux lignes d'historique : une pour la convention,
// une pour le stage. Le même motif est gardé dans conventions.motif et stages.motif_annulation.
// Renvoie true si c'est fait, false si l'un des deux statuts a changé entre-temps.
async function refuserConvention(conventionId, stageId, motif, utilisateurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const resultatConvention = await client.query(
      `UPDATE conventions SET statut = 'refusee', motif = $2
       WHERE id = $1 AND statut = 'validee_encadrant'`,
      [conventionId, motif]
    );
    if (resultatConvention.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    const resultatStage = await client.query(
      `UPDATE stages SET statut = 'annule', motif_annulation = $2
       WHERE id = $1 AND statut = 'declare'`,
      [stageId, motif]
    );
    if (resultatStage.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'convention', $2, 'validee_encadrant', 'refusee', $3, $4)`,
      [stageId, conventionId, motif, utilisateurId]
    );
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'stage', $1, 'declare', 'annule', $2, $3)`,
      [stageId, motif, utilisateurId]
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

// « CONV-2026-0006 » : l'année en cours, puis le numéro de la séquence sur 4 chiffres.
function fabriquerNumeroConvention(numeroDeSequence) {
  const annee = new Date().getFullYear();
  return 'CONV-' + annee + '-' + String(numeroDeSequence).padStart(4, '0');
}

// Toutes les valeurs que le PDF écrit sur le modèle, lues avec le client de la transaction.
// LEFT JOIN pour le maître de stage et l'encadrant : s'il en manque un, sa ligne reste vierge.
async function lireDonneesPourPdf(client, conventionId) {
  const resultat = await client.query(
    `SELECT c.sujet,
            to_char(c.date_debut, 'YYYY-MM-DD') AS date_debut,
            to_char(c.date_fin, 'YYYY-MM-DD') AS date_fin,
            c.gratification,
            ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom, ue.telephone AS etudiant_telephone,
            et.code_permanent AS etudiant_code_permanent, et.filiere AS etudiant_filiere, et.niveau AS etudiant_niveau,
            en.raison_sociale AS entreprise_raison_sociale, en.adresse AS entreprise_adresse,
            en.ville AS entreprise_ville, en.pays AS entreprise_pays, en.telephone AS entreprise_telephone,
            en.secteur_activite AS entreprise_secteur,
            um.nom AS maitre_stage_nom, um.prenom AS maitre_stage_prenom,
            um.telephone AS maitre_stage_telephone, ms.fonction AS maitre_stage_fonction,
            ua.nom AS encadrant_nom, ua.prenom AS encadrant_prenom
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN etudiants et ON et.utilisateur_id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     LEFT JOIN utilisateurs um ON um.id = s.maitre_stage_id
     LEFT JOIN maitres_stage ms ON ms.utilisateur_id = s.maitre_stage_id
     LEFT JOIN utilisateurs ua ON ua.id = s.encadrant_id
     WHERE c.id = $1`,
    [conventionId]
  );
  return resultat.rows[0];
}

// Écrit le PDF dans uploads/conventions/ sous un nom aléatoire (jamais un nom choisi par
// l'utilisateur) et renvoie son chemin, tel qu'il sera enregistré dans conventions.chemin_pdf.
async function rangerPdf(octets) {
  await fs.promises.mkdir(DOSSIER_PDF, { recursive: true });
  const chemin = DOSSIER_PDF + '/' + crypto.randomUUID() + '.pdf';
  await fs.promises.writeFile(chemin, octets);
  return chemin;
}

// Supprime un fichier sans jamais lever d'erreur : un fichier déjà absent n'est pas un problème.
async function supprimerFichierSansErreur(chemin) {
  try {
    await fs.promises.unlink(chemin);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('Fichier non supprimé :', chemin, err.message);
    }
  }
}

// validee_encadrant → generee, avec le numéro et le PDF, en une seule transaction.
// Renvoie le numéro de la convention, ou null si elle n'est plus « validee_encadrant »
// (le contrôleur répondra 409).
//
// Ordre : verrou, numéro, lecture des données, création du PDF, écriture du fichier,
// mise à jour, historique, COMMIT. Si l'une des étapes échoue : ROLLBACK, et le fichier
// déjà écrit est supprimé. (Un numéro de séquence consommé puis annulé laisse un trou
// dans la numérotation : c'est normal et sans danger.)
//
// - FOR UPDATE verrouille la ligne : si deux admins cliquent en même temps, le second attend,
//   puis constate que le statut a changé et ne trouve rien. Un seul numéro est consommé.
// - Le numéro est attribué UNE SEULE fois : s'il existe déjà (régénération après une correction),
//   on le garde et la séquence n'avance pas.
// - L'ancien PDF (régénération) est supprimé APRÈS le COMMIT : tant que rien n'est validé,
//   on le garde.
async function genererConvention(conventionId, stageId, utilisateurId) {
  const client = await db.getTransactionClient();
  let nouveauCheminPdf = null;
  try {
    await client.query('BEGIN');

    const verrou = await client.query(
      `SELECT numero, chemin_pdf FROM conventions
       WHERE id = $1 AND statut = 'validee_encadrant'
       FOR UPDATE`,
      [conventionId]
    );
    if (verrou.rows.length === 0) {
      await client.query('ROLLBACK');
      return null;
    }

    let numero = verrou.rows[0].numero;
    const ancienCheminPdf = verrou.rows[0].chemin_pdf;
    if (numero === null) {
      const sequence = await client.query(`SELECT nextval('seq_numero_convention') AS valeur`);
      numero = fabriquerNumeroConvention(sequence.rows[0].valeur);
    }

    const donnees = await lireDonneesPourPdf(client, conventionId);
    const octets = await creerPdfConvention(numero, donnees);
    nouveauCheminPdf = await rangerPdf(octets);

    await client.query(
      `UPDATE conventions SET statut = 'generee', numero = $2, chemin_pdf = $3 WHERE id = $1`,
      [conventionId, numero, nouveauCheminPdf]
    );
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'convention', $2, 'validee_encadrant', 'generee', $3, $4)`,
      [stageId, conventionId, 'Convention ' + numero, utilisateurId]
    );

    await client.query('COMMIT');
    nouveauCheminPdf = null;   // c'est validé : ce fichier ne doit plus jamais être supprimé

    if (ancienCheminPdf !== null) {
      await supprimerFichierSansErreur(ancienCheminPdf);
    }
    return numero;
  } catch (err) {
    await client.query('ROLLBACK');
    if (nouveauCheminPdf !== null) {
      await supprimerFichierSansErreur(nouveauCheminPdf);
    }
    throw err;
  } finally {
    client.release();
  }
}

// ===================== LE SCAN SIGNÉ =====================

// generee → signee : le document est enregistré, le statut change, l'historique est écrit,
// en une seule transaction. fichier : { nomOriginal, chemin, typeMime, taille }.
// Renvoie true si c'est fait, false si le statut a changé entre-temps (le contrôleur répondra 409,
// et supprimera le fichier déposé).
async function deposerScanSigne(conventionId, stageId, fichier, utilisateurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const resultat = await client.query(
      `UPDATE conventions SET statut = 'signee' WHERE id = $1 AND statut = 'generee'`,
      [conventionId]
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    await client.query(
      `INSERT INTO documents (stage_id, jalon_id, type, nom_original, chemin, mime_type, taille, depose_par)
       VALUES ($1, NULL, 'convention_signee', $2, $3, $4, $5, $6)`,
      [stageId, fichier.nomOriginal, fichier.chemin, fichier.typeMime, fichier.taille, utilisateurId]
    );
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'convention', $2, 'generee', 'signee', NULL, $3)`,
      [stageId, conventionId, utilisateurId]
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

// signee → validee, ET le stage démarre, en UNE transaction :
//   1. la convention passe « validee » ;
//   2. le stage passe « declare » → « en_cours » ;
//   3. les trois jalons sont créés, avec leurs dates calculées à partir de la convention ;
//   4. deux lignes d'historique : une pour la convention, une pour le stage.
// En PostgreSQL, « date - date » donne un nombre de jours et « date + nombre » donne une date :
// le milieu de la période est donc date_debut + (date_fin - date_debut) / 2.
// Renvoie true si c'est fait, false si l'un des deux statuts a changé entre-temps
// (rien n'est alors modifié, pas même un jalon).
async function validerScan(conventionId, stageId, utilisateurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const resultatConvention = await client.query(
      `UPDATE conventions SET statut = 'validee' WHERE id = $1 AND statut = 'signee'`,
      [conventionId]
    );
    if (resultatConvention.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    const resultatStage = await client.query(
      `UPDATE stages SET statut = 'en_cours' WHERE id = $1 AND statut = 'declare'`,
      [stageId]
    );
    if (resultatStage.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    await client.query(
      `INSERT INTO jalons (stage_id, type, libelle, date_limite)
       VALUES ($1, 'rapport_intermediaire', 'Rapport intermédiaire',
               (SELECT date_debut + (date_fin - date_debut) / 2 FROM conventions WHERE id = $2))`,
      [stageId, conventionId]
    );
    await client.query(
      `INSERT INTO jalons (stage_id, type, libelle, date_limite)
       VALUES ($1, 'rapport_final', 'Rapport final',
               (SELECT date_fin + 7 FROM conventions WHERE id = $2))`,
      [stageId, conventionId]
    );
    await client.query(
      `INSERT INTO jalons (stage_id, type, libelle, date_limite)
       VALUES ($1, 'attestation', 'Attestation de fin de stage',
               (SELECT date_fin + 14 FROM conventions WHERE id = $2))`,
      [stageId, conventionId]
    );

    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'convention', $2, 'signee', 'validee', NULL, $3)`,
      [stageId, conventionId, utilisateurId]
    );
    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'stage', $1, 'declare', 'en_cours', NULL, $2)`,
      [stageId, utilisateurId]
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

// signee → generee, avec le motif : l'étudiant redépose un scan.
// Le document refusé n'est PAS supprimé de « documents » : il reste comme trace.
// Renvoie true si c'est fait, false si le statut a changé entre-temps.
async function refuserScan(conventionId, stageId, motif, utilisateurId) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const resultat = await client.query(
      `UPDATE conventions SET statut = 'generee', motif = $2 WHERE id = $1 AND statut = 'signee'`,
      [conventionId, motif]
    );
    if (resultat.rowCount === 0) {
      await client.query('ROLLBACK');
      return false;
    }

    await client.query(
      `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
       VALUES ($1, 'convention', $2, 'signee', 'generee', $3, $4)`,
      [stageId, conventionId, motif, utilisateurId]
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

module.exports = {
  trouverStageIdDeLaConvention,
  lireConventionComplete,
  lireConventionBrute,
  lireInfosPdf,
  listerATraiterMaitreStage,
  listerATraiterEncadrant,
  listerATraiterAdminDepartement,
  listerATraiterAdminTous,
  conventionExistePourStage,
  creerBrouillon,
  modifierBrouillon,
  soumettreConvention,
  confirmerConvention,
  validerConvention,
  corrigerConvention,
  refuserConvention,
  genererConvention,
  deposerScanSigne,
  validerScan,
  refuserScan,
};
