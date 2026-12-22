// Vérifie le .env : envoie un e-mail d'essai à l'adresse donnée et dit si l'e-mail est parti.
// Utilisation : npm run email:essai -- adresse@exemple.com
// (Si EMAIL_REDIRECTION est rempli, l'e-mail part à CETTE adresse, avec « [pour …] » devant l'objet.)

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const { envoyerEmail } = require("../src/services/emails");

async function demarrer() {
  const adresse = process.argv[2];
  if (!adresse || !adresse.includes("@") || adresse.includes(" ")) {
    console.error("Utilisation : npm run email:essai -- adresse@exemple.com");
    process.exitCode = 1;
    return;
  }
  const parti = await envoyerEmail({
    destinataires: adresse,
    objet: "Essai de la plateforme des stages",
    texte:
      "Bonjour,\n\nCet e-mail confirme que l'envoi fonctionne.\n\nLa plateforme des stages, Polytech Diamniadio",
  });
  if (parti) {
    console.log(
      "E-mail parti. Vérifiez la boîte de réception (et les courriers indésirables).",
    );
  } else {
    console.error(
      "E-mail NON parti. Vérifiez SMTP_HOST, SMTP_USER, SMTP_PASSWORD dans .env (voir le message ci-dessus).",
    );
    process.exitCode = 1;
  }
}

demarrer();
