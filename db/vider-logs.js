// db/vider-logs.js
// Vide les fichiers du dossier logs/ : après un db:reset, les anciennes lignes parlent de données qui n'existent plus.
// Lancé à la fin de npm run db:reset, seulement si la base a bien été recréée.

const fs = require('fs');
const path = require('path');

const DOSSIER_LOGS = path.join(__dirname, '../logs');

// On vide le fichier au lieu de le supprimer : si le serveur tourne, il l'a déjà ouvert
// et doit pouvoir continuer à écrire dedans.
function viderFichier(nom) {
  const chemin = path.join(DOSSIER_LOGS, nom);
  // Le serveur n'a encore jamais démarré : il n'y a rien à vider
  if (!fs.existsSync(chemin)) {
    return;
  }
  fs.truncateSync(chemin);
}

viderFichier('combined.log');
viderFichier('erreur.log');
console.log('Fichiers de logs vidés.');
