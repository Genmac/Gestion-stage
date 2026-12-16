
const fs = require("fs");
const path = require("path");
const db = require("../config/db");
const { envoyerEmail } = require("./emails");

const NOMBRE_MAX_CV = 20;

// Vérifie que le chemin réel du CV reste dans uploads/.
// realpath permet également de détecter un éventuel lien symbolique
// qui pointerait vers un fichier situé en dehors de uploads/.
async function trouverCheminCVValide(cheminEnBase) {
  if (
    typeof cheminEnBase !== "string" ||
    cheminEnBase.trim() === ""
  ) {
    return null;
  }

  try {
    const dossierUploads = await fs.promises.realpath(
      path.resolve("uploads"),
    );

    const cheminDemande = path.resolve(cheminEnBase);
    const cheminReel = await fs.promises.realpath(cheminDemande);

    const relatif = path.relative(dossierUploads, cheminReel);

    // Refuse le dossier uploads lui-même et tout chemin extérieur.
    if (
      relatif === "" ||
      relatif === ".." ||
      relatif.startsWith(".." + path.sep) ||
      path.isAbsolute(relatif)
    ) {
      return null;
    }

    const informations = await fs.promises.stat(cheminReel);

    if (!informations.isFile()) {
      return null;
    }

    return cheminReel;
  } catch (err) {
    return null;
  }
}

// Nettoie les noms utilisés dans les pièces jointes.
function nettoyerNom(nom) {
  return String(nom || "")
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\r\n]/g, "_")
    .trim()
    .slice(0, 180);
}

// Construit un nom lisible et unique pour chaque CV.
function nomPieceJointe(candidature) {
  const prenom = nettoyerNom(candidature.prenom);
  const nom = nettoyerNom(candidature.nom);

  return `CV - ${prenom} ${nom} - candidature ${candidature.id}.pdf`;
}

// Transmet les CV sélectionnés à l'entreprise.
//
// Important : l'e-mail est envoyé AVANT le changement des statuts.
// La transaction reste ouverte pendant l'envoi afin de verrouiller
// les candidatures et d'empêcher une double transmission concurrente.
//
// Si l'e-mail échoue, le rollback garantit qu'aucun statut ne change.
async function transmettreCandidatures(campagneId, candidatureIds) {
  const client = await db.getTransactionClient();

  try {
    await client.query("BEGIN");

    // 1. Verrouiller la campagne et récupérer les informations de l'entreprise.
    const resultatCampagne = await client.query(
      `SELECT
         c.id,
         c.titre,
         c.departement_id,
         en.raison_sociale AS entreprise,
         en.email AS entreprise_email
       FROM campagnes c
       JOIN entreprises en ON en.id = c.entreprise_id
       WHERE c.id = $1
       FOR UPDATE OF c`,
      [campagneId],
    );

    if (resultatCampagne.rows.length === 0) {
      await client.query("ROLLBACK");
      return { erreur: "CAMPAGNE_INTROUVABLE" };
    }

    const campagne = resultatCampagne.rows[0];

    // 2. Vérifier que l'entreprise possède une adresse e-mail.
    if (
      typeof campagne.entreprise_email !== "string" ||
      campagne.entreprise_email.trim() === ""
    ) {
      await client.query("ROLLBACK");
      return { erreur: "ENTREPRISE_SANS_EMAIL" };
    }

    // 3. Récupérer et verrouiller les candidatures de cette campagne.
    // Le tri garantit un ordre de verrouillage stable.
    const resultatCandidatures = await client.query(
      `SELECT
         ca.id,
         ca.campagne_id,
         ca.etudiant_id,
         ca.statut,
         ca.cv_chemin,
         ca.cv_mime_type,
         u.nom,
         u.prenom
       FROM candidatures ca
       JOIN utilisateurs u ON u.id = ca.etudiant_id
       WHERE ca.id = ANY($1::int[])
         AND ca.campagne_id = $2
       ORDER BY ca.id
       FOR UPDATE OF ca`,
      [candidatureIds, campagneId],
    );

    // Une candidature absente ou appartenant à une autre campagne
    // provoque le refus de toute la transmission.
    if (
      resultatCandidatures.rows.length !== candidatureIds.length
    ) {
      await client.query("ROLLBACK");
      return { erreur: "CANDIDATURE_INVALIDE" };
    }

    const candidatures = resultatCandidatures.rows;

    // 4. Toutes les candidatures doivent encore être transmissibles.
    if (
      candidatures.some(
        (candidature) => candidature.statut !== "envoyee",
      )
    ) {
      await client.query("ROLLBACK");
      return { erreur: "CANDIDATURE_NON_TRANSMISSIBLE" };
    }

    // 5. Vérifier les CV et préparer les pièces jointes.
    const piecesJointes = [];

    for (const candidature of candidatures) {
      if (candidature.cv_mime_type !== "application/pdf") {
        await client.query("ROLLBACK");
        return { erreur: "CV_INVALIDE" };
      }

      const chemin = await trouverCheminCVValide(
        candidature.cv_chemin,
      );

      if (chemin === null) {
        await client.query("ROLLBACK");
        return { erreur: "CV_INDISPONIBLE" };
      }

      piecesJointes.push({
        nom: nomPieceJointe(candidature),
        chemin,
      });
    }

    // 6. Construire le contenu de l'e-mail.
    const nomsEtudiants = candidatures.map(
      (candidature) =>
        `${candidature.prenom} ${candidature.nom}`,
    );

    const objet = `Candidatures - ${campagne.titre}`;

    const texte =
      `Bonjour,\n\n` +
      `Veuillez trouver en pièces jointes les CV des étudiants ` +
      `ayant candidaté à la campagne « ${campagne.titre} ».\n\n` +
      `Entreprise : ${campagne.entreprise}\n` +
      `Nombre de CV : ${candidatures.length}\n\n` +
      `Étudiants concernés :\n` +
      nomsEtudiants.map((nom) => `- ${nom}`).join("\n") +
      `\n\nCordialement,\nL'administration.`;

    // 7. Envoyer UN SEUL e-mail avec TOUS les CV.
    // Cette fonctionnalité est une exception à la règle habituelle
    // du projet : l'envoi doit réussir avant de modifier les statuts.
    const emailEnvoye = await envoyerEmail({
      destinataires: campagne.entreprise_email.trim(),
      objet,
      texte,
      piecesJointes,
    });

    if (!emailEnvoye) {
      await client.query("ROLLBACK");
      return { erreur: "ECHEC_EMAIL" };
    }

    // 8. L'e-mail a été envoyé : mettre les candidatures à jour.
    const resultatMaj = await client.query(
      `UPDATE candidatures
       SET statut = 'transmise',
           transmise_le = CURRENT_TIMESTAMP
       WHERE campagne_id = $1
         AND id = ANY($2::int[])
         AND statut = 'envoyee'
       RETURNING id, etudiant_id`,
      [campagneId, candidatureIds],
    );

    // Sécurité supplémentaire : toutes les candidatures doivent
    // avoir été effectivement mises à jour.
    if (resultatMaj.rowCount !== candidatureIds.length) {
      throw new Error(
        "Le nombre de candidatures mises à jour est incorrect.",
      );
    }

    // 9. Valider la transaction.
    await client.query("COMMIT");

    return {
      campagne,
      candidatures: resultatMaj.rows,
      nombre: resultatMaj.rowCount,
    };
  } catch (err) {
    // Préserver l'erreur initiale même si le rollback échoue.
    try {
      await client.query("ROLLBACK");
    } catch (erreurRollback) {
      console.error(
        "Erreur pendant le rollback de la transmission :",
        erreurRollback.message,
      );
    }

    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  transmettreCandidatures,
  NOMBRE_MAX_CV,
};
