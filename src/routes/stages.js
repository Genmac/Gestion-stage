// Les URL des stages et leurs middlewares. Branché dans server.js sous /api/stages.
// Chaque route : authentifier d'abord (il remplit req.utilisateur), puis le contrôleur.
// Lecture : pas d'exigerRole, tous les rôles lisent leurs stages ; c'est la règle d'accès (services/acces.js),
// vérifiée dans le contrôleur, qui protège chaque dossier.
// Écriture : exigerRole limite aux rôles autorisés, puis le contrôleur vérifie « la bonne personne » et le statut.

const express = require('express');
const { authentifier, exigerRole } = require('../middleware/authentifier');
const { upload, validerContenuFichier, gererErreurUpload } = require('../middleware/upload');
const stagesController = require('../controllers/stages');
const clotureController = require('../controllers/cloture');
const stagesAnnulesController = require('../controllers/stages-annules');
const declarationSupprimeeController = require('../controllers/declaration-supprimee');
const jalonsController = require('../controllers/jalons');
const visitesController = require('../controllers/visites');
const router = express.Router();

// Déclaration : multipart (champs + la preuve d'acceptation dans « fichier »).
// gererErreurUpload en DERNIER : il répond aux erreurs du fichier et supprime le fichier si le contrôleur échoue.
router.post('/', authentifier, exigerRole('etudiant', 'admin'),
  upload.single('fichier'), validerContenuFichier,
  stagesController.declarer,
  gererErreurUpload);

router.get('/', authentifier, stagesController.lister);
router.get('/:id', authentifier, stagesController.detail);
router.get('/:id/historique', authentifier, stagesController.historique);

router.put(
  '/:id/encadrant',
  authentifier,
  exigerRole('admin'),
  stagesController.affecterEncadrant,
);
router.put(
  '/:id/maitre-stage',
  authentifier,
  exigerRole('admin'),
  stagesController.rattacherMaitreStage,
);
router.put(
  '/:id/annuler',
  authentifier,
  exigerRole('etudiant', 'admin'),
  stagesController.annuler,
);
// Un stage annulé : le rouvrir, ou le supprimer définitivement (admin du département)
router.put('/:id/rouvrir', authentifier, exigerRole('admin'), stagesAnnulesController.rouvrir);
router.delete('/:id', authentifier, exigerRole('admin'), stagesAnnulesController.supprimer);
// Un stage déclaré par erreur : l'étudiant le supprime lui-même, tant que la convention n'est pas confirmée
router.delete('/:id/declaration', authentifier, exigerRole('etudiant'), declarationSupprimeeController.supprimerDeclaration);
router.put('/:id/cloturer', authentifier, exigerRole('admin'), clotureController.cloturer);
router.put('/:id/decloturer', authentifier, exigerRole('admin'), clotureController.decloturer);

// Suivi : les jalons d'un stage (B)
router.get('/:id/jalons', authentifier, jalonsController.lister);
router.post('/:id/jalons', authentifier, exigerRole('encadrant', 'admin'), jalonsController.ajouter);

// Suivi : les visites d'un stage (B)
router.get('/:id/visites', authentifier, visitesController.lister);
router.post('/:id/visites', authentifier, exigerRole('encadrant', 'admin'), visitesController.planifier);

module.exports = router;
