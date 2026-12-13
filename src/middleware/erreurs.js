// src/middleware/erreurs.js
// Gestionnaire d'erreurs final : toute erreur non traitée finit ici
// et repart au format JSON commun, avec un message compréhensible.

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

  // Erreur imprévue : le détail va dans la console du serveur
  console.error(err);
  return res.status(500).json({
    success: false,
    error: { code: 'ERREUR_SERVEUR', message: 'Une erreur est survenue sur le serveur. Réessayez plus tard.' },
  });
}

module.exports = gererErreurs;
