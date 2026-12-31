// src/middleware/upload.js
// Le dépôt de fichier, commun à toutes les routes qui reçoivent un fichier.
//
// Utilisation dans une route, toujours dans cet ordre :
//   router.post('/', authentifier, exigerRole('etudiant'),
//     upload.single('fichier'), validerContenuFichier,
//     controleur.action,
//     gererErreurUpload);
//
// Trois contrôles, du plus simple au plus sûr :
//   1. upload (multer)       : refuse au-delà de 10 Mo et les extensions non autorisées ;
//   2. validerContenuFichier : lit les premiers octets pour vérifier que le CONTENU
//                              correspond à l'extension (un .exe renommé en .pdf est refusé) ;
//   3. gererErreurUpload     : transforme les erreurs en réponse JSON et supprime le fichier rejeté.
//
// Dans le contrôleur, deux règles :
//   - réponse d'erreur écrite à la main (400, 404, 409…) : appeler supprimerFichierDepose(req) avant le return ;
//   - dès que la transaction qui enregistre le fichier a réussi (COMMIT) : écrire « req.file = null; ».
//     Sinon, une erreur plus loin (notification, relecture) ferait supprimer par gererErreurUpload
//     un fichier que la table documents référence déjà.
//
// Une seule route reçoit DEUX fichiers : la candidature (le CV et la lettre de motivation, ajoutée le 21 décembre).
// Elle utilise uploadCandidature au lieu de upload.single : multer range alors les fichiers dans
// req.files.cv[0] et req.files.lettre[0] (au lieu de req.file). Les trois contrôles ci-dessus marchent
// pour les deux cas (listerFichiersRecus) ; après le COMMIT, le contrôleur écrit « req.files = null; ».
//
// Le dossier uploads/ n'est JAMAIS servi en statique : un fichier ne sort que par une route
// qui vérifie la règle d'accès au stage (services/acces.js).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { noterErreur } = require('../services/journal');

const DOSSIER_UPLOADS = 'uploads';
const TAILLE_MAXIMALE = 10 * 1024 * 1024; // 10 Mo, en octets
// Les champs de texte qui accompagnent le fichier : peu nombreux et courts (gardés en mémoire pendant la lecture)
const CHAMPS_MAXIMUM = 20;
const TAILLE_MAXIMALE_CHAMP = 10 * 1024; // 10 Ko
const EXTENSIONS_AUTORISEES = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];

//On le dossier crée au démarrage s'il manque
fs.mkdirSync(DOSSIER_UPLOADS, { recursive: true });

// ----- 1. Réception du fichier par multer -----

// Nom aléatoire : on ne garde jamais le nom choisi par l'utilisateur sur le disque
// (il pourrait contenir « ../ » ou écraser le fichier d'un autre). Le vrai nom reste
// disponible dans req.file.originalname, à enregistrer dans la table documents.
const stockage = multer.diskStorage({
  destination: DOSSIER_UPLOADS,
  filename: function (req, fichier, rappel) {
    const extension = path.extname(fichier.originalname).toLowerCase();
    rappel(null, crypto.randomUUID() + extension);
  },
});

// Premier tri, sur l'extension
// Appelé par multer avant d'écrire le fichier : un type refusé n'arrive jamais sur le disque.
function filtrerExtension(req, fichier, rappel) {
  const extension = path.extname(fichier.originalname).toLowerCase();
  if (!EXTENSIONS_AUTORISEES.includes(extension)) {
    const erreur = new Error('Type de fichier refusé. Formats acceptés : PDF, JPEG, PNG, WEBP.');
    erreur.code = 'TYPE_FICHIER_REFUSE';
    return rappel(erreur);
  }
  rappel(null, true);
}

const upload = multer({
  storage: stockage,
  fileFilter: filtrerExtension,
  limits: { fileSize: TAILLE_MAXIMALE, files: 1, fields: CHAMPS_MAXIMUM, fieldSize: TAILLE_MAXIMALE_CHAMP },
});

// La candidature : au plus un CV (champ « cv ») et une lettre de motivation (champ « lettre »).
const uploadCandidature = multer({
  storage: stockage,
  fileFilter: filtrerExtension,
  limits: { fileSize: TAILLE_MAXIMALE, files: 2, fields: CHAMPS_MAXIMUM, fieldSize: TAILLE_MAXIMALE_CHAMP },
}).fields([
  { name: 'cv', maxCount: 1 },
  { name: 'lettre', maxCount: 1 },
]);

// Tous les fichiers reçus par la requête, dans un tableau :
// celui de upload.single (req.file) ou ceux de uploadCandidature (req.files, rangés par nom de champ).
function listerFichiersRecus(req) {
  const fichiers = [];
  if (req.file) {
    fichiers.push(req.file);
  }
  if (req.files) {
    for (const nomDuChamp of Object.keys(req.files)) {
      for (const fichier of req.files[nomDuChamp]) {
        fichiers.push(fichier);
      }
    }
  }
  return fichiers;
}

// ----- 2. Vérification du contenu réel -----

// Lit les 12 premiers octets du fichier .
async function lireDebutFichier(chemin) {
  const descripteur = await fs.promises.open(chemin, 'r');
  try {
    const tampon = Buffer.alloc(12);
    await descripteur.read(tampon, 0, 12, 0);
    return tampon;
  } finally {
    await descripteur.close();
  }
}

// Le contenu correspond-il à l'extension annoncée ?
function contenuCorrespondAExtension(debut, extension) {
  if (extension === '.pdf') {
    // « %PDF »
    return debut.toString('latin1', 0, 4) === '%PDF';
  }
  if (extension === '.jpg' || extension === '.jpeg') {
    return debut[0] === 0xff && debut[1] === 0xd8 && debut[2] === 0xff;
  }
  if (extension === '.png') {
    // 0x89 puis « PNG »
    return debut[0] === 0x89 && debut.toString('latin1', 1, 4) === 'PNG';
  }
  if (extension === '.webp') {
    // « RIFF », 4 octets de taille, puis « WEBP »
    return debut.toString('latin1', 0, 4) === 'RIFF' && debut.toString('latin1', 8, 12) === 'WEBP';
  }
  return false;
}

// Le type MIME qui correspond à une extension autorisée.
// Sert à remplacer celui annoncé par le navigateur, qui peut être faux ou absent.
function typeMimeSelonExtension(extension) {
  if (extension === '.pdf') {
    return 'application/pdf';
  }
  if (extension === '.jpg' || extension === '.jpeg') {
    return 'image/jpeg';
  }
  if (extension === '.png') {
    return 'image/png';
  }
  return 'image/webp';
}

// Middleware : à placer juste après upload.single('fichier') ou uploadCandidature.
// Sans fichier, on laisse passer : c'est le contrôleur qui décide si le fichier est obligatoire.
// Un seul fichier faux suffit à tout refuser (et à supprimer tous les fichiers reçus).
async function validerContenuFichier(req, res, next) {
  try {
    for (const fichier of listerFichiersRecus(req)) {
      const debut = await lireDebutFichier(fichier.path);
      const extension = path.extname(fichier.filename).toLowerCase();
      if (!contenuCorrespondAExtension(debut, extension)) {
        await supprimerFichierDepose(req);
        return res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Le contenu du fichier ne correspond pas à son type. Formats acceptés : PDF, JPEG, PNG, WEBP.' },
        });
      }
      // Le contenu est vérifié : on remplace le type annoncé par le navigateur (que n'importe qui peut
      // falsifier) par le vrai type. C'est lui qui sera enregistré dans documents.mime_type.
      fichier.mimetype = typeMimeSelonExtension(extension);
    }
    next();
  } catch (err) {
    next(err);
  }
}

// ----- 3. Nettoyage et erreurs -----

// Supprime le fichier reçu, quand la demande est refusée (contenu faux, mauvais statut, erreur SQL…).
// À appeler aussi dans le contrôleur avant chaque « return res.status(400 / 403 / 404 / 409) »
// qui suit le dépôt. Ne lève jamais d'erreur : un fichier déjà absent n'est pas un problème.
async function supprimerFichierDepose(req) {
  for (const fichier of listerFichiersRecus(req)) {
    try {
      await fs.promises.unlink(fichier.path);
    } catch (err) {
      noterErreur('Fichier déposé non supprimé : ' + fichier.path, err);
    }
  }
}

// Supprime du disque un fichier qui vient d'être retiré de la base, APRÈS le COMMIT (documents, CV d'une
// campagne annulée). Ne lève jamais d'erreur : un fichier déjà absent (ceux du seed n'existent pas sur le disque)
// n'est pas un problème, la réponse ne doit pas échouer. Garde-fou : rien en dehors du dossier uploads/.
async function supprimerFichierDuDisque(chemin) {
  const cheminComplet = path.resolve(chemin);
  if (!cheminComplet.startsWith(path.resolve('uploads') + path.sep)) {
    return;
  }
  try {
    await fs.promises.unlink(cheminComplet);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      noterErreur('Fichier retiré non supprimé du disque : ' + cheminComplet, err);
    }
  }
}

// Gestionnaire d'erreurs (4 paramètres) : à placer en DERNIER dans la route.
// Il reçoit les erreurs de multer, et aussi celles du contrôleur (next(err)).
// Dans tous les cas le fichier est supprimé ; les erreurs qu'il ne connaît pas
// sont passées au gestionnaire final (middleware/erreurs.js), qui répond 500.
async function gererErreurUpload(err, req, res, next) {
  await supprimerFichierDepose(req);

  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      success: false,
      error: { code: 'FICHIER_TROP_GROS', message: 'Le fichier dépasse la taille maximale de 10 Mo.' },
    });
  }
  if (err.code === 'TYPE_FICHIER_REFUSE') {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: err.message } });
  }
  if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Envoyez un seul fichier par champ, dans le champ attendu (« fichier », ou « cv » et « lettre » pour une candidature).' },
    });
  }
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Le formulaire ou le fichier envoyé est invalide.' } });
  }
  next(err);
}

module.exports = {
  upload,
  uploadCandidature,
  validerContenuFichier,
  supprimerFichierDepose,
  supprimerFichierDuDisque,
  gererErreurUpload,
};
