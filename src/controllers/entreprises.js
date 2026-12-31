// Les entreprises : rechercher, proposer (étudiant), créer, modifier, valider ou rejeter (admin),
// et lister les maîtres de stage d'une entreprise.
// Les entreprises sont communes à l'école : tout admin de département les traite (décidé le 12 décembre).
// Chaque fonction : lit la requête, vérifie, appelle le service, répond.

const entreprisesService = require('../services/entreprises');
const {
  notifier,
  notifierAdminsDuDepartement,
} = require('../services/notifications');
const { telephoneInvalide, emailInvalide, MESSAGE_TELEPHONE } = require('../services/coordonnees');
const { texteSansLettre } = require('../services/textes');

// Tailles maximales des colonnes de la table entreprises (voir db/schema.sql)
const LONGUEUR_MAX_RAISON_SOCIALE = 255;
const LONGUEUR_MAX_SECTEUR = 100;
const LONGUEUR_MAX_ADRESSE = 255;
const LONGUEUR_MAX_VILLE = 255;
const LONGUEUR_MAX_PAYS = 100;
const PAYS_PAR_DEFAUT = 'Sénégal';    // décidé le 12 décembre : un pays vide veut dire « Sénégal »
const LONGUEUR_MAX_EMAIL = 255;
const LONGUEUR_MAX_TELEPHONE = 30;
const PROPOSITIONS_EN_ATTENTE_MAXIMUM = 3;   // par étudiant (décidé le 31 décembre)

function repondreIdentifiantInvalide(res) {
  return res.status(400).json({
    success: false,
    error: {
      code: 'VALIDATION_ERROR',
      message: 'Identifiant d\'entreprise invalide.',
    },
  });
}

function repondreEntrepriseIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: {
      code: 'INTROUVABLE',
      message: 'Cette entreprise est introuvable.',
    },
  });
}

// ---------- Vérification d'une proposition ----------

// Renvoie un message d'erreur en français, ou null si les champs obligatoires sont bons
function verifierChampsObligatoires(corps) {
  if (
    typeof corps.raison_sociale !== 'string' ||
    corps.raison_sociale.trim() === ''
  ) {
    return 'La raison sociale est obligatoire.';
  }
  if (corps.raison_sociale.trim().length > LONGUEUR_MAX_RAISON_SOCIALE) {
    return 'La raison sociale est trop longue (255 caractères au maximum).';
  }
  if (texteSansLettre(corps.raison_sociale)) {
    return 'La raison sociale doit contenir au moins une lettre.';
  }
  if (
    typeof corps.secteur_activite !== 'string' ||
    corps.secteur_activite.trim() === ''
  ) {
    return 'Le secteur d\'activité est obligatoire.';
  }
  if (corps.secteur_activite.trim().length > LONGUEUR_MAX_SECTEUR) {
    return 'Le secteur d\'activité est trop long (100 caractères au maximum).';
  }
  if (texteSansLettre(corps.secteur_activite)) {
    return 'Le secteur d\'activité doit contenir au moins une lettre.';
  }
  return null;
}

// Un champ facultatif est invalide s'il est donné mais n'est pas un texte, ou s'il est trop long
function champFacultatifInvalide(valeur, longueurMaximale) {
  if (valeur === undefined || valeur === null) {
    return false;
  }
  if (typeof valeur !== 'string') {
    return true;
  }
  return valeur.trim().length > longueurMaximale;
}

// Renvoie un message d'erreur en français, ou null si les champs facultatifs sont bons
function verifierChampsFacultatifs(corps) {
  if (champFacultatifInvalide(corps.adresse, LONGUEUR_MAX_ADRESSE)) {
    return 'L\'adresse doit être un texte de 255 caractères au maximum.';
  }
  if (champFacultatifInvalide(corps.ville, LONGUEUR_MAX_VILLE)) {
    return 'La ville doit être un texte de 255 caractères au maximum.';
  }
  if (texteSansLettre(corps.ville)) {
    return 'La ville doit contenir au moins une lettre.';
  }
  if (champFacultatifInvalide(corps.pays, LONGUEUR_MAX_PAYS)) {
    return 'Le pays doit être un texte de 100 caractères au maximum.';
  }
  if (texteSansLettre(corps.pays)) {
    return 'Le pays doit contenir au moins une lettre.';
  }
  if (champFacultatifInvalide(corps.email, LONGUEUR_MAX_EMAIL)) {
    return 'L\'email doit être un texte de 255 caractères au maximum.';
  }
  if (
    typeof corps.email === 'string' &&
    corps.email.trim() !== '' &&
    emailInvalide(corps.email)
  ) {
    return 'L\'email de l\'entreprise n\'est pas valide.';
  }
  if (champFacultatifInvalide(corps.telephone, LONGUEUR_MAX_TELEPHONE)) {
    return 'Le téléphone doit être un texte de 30 caractères au maximum.';
  }
  if (telephoneInvalide(corps.telephone)) {
    return MESSAGE_TELEPHONE;
  }
  return null;
}

// Un texte facultatif vide ou absent devient null (la colonne reste vide en base)
function nettoyerTexteFacultatif(valeur) {
  if (typeof valeur === 'string' && valeur.trim() !== '') {
    return valeur.trim();
  }
  return null;
}

// ---------- Les routes ----------

// GET /api/entreprises?recherche=texte
// Les entreprises validées ; le paramètre « recherche » est facultatif.
async function lister(req, res, next) {
  try {
    const recherche = req.query.recherche;
    // ?recherche=a&recherche=b donnerait un tableau : on le refuse
    if (recherche !== undefined && typeof recherche !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Le texte de recherche est invalide.',
        },
      });
    }

    let entreprises;
    if (recherche === undefined || recherche.trim() === '') {
      entreprises = await entreprisesService.listerEntreprisesValidees();
    } else {
      entreprises = await entreprisesService.rechercherEntreprisesValidees(
        recherche.trim(),
      );
    }
    return res.json({ success: true, data: entreprises });
  } catch (err) {
    next(err);
  }
}

// GET /api/entreprises/a-valider   (admin)
// Tous les admins voient toutes les propositions : les entreprises sont communes à l'école.
async function listerAValider(req, res, next) {
  try {
    const entreprises = await entreprisesService.listerEntreprisesAValider();
    return res.json({ success: true, data: entreprises });
  } catch (err) {
    next(err);
  }
}

// Les champs du corps, vérifiés puis nettoyés. Sert à la création et à la modification.
function preparerDonnees(corps) {
  return {
    raisonSociale: corps.raison_sociale.trim(),
    secteurActivite: corps.secteur_activite.trim(),
    adresse: nettoyerTexteFacultatif(corps.adresse),
    ville: nettoyerTexteFacultatif(corps.ville),
    pays: nettoyerTexteFacultatif(corps.pays) || PAYS_PAR_DEFAUT,
    email: nettoyerTexteFacultatif(corps.email),
    telephone: nettoyerTexteFacultatif(corps.telephone),
  };
}

// POST /api/entreprises   (étudiant, admin)
// corps : { raison_sociale, secteur_activite, adresse, ville, pays, email, telephone }
// Pays facultatif : « Sénégal » s'il est vide (stages à l'étranger, décidé le 12 décembre).
// Étudiant : l'entreprise est « à valider » et les admins de son département sont prévenus.
// Admin : il la crée directement validée (entreprise partenaire, par exemple).
// Doublon : on prévient mais on crée quand même l'entreprise (l'admin tranchera).
async function proposer(req, res, next) {
  try {
    const messageErreur =
      verifierChampsObligatoires(req.body) ||
      verifierChampsFacultatifs(req.body);
    if (messageErreur) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: messageErreur },
      });
    }
    const donnees = preparerDonnees(req.body);

    // On cherche les doublons AVANT d'insérer, sinon la nouvelle entreprise se trouverait elle-même
    const entreprisesSimilaires =
      await entreprisesService.trouverEntreprisesParNom(donnees.raisonSociale);
    let entreprise;
    if (req.utilisateur.role === 'admin') {
      entreprise = await entreprisesService.creerEntrepriseValidee(donnees, req.utilisateur.id);
    } else {
      entreprise = await entreprisesService.proposerEntreprise(
        donnees,
        req.utilisateur.id,
        PROPOSITIONS_EN_ATTENTE_MAXIMUM,
      );
    }
    if (entreprise === null) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'CONFLIT',
          message: `Vous avez déjà ${PROPOSITIONS_EN_ATTENTE_MAXIMUM} entreprises en attente de validation. Attendez la réponse de l'administration.`,
        },
      });
    }

    if (entreprise.statut === 'a_valider') {
      const etudiant = req.utilisateur;
      await notifierAdminsDuDepartement(
        etudiant.departement_id,
        `${etudiant.prenom} ${etudiant.nom} a proposé une nouvelle entreprise : ${entreprise.raison_sociale} (à valider).`,
        'admin.html#entreprises',
      );
    }

    return res.status(201).json({
      success: true,
      data: {
        entreprise: entreprise,
        entreprisesSimilaires: entreprisesSimilaires,
      },
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/entreprises/:id   (admin)
// Corrige les informations d'une entreprise, quel que soit son statut. Mêmes vérifications qu'à la création.
// Doublon : on prévient (les autres entreprises du même nom), mais on enregistre quand même.
async function modifier(req, res, next) {
  try {
    const entrepriseId = Number(req.params.id);
    if (!Number.isInteger(entrepriseId) || entrepriseId <= 0) {
      return repondreIdentifiantInvalide(res);
    }
    const messageErreur =
      verifierChampsObligatoires(req.body) ||
      verifierChampsFacultatifs(req.body);
    if (messageErreur) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: messageErreur },
      });
    }
    const donnees = preparerDonnees(req.body);

    const entreprise = await entreprisesService.modifierEntreprise(entrepriseId, donnees);
    if (!entreprise) {
      return repondreEntrepriseIntrouvable(res);
    }

    // L'entreprise elle-même porte ce nom : on la retire de la liste des doublons
    const memesNoms = await entreprisesService.trouverEntreprisesParNom(donnees.raisonSociale);
    const entreprisesSimilaires = memesNoms.filter((autre) => autre.id !== entrepriseId);

    return res.json({
      success: true,
      data: { entreprise: entreprise, entreprisesSimilaires: entreprisesSimilaires },
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/entreprises/:id/valider   (admin)
async function valider(req, res, next) {
  try {
    const entrepriseId = Number(req.params.id);
    if (!Number.isInteger(entrepriseId) || entrepriseId <= 0) {
      return repondreIdentifiantInvalide(res);
    }

    const entreprise =
      await entreprisesService.trouverEntrepriseParId(entrepriseId);
    if (!entreprise) {
      return repondreEntrepriseIntrouvable(res);
    }
    if (entreprise.statut !== 'a_valider') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'CONFLIT',
          message: 'Cette entreprise n\'est pas en attente de validation.',
        },
      });
    }

    // Si le statut a changé entre-temps, le service renvoie null
    const entrepriseValidee =
      await entreprisesService.validerEntreprise(entrepriseId);
    if (!entrepriseValidee) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'CONFLIT',
          message: 'Cette entreprise n\'est pas en attente de validation.',
        },
      });
    }

    // L'étudiant qui l'a proposée est prévenu (proposee_par vaut NULL s'il a été supprimé)
    if (entreprise.proposee_par) {
      await notifier(
        entreprise.proposee_par,
        `L'entreprise ${entreprise.raison_sociale} a été validée.`,
        'etudiant.html#obtenir-stage',
      );
    }

    return res.json({ success: true, data: entrepriseValidee });
  } catch (err) {
    next(err);
  }
}

// PUT /api/entreprises/:id/rejeter   (admin)
async function rejeter(req, res, next) {
  try {
    const entrepriseId = Number(req.params.id);
    if (!Number.isInteger(entrepriseId) || entrepriseId <= 0) {
      return repondreIdentifiantInvalide(res);
    }

    const entreprise =
      await entreprisesService.trouverEntrepriseParId(entrepriseId);
    if (!entreprise) {
      return repondreEntrepriseIntrouvable(res);
    }
    if (entreprise.statut !== 'a_valider') {
      return res.status(409).json({
        success: false,
        error: {
          code: 'CONFLIT',
          message: 'Cette entreprise n\'est pas en attente de validation.',
        },
      });
    }

    const entrepriseRejetee =
      await entreprisesService.rejeterEntreprise(entrepriseId);
    if (!entrepriseRejetee) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'CONFLIT',
          message: 'Cette entreprise n\'est pas en attente de validation.',
        },
      });
    }

    if (entreprise.proposee_par) {
      await notifier(
        entreprise.proposee_par,
        `L'entreprise ${entreprise.raison_sociale} a été rejetée.`,
        'etudiant.html#obtenir-stage',
      );
    }

    return res.json({ success: true, data: entrepriseRejetee });
  } catch (err) {
    next(err);
  }
}

// GET /api/entreprises/:id/maitres-stage   (étudiant, admin)
// Sert au formulaire de déclaration : l'étudiant choisit son maître de stage parmi les comptes existants.
async function listerMaitresStage(req, res, next) {
  try {
    const entrepriseId = Number(req.params.id);
    if (!Number.isInteger(entrepriseId) || entrepriseId <= 0) {
      return repondreIdentifiantInvalide(res);
    }

    const entreprise =
      await entreprisesService.trouverEntrepriseParId(entrepriseId);
    if (!entreprise) {
      return repondreEntrepriseIntrouvable(res);
    }

    const maitresStage =
      await entreprisesService.listerMaitresStageActifs(entrepriseId);
    return res.json({ success: true, data: maitresStage });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  lister,
  listerAValider,
  proposer,
  modifier,
  valider,
  rejeter,
  listerMaitresStage,
};
