// src/controllers/auth.js
// Connexion, profil et changement de mot de passe.
// Chaque fonction : lit la requête, vérifie, appelle le service, répond.

const bcrypt = require('bcryptjs');
const authService = require('../services/auth');
const { fabriquerJeton } = require('../services/jetons');
const { calculerEmpreinte, verifierNouveauMotDePasse } = require('../services/mots-de-passe');

// Une empreinte qui n'est celle d'aucun compte (voir connexion)
const EMPREINTE_FACTICE = bcrypt.hashSync('aucun compte', 10);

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
      // Comparaison pour rien : sans elle, la réponse serait bien plus rapide pour un e-mail inconnu,
      // et on pourrait deviner qui a un compte en mesurant le temps de réponse
      await bcrypt.compare(motDePasse, EMPREINTE_FACTICE);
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

    // Le jeton ne contient ni le nom ni le rôle : le compte est relu en base à chaque requête (authentifier)
    const jeton = fabriquerJeton(utilisateur.id, utilisateur.mot_de_passe);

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
    if (nouveauMotDePasse === ancienMotDePasse) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Le nouveau mot de passe doit être différent de l\'ancien.' } });
    }
    const erreurMotDePasse = verifierNouveauMotDePasse(nouveauMotDePasse);
    if (erreurMotDePasse !== null) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: erreurMotDePasse } });
    }

    const empreinteActuelle = await authService.trouverMotDePasse(req.utilisateur.id);
    const ancienCorrect = await bcrypt.compare(ancienMotDePasse, empreinteActuelle);
    // 400 : l'utilisateur est bien connecté mais il s'est trompé d'ancien mot de passe.
    // Un 401 ferait croire au front que la session a expiré et le déconnecterait.
    if (!ancienCorrect) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'L\'ancien mot de passe est incorrect.' } });
    }

    const nouvelleEmpreinte = await calculerEmpreinte(nouveauMotDePasse);
    await authService.changerMotDePasse(req.utilisateur.id, nouvelleEmpreinte);

    // Tous les anciens jetons sont maintenant refusés : on en donne un nouveau à cette session, qui reste ouverte
    const jeton = fabriquerJeton(req.utilisateur.id, nouvelleEmpreinte);
    return res.json({ success: true, data: { message: 'Mot de passe modifié.', jeton: jeton } });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  connexion,
  profil,
  changerMotDePasse,
};
