// « Envoyer par e-mail » (décidé le 27 décembre) : l'admin coche des CV, écrit l'objet, le texte et l'adresse
// de l'entreprise ; la plateforme envoie l'e-mail avec les CV en pièces jointes.
// Lit la requête, vérifie, appelle le service, prévient les étudiants, répond. Aucun SQL ici.

const campagnesService = require('../services/campagnes');
const envoisCvService = require('../services/envois-cv');
const { notifier } = require('../services/notifications');
const {
  lireIdentifiantCampagne,
  verifierListeCandidatures,
  composerMessage,
} = require('./transmissions');

const LONGUEUR_MAX_OBJET = 150;
const LONGUEUR_MAX_TEXTE = 5000;
const LONGUEUR_MAX_ADRESSE = 255;

// UNE seule adresse : ni espace, ni virgule, ni point-virgule. Sinon « a@x.sn, b@y.sn » partirait à deux entreprises,
// et chacune verrait l'adresse de l'autre.
const FORME_ADRESSE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

// Les campagnes dont un e-mail est en train de partir (quelques secondes) : contre le double clic,
// qui enverrait deux fois le même e-mail à l'entreprise.
const envoisEnCours = new Set();

function repondreErreur(res, statut, code, message) {
  return res.status(statut).json({
    success: false,
    error: { code: code, message: message },
  });
}

// Le destinataire, l'objet et le texte. Renvoie un message d'erreur, ou null.
function verifierCourriel(corps) {
  if (typeof corps.destinataire !== 'string' || corps.destinataire.trim() === '') {
    return "L'adresse e-mail du destinataire est obligatoire.";
  }
  const adresse = corps.destinataire.trim();
  if (adresse.length > LONGUEUR_MAX_ADRESSE || !FORME_ADRESSE.test(adresse)) {
    return "L'adresse e-mail du destinataire n'est pas valide (une seule adresse par envoi).";
  }
  if (typeof corps.objet !== 'string' || corps.objet.trim() === '') {
    return "L'objet est obligatoire.";
  }
  if (corps.objet.trim().length > LONGUEUR_MAX_OBJET) {
    return `L'objet est trop long (${LONGUEUR_MAX_OBJET} caractères au maximum).`;
  }
  if (typeof corps.texte !== 'string' || corps.texte.trim() === '') {
    return "Le texte de l'e-mail est obligatoire.";
  }
  if (corps.texte.trim().length > LONGUEUR_MAX_TEXTE) {
    return `Le texte est trop long (${LONGUEUR_MAX_TEXTE} caractères au maximum).`;
  }
  return null;
}

// 19922944 → « 19,0 Mo »
function formaterTaille(octets) {
  return (octets / (1024 * 1024)).toFixed(1).replace('.', ',') + ' Mo';
}

// La réponse quand l'e-mail n'est pas parti. Rien n'a changé : l'admin peut corriger et réessayer.
function repondreEnvoiImpossible(res, resultat) {
  if (resultat.erreur === 'CANDIDATURE_INVALIDE') {
    return repondreErreur(res, 400, 'VALIDATION_ERROR', "Une des candidatures cochées n'est pas dans cette campagne.");
  }
  if (resultat.erreur === 'CANDIDATURE_DECIDEE') {
    return repondreErreur(res, 409, 'CONFLIT', 'Une des candidatures cochées est déjà décidée ou retirée.');
  }
  if (resultat.erreur === 'TROP_LOURD') {
    return repondreErreur(
      res,
      413,
      'FICHIER_TROP_GROS',
      `Les fichiers cochés font ${formaterTaille(resultat.taille)}, un e-mail est limité à 18 Mo. Envoyez les CV en plusieurs fois, ou téléchargez-les, envoyez-les hors plateforme, puis revenez cliquer sur « Marquer comme transmis ».`,
    );
  }
  if (resultat.erreur === 'FICHIER_ABSENT') {
    return repondreErreur(res, 409, 'CONFLIT', `Le fichier « ${resultat.fichier} » n'est plus disponible sur le serveur : décochez ce CV.`);
  }
  return repondreErreur(
    res,
    500,
    'ERREUR_SERVEUR',
    "L'e-mail n'est pas parti, rien n'a été enregistré. Réessayez, ou envoyez les CV hors plateforme puis cliquez sur « Marquer comme transmis ».",
  );
}

// Envoie, avec la protection contre le double clic. finally : la campagne est libérée même si une erreur survient.
async function envoyerUneSeuleFois(campagneId, corps, admin) {
  envoisEnCours.add(campagneId);
  try {
    const courriel = {
      destinataire: corps.destinataire.trim(),
      objet: corps.objet.trim(),
      texte: corps.texte.trim(),
    };
    return await envoisCvService.envoyerCv(campagneId, corps.candidature_ids, courriel, admin);
  } finally {
    envoisEnCours.delete(campagneId);
  }
}

// POST /api/campagnes/:id/envois   corps : { candidature_ids, destinataire, objet, texte }   (admin du département)
async function envoyer(req, res, next) {
  try {
    const campagneId = lireIdentifiantCampagne(req);
    if (campagneId === null) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', 'Identifiant de campagne invalide.');
    }
    const messageErreur = verifierListeCandidatures(req.body) || verifierCourriel(req.body);
    if (messageErreur) {
      return repondreErreur(res, 400, 'VALIDATION_ERROR', messageErreur);
    }
    const campagne = await campagnesService.trouverCampagne(campagneId);
    if (campagne === null || campagne.departement_id !== req.utilisateur.departement_id) {
      return repondreErreur(res, 404, 'INTROUVABLE', 'Cette campagne est introuvable.');
    }
    if (envoisEnCours.has(campagneId)) {
      return repondreErreur(res, 409, 'CONFLIT', 'Un e-mail est déjà en train de partir pour cette campagne. Patientez quelques secondes.');
    }

    const resultat = await envoyerUneSeuleFois(campagneId, req.body, req.utilisateur);
    if (resultat.erreur) {
      return repondreEnvoiImpossible(res, resultat);
    }

    // Seulement au premier envoi de son CV : l'étudiant n'est pas prévenu à chaque nouvelle entreprise
    const message = composerMessage(campagne);
    for (const candidature of resultat.candidatures) {
      await notifier(candidature.etudiant_id, message, 'etudiant.html#obtenir-stage');
    }
    return res.status(201).json({
      success: true,
      data: { campagne_id: campagneId, nombre_envoyes: req.body.candidature_ids.length },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { envoyer };
