// src/controllers/utilisateurs.js
// La gestion des comptes par les admins : lister, voir, créer avec le profil, modifier, changer le rôle,
// activer / désactiver, réinitialiser le mot de passe. Les routes sont réservées aux admins (exigerRole) ;
// ici, on vérifie en plus que le compte est dans la portée de l'admin (services/utilisateurs.js).
// Pas de suppression de compte : on désactive (une suppression effacerait les stages liés, par ON DELETE CASCADE).

const utilisateursService = require("../services/utilisateurs");
const {
  genererMotDePasseProvisoire,
  calculerEmpreinte,
} = require("../services/mots-de-passe");
const pages = require("../services/pages");
const emailsAcces = require("../services/emails-acces");
const {
  telephoneInvalide,
  emailInvalide,
  MESSAGE_TELEPHONE,
} = require("../services/coordonnees");
const {
  nomDePersonneInvalide,
  texteSansLettre,
} = require("../services/textes");

const ROLES = ["etudiant", "encadrant", "maitre_stage", "admin"];
const STATUTS = ["actif", "desactive"];
// Les niveaux possibles d'un étudiant. Même liste dans la page (public/js/admin/utilisateurs.js) : à changer ensemble.
const NIVEAUX_ETUDIANT = ["L1", "L2", "L3", "M1", "M2"];

// ---------- Réponses d'erreur ----------

function repondreValidation(res, message) {
  return res.status(400).json({
    success: false,
    error: { code: "VALIDATION_ERROR", message: message },
  });
}

function repondreIntrouvable(res) {
  return res.status(404).json({
    success: false,
    error: { code: "INTROUVABLE", message: "Compte introuvable." },
  });
}

function repondreConflit(res, message) {
  return res
    .status(409)
    .json({ success: false, error: { code: "CONFLIT", message: message } });
}

// Une erreur 23505 de PostgreSQL = une valeur UNIQUE déjà prise. Le nom de la contrainte dit laquelle.
function messageDoublon(err) {
  if (err.constraint === "etudiants_code_permanent_key") {
    return "Ce code permanent est déjà utilisé par un autre étudiant.";
  }
  return "Cet email est déjà utilisé par un autre compte.";
}

// ---------- Lecture des champs ----------

function lireId(req) {
  return Number(req.params.id);
}

function idEstValide(id) {
  return Number.isInteger(id) && id > 0;
}

// Un texte facultatif vide ou absent devient null (la colonne reste vide)
function texteOuNull(valeur) {
  if (typeof valeur === "string" && valeur.trim() !== "") {
    return valeur.trim();
  }
  return null;
}

// Un champ obligatoire : un texte non vide d'au plus « longueurMaximale » caractères
function texteObligatoireInvalide(valeur, longueurMaximale) {
  return (
    typeof valeur !== "string" ||
    valeur.trim() === "" ||
    valeur.trim().length > longueurMaximale
  );
}

// Le code permanent d'un étudiant de Polytech (décidé le 21 décembre, à la place du « matricule ») :
// exactement 6 chiffres, dont le premier est le numéro de la promo, donc jamais 0. Ex. 501699 (promo 5).
// L'expression régulière se lit : début (^), un chiffre de 1 à 9, puis cinq chiffres de 0 à 9, fin ($).
function codePermanentInvalide(valeur) {
  if (typeof valeur !== "string") {
    return true;
  }
  return !/^[1-9][0-9]{5}$/.test(valeur.trim());
}

// Un champ facultatif : absent, null, ou un texte d'au plus « longueurMaximale » caractères
function texteFacultatifInvalide(valeur, longueurMaximale) {
  if (valeur === undefined || valeur === null) {
    return false;
  }
  return typeof valeur !== "string" || valeur.trim().length > longueurMaximale;
}

// Le niveau est facultatif (absent, null ou vide) ; sinon il vient de la liste. On le vérifie ici même si la page
// propose une liste déroulante : n'importe qui peut la modifier avec l'inspecteur du navigateur.
function niveauInvalide(valeur) {
  if (valeur === undefined || valeur === null || valeur === "") {
    return false;
  }
  return !NIVEAUX_ETUDIANT.includes(valeur);
}

// ---------- Identité (nom, prénom, email, téléphone) ----------

function verifierIdentite(corps) {
  if (texteObligatoireInvalide(corps.nom, 100)) {
    return "Le nom est obligatoire (100 caractères au maximum).";
  }
  if (texteObligatoireInvalide(corps.prenom, 100)) {
    return "Le prénom est obligatoire (100 caractères au maximum).";
  }
  if (nomDePersonneInvalide(corps.nom) || nomDePersonneInvalide(corps.prenom)) {
    return "Le nom et le prénom ne doivent contenir ni chiffre ni symbole.";
  }
  if (
    texteObligatoireInvalide(corps.email, 255) ||
    emailInvalide(corps.email)
  ) {
    return "L'email est obligatoire et doit être valide.";
  }
  if (texteFacultatifInvalide(corps.telephone, 30)) {
    return "Le téléphone doit être un texte de 30 caractères au maximum.";
  }
  if (telephoneInvalide(corps.telephone)) {
    return MESSAGE_TELEPHONE;
  }
  return null;
}

// Les emails sont enregistrés en minuscules : la connexion les cherche en minuscules
function lireIdentite(corps) {
  return {
    nom: corps.nom.trim(),
    prenom: corps.prenom.trim(),
    email: corps.email.trim().toLowerCase(),
    telephone: texteOuNull(corps.telephone),
  };
}

// ---------- Profil (selon le rôle) ----------

function verifierProfil(role, corps) {
  if (role === "etudiant") {
    if (codePermanentInvalide(corps.code_permanent)) {
      return "Le code permanent est obligatoire pour un étudiant : 6 chiffres, le premier (la promo) n'est pas 0 (ex. 501699).";
    }
    if (texteFacultatifInvalide(corps.filiere, 100)) {
      return "La filière doit être un texte de 100 caractères au maximum.";
    }
    if (texteSansLettre(corps.filiere)) {
      return "La filière doit contenir au moins une lettre.";
    }
    if (niveauInvalide(corps.niveau)) {
      return "Le niveau doit être l'un de ceux-ci : " + NIVEAUX_ETUDIANT.join(", ") + ".";
    }
  }
  if (role === "encadrant") {
    if (texteFacultatifInvalide(corps.specialite, 100)) {
      return "La spécialité doit être un texte de 100 caractères au maximum.";
    }
    if (texteSansLettre(corps.specialite)) {
      return "La spécialité doit contenir au moins une lettre.";
    }
  }
  if (role === "maitre_stage") {
    if (!idEstValide(corps.entreprise_id)) {
      return "L'entreprise est obligatoire pour un maître de stage.";
    }
    if (texteFacultatifInvalide(corps.fonction, 100)) {
      return "La fonction doit être un texte de 100 caractères au maximum.";
    }
    if (texteSansLettre(corps.fonction)) {
      return "La fonction doit contenir au moins une lettre.";
    }
  }
  return null;
}

// Les champs du profil, prêts pour la base (les champs des autres profils sont ignorés)
function lireProfil(corps) {
  return {
    code_permanent: texteOuNull(corps.code_permanent),
    filiere: texteOuNull(corps.filiere),
    niveau: texteOuNull(corps.niveau),
    specialite: texteOuNull(corps.specialite),
    entreprise_id: corps.entreprise_id,
    fonction: texteOuNull(corps.fonction),
  };
}

// Un maître de stage est rattaché à une entreprise qui existe et qui est validée
async function verifierEntreprise(role, profil) {
  if (role !== "maitre_stage") {
    return null;
  }
  const entreprise = await utilisateursService.trouverEntreprise(
    profil.entreprise_id,
  );
  if (!entreprise || entreprise.statut !== "validee") {
    return "Cette entreprise n'existe pas ou n'est pas encore validée.";
  }
  return null;
}

// ---------- Département ----------
// Renvoie { departementId } ou { erreur } (un message).
//   maître de stage        → pas de département
//   admin d'un département → toujours SON département (imposé, pas choisi)
//   admin « ALL »          → le departement_id envoyé ; « ALL » réservé aux comptes admin
async function choisirDepartement(admin, role, corps) {
  if (role === "maitre_stage") {
    return { departementId: null };
  }
  if (!utilisateursService.estAdminGeneral(admin)) {
    return { departementId: admin.departement_id };
  }
  if (!idEstValide(corps.departement_id)) {
    return { erreur: "Le département est obligatoire." };
  }
  const departement = await utilisateursService.trouverDepartement(
    corps.departement_id,
  );
  if (!departement) {
    return { erreur: "Ce département n'existe pas." };
  }
  if (departement.nom === "ALL" && role !== "admin") {
    return {
      erreur: "Seul un compte admin peut être rattaché à toute l'école.",
    };
  }
  return { departementId: departement.id };
}

// ---------- Les routes ----------

// Une page de comptes : { comptes, total, page, par_page }. Le filtre « Département » (departement_id)
// ne sert qu'à l'administration générale ; un admin de département reste dans sa portée.
async function listerUnePage(req, res, filtres) {
  const choixPage = pages.lireNumeroDePage(req.query.page);
  if (choixPage.message !== undefined) {
    return repondreValidation(res, choixPage.message);
  }
  const choixDepartement = await pages.choisirDepartementDuFiltre(
    req.utilisateur,
    req.query.departement_id,
  );
  if (choixDepartement.message !== undefined) {
    return repondreValidation(res, choixDepartement.message);
  }
  const recherche = {
    portee: null,
    departementChoisi: null,
    role: filtres.role,
    statut: filtres.statut,
    recherche: filtres.recherche,
  };
  if (utilisateursService.estAdminGeneral(req.utilisateur)) {
    recherche.departementChoisi = choixDepartement.departementId;
  } else {
    recherche.portee = req.utilisateur.departement_id;
  }
  const total = await utilisateursService.compterComptes(recherche);
  const comptes = await utilisateursService.listerPageDeComptes(
    recherche,
    pages.ELEMENTS_PAR_PAGE,
    pages.calculerDecalage(choixPage.page),
  );
  return res.json({
    success: true,
    data: {
      comptes: comptes,
      total: total,
      page: choixPage.page,
      par_page: pages.ELEMENTS_PAR_PAGE,
    },
  });
}

// GET /api/utilisateurs?role=etudiant&statut=actif&recherche=faye   (les trois filtres sont facultatifs)
// Avec ?page=1 (et departement_id pour l'administration générale) : une page de 50, voir listerUnePage.
async function lister(req, res, next) {
  try {
    const role = texteOuNull(req.query.role);
    const statut = texteOuNull(req.query.statut);
    const recherche = texteOuNull(req.query.recherche);
    if (role !== null && !ROLES.includes(role)) {
      return repondreValidation(res, "Rôle inconnu.");
    }
    if (statut !== null && !STATUTS.includes(statut)) {
      return repondreValidation(res, "Statut inconnu (actif ou desactive).");
    }

    // ILIKE '%faye%' : contient « faye », sans tenir compte des majuscules
    const filtres = { role: role, statut: statut, recherche: null };
    if (recherche !== null) {
      filtres.recherche = "%" + recherche + "%";
    }

    // Avec ?page= : l'onglet Utilisateurs, découpé en pages de 50 (voir listerUnePage)
    if (req.query.page !== undefined) {
      return listerUnePage(req, res, filtres);
    }

    let comptes;
    if (utilisateursService.estAdminGeneral(req.utilisateur)) {
      comptes = await utilisateursService.listerTousLesComptes(filtres);
    } else {
      comptes = await utilisateursService.listerComptesDuDepartement(
        req.utilisateur.departement_id,
        filtres,
      );
    }
    return res.json({ success: true, data: comptes });
  } catch (err) {
    next(err);
  }
}

// GET /api/utilisateurs/:id
async function detail(req, res, next) {
  try {
    const compteId = lireId(req);
    if (!idEstValide(compteId)) {
      return repondreValidation(res, "Identifiant de compte invalide.");
    }
    const compte = await utilisateursService.trouverCompteGerable(
      req.utilisateur,
      compteId,
    );
    if (!compte) {
      return repondreIntrouvable(res);
    }
    return res.json({ success: true, data: compte });
  } catch (err) {
    next(err);
  }
}

// POST /api/utilisateurs
// corps : { nom, prenom, email, telephone?, role, departement_id? (admin ALL), + champs du profil }
// Réponse 201 : le compte et son mot de passe provisoire, renvoyé UNE SEULE FOIS (il n'est gardé qu'en hash).
async function creer(req, res, next) {
  try {
    const corps = req.body;
    const admin = req.utilisateur;

    const erreurIdentite = verifierIdentite(corps);
    if (erreurIdentite) {
      return repondreValidation(res, erreurIdentite);
    }
    if (!ROLES.includes(corps.role)) {
      return repondreValidation(
        res,
        "Le rôle est obligatoire (etudiant, encadrant, maitre_stage ou admin).",
      );
    }
    const erreurProfil = verifierProfil(corps.role, corps);
    if (erreurProfil) {
      return repondreValidation(res, erreurProfil);
    }
    const profil = lireProfil(corps);
    const erreurEntreprise = await verifierEntreprise(corps.role, profil);
    if (erreurEntreprise) {
      return repondreValidation(res, erreurEntreprise);
    }
    const choix = await choisirDepartement(admin, corps.role, corps);
    if (choix.erreur) {
      return repondreValidation(res, choix.erreur);
    }

    const motDePasseProvisoire = genererMotDePasseProvisoire();
    const empreinte = await calculerEmpreinte(motDePasseProvisoire);
    let compteId;
    try {
      compteId = await utilisateursService.creerCompte(
        lireIdentite(corps),
        corps.role,
        choix.departementId,
        profil,
        empreinte,
      );
    } catch (err) {
      if (err.code === "23505") {
        return repondreConflit(res, messageDoublon(err));
      }
      throw err;
    }

    // L'e-mail des accès part APRÈS la création (jamais bloquant). Le mot de passe reste dans la réponse :
    // l'admin le voit une fois, au cas où l'e-mail n'arrive pas.
    const accesEnvoyes = await emailsAcces.envoyerAcces(
      compteId,
      lireIdentite(corps),
      motDePasseProvisoire,
    );

    // Relu sans vérifier la portée : un admin de département peut créer un admin qu'il ne gère pas ensuite
    const compte = await utilisateursService.trouverCompteParId(compteId);
    return res.status(201).json({
      success: true,
      data: {
        utilisateur: compte,
        mot_de_passe_provisoire: motDePasseProvisoire,
        acces_envoyes: accesEnvoyes,
      },
    });
  } catch (err) {
    next(err);
  }
}

// Le département envoyé dans une modification : renvoie { departementId } ou { erreur, statut }.
// On ne change le département que d'un étudiant, seulement par l'admin « ALL » (un admin de département
// ne fait pas sortir un étudiant de sa portée), et pas pendant un stage déclaré ou en cours.
async function choisirNouveauDepartement(admin, compte, corps) {
  if (
    corps.departement_id === undefined ||
    corps.departement_id === compte.departement_id
  ) {
    return { departementId: compte.departement_id };
  }
  if (
    compte.role !== "etudiant" ||
    !utilisateursService.estAdminGeneral(admin)
  ) {
    return {
      statut: 400,
      erreur:
        "Seule l'administration de toute l'école peut changer le département, et seulement d'un étudiant.",
    };
  }
  const departement = await utilisateursService.trouverDepartement(
    corps.departement_id,
  );
  if (!departement || departement.nom === "ALL") {
    return { statut: 400, erreur: "Ce département n'existe pas." };
  }
  if (await utilisateursService.etudiantAUnStageActif(compte.id)) {
    return {
      statut: 409,
      erreur:
        "L'étudiant a un stage déclaré ou en cours : son département ne peut pas changer maintenant.",
    };
  }
  return { departementId: departement.id };
}

// PUT /api/utilisateurs/:id
// corps : { nom, prenom, email, telephone?, departement_id? (étudiant, admin ALL), + champs du profil actuel }
// Toute la fiche est renvoyée par le formulaire : les champs absents du profil deviennent vides.
async function modifier(req, res, next) {
  try {
    const compteId = lireId(req);
    if (!idEstValide(compteId)) {
      return repondreValidation(res, "Identifiant de compte invalide.");
    }
    const compte = await utilisateursService.trouverCompteGerable(
      req.utilisateur,
      compteId,
    );
    if (!compte) {
      return repondreIntrouvable(res);
    }

    const corps = req.body;
    const erreurIdentite = verifierIdentite(corps);
    if (erreurIdentite) {
      return repondreValidation(res, erreurIdentite);
    }
    const erreurProfil = verifierProfil(compte.role, corps);
    if (erreurProfil) {
      return repondreValidation(res, erreurProfil);
    }
    const profil = lireProfil(corps);
    const erreurEntreprise = await verifierEntreprise(compte.role, profil);
    if (erreurEntreprise) {
      return repondreValidation(res, erreurEntreprise);
    }
    const choix = await choisirNouveauDepartement(
      req.utilisateur,
      compte,
      corps,
    );
    if (choix.erreur && choix.statut === 409) {
      return repondreConflit(res, choix.erreur);
    }
    if (choix.erreur) {
      return repondreValidation(res, choix.erreur);
    }

    try {
      await utilisateursService.modifierCompte(
        compteId,
        compte.role,
        lireIdentite(corps),
        choix.departementId,
        profil,
      );
    } catch (err) {
      if (err.code === "23505") {
        return repondreConflit(res, messageDoublon(err));
      }
      throw err;
    }
    const compteModifie = await utilisateursService.trouverCompteGerable(
      req.utilisateur,
      compteId,
    );
    return res.json({ success: true, data: compteModifie });
  } catch (err) {
    next(err);
  }
}

// PUT /api/utilisateurs/:id/role
// corps : { role, departement_id? (admin ALL), + champs du nouveau profil }
// Pour corriger une erreur de création : seulement si le compte n'est lié à aucun stage.
async function changerRole(req, res, next) {
  try {
    const compteId = lireId(req);
    if (!idEstValide(compteId)) {
      return repondreValidation(res, "Identifiant de compte invalide.");
    }
    const admin = req.utilisateur;
    const compte = await utilisateursService.trouverCompteGerable(
      admin,
      compteId,
    );
    if (!compte) {
      return repondreIntrouvable(res);
    }
    if (compte.id === admin.id) {
      return repondreConflit(
        res,
        "Vous ne pouvez pas changer votre propre rôle.",
      );
    }

    const corps = req.body;
    if (!ROLES.includes(corps.role)) {
      return repondreValidation(
        res,
        "Le rôle est obligatoire (etudiant, encadrant, maitre_stage ou admin).",
      );
    }
    if (corps.role === compte.role) {
      return repondreValidation(res, "Le compte a déjà ce rôle.");
    }
    // Un admin de département crée un admin, mais ne transforme pas un compte en admin (décidé le 7 décembre)
    if (corps.role === "admin" && !utilisateursService.estAdminGeneral(admin)) {
      return res.status(403).json({
        success: false,
        error: {
          code: "ACCES_REFUSE",
          message:
            "Seule l'administration de toute l'école peut donner le rôle admin à un compte existant.",
        },
      });
    }
    const erreurProfil = verifierProfil(corps.role, corps);
    if (erreurProfil) {
      return repondreValidation(res, erreurProfil);
    }
    const profil = lireProfil(corps);
    const erreurEntreprise = await verifierEntreprise(corps.role, profil);
    if (erreurEntreprise) {
      return repondreValidation(res, erreurEntreprise);
    }
    const choix = await choisirDepartement(admin, corps.role, corps);
    if (choix.erreur) {
      return repondreValidation(res, choix.erreur);
    }

    let roleChange;
    try {
      roleChange = await utilisateursService.changerRoleCompte(
        compteId,
        corps.role,
        choix.departementId,
        profil,
      );
    } catch (err) {
      if (err.code === "23505") {
        return repondreConflit(res, messageDoublon(err));
      }
      throw err;
    }
    if (!roleChange) {
      return repondreConflit(
        res,
        "Ce compte est lié à un stage : son rôle ne peut plus changer. Désactivez-le et créez un nouveau compte.",
      );
    }
    const compteModifie = await utilisateursService.trouverCompteGerable(
      admin,
      compteId,
    );
    return res.json({ success: true, data: compteModifie });
  } catch (err) {
    next(err);
  }
}

// PUT /api/utilisateurs/:id/activer
async function activer(req, res, next) {
  try {
    const compteId = lireId(req);
    if (!idEstValide(compteId)) {
      return repondreValidation(res, "Identifiant de compte invalide.");
    }
    const compte = await utilisateursService.trouverCompteGerable(
      req.utilisateur,
      compteId,
    );
    if (!compte) {
      return repondreIntrouvable(res);
    }
    const change = await utilisateursService.changerStatut(
      compteId,
      "desactive",
      "actif",
    );
    if (!change) {
      return repondreConflit(res, "Ce compte est déjà actif.");
    }
    return res.json({ success: true, data: { id: compteId, statut: "actif" } });
  } catch (err) {
    next(err);
  }
}

// PUT /api/utilisateurs/:id/desactiver
// Le compte est bloqué dès sa requête suivante : authentifier relit le compte à chaque requête.
async function desactiver(req, res, next) {
  try {
    const compteId = lireId(req);
    if (!idEstValide(compteId)) {
      return repondreValidation(res, "Identifiant de compte invalide.");
    }
    const compte = await utilisateursService.trouverCompteGerable(
      req.utilisateur,
      compteId,
    );
    if (!compte) {
      return repondreIntrouvable(res);
    }
    // On ne s'enferme pas dehors
    if (compte.id === req.utilisateur.id) {
      return repondreConflit(
        res,
        "Vous ne pouvez pas désactiver votre propre compte.",
      );
    }
    const change = await utilisateursService.changerStatut(
      compteId,
      "actif",
      "desactive",
    );
    if (!change) {
      return repondreConflit(res, "Ce compte est déjà désactivé.");
    }
    return res.json({
      success: true,
      data: { id: compteId, statut: "desactive" },
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/utilisateurs/:id/mot-de-passe
// Nouveau mot de passe provisoire, renvoyé une seule fois ; la personne devra le changer à sa connexion.
async function reinitialiserMotDePasse(req, res, next) {
  try {
    const compteId = lireId(req);
    if (!idEstValide(compteId)) {
      return repondreValidation(res, "Identifiant de compte invalide.");
    }
    const compte = await utilisateursService.trouverCompteGerable(
      req.utilisateur,
      compteId,
    );
    if (!compte) {
      return repondreIntrouvable(res);
    }
    // Pour son propre compte, on passe par « Changer mon mot de passe » (qui demande l'ancien)
    if (compte.id === req.utilisateur.id) {
      return repondreConflit(
        res,
        "Pour votre propre compte, utilisez « Changer mon mot de passe ».",
      );
    }
    const motDePasseProvisoire = genererMotDePasseProvisoire();
    const empreinte = await calculerEmpreinte(motDePasseProvisoire);
    await utilisateursService.reinitialiserMotDePasse(compteId, empreinte);
    const accesEnvoyes = await emailsAcces.envoyerAcces(
      compteId,
      compte,
      motDePasseProvisoire,
    );
    return res.json({
      success: true,
      data: {
        id: compteId,
        mot_de_passe_provisoire: motDePasseProvisoire,
        acces_envoyes: accesEnvoyes,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  // Les vérifications d'un compte, réutilisées par l'import CSV (controllers/import-etudiants.js)
  verifierIdentite,
  lireIdentite,
  verifierProfil,
  lireProfil,
  lister,
  detail,
  creer,
  modifier,
  changerRole,
  activer,
  desactiver,
  reinitialiserMotDePasse,
};
