// src/controllers/indicateurs.js
// Le tableau de bord de l'admin : une seule réponse avec tous les indicateurs
// d'une année universitaire. L'admin d'un département voit les stages de son département ;
// l'administration générale (« ALL ») voit toute l'école.

const indicateursService = require('../services/indicateurs');
const { choisirDepartementDuFiltre } = require('../services/pages');

// L'année universitaire du jour, vue de Dakar : de septembre à août. En décembre 2026, c'est « 2026-2027 ».
function anneeUniversitaireEnCours() {
  const aujourdHui = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Dakar' });   // 'AAAA-MM-JJ'
  const annee = Number(aujourdHui.slice(0, 4));
  const mois = Number(aujourdHui.slice(5, 7));
  if (mois >= 9) {
    return annee + '-' + (annee + 1);
  }
  return (annee - 1) + '-' + annee;
}

// « 2026-2027 » : deux années qui se suivent. Renvoie un message d'erreur, ou null si c'est bon.
function verifierAnnee(annee) {
  if (!/^\d{4}-\d{4}$/.test(annee)) {
    return 'L\'année universitaire doit être de la forme 2026-2027.';
  }
  if (Number(annee.slice(5, 9)) !== Number(annee.slice(0, 4)) + 1) {
    return 'L\'année universitaire doit tenir sur deux années qui se suivent (par exemple 2026-2027).';
  }
  return null;
}

// [{ statut: 'en_cours', nombre: 4 }] → { en_cours: 4, … } avec 0 pour les statuts absents
function rangerParStatut(lignes, statuts) {
  const resultat = {};
  for (const statut of statuts) {
    resultat[statut] = 0;
  }
  for (const ligne of lignes) {
    resultat[ligne.statut] = ligne.nombre;
  }
  return resultat;
}

// Le taux en pourcentage arrondi, ou null s'il n'y a aucun étudiant
function calculerTaux(places, etudiants) {
  if (etudiants === 0) {
    return null;
  }
  return Math.round((places / etudiants) * 100);
}

// GET /api/indicateurs?annee=2026-2027&departement_id=2
// (admin ; sans « annee » : l'année en cours ; departement_id : seulement pour l'administration générale)
async function lire(req, res, next) {
  try {
    let annee = anneeUniversitaireEnCours();
    if (req.query.annee !== undefined && req.query.annee !== '') {
      annee = String(req.query.annee);
    }
    const message = verifierAnnee(annee);
    if (message !== null) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: message } });
    }

    const choix = await choisirDepartementDuFiltre(req.utilisateur, req.query.departement_id);
    if (choix.message !== undefined) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: choix.message } });
    }
    const departementId = choix.departementId;

    const stagesParStatut = await indicateursService.compterStagesParStatut(annee, departementId);
    const conventionsParStatut = await indicateursService.compterConventionsParStatut(annee, departementId);
    const etudiants = await indicateursService.compterEtudiantsActifs(departementId);
    const places = await indicateursService.compterEtudiantsPlaces(annee, departementId);

    return res.json({
      success: true,
      data: {
        annee: annee,
        annee_en_cours: anneeUniversitaireEnCours(),
        annees: await indicateursService.listerAnnees(departementId),
        stages_par_statut: rangerParStatut(stagesParStatut, ['declare', 'en_cours', 'cloture', 'annule']),
        stages_en_retard: await indicateursService.compterStagesEnRetard(annee, departementId),
        jalons_en_retard: await indicateursService.listerJalonsEnRetard(annee, departementId),
        secteurs: await indicateursService.compterStagesParSecteur(annee, departementId),
        entreprises: await indicateursService.compterStagesParEntreprise(annee, departementId),
        par_origine: await indicateursService.compterStagesParOrigine(annee, departementId),
        campagnes: await indicateursService.compterCampagnes(annee, departementId),
        conventions_par_statut: rangerParStatut(conventionsParStatut,
          ['brouillon', 'soumise', 'confirmee', 'validee_encadrant', 'generee', 'signee', 'validee', 'a_corriger', 'refusee']),
        duree_moyenne_semaines: await indicateursService.calculerDureeMoyenne(annee, departementId),
        placement: { etudiants: etudiants, places: places, taux: calculerTaux(places, etudiants) },
      },
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/indicateurs/a-traiter?departement_id=2
// Ce qui attend l'administration, pour la carte « À traiter » du tableau de bord (décidé le 27 décembre).
async function lireATraiter(req, res, next) {
  try {
    const choix = await choisirDepartementDuFiltre(req.utilisateur, req.query.departement_id);
    if (choix.message !== undefined) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: choix.message } });
    }
    const departementId = choix.departementId;
    const conventions = await indicateursService.compterConventionsATraiter(departementId);

    return res.json({
      success: true,
      data: {
        stages_sans_encadrant: await indicateursService.listerStagesSansEncadrant(departementId),
        stages_sans_maitre_de_stage: await indicateursService.listerStagesSansMaitreDeStage(departementId),
        conventions_a_generer: conventions.a_generer,
        scans_a_verifier: conventions.scans_a_verifier,
        attestations_a_valider: await indicateursService.compterAttestationsAValider(departementId),
        entreprises_a_valider: await indicateursService.compterEntreprisesAValider(),
        soutenances_a_planifier: await indicateursService.compterSoutenancesAPlanifier(departementId),
        stages_a_cloturer: await indicateursService.listerStagesACloturer(departementId),
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { lire, lireATraiter };
