// src/services/journal.js
// Le journal du serveur (les « logs ») : ce qui s'est passé, pour comprendre un problème après coup.
//   logs/combined.log : une ligne par requête reçue par l'API (écrite par middleware/journal.js) ;
//   logs/erreur.log   : les erreurs, avec l'endroit du code où elles se sont produites.
// Les erreurs sont aussi affichées dans la console ; pas les requêtes, trop nombreuses : elles cacheraient les erreurs.
// Ne jamais y écrire de mot de passe, de jeton ni le corps d'une requête.

const fs = require('fs');
const path = require('path');

const DOSSIER_LOGS = path.join(__dirname, '../../logs');

// Les deux fichiers restent null tant que le journal n'est pas ouvert : les tests n'écrivent donc dans aucun fichier.
let fichierRequetes = null;
let fichierErreurs = null;

// Ouvre un fichier en ajout (flags: 'a') : redémarrer le serveur n'efface pas les anciennes lignes.
function ouvrirFichier(nom) {
  const fichier = fs.createWriteStream(path.join(DOSSIER_LOGS, nom), { flags: 'a' });
  // Sans cette ligne, un disque plein arrêterait le serveur. console.error et pas noterErreur :
  // on ne peut pas noter dans un fichier que ce fichier ne marche plus.
  fichier.on('error', (err) => {
    console.error('Écriture impossible dans logs/' + nom + ' :', err.message);
  });
  return fichier;
}

// Appelée une seule fois, au démarrage du serveur (pas pendant les tests)
function ouvrirJournal() {
  fs.mkdirSync(DOSSIER_LOGS, { recursive: true });
  fichierRequetes = ouvrirFichier('combined.log');
  fichierErreurs = ouvrirFichier('erreur.log');
}

// Note une requête. La ligne vient de Morgan et finit déjà par un retour à la ligne.
function noterRequete(ligne) {
  if (fichierRequetes !== null) {
    fichierRequetes.write(ligne);
  }
}

// Note une erreur, avec la date. err est facultatif : son « stack » contient le message
// et la liste des fichiers et des lignes traversés avant l'erreur.
function noterErreur(texte, err) {
  let ligne = new Date().toISOString() + ' ' + texte;
  if (err) {
    ligne = ligne + ' ' + (err.stack || err);
  }
  console.error(ligne);
  if (fichierErreurs !== null) {
    fichierErreurs.write(ligne + '\n');
  }
}

module.exports = { ouvrirJournal, noterRequete, noterErreur };
