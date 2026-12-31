// src/services/rappels.js
// Le rappel « échéance proche » : la seule tâche automatique de la plateforme.
// Une fois au démarrage du serveur, puis toutes les 24 heures, on prévient de chaque jalon pas encore déposé
// dont la date limite arrive dans 3 jours ou moins. Un jalon n'est rappelé qu'une fois (rappel_envoye).
// Qui est prévenu : l'étudiant ; pour l'attestation, aussi le maître de stage, qui la dépose (décidé le 12 décembre).

const db = require('../config/db');
const { notifier } = require('./notifications');
const { formaterDate } = require('./dates');
const { noterErreur } = require('./journal');

const VINGT_QUATRE_HEURES = 24 * 60 * 60 * 1000;

// Les jalons à rappeler :
// - stage en cours (un stage clôturé ou annulé ne reçoit plus de rappel) ;
// - rien de déposé (« à faire », ou « à revoir » après un renvoi) ;
// - date limite entre aujourd'hui et dans 3 jours : si le serveur était éteint le jour J-3,
//   le rappel part quand même au redémarrage, tant que la date n'est pas passée ;
// - pas encore rappelé.
async function listerJalonsARappeler() {
  const resultat = await db.query(
    `SELECT j.id, j.type, j.libelle, to_char(j.date_limite, 'YYYY-MM-DD') AS date_limite,
            s.etudiant_id, s.maitre_stage_id
     FROM jalons j
     JOIN stages s ON s.id = j.stage_id
     WHERE s.statut = 'en_cours'
       AND j.statut IN ('a_faire', 'a_revoir')
       AND j.date_limite BETWEEN CURRENT_DATE AND CURRENT_DATE + 3
       AND j.rappel_envoye = FALSE
     ORDER BY j.date_limite, j.id`
  );
  return resultat.rows;
}

// Marque le jalon comme rappelé. Renvoie true si c'est nous qui l'avons marqué :
// « WHERE rappel_envoye = FALSE » évite d'envoyer deux fois le même rappel.
async function marquerRappelEnvoye(jalonId) {
  const resultat = await db.query(
    'UPDATE jalons SET rappel_envoye = TRUE WHERE id = $1 AND rappel_envoye = FALSE',
    [jalonId]
  );
  return resultat.rowCount === 1;
}

async function prevenirPourUnJalon(jalon) {
  const echeance = formaterDate(jalon.date_limite);
  await notifier(
    jalon.etudiant_id,
    `Échéance proche : « ${jalon.libelle} » est à déposer avant le ${echeance}.`,
    'etudiant.html#mon-stage'
  );
  if (jalon.type === 'attestation' && jalon.maitre_stage_id !== null) {
    await notifier(
      jalon.maitre_stage_id,
      `Échéance proche : l'attestation de fin de stage est à déposer avant le ${echeance}.`,
      'maitre-stage.html#evaluation'
    );
  }
}

// Envoie les rappels du jour. Renvoie le nombre de jalons rappelés.
async function envoyerRappelsEcheanceProche() {
  const jalons = await listerJalonsARappeler();
  let nombre = 0;
  for (const jalon of jalons) {
    const marque = await marquerRappelEnvoye(jalon.id);
    if (!marque) {
      continue;
    }
    await prevenirPourUnJalon(jalon);
    nombre = nombre + 1;
  }
  return nombre;
}

// Rien n'est écrit quand tout va bien. Une erreur (base injoignable…) est notée dans logs/erreur.log :
// elle ne doit jamais arrêter le serveur.
async function lancerRappelsSansErreur() {
  try {
    await envoyerRappelsEcheanceProche();
  } catch (err) {
    noterErreur('Rappels « échéance proche » impossibles :', err);
  }
}

// Appelée une seule fois, au démarrage du serveur (pas pendant les tests)
function demarrerRappelsAutomatiques() {
  lancerRappelsSansErreur();
  setInterval(lancerRappelsSansErreur, VINGT_QUATRE_HEURES);
}

module.exports = {
  envoyerRappelsEcheanceProche,
  demarrerRappelsAutomatiques,
};
