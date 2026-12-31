// src/services/emails-acces.js
// Les e-mails de mot de passe : « voici vos accès » (le texte, l'envoi, et la trace « accès envoyés le … »
// sur le compte) et « voici votre lien de réinitialisation » (mot de passe oublié).
// Utilisé à la création d'un compte, à la réinitialisation du mot de passe, et par les deux boutons
// « Envoyer les accès » (un compte / tous les comptes importés).
// Comme toute notification : à appeler APRÈS le commit, et un échec ne bloque jamais l'action.

const db = require("../config/db");
const { envoyerEmail } = require("./emails");
const { noterErreur } = require("./journal");

// L'adresse de la plateforme, pour le lien de l'e-mail
function lireAdresseDeLaPlateforme() {
  const adresse = process.env.APP_URL || "http://localhost:3000";
  return adresse.replace(/\/+$/, "") + "/login.html";
}

// Le sujet et le texte de l'e-mail d'accès. Une fonction à part : facile à relire et à changer.
// compte : { prenom, nom, email }
function composerEmailAcces(compte, motDePasse) {
  const lignes = [
    "Bonjour " + compte.prenom + " " + compte.nom + ",",
    "",
    "Voici vos accès à la plateforme des stages de Polytech Diamniadio.",
    "",
    "E-mail de connexion : " + compte.email,
    "Mot de passe provisoire : " + motDePasse,
    "",
    "Ce mot de passe est provisoire : vous devrez le changer dès votre première connexion.",
    "",
    "Connectez-vous à cette adresse :",
    lireAdresseDeLaPlateforme(),
    "",
    "La plateforme des stages, Polytech Diamniadio",
  ];
  return {
    objet: "Vos accès à la plateforme des stages",
    texte: lignes.join("\n"),
  };
}

// Le sujet et le texte de l'e-mail « mot de passe oublié ». lien : l'adresse complète, jeton compris.
function composerEmailReinitialisation(compte, lien) {
  const lignes = [
    "Bonjour " + compte.prenom + " " + compte.nom + ",",
    "",
    "Vous avez demandé à réinitialiser votre mot de passe de la plateforme des stages.",
    "Cliquez sur ce lien pour en choisir un nouveau (il est valable 1 heure et ne sert qu'une fois) :",
    "",
    lien,
    "",
    "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe ne change pas.",
    "",
    "La plateforme des stages, Polytech Diamniadio",
  ];
  return {
    objet: "Réinitialisation de votre mot de passe",
    texte: lignes.join("\n"),
  };
}

// L'adresse de la page de réinitialisation. Le jeton est après « # » : un navigateur ne l'envoie jamais
// au serveur dans l'adresse (il ne reste pas dans les journaux du serveur).
function fabriquerLienDeReinitialisation(jeton) {
  const adresse = (process.env.APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  return adresse + "/reinitialiser-mot-de-passe.html#jeton=" + jeton;
}

// Envoie ses accès à un compte, puis note la date d'envoi (seulement si l'e-mail est parti).
// Renvoie true si l'e-mail est parti.
async function envoyerAcces(compteId, compte, motDePasse) {
  const message = composerEmailAcces(compte, motDePasse);
  const parti = await envoyerEmail({
    destinataires: compte.email,
    objet: message.objet,
    texte: message.texte,
    texteBouton: "Se connecter",
  });
  if (parti) {
    try {
      await db.query(
        "UPDATE utilisateurs SET acces_envoyes_le = CURRENT_TIMESTAMP WHERE id = $1",
        [compteId],
      );
    } catch (err) {
      // L'e-mail est parti : on ne le transforme pas en échec pour une trace manquée
      noterErreur(
        "Date d'envoi des accès non enregistrée pour le compte " +
          compteId +
          " :",
        err,
      );
    }
  }
  return parti;
}

module.exports = {
  composerEmailAcces,
  composerEmailReinitialisation,
  fabriquerLienDeReinitialisation,
  envoyerAcces,
};
