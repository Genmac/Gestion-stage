
const campagnesService = require("./campagnes");
const notificationsService = require("./notifications");
const emailsService = require("./emails");

const LIEN_ETUDIANT = "etudiant.html#obtenir-stage";
const TAILLE_PAQUET_EMAILS = 50;

// Présente une date PostgreSQL sous la forme JJ/MM/AAAA.
function formaterDateLimite(date) {
  if (!date) {
    return "Non précisée";
  }

  const valeur = typeof date === "string" ? date : date.toISOString();
  const [annee, mois, jour] = valeur.slice(0, 10).split("-");

  if (!annee || !mois || !jour) {
    return valeur;
  }

  return `${jour}/${mois}/${annee}`;
}

// Prépare le texte commun aux notifications et aux e-mails.
function construireMessage(campagne) {
  const dateLimite = formaterDateLimite(campagne.date_limite);

  return (
    `Une nouvelle campagne « ${campagne.titre} » de ${campagne.entreprise} ` +
    `est disponible. Date limite : ${dateLimite}.`
  );
}

// Prépare le contenu de l'e-mail envoyé aux étudiants.
function construireTexteEmail(campagne) {
  const baseUrl = (process.env.APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
  const lien = `${baseUrl}/${LIEN_ETUDIANT}`;

  return (
    "Bonjour,\n\n" +
    "Une nouvelle campagne est disponible sur la plateforme des stages.\n\n" +
    `Titre : ${campagne.titre}\n` +
    `Entreprise : ${campagne.entreprise}\n` +
    `Date limite : ${formaterDateLimite(campagne.date_limite)}\n\n` +
    `Consultez la campagne et déposez votre candidature ou votre CV :\n${lien}\n\n` +
    "La plateforme des stages, Polytech Diamniadio"
  );
}

// Annonce une campagne aux étudiants concernés. Une erreur ne bloque jamais sa création.
async function annoncerCampagne(campagneId) {
  try {
    const campagne = await campagnesService.trouverCampagne(campagneId);
    if (campagne === null) {
      return;
    }

    const etudiants =
      await campagnesService.listerEtudiantsVises(campagneId);
    if (etudiants.length === 0) {
      return;
    }

    const message = construireMessage(campagne);

    for (const etudiant of etudiants) {
      await notificationsService.notifier(
        etudiant.id,
        message,
        LIEN_ETUDIANT,
      );
    }

    const destinataires = etudiants
      .map((etudiant) => etudiant.email)
      .filter(
        (email) => typeof email === "string" && email.trim() !== "",
      );

    const texte = construireTexteEmail(campagne);

    for (
      let debut = 0;
      debut < destinataires.length;
      debut += TAILLE_PAQUET_EMAILS
    ) {
      const paquet = destinataires.slice(
        debut,
        debut + TAILLE_PAQUET_EMAILS,
      );

      await emailsService.envoyerEmail({
        destinataires: paquet,
        objet: `Nouvelle campagne : ${campagne.titre}`,
        texte,
        copieCachee: true,
      });
    }
  } catch (err) {
    console.error(
      `Annonce de la campagne ${campagneId} non envoyée :`,
      err.message,
    );
  }
}

module.exports = { annoncerCampagne };
