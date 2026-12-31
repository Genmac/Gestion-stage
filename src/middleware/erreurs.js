// src/middleware/erreurs.js
// Gestionnaire d'erreurs final : toute erreur non traitée finit ici
// et repart au format JSON commun, avec un message compréhensible.

const { noterErreur } = require('../services/journal');

// Trois erreurs de PostgreSQL causées par la valeur envoyée, pas par notre code :
// 22001 = texte trop long ; 22003 = nombre trop grand ; 22021 = caractère interdit dans un texte.
const CODES_VALEUR_INVALIDE = ['22001', '22003', '22021'];

function gererErreurs(err, req, res, next) {
  // Si la réponse a déjà commencé à partir, :
  // on laisse Express fermer la connexion
  if (res.headersSent) {
    return next(err);
  }

  // Le corps envoyé n'est pas un JSON valide (par exemple une virgule en trop dans Postman)
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Le corps de la requête n\'est pas un JSON valide.' },
    });
  }

  // Le corps dépasse la limite de express.json (2 Mo), par exemple un fichier CSV trop gros
  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: { code: 'FICHIER_TROP_GROS', message: 'Les données envoyées dépassent 2 Mo. Découpez le fichier en plusieurs parties.' },
    });
  }

  if (CODES_VALEUR_INVALIDE.includes(err.code)) {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Une des valeurs envoyées n\'est pas valide (texte trop long, nombre trop grand ou caractère interdit).' },
    });
  }

  // Erreur imprévue : le détail va dans logs/erreur.log, avec la requête et l'utilisateur concernés.
  // L'adresse est notée sans ce qui suit le « ? » : une recherche peut contenir le nom d'un étudiant.
  const adresse = req.originalUrl.split('?')[0];
  const utilisateurId = req.utilisateur ? req.utilisateur.id : '-';
  noterErreur(`${req.method} ${adresse} utilisateur=${utilisateurId} :`, err);
  return res.status(500).json({
    success: false,
    error: { code: 'ERREUR_SERVEUR', message: 'Une erreur est survenue sur le serveur. Réessayez plus tard.' },
  });
}

module.exports = gererErreurs;
