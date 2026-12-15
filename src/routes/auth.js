// src/routes/auth.js
// Les URL de l'authentification et leurs middlewares. Branché dans server.js sous /api/auth
// (authentifier compte sur ce préfixe pour laisser passer la première connexion).

const express = require("express");
const rateLimit = require("express-rate-limit");
const { authentifier } = require("../middleware/authentifier");
const authController = require("../controllers/auth");
const motDePasseOublieController = require("../controllers/mot-de-passe-oublie");
const router = express.Router();

// Limites d'essais de connexion (décidé le 12 décembre). Seuls les ÉCHECS comptent.
// Sur le Wi-Fi de l'école, tous les étudiants sortent par la MÊME adresse IP : une limite stricte par IP
// bloquerait toute l'école après quelques fautes de frappe. Donc :
//   - 10 échecs par quart d'heure pour une même adresse e-mail : protège le compte visé ;
//   - 200 échecs par quart d'heure pour une même adresse IP : freine un robot qui essaie beaucoup d'e-mails.
const QUINZE_MINUTES = 15 * 60 * 1000;
const MESSAGE_TROP_DE_TENTATIVES = {
  success: false,
  error: {
    code: "TROP_DE_TENTATIVES",
    message: "Trop de tentatives de connexion. Réessayez dans 15 minutes.",
  },
};

// L'e-mail tapé, en minuscules ; une requête sans e-mail est refusée plus loin (400) par le contrôleur
function lireEmailDeLaConnexion(req) {
  if (req.body && typeof req.body.email === "string") {
    return req.body.email.trim().toLowerCase();
  }
  return "";
}

const limiteParAdresseIp = rateLimit({
  windowMs: QUINZE_MINUTES,
  limit: 200,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8", // indique au client quand réessayer (en-tête RateLimit)
  legacyHeaders: false,
  message: MESSAGE_TROP_DE_TENTATIVES,
});

const limiteParEmail = rateLimit({
  windowMs: QUINZE_MINUTES,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: lireEmailDeLaConnexion,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: MESSAGE_TROP_DE_TENTATIVES,
});

// « Mot de passe oublié » : 5 demandes par adresse e-mail et par quart d'heure. Toutes les demandes comptent
// (la réponse est toujours un succès, pour ne pas révéler si l'adresse a un compte) : sans cette limite,
// quelqu'un pourrait inonder de messages la boîte d'une personne.
const limiteDemandesParEmail = rateLimit({
  windowMs: QUINZE_MINUTES,
  limit: 5,
  keyGenerator: lireEmailDeLaConnexion,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "TROP_DE_TENTATIVES",
      message:
        "Trop de demandes pour cette adresse. Réessayez dans 15 minutes.",
    },
  },
});

router.post(
  "/connexion",
  limiteParAdresseIp,
  limiteParEmail,
  authController.connexion,
);
router.post(
  "/mot-de-passe-oublie",
  limiteDemandesParEmail,
  motDePasseOublieController.demander,
);
+router.post(
  "/reinitialiser-mot-de-passe",
  motDePasseOublieController.reinitialiser,
);
router.get("/profil", authentifier, authController.profil);
router.put("/mot-de-passe", authentifier, authController.changerMotDePasse);

module.exports = router;
