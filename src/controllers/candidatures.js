// Les candidatures : candidater avec un CV (et une lettre de motivation pour une offre), voir les siennes,
// en retirer une, ouvrir un CV ou une lettre.
// (Retenir et ne pas retenir : issue B6, dans ce même fichier.)
// Chaque fonction : lit la requête, vérifie, appelle le service, répond. Aucun SQL ici.

const fs = require("fs");
const path = require("path");
const candidaturesService = require("../services/candidatures");
const campagnesService = require("../services/campagnes");
const stagesService = require("../services/stages");
const entreprisesService = require("../services/entreprises");
const {
  notifier,
  notifierAdminsDuDepartement,
} = require("../services/notifications");
const { envoyerEmail } = require("../services/emails");
const { supprimerFichierDepose } = require("../middleware/upload");
const { texteSansLettre } = require("../services/textes");

const LONGUEUR_MAXIMALE_POSTE = 150;
const CODE_DOUBLON_SQL = "23505";

// ===================== PETITES FONCTIONS COMMUNES =====================

// Refuse la demande : supprime d'abord le fichier déjà reçu (multer l'a écrit avant d'arriver ici), puis répond.
async function refuser(req, res, statut, code, message) {
  await supprimerFichierDepose(req);
  return res
    .status(statut)
    .json({ success: false, error: { code: code, message: message } });
}

function repondreIntrouvable(res, message) {
  return res
    .status(404)
    .json({ success: false, error: { code: "INTROUVABLE", message: message } });
}

// Lit l'identifiant de l'URL. Renvoie l'entier, ou null s'il est invalide.
function lireIdentifiantDeLUrl(req) {
  const identifiant = Number(req.params.id);
  if (!Number.isInteger(identifiant) || identifiant <= 0) {
    return null;
  }
  return identifiant;
}

// Le fichier existe-t-il vraiment sur le disque ? (il peut avoir été supprimé à la main)
async function fichierExiste(chemin) {
  try {
    await fs.promises.access(chemin);
    return true;
  } catch (err) {
    return false;
  }
}

// Le chemin est-il bien DANS le dossier uploads/ ? Garde-fou : on ne sert rien d'autre.
function estDansUploads(cheminComplet) {
  return cheminComplet.startsWith(path.resolve("uploads") + path.sep);
}

// ===================== CANDIDATER =====================

// Le fichier reçu dans un champ du formulaire (uploadCandidature les range dans req.files), ou null
function lireFichierDuChamp(req, nomDuChamp) {
  if (!req.files || !req.files[nomDuChamp]) {
    return null;
  }
  return req.files[nomDuChamp][0];
}

// La lettre de motivation (décidé le 21 décembre) : facultative, PDF, et seulement pour une offre
// (pour un envoi de CV, personne n'est visé : une lettre n'a pas de destinataire). Renvoie un message d'erreur, ou null.
function verifierLettre(lettre, campagne) {
  if (lettre === null) {
    return null;
  }
  if (campagne.type !== "offre") {
    return "Pas de lettre de motivation pour un envoi de CV : déposez seulement votre CV.";
  }
  if (lettre.mimetype !== "application/pdf") {
    return "La lettre de motivation doit être un fichier PDF.";
  }
  return null;
}

// POST /api/campagnes/:id/candidatures   (étudiant ; formulaire avec les fichiers « cv » et « lettre » (facultatif))
// Les six vérifications, dans cet ordre, chacune avec un return tôt.
// Le middleware d'upload accepte aussi les images : c'est ici qu'on exige des PDF.
async function candidater(req, res, next) {
  try {
    const campagneId = lireIdentifiantDeLUrl(req);
    if (campagneId === null) {
      return refuser(
        req,
        res,
        400,
        "VALIDATION_ERROR",
        "Identifiant de campagne invalide.",
      );
    }

    // 1. La campagne existe ET l'étudiant peut la voir : sinon 404, comme un stage
    const profil = await campagnesService.trouverProfilEtudiant(
      req.utilisateur.id,
    );
    if (profil === null) {
      return refuser(
        req,
        res,
        404,
        "INTROUVABLE",
        "Cette campagne est introuvable.",
      );
    }
    const campagne = await campagnesService.trouverCampagnePourEtudiant(
      profil,
      campagneId,
    );
    if (campagne === null) {
      return refuser(
        req,
        res,
        404,
        "INTROUVABLE",
        "Cette campagne est introuvable.",
      );
    }

    // 2. Elle est ouverte aux candidatures (statut ouverte ET date limite pas passée)
    if (!campagne.ouverte_aux_candidatures) {
      return refuser(
        req,
        res,
        409,
        "CONFLIT",
        "Cette campagne n'accepte plus de candidatures.",
      );
    }

    // 3. Le CV est là, et c'est un PDF (le middleware a déjà remplacé le type annoncé par le vrai type)
    const cv = lireFichierDuChamp(req, "cv");
    const lettre = lireFichierDuChamp(req, "lettre");
    if (cv === null) {
      return refuser(
        req,
        res,
        400,
        "VALIDATION_ERROR",
        "Déposez votre CV, au format PDF (champ « cv »).",
      );
    }
    if (cv.mimetype !== "application/pdf") {
      return refuser(
        req,
        res,
        400,
        "VALIDATION_ERROR",
        "Le CV doit être un fichier PDF.",
      );
    }

    // 4. La lettre de motivation : facultative, PDF, seulement pour une offre
    const erreurLettre = verifierLettre(lettre, campagne);
    if (erreurLettre !== null) {
      return refuser(req, res, 400, "VALIDATION_ERROR", erreurLettre);
    }

    // 5. Un stage à la fois (décidé le 20 décembre) : pas de stage déclaré ou en cours, quelle que soit l'année
    const stageNonTermine = await stagesService.trouverStageNonTermine(
      req.utilisateur.id,
    );
    if (stageNonTermine !== null) {
      return refuser(
        req,
        res,
        409,
        "CONFLIT",
        "Vous avez déjà un stage en cours : vous pourrez candidater une fois qu'il sera clôturé.",
      );
    }
    // ... et pas de stage non annulé (même clôturé) pour l'année de la campagne
    const stage = await stagesService.trouverStageNonAnnule(
      req.utilisateur.id,
      campagne.annee_universitaire,
    );
    if (stage !== null) {
      return refuser(
        req,
        res,
        409,
        "CONFLIT",
        "Vous avez déjà un stage cette année.",
      );
    }

    // 6. Pas déjà une candidature vivante pour cette campagne
    const dejaCandidat = await candidaturesService.trouverCandidatureVivante(
      campagneId,
      req.utilisateur.id,
    );
    if (dejaCandidat !== null) {
      return refuser(
        req,
        res,
        409,
        "CONFLIT",
        "Vous avez déjà candidaté à cette campagne.",
      );
    }

    let candidature;
    try {
      candidature = await candidaturesService.creerCandidature(
        campagneId,
        req.utilisateur.id,
        cv,
        lettre,
      );
    } catch (err) {
      // Double clic : l'autre demande vient de passer, l'index uq_candidature_active refuse la deuxième
      if (err.code === CODE_DOUBLON_SQL) {
        return refuser(
          req,
          res,
          409,
          "CONFLIT",
          "Vous avez déjà candidaté à cette campagne.",
        );
      }
      throw err;
    }
    // Les fichiers sont enregistrés : gererErreurUpload ne doit plus jamais les supprimer
    req.files = null;

    await notifierAdminsDuDepartement(
      campagne.departement_id,
      "Nouvelle candidature de " +
        req.utilisateur.prenom +
        " " +
        req.utilisateur.nom +
        " pour « " +
        campagne.titre +
        " »",
      "admin.html#campagnes",
    );
    return res.status(201).json({ success: true, data: candidature });
  } catch (err) {
    next(err);
  }
}

// ===================== LES SIENNES, RETIRER, LE CV =====================

// GET /api/candidatures   (étudiant) : ses candidatures, les plus récentes d'abord
async function lister(req, res, next) {
  try {
    const candidatures =
      await candidaturesService.listerCandidaturesDeLEtudiant(
        req.utilisateur.id,
      );
    return res.json({ success: true, data: candidatures });
  } catch (err) {
    next(err);
  }
}

// PUT /api/candidatures/:id/retirer   (l'étudiant concerné) : envoyee ou transmise → retiree
// Il pourra recandidater à la même campagne si elle est encore ouverte.
async function retirer(req, res, next) {
  try {
    const candidatureId = lireIdentifiantDeLUrl(req);
    if (candidatureId === null) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Identifiant de candidature invalide.",
        },
      });
    }
    // 404 aussi pour la candidature de quelqu'un d'autre
    const candidature =
      await candidaturesService.trouverCandidature(candidatureId);
    if (
      candidature === null ||
      candidature.etudiant_id !== req.utilisateur.id
    ) {
      return repondreIntrouvable(res, "Cette candidature est introuvable.");
    }
    const retiree = await candidaturesService.retirerCandidature(
      candidatureId,
      req.utilisateur.id,
    );
    if (!retiree) {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message:
            "Cette candidature ne peut plus être retirée : elle est déjà décidée, retirée ou annulée.",
        },
      });
    }
    return res.json({
      success: true,
      data: { id: candidatureId, statut: "retiree" },
    });
  } catch (err) {
    next(err);
  }
}

// L'étudiant de la candidature, l'admin de son département, et l'administration générale (lecture) la voient
function peutVoirLaCandidature(utilisateur, candidature) {
  if (utilisateur.role === "etudiant") {
    return candidature.etudiant_id === utilisateur.id;
  }
  if (utilisateur.role === "admin") {
    return (
      utilisateur.departement === "ALL" ||
      utilisateur.departement_id === candidature.campagne_departement_id
    );
  }
  return false;
}

// Envoie un fichier de la candidature (son CV ou sa lettre), après les vérifications d'accès.
// Le fichier ne sort de uploads/ que par ces routes (comme controllers/documents.js).
// quelFichier : "cv" ou "lettre".
async function envoyerFichierDeLaCandidature(req, res, next, quelFichier) {
  const candidatureId = lireIdentifiantDeLUrl(req);
  if (candidatureId === null) {
    return res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Identifiant de candidature invalide.",
      },
    });
  }
  const candidature =
    await candidaturesService.trouverCandidature(candidatureId);
  if (
    candidature === null ||
    !peutVoirLaCandidature(req.utilisateur, candidature)
  ) {
    return repondreIntrouvable(res, "Cette candidature est introuvable.");
  }

  let chemin = candidature.cv_chemin;
  let nomOriginal = candidature.cv_nom_original;
  if (quelFichier === "lettre") {
    chemin = candidature.lettre_chemin;
    nomOriginal = candidature.lettre_nom_original;
  }
  // Pas de lettre déposée avec cette candidature
  if (chemin === null) {
    return repondreIntrouvable(res, "Aucune lettre de motivation pour cette candidature.");
  }

  const cheminComplet = path.resolve(chemin);
  if (!estDansUploads(cheminComplet) || !(await fichierExiste(cheminComplet))) {
    return repondreIntrouvable(res, "Ce fichier n'est plus disponible.");
  }
  // Le fichier téléchargé garde le nom que l'étudiant lui avait donné
  return res.download(cheminComplet, nomOriginal, function (err) {
    if (err && !res.headersSent) {
      next(err);
    }
  });
}

// GET /api/candidatures/:id/cv   (étudiant concerné, admin du département, administration générale)
async function telechargerCv(req, res, next) {
  try {
    return await envoyerFichierDeLaCandidature(req, res, next, "cv");
  } catch (err) {
    next(err);
  }
}

// GET /api/candidatures/:id/lettre   (mêmes personnes) : la lettre de motivation, si l'étudiant en a déposé une
async function telechargerLettre(req, res, next) {
  try {
    return await envoyerFichierDeLaCandidature(req, res, next, "lettre");
  } catch (err) {
    next(err);
  }
}

// ===================== RETENIR, NE PAS RETENIR (admin du département) =====================

function repondreErreurValidation(res, message) {
  return res.status(400).json({
    success: false,
    error: { code: "VALIDATION_ERROR", message: message },
  });
}

function repondreConflit(res, message) {
  return res
    .status(409)
    .json({ success: false, error: { code: "CONFLIT", message: message } });
}

// Charge la candidature de l'URL et sa campagne, pour une DÉCISION.
// Elle doit être d'une campagne du département de l'admin : sinon 404, comme si elle n'existait pas.
// (L'administration générale ne passe jamais ici : authentifier lui refuse déjà toute écriture.)
// Renvoie { candidature, campagne }, ou null après avoir répondu 400, 404 ou 409.
async function chargerCandidatureADecider(req, res) {
  const candidatureId = lireIdentifiantDeLUrl(req);
  if (candidatureId === null) {
    repondreErreurValidation(res, "Identifiant de candidature invalide.");
    return null;
  }
  const candidature =
    await candidaturesService.trouverCandidature(candidatureId);
  if (
    candidature === null ||
    candidature.campagne_departement_id !== req.utilisateur.departement_id
  ) {
    repondreIntrouvable(res, "Cette candidature est introuvable.");
    return null;
  }
  const campagne = await campagnesService.trouverCampagne(
    candidature.campagne_id,
  );
  return { candidature: candidature, campagne: campagne };
}

// Le poste du stage est facultatif (par défaut : le titre de la campagne) ; s'il est là, c'est du texte de 150 caractères au plus.
// Renvoie un message d'erreur, ou null.
function verifierPoste(corps) {
  if (corps.poste === undefined || corps.poste === null) {
    return null;
  }
  if (typeof corps.poste !== "string") {
    return "Le poste doit être du texte.";
  }
  if (corps.poste.trim().length > LONGUEUR_MAXIMALE_POSTE) {
    return "Le poste ne doit pas dépasser 150 caractères.";
  }
  if (texteSansLettre(corps.poste)) {
    return "Le poste doit contenir au moins une lettre.";
  }
  return null;
}

// Le poste écrit par l'admin, ou le titre de la campagne s'il n'a rien écrit
function choisirPoste(corps, campagne) {
  if (typeof corps.poste === "string" && corps.poste.trim() !== "") {
    return corps.poste.trim();
  }
  return campagne.titre;
}

// L'entreprise du stage créé (décidé le 20 décembre). Une offre : celle de la campagne, l'admin n'en choisit pas.
// Un envoi de CV n'a pas d'entreprise : l'admin choisit celle qui a retenu l'étudiant (entreprise_id), parmi
// les entreprises validées (si elle n'est pas sur la plateforme, il la crée d'abord dans l'onglet Entreprises).
// Renvoie { message } (erreur 400) ou { entreprise: { id, nom } }.
async function choisirEntrepriseDuStage(corps, campagne) {
  const aChoisi = corps.entreprise_id !== undefined && corps.entreprise_id !== null;
  if (campagne.type === "offre") {
    if (aChoisi) {
      return { message: "Une offre a déjà son entreprise : n'en choisissez pas d'autre." };
    }
    return { entreprise: { id: campagne.entreprise_id, nom: campagne.entreprise } };
  }
  if (
    typeof corps.entreprise_id !== "number" ||
    !Number.isInteger(corps.entreprise_id) ||
    corps.entreprise_id <= 0
  ) {
    return { message: "Choisissez l'entreprise qui a retenu l'étudiant." };
  }
  const entreprise = await entreprisesService.trouverEntrepriseParId(corps.entreprise_id);
  if (entreprise === null || entreprise.statut !== "validee") {
    return { message: "Choisissez une entreprise validée." };
  }
  return { entreprise: { id: entreprise.id, nom: entreprise.raison_sociale } };
}

// Le sujet et le texte de l'e-mail « vous êtes retenu(e) ». Une fonction à part : facile à relire et à changer.
function composerEmailRetenu(candidature, nomEntreprise, poste) {
  const adresse = (process.env.APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  const lignes = [
    "Bonjour " +
      candidature.etudiant_prenom +
      " " +
      candidature.etudiant_nom +
      ",",
    "",
    "Bonne nouvelle : vous êtes retenu(e) chez " +
      nomEntreprise +
      " pour le poste « " +
      poste +
      " ».",
    "",
    "Votre stage est créé sur la plateforme. Il vous reste à rédiger votre convention de stage :",
    adresse + "/etudiant.html#convention",
    "",
    "Vos autres candidatures en cours sont retirées.",
    "",
    "La plateforme des stages, Polytech Diamniadio",
  ];
  return {
    objet: "Vous êtes retenu(e) chez " + nomEntreprise,
    texte: lignes.join("\n"),
  };
}

// Après le COMMIT : la cloche, puis l'e-mail. Ni l'une ni l'autre ne bloque la décision (déjà enregistrée).
async function prevenirEtudiantRetenu(candidature, nomEntreprise, poste) {
  await notifier(
    candidature.etudiant_id,
    "Vous êtes retenu(e) chez " +
      nomEntreprise +
      " pour « " +
      poste +
      " » : votre stage est créé. Rédigez votre convention.",
    "etudiant.html#convention",
  );
  const email = composerEmailRetenu(candidature, nomEntreprise, poste);
  await envoyerEmail({
    destinataires: candidature.etudiant_email,
    objet: email.objet,
    texte: email.texte,
    texteBouton: "Rédiger ma convention",
  });
}

// PUT /api/candidatures/:id/retenir   (admin du département)
// corps : { poste } facultatif ; { entreprise_id } obligatoire pour un envoi de CV, interdit pour une offre
// Une seule transaction (services/candidatures.js) : candidature retenue, stage créé avec son historique,
// autres candidatures de l'étudiant retirées. Notification et e-mail seulement APRÈS le COMMIT.
async function retenir(req, res, next) {
  try {
    const chargement = await chargerCandidatureADecider(req, res);
    if (chargement === null) {
      return;
    }
    const candidature = chargement.candidature;
    const campagne = chargement.campagne;

    const messagePoste = verifierPoste(req.body);
    if (messagePoste !== null) {
      return repondreErreurValidation(res, messagePoste);
    }
    const poste = choisirPoste(req.body, campagne);
    const choix = await choisirEntrepriseDuStage(req.body, campagne);
    if (choix.message) {
      return repondreErreurValidation(res, choix.message);
    }

    let resultat;
    try {
      resultat = await candidaturesService.retenirCandidature(
        candidature,
        campagne,
        choix.entreprise.id,
        poste,
        req.utilisateur.id,
      );
    } catch (err) {
      // Deux stages créés en même temps pour le même étudiant : l'index uq_stage_par_annee refuse le second
      if (err.code === CODE_DOUBLON_SQL) {
        return repondreConflit(
          res,
          "Cet étudiant a déjà un stage cette année.",
        );
      }
      throw err;
    }
    if (!resultat.retenue && resultat.raison === "deja_un_stage") {
      return repondreConflit(
        res,
        "Cet étudiant a déjà un stage cette année, ou un stage qui n'est pas encore clôturé.",
      );
    }
    if (!resultat.retenue) {
      return repondreConflit(
        res,
        "Cette candidature ne peut plus être décidée : elle est déjà décidée, retirée ou annulée.",
      );
    }

    await prevenirEtudiantRetenu(candidature, choix.entreprise.nom, poste);
    return res.json({
      success: true,
      data: {
        id: candidature.id,
        statut: "retenue",
        stage_id: resultat.stageId,
      },
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/candidatures/:id/ne-pas-retenir   (admin du département)
// Pas de stage créé : un simple changement de statut, puis une notification (cloche) à l'étudiant.
async function nePasRetenir(req, res, next) {
  try {
    const chargement = await chargerCandidatureADecider(req, res);
    if (chargement === null) {
      return;
    }
    const candidature = chargement.candidature;
    const campagne = chargement.campagne;

    const refusee = await candidaturesService.refuserCandidature(
      candidature.id,
      req.utilisateur.id,
    );
    if (!refusee) {
      return repondreConflit(
        res,
        "Cette candidature ne peut plus être décidée : elle est déjà décidée, retirée ou annulée.",
      );
    }

    await notifier(
      candidature.etudiant_id,
      "Votre candidature « " +
        campagne.titre +
        " » chez " +
        campagne.entreprise +
        " n'a pas été retenue.",
      "etudiant.html#obtenir-stage",
    );
    return res.json({
      success: true,
      data: { id: candidature.id, statut: "non_retenue" },
    });
  } catch (err) {
    next(err);
  }
}
module.exports = {
  candidater,
  lister,
  retirer,
  telechargerCv,
  telechargerLettre,
  retenir,
  nePasRetenir,
};
