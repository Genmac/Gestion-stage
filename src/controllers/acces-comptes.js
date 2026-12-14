// « Envoyer les accès » par e-mail : pour un compte, ou pour les comptes importés qui n'en ont jamais reçu.
// Chaque fonction : lit la requête, vérifie, appelle le service, répond. La portée (quel admin gère quel compte)
// est la même que pour la réinitialisation d'un mot de passe.

const utilisateursService = require("../services/utilisateurs");
const emailsAcces = require("../services/emails-acces");
const {
  genererMotDePasseProvisoire,
  calculerEmpreinte,
} = require("../services/mots-de-passe");

// 200 comptes par clic : une requête plus longue serait coupée, et les comptes SMTP limitent le nombre
// d'e-mails par jour (décidé le 13 décembre).
const COMPTES_PAR_CLIC = 200;

function repondreValidation(res, message) {
  return res.status(400).json({
    success: false,
    error: { code: "VALIDATION_ERROR", message: message },
  });
}

// PUT /api/utilisateurs/:id/envoyer-acces
// Nouveau mot de passe provisoire (premiere_connexion = TRUE), e-mail, date d'envoi.
// Réponse : { acces_envoyes: true/false }. Le mot de passe n'est PAS renvoyé : il est dans l'e-mail.
// Si l'envoi échoue, l'admin utilise « Réinitialiser » (qui, lui, affiche le mot de passe).
async function envoyerAcces(req, res, next) {
  try {
    const compteId = Number(req.params.id);
    if (!Number.isInteger(compteId) || compteId <= 0) {
      return repondreValidation(res, "Identifiant de compte invalide.");
    }
    const compte = await utilisateursService.trouverCompteGerable(
      req.utilisateur,
      compteId,
    );
    if (!compte) {
      return res.status(404).json({
        success: false,
        error: { code: "INTROUVABLE", message: "Compte introuvable." },
      });
    }
    if (compte.id === req.utilisateur.id) {
      return res.status(409).json({
        success: false,
        error: {
          code: "CONFLIT",
          message:
            "Pour votre propre compte, utilisez « Changer mon mot de passe ».",
        },
      });
    }
    const motDePasse = genererMotDePasseProvisoire();
    const empreinte = await calculerEmpreinte(motDePasse);
    await utilisateursService.reinitialiserMotDePasse(compteId, empreinte);
    const accesEnvoyes = await emailsAcces.envoyerAcces(
      compteId,
      compte,
      motDePasse,
    );
    return res.json({ success: true, data: { acces_envoyes: accesEnvoyes } });
  } catch (err) {
    next(err);
  }
}

// POST /api/utilisateurs/envoyer-acces-importes
// Envoie leurs accès, UN PAR UN, aux 200 premiers comptes actifs de la portée de l'admin qui n'ont
// jamais reçu leurs accès et ne se sont jamais connectés. Réponse : { envoyes, echecs, restants }.
async function envoyerAccesImportes(req, res, next) {
  try {
    const admin = req.utilisateur;
    // L'administration générale voit tout (portée null) ; un admin de département, son département
    let portee = admin.departement_id;
    if (utilisateursService.estAdminGeneral(admin)) {
      portee = null;
    }
    const comptes = await utilisateursService.listerComptesSansAcces(
      portee,
      admin.id,
      COMPTES_PAR_CLIC,
    );

    let envoyes = 0;
    let echecs = 0;
    for (const compte of comptes) {
      const motDePasse = genererMotDePasseProvisoire();
      const empreinte = await calculerEmpreinte(motDePasse);
      await utilisateursService.reinitialiserMotDePasse(compte.id, empreinte);
      const parti = await emailsAcces.envoyerAcces(
        compte.id,
        compte,
        motDePasse,
      );
      if (parti) {
        envoyes = envoyes + 1;
      } else {
        echecs = echecs + 1;
      }
    }

    const restants = await utilisateursService.compterComptesSansAcces(
      portee,
      admin.id,
    );
    return res.json({
      success: true,
      data: { envoyes: envoyes, echecs: echecs, restants: restants },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { envoyerAcces, envoyerAccesImportes };
