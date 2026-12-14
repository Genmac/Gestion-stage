// src/services/emails-acces.js
// L'e-mail « voici vos accès » : le texte, l'envoi, et la trace « accès envoyés le … » sur le compte.
// Utilisé à la création d'un compte, à la réinitialisation du mot de passe, et par les deux boutons
// « Envoyer les accès » (un compte / tous les comptes importés).
// Comme toute notification : à appeler APRÈS le commit, et un échec ne bloque jamais l'action.

const db = require("../config/db");
const { envoyerEmail } = require("./emails");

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
    "Adresse de la plateforme : " + lireAdresseDeLaPlateforme(),
    "E-mail de connexion : " + compte.email,
    "Mot de passe provisoire : " + motDePasse,
    "",
    "Ce mot de passe est provisoire : vous devrez le changer dès votre première connexion.",
    "",
    "La plateforme des stages, Polytech Diamniadio",
  ];
  return {
    objet: "Vos accès à la plateforme des stages",
    texte: lignes.join("\n"),
  };
}

// Envoie ses accès à un compte, puis note la date d'envoi (seulement si l'e-mail est parti).
// Renvoie true si l'e-mail est parti.
async function envoyerAcces(compteId, compte, motDePasse) {
  const message = composerEmailAcces(compte, motDePasse);
  const parti = await envoyerEmail({
    destinataires: compte.email,
    objet: message.objet,
    texte: message.texte,
  });
  if (parti) {
    try {
      await db.query(
        "UPDATE utilisateurs SET acces_envoyes_le = CURRENT_TIMESTAMP WHERE id = $1",
        [compteId],
      );
    } catch (err) {
      // L'e-mail est parti : on ne le transforme pas en échec pour une trace manquée
      console.error(
        "Date d'envoi des accès non enregistrée pour le compte " +
          compteId +
          " :",
        err.message,
      );
    }
  }
  return parti;
}

module.exports = { composerEmailAcces, envoyerAcces };
