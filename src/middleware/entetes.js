// src/middleware/entetes.js
// Les en-têtes de sécurité : des consignes données au navigateur avec chaque réponse.
// Même si une page avait une faille, le navigateur refuserait ce qui n'est pas autorisé ici.

// D'où la page a le droit de charger chaque chose ('self' = notre site seulement)
const REGLES_DE_CONTENU = [
  "default-src 'self'",
  "script-src 'self'", // aucun script d'un autre site, ni écrit au milieu d'une page
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", // quelques style="…" dans nos pages
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' blob: data:", // blob: = l'aperçu d'une image déposée
  "frame-src 'self' blob:", // blob: = l'aperçu d'un PDF déposé
  "object-src 'self' blob:", // le lecteur PDF de certains navigateurs
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'", // personne ne peut afficher notre site DANS le sien, pour piéger les clics
].join('; ');

function ajouterEntetesDeSecurite(req, res, next) {
  res.set('Content-Security-Policy', REGLES_DE_CONTENU);
  res.set('X-Frame-Options', 'DENY'); // comme frame-ancestors, pour les anciens navigateurs
  res.set('X-Content-Type-Options', 'nosniff'); // le navigateur ne devine pas le type d'un fichier
  res.set('Referrer-Policy', 'no-referrer'); // le lien « mot de passe oublié » ne part pas vers un autre site
  next();
}

// Pour /api : rien n'est gardé dans la mémoire du navigateur (ordinateurs partagés de l'école)
function interdireLeCache(req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

module.exports = { ajouterEntetesDeSecurite, interdireLeCache };
