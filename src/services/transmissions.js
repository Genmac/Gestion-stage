
const fs = require("fs");
const path = require("path");
const db = require("../config/db");
const { envoyerEmail } = require("./emails");

const NOMBRE_MAX_CV = 20;

// Le chemin du CV doit rester dans le dossier uploads/.
function cheminCVValide(cheminEnBase) {
  const dossierUploads = path.resolve("uploads") + path.sep;
  const cheminComplet = path.resolve(cheminEnBase);

  return cheminComplet.startsWith(dossierUploads)
    ? cheminComplet
    : null;
}

// Évite les caractères gênants dans le nom des pièces jointes.
function nettoyerNom(nom) {
  return String(nom || "")
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\r\n]/g, "_")
    .trim()
    .slice(0, 180);
}

// Construit un nom de CV lisible et unique.
function nomPieceJointe(candidature) {
  const prenom = nettoyerNom(candidature.prenom);
  const nom = nettoyerNom(candidature.nom);

  return `CV - ${prenom} ${nom} - candidature ${candidature.id}.pdf`;
}

// Transmet les CV sélectionnés.
// L'envoi est effectué pendant que les lignes sont verrouillées :
// deux demandes concurrentes ne peuvent pas transmettre les mêmes candidatures.
async function transmettreCandidatures(campagneId, candidatureIds) {
  const client = await db.getTransactionClient();

  try {
    await client.query("BEGIN");

    // Verrouille la campagne et récupère l'adresse de l'entreprise.
    const resultatCampagne = await client.query(
      `SELECT c.id, c.titre, c.departement_id,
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

    if (
      typeof campagne.entreprise_email !== "string" ||
      campagne.entreprise_email.trim() === ""
    ) {
      await client.query("ROLLBACK");
      return { erreur: "ENTREPRISE_SANS_EMAIL" };
    }

    // Verrouille les candidatures dans un ordre stable.
    const resultatCandidatures = await client.query(
      `SELECT ca.id, ca.campagne_id, ca.etudiant_id,
              ca.statut, ca.cv_chemin, ca.cv_mime_type,
              u.nom, u.prenom
       FROM candidatures ca
       JOIN utilisateurs u ON u.id = ca.etudiant_id
       WHERE ca.id = ANY($1::int[])
         AND ca.campagne_id = $2
       ORDER BY ca.id
       FOR UPDATE OF ca`,
      [candidatureIds, campagneId],
    );

    // Si une candidature est absente ou appartient à une autre campagne.
    if (resultatCandidatures.rows.length !== candidatureIds.length) {
      await client.query("ROLLBACK");
      return { erreur: "CANDIDATURE_INVALIDE" };
    }

    const candidatures = resultatCandidatures.rows;

    // Une candidature déjà transmise ou dont le statut a changé est refusée.
    if (candidatures.some((c) => c.statut !== "envoyee")) {
      await client.query("ROLLBACK");
      return { erreur: "CANDIDATURE_NON_TRANSMISSIBLE" };
    }

    const piecesJointes = [];

    for (const candidature of candidatures) {
      if (candidature.cv_mime_type !== "application/pdf") {
        await client.query("ROLLBACK");
        return { erreur: "CV_INVALIDE" };
      }

      const chemin = cheminCVValide(candidature.cv_chemin);

      if (chemin === null) {
        await client.query("ROLLBACK");
        return { erreur: "CV_INDISPONIBLE" };
      }

      let informations;

      try {
        informations = await fs.promises.stat(chemin);
      } catch (err) {
        await client.query("ROLLBACK");
        return { erreur: "CV_INDISPONIBLE" };
      }

      if (!informations.isFile()) {
        await client.query("ROLLBACK");
        return { erreur: "CV_INDISPONIBLE" };
      }

      piecesJointes.push({
        nom: nomPieceJointe(candidature),
        chemin: chemin,
      });
    }

    const nomsEtudiants = candidatures.map(
      (c) => `${c.prenom} ${c.nom}`,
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

    // Ici, contrairement aux autres fonctionnalités, l'e-mail est obligatoire.
    // Un échec provoque un rollback : aucun statut n'est modifié.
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

    // L'envoi a réussi : on passe les candidatures à « transmise ».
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

    if (resultatMaj.rowCount !== candidatureIds.length) {
      throw new Error(
        "Le nombre de candidatures mises à jour est incorrect.",
      );
    }

    await client.query("COMMIT");

    return {
      campagne,
      candidatures: candidatures.map((c) => ({
        id: c.id,
        etudiant_id: c.etudiant_id,
      })),
      nombre: candidatures.length,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  transmettreCandidatures,
  NOMBRE_MAX_CV,
};
