// src/services/indicateurs.js
// Les requêtes SQL du tableau de bord de l'admin.
// Chaque requête reçoit l'année universitaire ($1) et le département ($2) :
// $2 vaut null pour l'administration générale (« ALL »), qui voit toute l'école.
// « ($2::int IS NULL OR s.departement_id = $2) » veut dire : pas de filtre si $2 est null.
// C'est le département DU STAGE qui compte (stages.departement_id), pas celui de l'étudiant aujourd'hui.

const db = require('../config/db');

// Un jalon est en retard si sa date limite est passée et que rien n'a été déposé
// (« à faire » ou « à revoir ») : un fichier déposé qui attend la relecture n'est pas en retard.
// Même règle que la colonne en_retard de services/jalons.js.

// Les années qui ont au moins un stage, les plus récentes d'abord (pour le filtre de la page)
async function listerAnnees(departementId) {
  const resultat = await db.query(
    `SELECT DISTINCT s.annee_universitaire
     FROM stages s
     WHERE ($1::int IS NULL OR s.departement_id = $1)
     ORDER BY s.annee_universitaire DESC`,
    [departementId],
  );
  return resultat.rows.map((ligne) => ligne.annee_universitaire);
}

// Le nombre de stages par statut : [{ statut: 'en_cours', nombre: 4 }, …]
async function compterStagesParStatut(annee, departementId) {
  const resultat = await db.query(
    `SELECT s.statut, COUNT(*)::int AS nombre
     FROM stages s
     WHERE s.annee_universitaire = $1 AND ($2::int IS NULL OR s.departement_id = $2)
     GROUP BY s.statut`,
    [annee, departementId],
  );
  return resultat.rows;
}

// Les stages en cours qui ont au moins un jalon en retard
async function compterStagesEnRetard(annee, departementId) {
  const resultat = await db.query(
    `SELECT COUNT(*)::int AS nombre
     FROM stages s
     WHERE s.annee_universitaire = $1 AND ($2::int IS NULL OR s.departement_id = $2)
       AND s.statut = 'en_cours'
       AND EXISTS (SELECT 1 FROM jalons j
                   WHERE j.stage_id = s.id AND j.date_limite < CURRENT_DATE AND j.statut IN ('a_faire', 'a_revoir'))`,
    [annee, departementId],
  );
  return resultat.rows[0].nombre;
}

// La liste des jalons en retard des stages en cours (la seule alerte du tableau de bord)
async function listerJalonsEnRetard(annee, departementId) {
  const resultat = await db.query(
    `SELECT j.id, j.libelle, j.date_limite, j.statut, j.stage_id,
            u.prenom AS etudiant_prenom, u.nom AS etudiant_nom
     FROM jalons j
     JOIN stages s ON s.id = j.stage_id
     JOIN utilisateurs u ON u.id = s.etudiant_id
     WHERE s.annee_universitaire = $1 AND ($2::int IS NULL OR s.departement_id = $2)
       AND s.statut = 'en_cours'
       AND j.date_limite < CURRENT_DATE AND j.statut IN ('a_faire', 'a_revoir')
     ORDER BY j.date_limite, j.id`,
    [annee, departementId],
  );
  return resultat.rows;
}

// Les stages non annulés par secteur d'activité de l'entreprise, les plus nombreux d'abord
async function compterStagesParSecteur(annee, departementId) {
  const resultat = await db.query(
    `SELECT COALESCE(e.secteur_activite, 'Non renseigné') AS secteur, COUNT(*)::int AS nombre
     FROM stages s
     JOIN entreprises e ON e.id = s.entreprise_id
     WHERE s.annee_universitaire = $1 AND ($2::int IS NULL OR s.departement_id = $2)
       AND s.statut <> 'annule'
     GROUP BY COALESCE(e.secteur_activite, 'Non renseigné')
     ORDER BY nombre DESC, secteur`,
    [annee, departementId],
  );
  return resultat.rows;
}

// Les stages non annulés par entreprise, les plus nombreux d'abord
async function compterStagesParEntreprise(annee, departementId) {
  const resultat = await db.query(
    `SELECT e.raison_sociale AS entreprise, COUNT(*)::int AS nombre
     FROM stages s
     JOIN entreprises e ON e.id = s.entreprise_id
     WHERE s.annee_universitaire = $1 AND ($2::int IS NULL OR s.departement_id = $2)
       AND s.statut <> 'annule'
     GROUP BY e.raison_sociale
     ORDER BY nombre DESC, entreprise`,
    [annee, departementId],
  );
  return resultat.rows;
}

// Les stages non annulés par origine
async function compterStagesParOrigine(annee, departementId) {
  const resultat = await db.query(
    `SELECT s.origine, COUNT(*)::int AS nombre
     FROM stages s
     WHERE s.annee_universitaire = $1
       AND ($2::int IS NULL OR s.departement_id = $2)
       AND s.statut <> 'annule'
     GROUP BY s.origine`,
    [annee, departementId],
  );

  const parOrigine = {
    individuelle: 0,
    offre: 0,
    envoi_cv: 0,
  };

  for (const ligne of resultat.rows) {
    parOrigine[ligne.origine] = ligne.nombre;
  }

  return parOrigine;
}

// Les indicateurs des campagnes de l'année et du département sélectionnés.
// Toutes les campagnes sont comptées, quel que soit leur statut.
// Les candidatures retirées sont exclues du total des candidatures.
async function compterCampagnes(annee, departementId) {
  const resultat = await db.query(
    `SELECT COUNT(*)::int AS nombre,
            COALESCE(SUM(
              (SELECT COUNT(*)::int
               FROM candidatures ca
               WHERE ca.campagne_id = c.id
                 AND ca.statut <> 'retiree')
            ), 0)::int AS candidatures,
            COALESCE(SUM(
              (SELECT COUNT(*)::int
               FROM candidatures ca
               WHERE ca.campagne_id = c.id
                 AND ca.statut = 'retenue')
            ), 0)::int AS retenues
     FROM campagnes c
     WHERE c.annee_universitaire = $1
       AND ($2::int IS NULL OR c.departement_id = $2)`,
    [annee, departementId],
  );

  return resultat.rows[0];
}

// Le nombre de conventions par statut : [{ statut: 'soumise', nombre: 2 }, …]
async function compterConventionsParStatut(annee, departementId) {
  const resultat = await db.query(
    `SELECT c.statut, COUNT(*)::int AS nombre
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     WHERE s.annee_universitaire = $1 AND ($2::int IS NULL OR s.departement_id = $2)
     GROUP BY c.statut`,
    [annee, departementId],
  );
  return resultat.rows;
}

// La durée moyenne des stages, en semaines, d'après les dates des conventions validées.
// (date_fin - date_debut) donne un nombre de jours ; on divise par 7. null s'il n'y a aucune convention validée.
async function calculerDureeMoyenne(annee, departementId) {
  const resultat = await db.query(
    `SELECT ROUND(AVG(c.date_fin - c.date_debut) / 7.0, 1)::float AS semaines
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     WHERE s.annee_universitaire = $1 AND ($2::int IS NULL OR s.departement_id = $2)
       AND c.statut = 'validee'`,
    [annee, departementId],
  );
  return resultat.rows[0].semaines;
}

// Le taux de placement, en deux requêtes simples :
// le nombre d'étudiants actifs (du département, ou de toute l'école)…
async function compterEtudiantsActifs(departementId) {
  const resultat = await db.query(
    `SELECT COUNT(*)::int AS nombre
     FROM utilisateurs u
     WHERE u.role = 'etudiant' AND u.statut = 'actif'
       AND ($1::int IS NULL OR u.departement_id = $1)`,
    [departementId],
  );
  return resultat.rows[0].nombre;
}

// … et, parmi eux, ceux qui ont un stage en cours ou clôturé cette année
async function compterEtudiantsPlaces(annee, departementId) {
  const resultat = await db.query(
    `SELECT COUNT(DISTINCT u.id)::int AS nombre
     FROM utilisateurs u
     JOIN stages s ON s.etudiant_id = u.id
     WHERE u.role = 'etudiant' AND u.statut = 'actif'
       AND ($2::int IS NULL OR u.departement_id = $2)
       AND s.annee_universitaire = $1 AND s.statut IN ('en_cours', 'cloture')`,
    [annee, departementId],
  );
  return resultat.rows[0].nombre;
}

// ===================== « À traiter » (décidé le 27 décembre) =====================
// Ce qui attend l'administration, toutes années confondues : un dossier oublié l'an dernier doit rester visible.
// $1 : le département, ou null pour toute l'école.

// Les stages déclarés sans encadrant : personne ne valide leur convention, sauf l'admin à sa place
async function listerStagesSansEncadrant(departementId) {
  const resultat = await db.query(
    `SELECT s.id AS stage_id, u.prenom AS etudiant_prenom, u.nom AS etudiant_nom,
            e.raison_sociale AS entreprise, e.statut AS entreprise_statut
     FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     JOIN entreprises e ON e.id = s.entreprise_id
     WHERE s.statut IN ('declare', 'en_cours') AND s.encadrant_id IS NULL
       AND ($1::int IS NULL OR s.departement_id = $1)
     ORDER BY s.created_at, s.id`,
    [departementId],
  );
  return resultat.rows;
}

// Les stages déclarés dont le maître de stage n'a pas de compte : l'étudiant ne peut pas envoyer sa convention
async function listerStagesSansMaitreDeStage(departementId) {
  const resultat = await db.query(
    `SELECT s.id AS stage_id, u.prenom AS etudiant_prenom, u.nom AS etudiant_nom,
            e.raison_sociale AS entreprise, e.statut AS entreprise_statut
     FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     JOIN entreprises e ON e.id = s.entreprise_id
     WHERE s.statut IN ('declare', 'en_cours') AND s.maitre_stage_id IS NULL
       AND ($1::int IS NULL OR s.departement_id = $1)
     ORDER BY s.created_at, s.id`,
    [departementId],
  );
  return resultat.rows;
}

// Les conventions à générer (validée par l'encadrant) et les scans signés à vérifier
async function compterConventionsATraiter(departementId) {
  const resultat = await db.query(
    `SELECT COUNT(*) FILTER (WHERE c.statut = 'validee_encadrant')::int AS a_generer,
            COUNT(*) FILTER (WHERE c.statut = 'signee')::int AS scans_a_verifier
     FROM conventions c
     JOIN stages s ON s.id = c.stage_id
     WHERE ($1::int IS NULL OR s.departement_id = $1)`,
    [departementId],
  );
  return resultat.rows[0];
}

async function compterAttestationsAValider(departementId) {
  const resultat = await db.query(
    `SELECT COUNT(*)::int AS nombre
     FROM jalons j
     JOIN stages s ON s.id = j.stage_id
     WHERE j.type = 'attestation' AND j.statut = 'depose'
       AND ($1::int IS NULL OR s.departement_id = $1)`,
    [departementId],
  );
  return resultat.rows[0].nombre;
}

// Les entreprises sont communes à toute l'école : pas de filtre par département
async function compterEntreprisesAValider() {
  const resultat = await db.query(
    `SELECT COUNT(*)::int AS nombre FROM entreprises WHERE statut = 'a_valider'`,
  );
  return resultat.rows[0].nombre;
}

// Rapport final validé, et pas encore de soutenance (même règle que la liste de l'onglet « Soutenances »)
async function compterSoutenancesAPlanifier(departementId) {
  const resultat = await db.query(
    `SELECT COUNT(*)::int AS nombre
     FROM stages s
     WHERE s.statut = 'en_cours' AND ($1::int IS NULL OR s.departement_id = $1)
       AND EXISTS (SELECT 1 FROM jalons j WHERE j.stage_id = s.id AND j.type = 'rapport_final' AND j.statut = 'valide')
       AND NOT EXISTS (SELECT 1 FROM soutenances so WHERE so.stage_id = s.id AND so.statut IN ('planifiee', 'realisee'))`,
    [departementId],
  );
  return resultat.rows[0].nombre;
}

// Les stages qui remplissent les 6 conditions de la clôture : les mêmes que listerManques (services/cloture.js),
// à changer en même temps
async function listerStagesACloturer(departementId) {
  const resultat = await db.query(
    `SELECT s.id AS stage_id, u.prenom AS etudiant_prenom, u.nom AS etudiant_nom,
            e.raison_sociale AS entreprise
     FROM stages s
     JOIN utilisateurs u ON u.id = s.etudiant_id
     JOIN entreprises e ON e.id = s.entreprise_id
     WHERE s.statut = 'en_cours' AND ($1::int IS NULL OR s.departement_id = $1)
       AND EXISTS (SELECT 1 FROM conventions c WHERE c.stage_id = s.id AND c.statut = 'validee')
       AND EXISTS (SELECT 1 FROM jalons j WHERE j.stage_id = s.id AND j.type = 'rapport_final' AND j.statut = 'valide')
       AND EXISTS (SELECT 1 FROM jalons j WHERE j.stage_id = s.id AND j.type = 'attestation' AND j.statut = 'valide')
       AND EXISTS (SELECT 1 FROM evaluations ev WHERE ev.stage_id = s.id AND ev.type = 'stage')
       AND EXISTS (SELECT 1 FROM soutenances so WHERE so.stage_id = s.id AND so.statut = 'realisee')
       AND EXISTS (SELECT 1 FROM evaluations ev WHERE ev.stage_id = s.id AND ev.type = 'jury')
     ORDER BY s.created_at, s.id`,
    [departementId],
  );
  return resultat.rows;
}

module.exports = {
  listerStagesACloturer,
  listerStagesSansEncadrant,
  listerStagesSansMaitreDeStage,
  compterConventionsATraiter,
  compterAttestationsAValider,
  compterEntreprisesAValider,
  compterSoutenancesAPlanifier,
  listerAnnees,
  compterStagesParStatut,
  compterStagesEnRetard,
  listerJalonsEnRetard,
  compterStagesParSecteur,
  compterStagesParEntreprise,
  compterStagesParOrigine,
  compterCampagnes,
  compterConventionsParStatut,
  calculerDureeMoyenne,
  compterEtudiantsActifs,
  compterEtudiantsPlaces,
};
