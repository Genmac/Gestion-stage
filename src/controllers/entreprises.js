// Les entreprises : rechercher, proposer (étudiant), valider ou rejeter (admin),
// et lister les maîtres de stage d'une entreprise.
// Chaque fonction : lit la requête, vérifie, appelle le service, répond.

const entreprisesService = require('../services/entreprises');
const {
  notifier,
  notifierAdminsDuDepartement,
} = require('../services/notifications');

// Tailles maximales des colonnes de la table entreprises (voir db/schema.sql)
const LONGUEUR_MAX_RAISON_SOCIALE = 255;
const LONGUEUR_MAX_SECTEUR = 100;
const LONGUEUR_MAX_ADRESSE = 255;
const LONGUEUR_MAX_VILLE = 255;
const LONGUEUR_MAX_EMAIL = 255;
const LONGUEUR_MAX_TELEPHONE = 30;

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
  if (
    typeof corps.secteur_activite !== 'string' ||
    corps.secteur_activite.trim() === ''
  ) {
    return 'Le secteur d\'activité est obligatoire.';
  }
  if (corps.secteur_activite.trim().length > LONGUEUR_MAX_SECTEUR) {
    return 'Le secteur d\'activité est trop long (100 caractères au maximum).';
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
  if (champFacultatifInvalide(corps.email, LONGUEUR_MAX_EMAIL)) {
    return 'L\'email doit être un texte de 255 caractères au maximum.';
  }
  if (
    typeof corps.email === 'string' &&
    corps.email.trim() !== '' &&
    !corps.email.includes('@')
  ) {
    return 'L\'email de l\'entreprise n\'est pas valide.';
  }
  if (champFacultatifInvalide(corps.telephone, LONGUEUR_MAX_TELEPHONE)) {
    return 'Le téléphone doit être un texte de 30 caractères au maximum.';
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
// L'admin « ALL » voit tout ; un admin de département voit les propositions de ses étudiants.
async function listerAValider(req, res, next) {
  try {
    let entreprises;
    if (req.utilisateur.departement === 'ALL') {
      entreprises = await entreprisesService.listerEntreprisesAValider();
    } else {
      entreprises =
        await entreprisesService.listerEntreprisesAValiderDuDepartement(
          req.utilisateur.departement_id,
        );
    }
    return res.json({ success: true, data: entreprises });
  } catch (err) {
    next(err);
  }
}

// POST /api/entreprises   (étudiant)
// corps : { raison_sociale, secteur_activite, adresse, ville, email, telephone }
// Doublon : on prévient l'étudiant mais on crée quand même l'entreprise (l'admin tranchera).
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

    const donnees = {
      raisonSociale: req.body.raison_sociale.trim(),
      secteurActivite: req.body.secteur_activite.trim(),
      adresse: nettoyerTexteFacultatif(req.body.adresse),
      ville: nettoyerTexteFacultatif(req.body.ville),
      email: nettoyerTexteFacultatif(req.body.email),
      telephone: nettoyerTexteFacultatif(req.body.telephone),
    };

    // On cherche les doublons AVANT d'insérer, sinon la nouvelle entreprise se trouverait elle-même
    const entreprisesSimilaires =
      await entreprisesService.trouverEntreprisesParNom(donnees.raisonSociale);
    const entreprise = await entreprisesService.creerEntreprise(
      donnees,
      req.utilisateur.id,
    );

    const etudiant = req.utilisateur;
    await notifierAdminsDuDepartement(
      etudiant.departement_id,
      `${etudiant.prenom} ${etudiant.nom} a proposé une nouvelle entreprise : ${entreprise.raison_sociale} (à valider).`,
      'admin.html#entreprises',
    );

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

// Trouve l'entreprise que cet admin a le droit de traiter.
// Admin « ALL » : n'importe laquelle. Admin de département : seulement celles proposées par ses étudiants.
// Renvoie null si elle n'existe pas ou si l'admin n'a pas le droit (le contrôleur répond 404).
async function trouverEntrepriseTraitable(utilisateur, entrepriseId) {
  if (utilisateur.departement === 'ALL') {
    return entreprisesService.trouverEntrepriseParId(entrepriseId);
  }
  return entreprisesService.trouverEntrepriseProposeeDansDepartement(
    entrepriseId,
    utilisateur.departement_id,
  );
}

// PUT /api/entreprises/:id/valider   (admin)
async function valider(req, res, next) {
  try {
    const entrepriseId = Number(req.params.id);
    if (!Number.isInteger(entrepriseId) || entrepriseId <= 0) {
      return repondreIdentifiantInvalide(res);
    }

    const entreprise = await trouverEntrepriseTraitable(
      req.utilisateur,
      entrepriseId,
    );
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

    const entreprise = await trouverEntrepriseTraitable(
      req.utilisateur,
      entrepriseId,
    );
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
  valider,
  rejeter,
  listerMaitresStage,
};
