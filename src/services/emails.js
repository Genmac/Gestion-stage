// L'envoi des e-mails de la plateforme (nodemailer). Une seule fonction publique : envoyerEmail.
// Règle de l'équipe, comme pour une notification : un e-mail ne bloque jamais l'action qui l'a déclenché.
// Si l'envoi échoue, on le note dans la console et on renvoie false, sans lever d'erreur.
// (Les CV ne passent plus par ici : depuis le 20 décembre, l'admin les envoie lui-même, hors plateforme.)
// À appeler APRÈS le commit d'une transaction, jamais dedans.

// Pendant les tests (NODE_ENV=test) : rien ne part, chaque e-mail est rangé ici pour que les tests le lisent.
const emailsDesTests = [];

// Le « transporteur » nodemailer (la connexion au serveur SMTP) : fabriqué au premier envoi, puis gardé.
let transporteur = null;

// Une adresse ou un tableau d'adresses : on travaille toujours avec un tableau d'adresses non vides.
function lireDestinataires(destinataires) {
  let liste = [];
  if (typeof destinataires === "string") {
    liste = [destinataires];
  } else if (Array.isArray(destinataires)) {
    liste = destinataires;
  }
  return liste
    .filter(function (adresse) {
      return typeof adresse === "string" && adresse.trim() !== "";
    })
    .map(function (adresse) {
      return adresse.trim();
    });
}

// En développement, EMAIL_REDIRECTION contient une adresse : TOUS les e-mails partent à cette adresse,
// avec l'objet précédé de « [pour a@x.sn, b@y.sn] ». Vide (production) : chacun reçoit ses e-mails.
function appliquerRedirection(destinataires, objet) {
  const redirection = (process.env.EMAIL_REDIRECTION || "").trim();
  if (redirection === "") {
    return { destinataires: destinataires, objet: objet };
  }
  return {
    destinataires: [redirection],
    objet: "[pour " + destinataires.join(", ") + "] " + objet,
  };
}

// Fabrique le transporteur à partir du .env. Renvoie null si nodemailer n'est pas installé.
function fabriquerTransporteur() {
  let nodemailer;
  try {
    // Chargé ici et pas en haut du fichier : les tests, et un serveur sans SMTP, n'en ont pas besoin
    nodemailer = require("nodemailer");
  } catch (err) {
    console.error(
      "E-mail non envoyé : nodemailer n'est pas installé (npm install nodemailer).",
    );
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 465,
    secure: process.env.SMTP_SECURE === "1",
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    // Un serveur SMTP qui ne répond pas ne doit pas faire attendre l'utilisateur sans fin
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
  });
}

function lireExpediteur() {
  return process.env.EMAIL_EXPEDITEUR || process.env.SMTP_USER;
}

// Le message tel que nodemailer l'attend.
// En copie cachée, personne ne voit les adresses des autres : l'e-mail est « adressé » à l'expéditeur lui-même.
function fabriquerMessage(
  destinataires,
  objet,
  texte,
  piecesJointes,
  copieCachee,
) {
  const message = {
    from: lireExpediteur(),
    subject: objet,
    text: texte,
  };
  if (copieCachee === true) {
    message.to = process.env.SMTP_USER || lireExpediteur();
    message.bcc = destinataires;
  } else {
    message.to = destinataires;
  }
  if (Array.isArray(piecesJointes) && piecesJointes.length > 0) {
    message.attachments = piecesJointes.map(function (piece) {
      return { filename: piece.nom, path: piece.chemin };
    });
  }
  return message;
}

// Envoie un e-mail. Ne lève JAMAIS d'erreur : renvoie true si l'e-mail est parti, false sinon.
//   destinataires : une adresse ou un tableau d'adresses ;
//   objet, texte  : le sujet et le corps (texte simple, pas de HTML) ;
//   piecesJointes : facultatif, tableau de { nom, chemin } (le fichier sur le disque) ;
//   copieCachee   : true pour mettre les adresses en copie cachée (annonce à plusieurs étudiants).
async function envoyerEmail({
  destinataires,
  objet,
  texte,
  piecesJointes,
  copieCachee,
}) {
  try {
    const adresses = lireDestinataires(destinataires);
    if (adresses.length === 0) {
      console.error(
        "E-mail non envoyé : aucun destinataire (« " + objet + " »).",
      );
      return false;
    }

    // Pendant les tests : on range l'e-mail (avec les vrais destinataires, sans redirection) et on n'envoie rien
    if (process.env.NODE_ENV === "test") {
      if (process.env.EMAIL_ECHEC_POUR_LES_TESTS === "1") {
        return false;
      }
      emailsDesTests.push({
        destinataires: adresses,
        objet: objet,
        texte: texte,
        piecesJointes: piecesJointes || [],
        copieCachee: copieCachee === true,
      });
      return true;
    }

    // Sans serveur SMTP configuré, rien ne part : on l'écrit dans la console (pratique en développement)
    if (!process.env.SMTP_HOST) {
      console.log(
        "E-mail non envoyé (SMTP_HOST vide) : « " +
          objet +
          " » pour " +
          adresses.join(", "),
      );
      return false;
    }

    if (transporteur === null) {
      transporteur = fabriquerTransporteur();
      if (transporteur === null) {
        return false;
      }
    }
    const envoi = appliquerRedirection(adresses, objet);
    await transporteur.sendMail(
      fabriquerMessage(
        envoi.destinataires,
        envoi.objet,
        texte,
        piecesJointes,
        copieCachee,
      ),
    );
    return true;
  } catch (err) {
    console.error("E-mail non envoyé (« " + objet + " ») :", err.message);
    return false;
  }
}

module.exports = { envoyerEmail, emailsDesTests, appliquerRedirection };
