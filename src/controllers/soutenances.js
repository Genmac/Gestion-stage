// src/controllers/soutenances.js
// Les salles et les soutenances (date, horaires, salle et jury : une liste de noms, sans compte).
// Chaque fonction : lit la requête, vérifie, appelle le service, répond. Aucun SQL ici.

const soutenancesService = require('../services/soutenances');
const { trouverStageAccessible } = require('../services/acces');
const { notifier } = require('../services/notifications');
const { dateTropLointaine } = require('../services/dates');
const { nomDePersonneInvalide } = require('../services/textes');

// ===================== PETITES FONCTIONS COMMUNES =====================

function repondreErreurValidation(res, message) {
  return res.status(400).json({
    success: false,
    error: { code: 'VALIDATION_ERROR', message: message },
  });
}

function repondreIdentifiantInvalide(res) {
  return repondreErreurValidation(res, 'Identifiant de soutenance invalide.');
}

// Même réponse si la soutenance n'existe pas ou si l'admin ne peut pas la voir
function repondreSoutenanceIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: { code: 'INTROUVABLE', message: 'Cette soutenance est introuvable.' },
  });
}

function repondreStageIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: { code: 'INTROUVABLE', message: 'Ce stage est introuvable.' },
  });
}

function repondreConflit(res, message) {
  return res.status(409).json({
    success: false,
    error: { code: 'CONFLIT', message: message },
  });
}

// Lit l'identifiant de l'URL. Renvoie l'entier, ou null s'il est invalide.
function lireIdentifiantSoutenance(req) {
  const soutenanceId = Number(req.params.id);
  if (!Number.isInteger(soutenanceId) || soutenanceId <= 0) {
    return null;
  }
  return soutenanceId;
}

// '2026-12-14' devient '14/12/2026'
function formaterDate(dateIso) {
  const morceaux = dateIso.split('-');
  return morceaux[2] + '/' + morceaux[1] + '/' + morceaux[0];
}

// '09:00' devient '9 h', '09:30' devient '9 h 30'
function formaterHeure(heure) {
  const morceaux = heure.split(':');
  let texte = String(Number(morceaux[0])) + ' h';
  if (morceaux[1] !== '00') {
    texte = texte + ' ' + morceaux[1];
  }
  return texte;
}

// ===================== VÉRIFICATION DES CHAMPS =====================
// Chaque fonction renvoie un message d'erreur en français, ou null si tout va bien.

const FORMAT_DATE = /^\d{4}-\d{2}-\d{2}$/;
const FORMAT_HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

// « 2026-02-31 » a le bon format mais n'existe pas : on le vérifie en recréant la date
function dateExiste(texte) {
  const date = new Date(texte + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  return date.toISOString().slice(0, 10) === texte;
}

function verifierDate(corps, dateDuJour) {
  if (typeof corps.date !== 'string' || !FORMAT_DATE.test(corps.date) || !dateExiste(corps.date)) {
    return 'La date doit être au format AAAA-MM-JJ.';
  }
  // Comparer deux textes « AAAA-MM-JJ » revient à comparer les dates
  if (corps.date < dateDuJour) {
    return 'La date de la soutenance ne peut pas être dans le passé.';
  }
  if (dateTropLointaine(corps.date)) {
    return 'La date de la soutenance est trop lointaine (plus de 5 ans) : vérifiez l\'année.';
  }
  return null;
}

function verifierHoraires(corps) {
  if (typeof corps.heure_debut !== 'string' || !FORMAT_HEURE.test(corps.heure_debut)) {
    return 'L\'heure de début doit être au format HH:MM.';
  }
  if (typeof corps.heure_fin !== 'string' || !FORMAT_HEURE.test(corps.heure_fin)) {
    return 'L\'heure de fin doit être au format HH:MM.';
  }
  // '09:30' < '10:00' : comparer les deux textes suffit
  if (corps.heure_fin <= corps.heure_debut) {
    return 'L\'heure de fin doit être après l\'heure de début.';
  }
  return null;
}

// Le jury (27 décembre) : son nombre de membres n'est pas fixe. Ce ne sont pas des comptes : on garde
// seulement un nom, par exemple « Pr Abdou Karim Ndoye », et une qualité.
const QUALITES_JURY = ['president', 'rapporteur', 'examinateur', 'superviseur', 'invite'];
const NOMBRE_MAXIMAL_MEMBRES = 20;

function verifierMembreJury(membre) {
  if (membre === null || typeof membre !== 'object') {
    return 'Chaque membre du jury doit avoir un nom et une qualité.';
  }
  if (typeof membre.nom !== 'string' || membre.nom.trim() === '') {
    return 'Indiquez le nom de chaque membre du jury.';
  }
  if (membre.nom.trim().length > 150) {
    return 'Le nom d\'un membre du jury ne doit pas dépasser 150 caractères.';
  }
  if (nomDePersonneInvalide(membre.nom)) {
    return 'Le nom d\'un membre du jury ne doit contenir ni chiffre ni symbole.';
  }
  if (!QUALITES_JURY.includes(membre.qualite)) {
    return 'La qualité d\'un membre du jury doit être : président, rapporteur, examinateur, superviseur ou invité.';
  }
  return null;
}

function compterMembres(jury, qualite) {
  return jury.filter((membre) => membre.qualite === qualite).length;
}

// Exactement un président et au moins un rapporteur ; examinateurs, superviseurs et invités : autant qu'on veut
function verifierJury(corps) {
  if (!Array.isArray(corps.jury)) {
    return 'Précisez les membres du jury.';
  }
  if (corps.jury.length > NOMBRE_MAXIMAL_MEMBRES) {
    return 'Le jury ne peut pas dépasser ' + NOMBRE_MAXIMAL_MEMBRES + ' membres.';
  }
  for (const membre of corps.jury) {
    const erreurMembre = verifierMembreJury(membre);
    if (erreurMembre !== null) {
      return erreurMembre;
    }
  }
  if (compterMembres(corps.jury, 'president') !== 1) {
    return 'Le jury doit avoir un président, et un seul.';
  }
  if (compterMembres(corps.jury, 'rapporteur') === 0) {
    return 'Le jury doit avoir au moins un rapporteur.';
  }
  return null;
}

function verifierSalleId(corps) {
  if (typeof corps.salle_id !== 'number' || !Number.isInteger(corps.salle_id) || corps.salle_id <= 0) {
    return 'Précisez la salle (salle_id).';
  }
  return null;
}

// Date, horaires, salle et jury (format seulement : l'existence de la salle est vérifiée ensuite)
async function verifierCreneau(corps) {
  const dateDuJour = await soutenancesService.lireDateDuJour();
  const erreurDate = verifierDate(corps, dateDuJour);
  if (erreurDate !== null) {
    return erreurDate;
  }
  const erreurHoraires = verifierHoraires(corps);
  if (erreurHoraires !== null) {
    return erreurHoraires;
  }
  const erreurSalle = verifierSalleId(corps);
  if (erreurSalle !== null) {
    return erreurSalle;
  }
  return verifierJury(corps);
}

// Le motif est facultatif : absent, null ou vide veut dire « pas de motif »
function verifierMotif(corps) {
  if (corps.motif === undefined || corps.motif === null) {
    return null;
  }
  if (typeof corps.motif !== 'string') {
    return 'Le motif doit être du texte.';
  }
  if (corps.motif.trim().length > 500) {
    return 'Le motif ne doit pas dépasser 500 caractères.';
  }
  return null;
}

function lireMotif(corps) {
  if (typeof corps.motif === 'string' && corps.motif.trim() !== '') {
    return corps.motif.trim();
  }
  return null;
}

function preparerCreneau(corps) {
  return {
    date: corps.date,
    heureDebut: corps.heure_debut,
    heureFin: corps.heure_fin,
    salleId: corps.salle_id,
    jury: corps.jury.map((membre) => ({ nom: membre.nom.trim(), qualite: membre.qualite })),
  };
}

// ===================== LES CONDITIONS POUR PLANIFIER =====================

// Renvoie le message qui explique ce qui manque, ou null si le stage peut avoir sa soutenance.
// Depuis le 12 décembre, seul le rapport final validé est demandé (la note de rapport n'existe plus).
async function verifierConditionsPlanification(stage) {
  if (stage.statut !== 'en_cours') {
    return 'Le stage n\'est pas en cours : la soutenance ne peut pas être planifiée.';
  }
  const conditions = await soutenancesService.lireConditionsPlanification(stage.id);
  if (!conditions.rapport_final_valide) {
    return 'Impossible de planifier : le rapport final n\'est pas validé.';
  }
  return null;
}

// Les messages des résultats négatifs du service (conflit de salle, stage plus en cours…)
function messageConflit(salleNom, creneau, conflit) {
  return 'La salle ' + salleNom + ' est déjà prise le ' + formaterDate(creneau.date)
    + ' de ' + conflit.heure_debut + ' à ' + conflit.heure_fin + '.';
}

// ===================== NOTIFICATIONS =====================

// Prévient l'étudiant ET l'encadrant, avec la date, l'heure et la salle dans le message.
// Appelée APRÈS le COMMIT : une notification ratée n'annule jamais l'action.
// verbe : 'planifiée', 'modifiée' ou 'annulée'. soutenance : la ligne relue (avec la salle).
async function prevenirEtudiantEtEncadrant(stage, soutenance, verbe) {
  const description = 'le ' + formaterDate(soutenance.date) + ', ' + soutenance.salle
    + ', de ' + formaterHeure(soutenance.heure_debut) + ' à ' + formaterHeure(soutenance.heure_fin);
  const nomEtudiant = soutenance.etudiant_prenom + ' ' + soutenance.etudiant_nom;

  let messageEtudiant = 'Votre soutenance est ' + verbe + ' ' + description + '.';
  let messageEncadrant = 'La soutenance de ' + nomEtudiant + ' est ' + verbe + ' ' + description + '.';
  if (verbe === 'annulée') {
    messageEtudiant = 'Votre soutenance est annulée (elle était prévue ' + description + ').';
    messageEncadrant = 'La soutenance de ' + nomEtudiant + ' est annulée (elle était prévue ' + description + ').';
  }

  await notifier(stage.etudiant_id, messageEtudiant, 'etudiant.html#fin-de-stage');
  if (stage.encadrant_id !== null) {
    await notifier(stage.encadrant_id, messageEncadrant, 'encadrant.html#soutenances');
  }
}

// ===================== LES ROUTES : LECTURE =====================

// GET /api/soutenances
// Chacun voit les siennes : une requête par rôle dans le service (même logique que GET /api/stages).
async function lister(req, res, next) {
  try {
    const utilisateur = req.utilisateur;
    let soutenances = [];
    if (utilisateur.role === 'etudiant') {
      soutenances = await soutenancesService.listerPourEtudiant(utilisateur.id);
    } else if (utilisateur.role === 'maitre_stage') {
      soutenances = await soutenancesService.listerPourMaitreStage(utilisateur.id);
    } else if (utilisateur.role === 'encadrant') {
      soutenances = await soutenancesService.listerPourEncadrant(utilisateur.id);
    } else if (utilisateur.role === 'admin' && utilisateur.departement === 'ALL') {
      soutenances = await soutenancesService.listerPourAdminGeneral();
    } else if (utilisateur.role === 'admin') {
      soutenances = await soutenancesService.listerPourAdminDepartement(utilisateur.departement_id);
    }
    return res.json({ success: true, data: soutenances });
  } catch (err) {
    next(err);
  }
}

// GET /api/soutenances/a-planifier   (admin)
async function listerAPlanifier(req, res, next) {
  try {
    let stages;
    if (req.utilisateur.departement === 'ALL') {
      stages = await soutenancesService.listerAPlanifierGeneral();
    } else {
      stages = await soutenancesService.listerAPlanifierDepartement(req.utilisateur.departement_id);
    }
    return res.json({ success: true, data: stages });
  } catch (err) {
    next(err);
  }
}

// ===================== LES ROUTES : ÉCRITURE =====================

// POST /api/soutenances   corps : { stage_id, date, heure_debut, heure_fin, salle_id, jury: [{ nom, qualite }] }
// Les vérifications, dans cet ordre : stage_id (400), accès (404), conditions (409),
// déjà planifiée (409), champs (400), salle (400), puis la transaction (conflit de salle : 409).
async function planifier(req, res, next) {
  try {
    const corps = req.body;
    if (typeof corps.stage_id !== 'number' || !Number.isInteger(corps.stage_id) || corps.stage_id <= 0) {
      return repondreErreurValidation(res, 'Précisez le stage (stage_id).');
    }

    const stage = await trouverStageAccessible(req.utilisateur, corps.stage_id);
    if (stage === null) {
      return repondreStageIntrouvable(res);
    }

    const messageConditions = await verifierConditionsPlanification(stage);
    if (messageConditions !== null) {
      return repondreConflit(res, messageConditions);
    }

    const existante = await soutenancesService.trouverSoutenanceDuStage(stage.id);
    if (existante !== null && existante.statut !== 'annulee') {
      return repondreConflit(res, 'Une soutenance est déjà planifiée pour ce stage : modifiez-la.');
    }

    const messageCreneau = await verifierCreneau(corps);
    if (messageCreneau !== null) {
      return repondreErreurValidation(res, messageCreneau);
    }
    const salle = await soutenancesService.trouverSalle(corps.salle_id);
    if (salle === null) {
      return repondreErreurValidation(res, 'Cette salle n\'existe pas.');
    }

    const creneau = preparerCreneau(corps);
    const commentaire = 'Soutenance planifiée le ' + formaterDate(creneau.date) + ', ' + salle.nom
      + ', de ' + creneau.heureDebut + ' à ' + creneau.heureFin;
    const resultat = await soutenancesService.planifierSoutenance(stage.id, creneau, req.utilisateur.id, commentaire);

    if (resultat.resultat === 'conflit') {
      return repondreConflit(res, messageConflit(salle.nom, creneau, resultat.conflit));
    }
    if (resultat.resultat === 'deja_planifiee') {
      return repondreConflit(res, 'Une soutenance est déjà planifiée pour ce stage : modifiez-la.');
    }
    if (resultat.resultat === 'stage_non_en_cours') {
      return repondreConflit(res, 'Le stage n\'est plus en cours : la soutenance n\'a pas été planifiée.');
    }
    if (resultat.resultat === 'salle_introuvable') {
      return repondreErreurValidation(res, 'Cette salle n\'existe pas.');
    }

    // Après le COMMIT : une notification ratée n'annule jamais la planification
    const soutenance = await soutenancesService.lireSoutenance(resultat.soutenanceId);
    await prevenirEtudiantEtEncadrant(stage, soutenance, 'planifiée');
    return res.status(201).json({ success: true, data: soutenance });
  } catch (err) {
    // 23505 : deux envois en même temps pour deux salles différentes ; l'index unique (stage_id) a arrêté le second
    if (err.code === '23505') {
      return repondreConflit(res, 'Une soutenance vient d\'être planifiée pour ce stage : rechargez la page.');
    }
    next(err);
  }
}

// Lit la soutenance de l'URL et vérifie que l'admin a accès à son stage.
// Renvoie { soutenance, stage }, ou null (le contrôleur répond alors 404).
async function trouverSoutenanceAccessible(utilisateur, soutenanceId) {
  const soutenance = await soutenancesService.lireSoutenance(soutenanceId);
  if (soutenance === null) {
    return null;
  }
  const stage = await trouverStageAccessible(utilisateur, soutenance.stage_id);
  if (stage === null) {
    return null;
  }
  return { soutenance: soutenance, stage: stage };
}

// PUT /api/soutenances/:id   corps : { date, heure_debut, heure_fin, salle_id, jury: [{ nom, qualite }] }
// Seulement si la soutenance est « planifiee ».
async function modifier(req, res, next) {
  try {
    const soutenanceId = lireIdentifiantSoutenance(req);
    if (soutenanceId === null) {
      return repondreIdentifiantInvalide(res);
    }
    const trouvee = await trouverSoutenanceAccessible(req.utilisateur, soutenanceId);
    if (trouvee === null) {
      return repondreSoutenanceIntrouvable(res);
    }
    if (trouvee.soutenance.statut !== 'planifiee') {
      return repondreConflit(res, 'Seule une soutenance planifiée peut être modifiée.');
    }

    const corps = req.body;
    const messageCreneau = await verifierCreneau(corps);
    if (messageCreneau !== null) {
      return repondreErreurValidation(res, messageCreneau);
    }
    const salle = await soutenancesService.trouverSalle(corps.salle_id);
    if (salle === null) {
      return repondreErreurValidation(res, 'Cette salle n\'existe pas.');
    }

    const creneau = preparerCreneau(corps);
    const commentaire = 'Soutenance modifiée : le ' + formaterDate(creneau.date) + ', ' + salle.nom
      + ', de ' + creneau.heureDebut + ' à ' + creneau.heureFin;
    const resultat = await soutenancesService.modifierSoutenance(
      soutenanceId, trouvee.stage.id, creneau, req.utilisateur.id, commentaire
    );

    if (resultat.resultat === 'conflit') {
      return repondreConflit(res, messageConflit(salle.nom, creneau, resultat.conflit));
    }
    if (resultat.resultat === 'statut_change') {
      return repondreConflit(res, 'Cette soutenance vient de changer : rechargez la page.');
    }
    if (resultat.resultat === 'salle_introuvable') {
      return repondreErreurValidation(res, 'Cette salle n\'existe pas.');
    }

    const soutenance = await soutenancesService.lireSoutenance(soutenanceId);
    await prevenirEtudiantEtEncadrant(trouvee.stage, soutenance, 'modifiée');
    return res.json({ success: true, data: soutenance });
  } catch (err) {
    next(err);
  }
}

// PUT /api/soutenances/:id/annuler   corps : { motif? }   planifiee → annulee
async function annuler(req, res, next) {
  try {
    const soutenanceId = lireIdentifiantSoutenance(req);
    if (soutenanceId === null) {
      return repondreIdentifiantInvalide(res);
    }
    const trouvee = await trouverSoutenanceAccessible(req.utilisateur, soutenanceId);
    if (trouvee === null) {
      return repondreSoutenanceIntrouvable(res);
    }
    if (trouvee.soutenance.statut !== 'planifiee') {
      return repondreConflit(res, 'Seule une soutenance planifiée peut être annulée.');
    }
    const messageMotif = verifierMotif(req.body);
    if (messageMotif !== null) {
      return repondreErreurValidation(res, messageMotif);
    }

    const resultat = await soutenancesService.changerStatutSoutenance(
      soutenanceId, trouvee.stage.id, 'planifiee', 'annulee', false, req.utilisateur.id, lireMotif(req.body)
    );
    if (resultat.resultat !== 'ok') {
      return repondreConflit(res, 'Cette soutenance vient de changer : rechargez la page.');
    }

    // On notifie avec les infos lues AVANT l'annulation : la date, l'heure et la salle n'ont pas changé
    await prevenirEtudiantEtEncadrant(trouvee.stage, trouvee.soutenance, 'annulée');
    const soutenance = await soutenancesService.lireSoutenance(soutenanceId);
    return res.json({ success: true, data: soutenance });
  } catch (err) {
    next(err);
  }
}

// PUT /api/soutenances/:id/realiser   planifiee → realisee, refusé si la date est dans le futur
async function realiser(req, res, next) {
  try {
    const soutenanceId = lireIdentifiantSoutenance(req);
    if (soutenanceId === null) {
      return repondreIdentifiantInvalide(res);
    }
    const trouvee = await trouverSoutenanceAccessible(req.utilisateur, soutenanceId);
    if (trouvee === null) {
      return repondreSoutenanceIntrouvable(res);
    }
    if (trouvee.soutenance.statut !== 'planifiee') {
      return repondreConflit(res, 'Seule une soutenance planifiée peut être marquée comme réalisée.');
    }

    const dateDuJour = await soutenancesService.lireDateDuJour();
    if (trouvee.soutenance.date > dateDuJour) {
      return repondreConflit(res, 'Cette soutenance n\'a pas encore eu lieu : elle ne peut pas être marquée comme réalisée.');
    }

    const resultat = await soutenancesService.changerStatutSoutenance(
      soutenanceId, trouvee.stage.id, 'planifiee', 'realisee', false, req.utilisateur.id, null
    );
    if (resultat.resultat !== 'ok') {
      return repondreConflit(res, 'Cette soutenance vient de changer : rechargez la page.');
    }

    const soutenance = await soutenancesService.lireSoutenance(soutenanceId);
    return res.json({ success: true, data: soutenance });
  } catch (err) {
    next(err);
  }
}

// PUT /api/soutenances/:id/annuler-realisation   corps : { motif? }
// realisee → planifiee (marquée réalisée par erreur), tant que le stage n'est pas clôturé.
async function annulerRealisation(req, res, next) {
  try {
    const soutenanceId = lireIdentifiantSoutenance(req);
    if (soutenanceId === null) {
      return repondreIdentifiantInvalide(res);
    }
    const trouvee = await trouverSoutenanceAccessible(req.utilisateur, soutenanceId);
    if (trouvee === null) {
      return repondreSoutenanceIntrouvable(res);
    }
    if (trouvee.soutenance.statut !== 'realisee') {
      return repondreConflit(res, 'Seule une soutenance réalisée peut repasser en planifiée.');
    }
    if (trouvee.stage.statut === 'cloture') {
      return repondreConflit(res, 'Le stage est clôturé : annulez d\'abord sa clôture.');
    }
    const messageMotif = verifierMotif(req.body);
    if (messageMotif !== null) {
      return repondreErreurValidation(res, messageMotif);
    }

    const resultat = await soutenancesService.changerStatutSoutenance(
      soutenanceId, trouvee.stage.id, 'realisee', 'planifiee', true, req.utilisateur.id, lireMotif(req.body)
    );
    if (resultat.resultat === 'stage_cloture') {
      return repondreConflit(res, 'Le stage est clôturé : annulez d\'abord sa clôture.');
    }
    if (resultat.resultat !== 'ok') {
      return repondreConflit(res, 'Cette soutenance vient de changer : rechargez la page.');
    }

    const soutenance = await soutenancesService.lireSoutenance(soutenanceId);
    return res.json({ success: true, data: soutenance });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  lister,
  listerAPlanifier,
  planifier,
  modifier,
  annuler,
  realiser,
  annulerRealisation,
};