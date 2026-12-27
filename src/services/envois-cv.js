// L'envoi des CV d'une campagne à une entreprise, par e-mail (décidé le 27 décembre).
// L'e-mail part avec les CV (et les lettres de motivation) en pièces jointes ; s'il est bien parti,
// l'envoi est enregistré et les candidatures passent de « envoyee » à « transmise ».
// (« Marquer comme transmis », pour les CV envoyés hors plateforme, est dans services/transmissions.js.)

const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const { envoyerEmail } = require('./emails');

// Gmail refuse un e-mail de plus de 25 Mo, et un fichier grossit d'environ un tiers quand il est joint
// (il est réécrit en texte) : 18 Mo de fichiers font donc à peu près 25 Mo d'e-mail.
const TAILLE_MAXIMALE_ENVOI = 18 * 1024 * 1024;

// ===================== Les pièces jointes =====================

// « Awa Diop » → « CV_Awa_Diop.pdf » : l'entreprise sait à qui est chaque fichier sans l'ouvrir.
// Tout ce qui n'est ni une lettre, ni un chiffre, ni un tiret devient « _ ».
function nommerFichier(debut, candidature) {
  const nom = `${debut}_${candidature.etudiant_prenom}_${candidature.etudiant_nom}`;
  return nom.replace(/[^\p{L}\p{N}-]+/gu, '_') + '.pdf';
}

// Les fichiers à joindre : le CV de chaque candidature, et sa lettre s'il y en a une
function listerPiecesJointes(candidatures) {
  const pieces = [];
  for (const candidature of candidatures) {
    pieces.push({
      nom: nommerFichier('CV', candidature),
      chemin: path.resolve(candidature.cv_chemin),
    });
    if (candidature.lettre_chemin !== null) {
      pieces.push({
        nom: nommerFichier('Lettre', candidature),
        chemin: path.resolve(candidature.lettre_chemin),
      });
    }
  }
  return pieces;
}

function calculerTailleTotale(candidatures) {
  let total = 0;
  for (const candidature of candidatures) {
    total = total + candidature.cv_taille + (candidature.lettre_taille || 0);
  }
  return total;
}

// Le nom de la première pièce jointe absente du disque, ou null si elles y sont toutes
async function trouverFichierAbsent(pieces) {
  for (const piece of pieces) {
    try {
      await fs.promises.access(piece.chemin);
    } catch (err) {
      return piece.nom;
    }
  }
  return null;
}

// ===================== La transaction =====================

// Lit les candidatures cochées et les verrouille jusqu'à la fin de l'envoi : un retrait ou une annulation
// demandés au même moment attendent. FOR KEY SHARE sur la campagne : elle ne peut pas être supprimée,
// mais les étudiants peuvent continuer à candidater pendant que l'e-mail part.
async function verrouillerCandidatures(client, campagneId, candidatureIds) {
  await client.query('SELECT id FROM campagnes WHERE id = $1 FOR KEY SHARE', [campagneId]);
  const resultat = await client.query(
    `SELECT ca.id, ca.etudiant_id, ca.statut, ca.cv_chemin, ca.cv_taille, ca.lettre_chemin, ca.lettre_taille,
            u.prenom AS etudiant_prenom, u.nom AS etudiant_nom
     FROM candidatures ca
     JOIN utilisateurs u ON u.id = ca.etudiant_id
     WHERE ca.id = ANY($1::int[]) AND ca.campagne_id = $2
     ORDER BY ca.id
     FOR UPDATE OF ca`,
    [candidatureIds, campagneId],
  );
  return resultat.rows;
}

// Ce qui empêche l'envoi : { erreur, … }, ou null si tout va bien.
// Un CV déjà transmis peut repartir : on le propose à plusieurs entreprises.
async function trouverEmpechement(candidatures, candidatureIds) {
  if (candidatures.length !== candidatureIds.length) {
    return { erreur: 'CANDIDATURE_INVALIDE' };
  }
  for (const candidature of candidatures) {
    if (candidature.statut !== 'envoyee' && candidature.statut !== 'transmise') {
      return { erreur: 'CANDIDATURE_DECIDEE' };
    }
  }
  const taille = calculerTailleTotale(candidatures);
  if (taille > TAILLE_MAXIMALE_ENVOI) {
    return { erreur: 'TROP_LOURD', taille: taille };
  }
  const fichierAbsent = await trouverFichierAbsent(listerPiecesJointes(candidatures));
  if (fichierAbsent !== null) {
    return { erreur: 'FICHIER_ABSENT', fichier: fichierAbsent };
  }
  return null;
}

// L'e-mail est parti : on garde sa trace et on passe les candidatures à « transmise ».
// Renvoie celles qui ne l'étaient pas encore : [{ id, etudiant_id }] (les étudiants à prévenir).
async function enregistrerEnvoi(client, campagneId, candidatureIds, courriel, admin) {
  const envoi = await client.query(
    `INSERT INTO envois_cv (campagne_id, destinataire, objet, texte, envoye_par)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [campagneId, courriel.destinataire, courriel.objet, courriel.texte, admin.id],
  );
  for (const candidatureId of candidatureIds) {
    await client.query(
      'INSERT INTO envois_cv_candidatures (envoi_id, candidature_id) VALUES ($1, $2)',
      [envoi.rows[0].id, candidatureId],
    );
  }
  const marquees = await client.query(
    `UPDATE candidatures
     SET statut = 'transmise', transmise_le = CURRENT_TIMESTAMP
     WHERE id = ANY($1::int[]) AND statut = 'envoyee'
     RETURNING id, etudiant_id`,
    [candidatureIds],
  );
  return marquees.rows;
}

// Envoie l'e-mail puis enregistre l'envoi. L'e-mail part PENDANT la transaction : s'il échoue, on annule tout,
// et aucun étudiant ne voit « CV transmis » alors que rien n'est parti.
// courriel : { destinataire, objet, texte } ; admin : il reçoit une copie, et les réponses de l'entreprise.
// Renvoie { erreur: … } ou { candidatures } (celles qui viennent de passer à « transmise »).
async function envoyerCv(campagneId, candidatureIds, courriel, admin) {
  const client = await db.getTransactionClient();
  try {
    await client.query('BEGIN');
    const candidatures = await verrouillerCandidatures(client, campagneId, candidatureIds);
    const empechement = await trouverEmpechement(candidatures, candidatureIds);
    if (empechement !== null) {
      await client.query('ROLLBACK');
      return empechement;
    }
    const parti = await envoyerEmail({
      destinataires: courriel.destinataire,
      objet: courriel.objet,
      texte: courriel.texte,
      piecesJointes: listerPiecesJointes(candidatures),
      repondreA: admin.email,
      copieA: admin.email,
    });
    if (!parti) {
      await client.query('ROLLBACK');
      return { erreur: 'EMAIL_NON_PARTI' };
    }
    const nouvelles = await enregistrerEnvoi(client, campagneId, candidatureIds, courriel, admin);
    await client.query('COMMIT');
    return { candidatures: nouvelles };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ===================== La liste des envois =====================

// Les e-mails déjà partis pour cette campagne, le plus récent d'abord, avec les étudiants dont le CV était joint
async function listerEnvois(campagneId) {
  const envois = await db.query(
    `SELECT e.id, e.destinataire, e.objet, e.texte, e.created_at,
            u.prenom AS envoye_par_prenom, u.nom AS envoye_par_nom
     FROM envois_cv e
     LEFT JOIN utilisateurs u ON u.id = e.envoye_par
     WHERE e.campagne_id = $1
     ORDER BY e.created_at DESC, e.id DESC`,
    [campagneId],
  );
  const joints = await db.query(
    `SELECT ec.envoi_id, u.prenom, u.nom
     FROM envois_cv_candidatures ec
     JOIN envois_cv e ON e.id = ec.envoi_id
     JOIN candidatures ca ON ca.id = ec.candidature_id
     JOIN utilisateurs u ON u.id = ca.etudiant_id
     WHERE e.campagne_id = $1
     ORDER BY u.nom, u.prenom`,
    [campagneId],
  );
  return envois.rows.map(function (envoi) {
    const sesEtudiants = joints.rows
      .filter((joint) => joint.envoi_id === envoi.id)
      .map((joint) => `${joint.prenom} ${joint.nom}`);
    return { ...envoi, etudiants: sesEtudiants };
  });
}

module.exports = { envoyerCv, listerEnvois };
