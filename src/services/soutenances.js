// src/services/soutenances.js
// Requêtes SQL des salles et des soutenances (date, horaires, salle et jury).
// Le jury : une liste de membres saisie par l'admin (table membres_jury, sans compte) ; l'encadrant et
// le maître de stage du stage en font aussi partie (on lit leurs noms par le stage).
// Ce fichier ne vérifie aucune règle d'accès et ne touche jamais à « res » :
// les vérifications sont dans controllers/soutenances.js.
// Les trois fonctions qui écrivent (planifier, modifier, changer le statut) font TOUT dans une transaction.

const db = require('../config/db');

// Les colonnes et les jointures communes aux listes et à la lecture d'une soutenance.
// Les heures sont renvoyées en « HH:MM » (to_char) : plus simple à afficher et à comparer que « 09:00:00 ».
const COLONNES_SOUTENANCE = `
  so.id, so.stage_id, so.date,
  to_char(so.heure_debut, 'HH24:MI') AS heure_debut,
  to_char(so.heure_fin, 'HH24:MI') AS heure_fin,
  so.salle_id, sa.nom AS salle, so.statut,
  encadrant.prenom || ' ' || encadrant.nom AS encadrant_nom,
  maitre.prenom || ' ' || maitre.nom AS maitre_stage_nom,
  s.etudiant_id, ue.prenom AS etudiant_prenom, ue.nom AS etudiant_nom,
  en.raison_sociale AS entreprise, s.poste, s.statut AS stage_statut, s.annee_universitaire, s.departement_id`;

const JOINTURES_SOUTENANCE = `
  FROM soutenances so
  JOIN salles sa ON sa.id = so.salle_id
  JOIN stages s ON s.id = so.stage_id
  JOIN utilisateurs ue ON ue.id = s.etudiant_id
  JOIN entreprises en ON en.id = s.entreprise_id
  LEFT JOIN utilisateurs encadrant ON encadrant.id = s.encadrant_id
  LEFT JOIN utilisateurs maitre ON maitre.id = s.maitre_stage_id`;

// ===================== LECTURE =====================

// Ajoute à chaque soutenance son jury : [{ nom, qualite }], dans l'ordre de saisie.
// Une seule requête pour toute la liste, au lieu d'une par soutenance.
async function ajouterLesJurys(soutenances) {
  const identifiants = soutenances.map((soutenance) => soutenance.id);
  const resultat = await db.query(
    'SELECT soutenance_id, nom, qualite FROM membres_jury WHERE soutenance_id = ANY($1) ORDER BY id',
    [identifiants]
  );
  for (const soutenance of soutenances) {
    soutenance.jury = [];
    for (const membre of resultat.rows) {
      if (membre.soutenance_id === soutenance.id) {
        soutenance.jury.push({ nom: membre.nom, qualite: membre.qualite });
      }
    }
  }
  return soutenances;
}

// Renvoie { id, nom } ou null
async function trouverSalle(salleId) {
  const resultat = await db.query('SELECT id, nom FROM salles WHERE id = $1', [salleId]);
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// La date du jour VUE PAR LA BASE ('AAAA-MM-JJ') : la même que celle des autres requêtes (CURRENT_DATE),
// pour ne pas dépendre du fuseau horaire du serveur Node.
async function lireDateDuJour() {
  const resultat = await db.query(`SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS date_du_jour`);
  return resultat.rows[0].date_du_jour;
}

// Une soutenance avec sa salle, l'étudiant et le jury, ou null
async function lireSoutenance(soutenanceId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_SOUTENANCE} ${JOINTURES_SOUTENANCE} WHERE so.id = $1`,
    [soutenanceId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  const soutenances = await ajouterLesJurys(resultat.rows);
  return soutenances[0];
}

// La soutenance d'un stage (une seule par stage), ou null
async function trouverSoutenanceDuStage(stageId) {
  const resultat = await db.query(
    'SELECT id, statut FROM soutenances WHERE stage_id = $1',
    [stageId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// La condition « jalon » pour planifier : { rapport_final_valide }.
// Depuis le 12 décembre, il n'y a plus de note de rapport à attendre.
async function lireConditionsPlanification(stageId) {
  const resultat = await db.query(
    `SELECT
       EXISTS (SELECT 1 FROM jalons j
               WHERE j.stage_id = $1 AND j.type = 'rapport_final' AND j.statut = 'valide') AS rapport_final_valide`,
    [stageId]
  );
  return resultat.rows[0];
}

// ===================== LES LISTES (une requête par rôle, même règle que services/stages.js) =====================

async function listerPourEtudiant(etudiantId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_SOUTENANCE} ${JOINTURES_SOUTENANCE}
     WHERE s.etudiant_id = $1
     ORDER BY so.date, so.heure_debut, so.id`,
    [etudiantId]
  );
  return ajouterLesJurys(resultat.rows);
}

async function listerPourMaitreStage(maitreStageId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_SOUTENANCE} ${JOINTURES_SOUTENANCE}
     WHERE s.maitre_stage_id = $1
     ORDER BY so.date, so.heure_debut, so.id`,
    [maitreStageId]
  );
  return ajouterLesJurys(resultat.rows);
}

async function listerPourEncadrant(encadrantId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_SOUTENANCE} ${JOINTURES_SOUTENANCE}
     WHERE s.encadrant_id = $1
     ORDER BY so.date, so.heure_debut, so.id`,
    [encadrantId]
  );
  return ajouterLesJurys(resultat.rows);
}

// Le département décisif est celui du STAGE (s.departement_id), figé à la déclaration
async function listerPourAdminDepartement(departementId) {
  const resultat = await db.query(
    `SELECT ${COLONNES_SOUTENANCE} ${JOINTURES_SOUTENANCE}
     WHERE s.departement_id = $1
     ORDER BY so.date, so.heure_debut, so.id`,
    [departementId]
  );
  return ajouterLesJurys(resultat.rows);
}

async function listerPourAdminGeneral() {
  const resultat = await db.query(
    `SELECT ${COLONNES_SOUTENANCE} ${JOINTURES_SOUTENANCE}
     ORDER BY so.date, so.heure_debut, so.id`
  );
  return ajouterLesJurys(resultat.rows);
}

// ===================== LES STAGES « À PLANIFIER » =====================
// Stage en cours, rapport final validé, et aucune soutenance planifiée ou réalisée
// (une soutenance annulée n'empêche pas de replanifier).

async function listerAPlanifierDepartement(departementId) {
  const resultat = await db.query(
    `SELECT s.id AS stage_id, ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise, s.poste, s.annee_universitaire, s.departement_id,
            to_char(c.date_fin, 'YYYY-MM-DD') AS date_fin
     FROM stages s
     JOIN conventions c ON c.stage_id = s.id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     WHERE s.departement_id = $1
       AND s.statut = 'en_cours'
       AND EXISTS (SELECT 1 FROM jalons j WHERE j.stage_id = s.id AND j.type = 'rapport_final' AND j.statut = 'valide')
       AND NOT EXISTS (SELECT 1 FROM soutenances so WHERE so.stage_id = s.id AND so.statut IN ('planifiee', 'realisee'))
     ORDER BY c.date_fin, s.id`,
    [departementId]
  );
  return resultat.rows;
}

async function listerAPlanifierGeneral() {
  const resultat = await db.query(
    `SELECT s.id AS stage_id, ue.nom AS etudiant_nom, ue.prenom AS etudiant_prenom,
            en.raison_sociale AS entreprise, s.poste, s.annee_universitaire, s.departement_id,
            to_char(c.date_fin, 'YYYY-MM-DD') AS date_fin
     FROM stages s
     JOIN conventions c ON c.stage_id = s.id
     JOIN utilisateurs ue ON ue.id = s.etudiant_id
     JOIN entreprises en ON en.id = s.entreprise_id
     WHERE s.statut = 'en_cours'
       AND EXISTS (SELECT 1 FROM jalons j WHERE j.stage_id = s.id AND j.type = 'rapport_final' AND j.statut = 'valide')
       AND NOT EXISTS (SELECT 1 FROM soutenances so WHERE so.stage_id = s.id AND so.statut IN ('planifiee', 'realisee'))
     ORDER BY c.date_fin, s.id`
  );
  return resultat.rows;
}

// ===================== PETITES FONCTIONS DE TRANSACTION =====================
// « client » est la connexion de la transaction en cours.

// On verrouille la ligne de la salle : si deux admins réservent la même salle en même temps,
// le second attend que le premier ait fini (COMMIT ou ROLLBACK). Sans ce verrou, les deux
// vérifications de chevauchement pourraient passer AVANT les deux écritures, et la salle serait prise deux fois.
// Renvoie { id, nom }, ou null si la salle n'existe pas.
async function verrouillerSalle(client, salleId) {
  const resultat = await client.query(
    'SELECT id, nom FROM salles WHERE id = $1 FOR UPDATE',
    [salleId]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

// Deux créneaux A et B se chevauchent si A.debut < B.fin ET B.debut < A.fin :
// 9 h-10 h et 10 h-11 h ne se chevauchent pas.
// soutenanceIgnoree : pour une MODIFICATION, on ne se compare pas à soi-même (0 pour une création).
// Renvoie le créneau déjà pris { heure_debut, heure_fin }, ou null si la salle est libre.
async function chercherChevauchement(client, creneau, soutenanceIgnoree) {
  const resultat = await client.query(
    `SELECT to_char(so.heure_debut, 'HH24:MI') AS heure_debut,
            to_char(so.heure_fin, 'HH24:MI') AS heure_fin
     FROM soutenances so
     WHERE so.salle_id = $1 AND so.date = $2 AND so.statut <> 'annulee'
       AND so.heure_debut < $4 AND $3 < so.heure_fin
       AND so.id <> $5`,
    [creneau.salleId, creneau.date, creneau.heureDebut, creneau.heureFin, soutenanceIgnoree]
  );
  if (resultat.rows.length === 0) {
    return null;
  }
  return resultat.rows[0];
}

async function ecrireHistorique(client, stageId, soutenanceId, ancienStatut, nouveauStatut, commentaire, utilisateurId) {
  await client.query(
    `INSERT INTO historique (stage_id, objet, objet_id, ancien_statut, nouveau_statut, commentaire, fait_par)
     VALUES ($1, 'soutenance', $2, $3, $4, $5, $6)`,
    [stageId, soutenanceId, ancienStatut, nouveauStatut, commentaire, utilisateurId]
  );
}

// Enregistre le jury : on efface l'ancien et on écrit le nouveau (plus simple que chercher ce qui a changé)
async function remplacerJury(client, soutenanceId, jury) {
  await client.query('DELETE FROM membres_jury WHERE soutenance_id = $1', [soutenanceId]);
  for (const membre of jury) {
    await client.query(
      'INSERT INTO membres_jury (soutenance_id, nom, qualite) VALUES ($1, $2, $3)',
      [soutenanceId, membre.nom, membre.qualite]
    );
  }
}

// ===================== PLANIFIER =====================

// Crée la soutenance du stage, OU réutilise la ligne « annulée » (stage_id est UNIQUE : une 2e ligne est interdite).
// creneau : { date, heureDebut, heureFin, salleId, jury }.
// Renvoie { resultat: 'ok', soutenanceId, reutilisee }, ou { resultat: 'salle_introuvable' | 'stage_non_en_cours'
// | 'deja_planifiee' | 'conflit', conflit } : dans tous ces cas rien n'est écrit.
// Deux envois en même temps pour deux salles différentes : l'index unique (stage_id) refuse le second
// avec le code 23505, que le contrôleur transforme en 409.
async function planifierSoutenance(stageId, creneau, utilisateurId, commentaire) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const salle = await verrouillerSalle(client, creneau.salleId);
    if (salle === null) {
      await client.query('ROLLBACK');
      return { resultat: 'salle_introuvable' };
    }

    // FOR SHARE : personne ne peut clôturer le stage pendant qu'on écrit
    const stage = await client.query('SELECT statut FROM stages WHERE id = $1 FOR SHARE', [stageId]);
    if (stage.rows.length === 0 || stage.rows[0].statut !== 'en_cours') {
      await client.query('ROLLBACK');
      return { resultat: 'stage_non_en_cours' };
    }

    const existante = await client.query(
      'SELECT id, statut FROM soutenances WHERE stage_id = $1 FOR UPDATE',
      [stageId]
    );
    let ligneAnnuleeId = 0;
    if (existante.rows.length > 0) {
      if (existante.rows[0].statut !== 'annulee') {
        await client.query('ROLLBACK');
        return { resultat: 'deja_planifiee' };
      }
      ligneAnnuleeId = existante.rows[0].id;
    }

    const conflit = await chercherChevauchement(client, creneau, ligneAnnuleeId);
    if (conflit !== null) {
      await client.query('ROLLBACK');
      return { resultat: 'conflit', conflit: conflit };
    }

    let soutenanceId = ligneAnnuleeId;
    let ancienStatut = null;
    if (ligneAnnuleeId === 0) {
      const insertion = await client.query(
        `INSERT INTO soutenances (stage_id, date, heure_debut, heure_fin, salle_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [stageId, creneau.date, creneau.heureDebut, creneau.heureFin, creneau.salleId]
      );
      soutenanceId = insertion.rows[0].id;
    } else {
      await client.query(
        `UPDATE soutenances
         SET statut = 'planifiee', date = $2, heure_debut = $3, heure_fin = $4, salle_id = $5
         WHERE id = $1`,
        [ligneAnnuleeId, creneau.date, creneau.heureDebut, creneau.heureFin, creneau.salleId]
      );
      ancienStatut = 'annulee';
    }

    await remplacerJury(client, soutenanceId, creneau.jury);
    await ecrireHistorique(client, stageId, soutenanceId, ancienStatut, 'planifiee', commentaire, utilisateurId);
    await client.query('COMMIT');
    return { resultat: 'ok', soutenanceId: soutenanceId, reutilisee: ligneAnnuleeId !== 0 };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ===================== MODIFIER =====================

// Change date, horaires, salle et jury d'une soutenance « planifiee ».
// Renvoie { resultat: 'ok' }, ou { resultat: 'salle_introuvable' | 'statut_change' | 'conflit', conflit }.
async function modifierSoutenance(soutenanceId, stageId, creneau, utilisateurId, commentaire) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const salle = await verrouillerSalle(client, creneau.salleId);
    if (salle === null) {
      await client.query('ROLLBACK');
      return { resultat: 'salle_introuvable' };
    }

    const actuelle = await client.query(
      'SELECT statut FROM soutenances WHERE id = $1 FOR UPDATE',
      [soutenanceId]
    );
    if (actuelle.rows.length === 0 || actuelle.rows[0].statut !== 'planifiee') {
      await client.query('ROLLBACK');
      return { resultat: 'statut_change' };
    }

    const conflit = await chercherChevauchement(client, creneau, soutenanceId);
    if (conflit !== null) {
      await client.query('ROLLBACK');
      return { resultat: 'conflit', conflit: conflit };
    }

    await client.query(
      `UPDATE soutenances
       SET date = $2, heure_debut = $3, heure_fin = $4, salle_id = $5
       WHERE id = $1`,
      [soutenanceId, creneau.date, creneau.heureDebut, creneau.heureFin, creneau.salleId]
    );
    await remplacerJury(client, soutenanceId, creneau.jury);
    await ecrireHistorique(client, stageId, soutenanceId, 'planifiee', 'planifiee', commentaire, utilisateurId);
    await client.query('COMMIT');
    return { resultat: 'ok' };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ===================== CHANGER LE STATUT =====================

// Sert à annuler (planifiee → annulee), réaliser (planifiee → realisee)
// et annuler la réalisation (realisee → planifiee).
// « AND statut = $2 » : si quelqu'un l'a déjà changé (double clic), rien n'est modifié.
// refuserSiStageCloture : pour annuler la réalisation, le stage ne doit pas être clôturé.
// Le stage est verrouillé (FOR SHARE) : la clôture attend notre COMMIT.
// Renvoie { resultat: 'ok' } ou { resultat: 'statut_change' | 'stage_cloture' }.
async function changerStatutSoutenance(soutenanceId, stageId, ancienStatut, nouveauStatut, refuserSiStageCloture, utilisateurId, commentaire) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');

    const stage = await client.query('SELECT statut FROM stages WHERE id = $1 FOR SHARE', [stageId]);
    if (refuserSiStageCloture && stage.rows.length > 0 && stage.rows[0].statut === 'cloture') {
      await client.query('ROLLBACK');
      return { resultat: 'stage_cloture' };
    }

    const modification = await client.query(
      'UPDATE soutenances SET statut = $3 WHERE id = $1 AND statut = $2',
      [soutenanceId, ancienStatut, nouveauStatut]
    );
    if (modification.rowCount === 0) {
      await client.query('ROLLBACK');
      return { resultat: 'statut_change' };
    }

    await ecrireHistorique(client, stageId, soutenanceId, ancienStatut, nouveauStatut, commentaire, utilisateurId);
    await client.query('COMMIT');
    return { resultat: 'ok' };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  trouverSalle,
  lireDateDuJour,
  lireSoutenance,
  trouverSoutenanceDuStage,
  lireConditionsPlanification,
  listerPourEtudiant,
  listerPourMaitreStage,
  listerPourEncadrant,
  listerPourAdminDepartement,
  listerPourAdminGeneral,
  listerAPlanifierDepartement,
  listerAPlanifierGeneral,
  planifierSoutenance,
  modifierSoutenance,
  changerStatutSoutenance,
};