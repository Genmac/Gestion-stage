// src/controllers/auth.js
// Connexion, profil et changement de mot de passe.
// Chaque fonction : lit la requête, vérifie, appelle le service, répond.

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const authService = require('../services/auth');

// Coût de bcrypt : 10
const COUT_BCRYPT = 10;
const LONGUEUR_MINIMALE_MOT_DE_PASSE = 8;

// Le même message que l'email existe ou non
function repondreIdentifiantsIncorrects(res) {
  return res.status(401).json({
    success: false,
    error: { code: 'NON_AUTHENTIFIE', message: 'Email ou mot de passe incorrect.' },
  });
}

// POST /api/auth/connexion   corps : { email, mot_de_passe }
async function connexion(req, res, next) {
  try {
    const email = req.body.email;
    const motDePasse = req.body.mot_de_passe;

    if (typeof email !== 'string' || email.trim() === '') {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'L\'email est obligatoire.' } });
    }
    if (typeof motDePasse !== 'string' || motDePasse === '') {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Le mot de passe est obligatoire.' } });
    }

    // Les emails sont enregistrés en minuscules
    const utilisateur = await authService.trouverUtilisateurParEmail(email.trim().toLowerCase());
    if (!utilisateur) {
      return repondreIdentifiantsIncorrects(res);
    }

    const motDePasseCorrect = await bcrypt.compare(motDePasse, utilisateur.mot_de_passe);
    if (!motDePasseCorrect) {
      return repondreIdentifiantsIncorrects(res);
    }

    // On ne le dit qu'après le bon mot de passe : un inconnu n'apprend rien sur le compte
    if (utilisateur.statut === 'desactive') {
      return res.status(403).json({ success: false, error: { code: 'ACCES_REFUSE', message: 'Votre compte est désactivé. Contactez l\'administration.' } });
    }

    await authService.enregistrerConnexion(utilisateur.id);

    // Le jeton ne contient que l'id : le reste est relu en base à chaque requête (authentifier)
    const jeton = jwt.sign({ id: utilisateur.id }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '8h',
    });

    return res.json({
      success: true,
      data: {
        jeton: jeton,
        utilisateur: {
          id: utilisateur.id,
          nom: utilisateur.nom,
          prenom: utilisateur.prenom,
          email: utilisateur.email,
          role: utilisateur.role,
          premiere_connexion: utilisateur.premiere_connexion,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/auth/profil
// authentifier a déjà chargé l'utilisateur avec son département dans req.utilisateur
function profil(req, res) {
  return res.json({ success: true, data: req.utilisateur });
}

// PUT /api/auth/mot-de-passe   corps : { ancien_mot_de_passe, nouveau_mot_de_passe }
async function changerMotDePasse(req, res, next) {
  try {
    const ancienMotDePasse = req.body.ancien_mot_de_passe;
    const nouveauMotDePasse = req.body.nouveau_mot_de_passe;

    if (typeof ancienMotDePasse !== 'string' || ancienMotDePasse === '') {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'L\'ancien mot de passe est obligatoire.' } });
    }
    if (typeof nouveauMotDePasse !== 'string' || nouveauMotDePasse.length < LONGUEUR_MINIMALE_MOT_DE_PASSE) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' } });
    }
    if (nouveauMotDePasse === ancienMotDePasse) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Le nouveau mot de passe doit être différent de l\'ancien.' } });
    }

    const empreinteActuelle = await authService.trouverMotDePasse(req.utilisateur.id);
    const ancienCorrect = await bcrypt.compare(ancienMotDePasse, empreinteActuelle);
    // 400 : l'utilisateur est bien connecté mais il s'est trompé d'ancien mot de passe.
    // Un 401 ferait croire au front que la session a expiré et le déconnecterait.
    if (!ancienCorrect) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'L\'ancien mot de passe est incorrect.' } });
    }

    const nouvelleEmpreinte = await bcrypt.hash(nouveauMotDePasse, COUT_BCRYPT);
    await authService.changerMotDePasse(req.utilisateur.id, nouvelleEmpreinte);

    return res.json({ success: true, data: { message: 'Mot de passe modifié.' } });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  connexion,
  profil,
  changerMotDePasse,
};
