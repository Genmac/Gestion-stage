// src/controllers/import-etudiants.js
// POST /api/utilisateurs/import : créer les comptes étudiants d'un fichier CSV (décidé le 12 décembre).
//   - étudiants seulement ; tout ou rien : s'il y a une erreur, rien n'est créé et l'admin reçoit la liste ;
//   - le fichier est lu par le navigateur et envoyé en texte : { contenu, departement_id } ;
//   - les mots de passe ne sont pas affichés : les accès seront envoyés par e-mail quand l'envoi existera.
//     En attendant, « Réinitialiser le mot de passe » donne un mot de passe provisoire à un étudiant.
// Format : une ligne d'en-tête, puis une ligne par étudiant ; séparateur « ; » (Excel en français) ou « , ».

const importService = require('../services/import-etudiants');
const utilisateursService = require('../services/utilisateurs');
const { genererMotDePasseProvisoire, calculerEmpreinte } = require('../services/mots-de-passe');
const { verifierIdentite, lireIdentite, verifierProfil, lireProfil } = require('./utilisateurs');

const COLONNES = ['nom', 'prenom', 'email', 'telephone', 'code_permanent', 'filiere', 'niveau'];
const LIGNES_MAXIMUM = 5000;
const ERREURS_AFFICHEES = 50;

function repondreValidation(res, message, details) {
  const erreur = { code: 'VALIDATION_ERROR', message: message };
  if (details !== undefined) {
    erreur.details = details;
  }
  return res.status(400).json({ success: false, error: erreur });
}

// Le séparateur est celui de l'en-tête : « ; » s'il y en a un, sinon « , »
function choisirSeparateur(entete) {
  if (entete.includes(';')) {
    return ';';
  }
  return ',';
}

// Une ligne coupée en cellules, sans espaces autour ni guillemets (Excel en ajoute parfois)
function decouperLigne(ligne, separateur) {
  return ligne.split(separateur).map(function (cellule) {
    let texte = cellule.trim();
    if (texte.length >= 2 && texte.startsWith('"') && texte.endsWith('"')) {
      texte = texte.slice(1, -1).trim();
    }
    return texte;
  });
}

// L'en-tête attendu, sans tenir compte des majuscules ni des accents de « prénom » / « filière »
function enteteEstCorrect(cellules) {
  const normalisees = cellules.map((cellule) => cellule.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  return normalisees.join(',') === COLONNES.join(',');
}

// Les lignes non vides du fichier, avec leur numéro (pour les messages « Ligne 12 : … »).
// ﻿ : la marque que certains logiciels mettent au début d'un fichier UTF-8.
function lireLignes(contenu) {
  const lignes = [];
  const brutes = contenu.replace(/^﻿/, '').split(/\r?\n/);
  for (let index = 0; index < brutes.length; index++) {
    if (brutes[index].trim() !== '') {
      lignes.push({ numero: index + 1, texte: brutes[index] });
    }
  }
  return lignes;
}

// Une ligne → { etudiant } ou { erreur }. Mêmes règles que la création d'un compte, un par un.
function lireEtudiant(ligne, separateur) {
  const cellules = decouperLigne(ligne.texte, separateur);
  if (cellules.length !== COLONNES.length) {
    return { erreur: `Ligne ${ligne.numero} : ${COLONNES.length} colonnes attendues, ${cellules.length} trouvées.` };
  }
  const corps = {};
  for (let i = 0; i < COLONNES.length; i++) {
    corps[COLONNES[i]] = cellules[i];
  }
  const message = verifierIdentite(corps) || verifierProfil('etudiant', corps);
  if (message) {
    return { erreur: `Ligne ${ligne.numero} : ${message}` };
  }
  const identite = lireIdentite(corps);
  const profil = lireProfil(corps);
  const etudiant = {
    nom: identite.nom,
    prenom: identite.prenom,
    email: identite.email,
    telephone: identite.telephone,
    code_permanent: profil.code_permanent,
    filiere: profil.filiere,
    niveau: profil.niveau,
  };
  return { etudiant: etudiant, numero: ligne.numero };
}

// Deux lignes du fichier avec le même e-mail ou le même code permanent
function chercherDoublonsDuFichier(lus) {
  const erreurs = [];
  const emailsVus = new Map();
  const codesPermanentsVus = new Map();
  for (const lu of lus) {
    if (emailsVus.has(lu.etudiant.email)) {
      erreurs.push(`Ligne ${lu.numero} : l'e-mail ${lu.etudiant.email} est déjà à la ligne ${emailsVus.get(lu.etudiant.email)}.`);
    }
    if (codesPermanentsVus.has(lu.etudiant.code_permanent)) {
      erreurs.push(`Ligne ${lu.numero} : le code permanent ${lu.etudiant.code_permanent} est déjà à la ligne ${codesPermanentsVus.get(lu.etudiant.code_permanent)}.`);
    }
    emailsVus.set(lu.etudiant.email, lu.numero);
    codesPermanentsVus.set(lu.etudiant.code_permanent, lu.numero);
  }
  return erreurs;
}

// Les e-mails et codes permanents déjà utilisés dans la plateforme
async function chercherDoublonsDeLaBase(lus) {
  const erreurs = [];
  const emails = await importService.listerEmailsExistants(lus.map((lu) => lu.etudiant.email));
  const codesPermanents = await importService.listerCodesPermanentsExistants(lus.map((lu) => lu.etudiant.code_permanent));
  for (const lu of lus) {
    if (emails.includes(lu.etudiant.email)) {
      erreurs.push(`Ligne ${lu.numero} : l'e-mail ${lu.etudiant.email} est déjà utilisé par un compte.`);
    }
    if (codesPermanents.includes(lu.etudiant.code_permanent)) {
      erreurs.push(`Ligne ${lu.numero} : le code permanent ${lu.etudiant.code_permanent} est déjà utilisé.`);
    }
  }
  return erreurs;
}

// Le département des comptes : celui de l'admin, ou celui choisi par l'administration générale
async function choisirDepartement(admin, corps) {
  if (!utilisateursService.estAdminGeneral(admin)) {
    return { departementId: admin.departement_id };
  }
  const departementId = Number(corps.departement_id);
  if (!Number.isInteger(departementId) || departementId <= 0) {
    return { erreur: 'Choisissez le département des étudiants.' };
  }
  const departement = await utilisateursService.trouverDepartement(departementId);
  if (!departement || departement.nom === 'ALL') {
    return { erreur: 'Ce département n\'existe pas.' };
  }
  return { departementId: departement.id };
}

// Toutes les lignes du fichier → { lus, erreurs }
function lireFichier(contenu) {
  const lignes = lireLignes(contenu);
  if (lignes.length < 2) {
    return { erreurs: ['Le fichier doit contenir l\'en-tête puis au moins un étudiant.'] };
  }
  if (lignes.length - 1 > LIGNES_MAXIMUM) {
    return { erreurs: [`Au plus ${LIGNES_MAXIMUM} étudiants par fichier.`] };
  }
  const separateur = choisirSeparateur(lignes[0].texte);
  if (!enteteEstCorrect(decouperLigne(lignes[0].texte, separateur))) {
    return { erreurs: ['La première ligne doit être : ' + COLONNES.join(';')] };
  }
  const lus = [];
  const erreurs = [];
  for (const ligne of lignes.slice(1)) {
    const resultat = lireEtudiant(ligne, separateur);
    if (resultat.erreur) {
      erreurs.push(resultat.erreur);
    } else {
      lus.push(resultat);
    }
  }
  return { lus: lus, erreurs: erreurs };
}

async function importer(req, res, next) {
  try {
    if (typeof req.body.contenu !== 'string' || req.body.contenu.trim() === '') {
      return repondreValidation(res, 'Le fichier CSV est vide.');
    }
    const choix = await choisirDepartement(req.utilisateur, req.body);
    if (choix.erreur) {
      return repondreValidation(res, choix.erreur);
    }
    const fichier = lireFichier(req.body.contenu);
    let erreurs = fichier.erreurs;
    if (erreurs.length === 0) {
      erreurs = chercherDoublonsDuFichier(fichier.lus).concat(await chercherDoublonsDeLaBase(fichier.lus));
    }
    if (erreurs.length > 0) {
      return repondreValidation(res, `${erreurs.length} erreur(s) : aucun compte n'a été créé. Corrigez le fichier puis recommencez.`,
        erreurs.slice(0, ERREURS_AFFICHEES));
    }

    const empreinte = await calculerEmpreinte(genererMotDePasseProvisoire());
    try {
      await importService.creerEtudiants(fichier.lus.map((lu) => lu.etudiant), choix.departementId, empreinte);
    } catch (err) {
      // 23505 : un e-mail ou un code permanent enregistré entre-temps par quelqu'un d'autre
      if (err.code === '23505') {
        return res.status(409).json({ success: false, error: { code: 'CONFLIT', message: 'Un e-mail ou un code permanent vient d\'être utilisé : aucun compte n\'a été créé. Recommencez l\'import.' } });
      }
      throw err;
    }
    return res.status(201).json({ success: true, data: { crees: fichier.lus.length } });
  } catch (err) {
    next(err);
  }
}

module.exports = { importer };
