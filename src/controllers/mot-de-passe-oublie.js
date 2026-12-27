// « Mot de passe oublié » : demander un lien par e-mail, puis choisir un nouveau mot de passe avec ce lien.
// Ces deux routes sont ouvertes SANS connexion (la personne ne peut justement pas se connecter).

const authService = require("../services/auth");
const reinitialisations = require("../services/reinitialisations");
const emailsAcces = require("../services/emails-acces");
const { envoyerEmail } = require("../services/emails");
const { calculerEmpreinte } = require("../services/mots-de-passe");

const LONGUEUR_MINIMALE_MOT_DE_PASSE = 8;

// Le MÊME message que le compte existe ou non : on ne révèle jamais si une adresse a un compte
const MESSAGE_DEMANDE =
  "Si cette adresse correspond à un compte, un e-mail vient d'être envoyé.";
const MESSAGE_LIEN_INVALIDE =
  "Ce lien n'est plus valable : refaites une demande.";

function repondreValidation(res, message) {
  return res
    .status(400)
    .json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: message },
    });
}

// POST /api/auth/mot-de-passe-oublie   corps : { email }
async function demander(req, res, next) {
  try {
    const email = req.body.email;
    if (typeof email !== "string" || email.trim() === "") {
      return repondreValidation(res, "L'adresse e-mail est obligatoire.");
    }

    const compte = await authService.trouverUtilisateurParEmail(
      email.trim().toLowerCase(),
    );
    if (compte && compte.statut === "actif") {
      const jeton = reinitialisations.fabriquerJeton();
      await reinitialisations.creerLien(
        compte.id,
        reinitialisations.calculerEmpreinteDuJeton(jeton),
      );
      const message = emailsAcces.composerEmailReinitialisation(
        compte,
        emailsAcces.fabriquerLienDeReinitialisation(jeton),
      );
      // Sans « await » : la réponse ne doit pas être plus lente pour une adresse qui a un compte
      // (on ne le devinerait pas au temps de réponse). envoyerEmail ne lève jamais d'erreur.
      envoyerEmail({
        destinataires: compte.email,
        objet: message.objet,
        texte: message.texte,
        texteBouton: "Choisir un nouveau mot de passe",
      });
    }
    return res.json({ success: true, data: { message: MESSAGE_DEMANDE } });
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/reinitialiser-mot-de-passe   corps : { jeton, nouveau_mot_de_passe }
async function reinitialiser(req, res, next) {
  try {
    const jeton = req.body.jeton;
    const nouveauMotDePasse = req.body.nouveau_mot_de_passe;

    if (typeof jeton !== "string" || jeton === "") {
      return repondreValidation(res, MESSAGE_LIEN_INVALIDE);
    }
    // Vérifié AVANT d'utiliser le lien : un mot de passe trop court ne doit pas « consommer » le lien
    if (
      typeof nouveauMotDePasse !== "string" ||
      nouveauMotDePasse.length < LONGUEUR_MINIMALE_MOT_DE_PASSE
    ) {
      return repondreValidation(
        res,
        "Le nouveau mot de passe doit contenir au moins 8 caractères.",
      );
    }

    const empreinteMotDePasse = await calculerEmpreinte(nouveauMotDePasse);
    const empreinteJeton = reinitialisations.calculerEmpreinteDuJeton(jeton);
    const change = await reinitialisations.utiliserLien(
      empreinteJeton,
      empreinteMotDePasse,
    );
    if (!change) {
      return repondreValidation(res, MESSAGE_LIEN_INVALIDE);
    }
    return res.json({
      success: true,
      data: { message: "Mot de passe modifié. Vous pouvez vous connecter." },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { demander, reinitialiser };
