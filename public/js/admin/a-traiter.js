// public/js/admin/a-traiter.js
// La carte « À traiter » en haut du tableau de bord (décidée le 27 décembre) : tout ce qui attend l'administration,
// toutes années confondues (GET /api/indicateurs/a-traiter). Chaque ligne mène à l'endroit où agir.

import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, afficherErreur } from '../commun/outils.js';
import { creerBadge, creerPetitBouton, creerLigneDeListe, nomComplet } from './badges.js';
import { lireDepartementFiltre, peutEcrire } from './etat.js';
import { ouvrirDossier } from './dossier.js';

const liste = document.getElementById('liste-a-traiter');
const alerte = document.getElementById('alerte-tableau-de-bord');

function creerLigne(nomBadge, titre, detail, texteBouton, auClic) {
  const ligne = creerLigneDeListe();
  const gauche = creerElement('div', 'flex flex-wrap items-center gap-3 min-w-0');
  const textes = creerElement('div', 'flex flex-col gap-0.5 min-w-0');
  textes.append(
    creerElement('span', 'font-label text-label-lg text-text-primary', titre),
    creerElement('span', 'font-body text-body-sm text-text-secondary', detail)
  );
  gauche.append(creerBadge(nomBadge, 'attente'), textes);
  ligne.append(gauche, creerPetitBouton(texteBouton, 'arrow_forward', 'secondaire', auClic));
  return ligne;
}

// Un stage à débloquer : le bouton ouvre son dossier, et la carte se redessine après chaque action
function ajouterStage(stage, nomBadge, detail) {
  const titre = nomComplet(stage.etudiant_prenom, stage.etudiant_nom, 'Étudiant') + ' — ' + stage.entreprise;
  liste.appendChild(creerLigne(nomBadge, titre, detail, 'Ouvrir le dossier', function () {
    ouvrirDossier(stage.stage_id, chargerATraiter);
  }));
}

// Un nombre de choses à faire dans un onglet : rien n'est affiché s'il n'y en a pas
function ajouterNombre(nombre, titre, detail, onglet) {
  if (nombre === 0) {
    return;
  }
  liste.appendChild(creerLigne(String(nombre), titre, detail, 'Voir', function () {
    window.location.hash = onglet;
  }));
}

// Pour les conventions : l'onglet s'ouvre avec le bon filtre déjà choisi
function ajouterConventions(nombre, titre, detail, statut) {
  if (nombre === 0) {
    return;
  }
  liste.appendChild(creerLigne(String(nombre), titre, detail, 'Voir', function () {
    document.getElementById('filtre-statut-convention').value = statut;
    window.location.hash = 'conventions';
  }));
}

// Le maître de stage doit avoir un compte avant que l'étudiant puisse envoyer sa convention
function decrireEtapesDuCompte(stage) {
  if (!peutEcrire()) {
    return 'L\'administration du département doit le créer, puis le rattacher.';
  }
  if (stage.entreprise_statut === 'a_valider') {
    return '1. Validez l\'entreprise (onglet « Entreprises »). 2. Créez le compte (onglet « Utilisateurs »). 3. Rattachez-le dans le dossier.';
  }
  return '1. Créez le compte (onglet « Utilisateurs »). 2. Rattachez-le dans le dossier. L\'étudiant pourra alors envoyer sa convention.';
}

function afficherATraiter(aTraiter) {
  // L'administration générale consulte seulement : ces tâches reviennent aux admins des départements
  if (!peutEcrire()) {
    document.getElementById('titre-a-traiter').textContent = 'En attente dans les départements';
  }
  viderElement(liste);
  for (const stage of aTraiter.stages_sans_encadrant) {
    ajouterStage(stage, 'Encadrant à affecter', 'Personne ne valide encore sa convention ni ne suit son stage.');
  }
  for (const stage of aTraiter.stages_sans_maitre_de_stage) {
    ajouterStage(stage, 'Compte à créer', 'Son maître de stage n\'a pas de compte. ' + decrireEtapesDuCompte(stage));
  }
  ajouterNombre(aTraiter.entreprises_a_valider, 'Entreprises à valider', 'Proposées par des étudiants (liste commune à toute l\'école).', 'entreprises');
  ajouterConventions(aTraiter.conventions_a_generer, 'Conventions à générer', 'Validées par l\'encadrant : le PDF est à générer.', 'validee_encadrant');
  ajouterConventions(aTraiter.scans_a_verifier, 'Conventions signées à vérifier', 'Le scan est déposé : sa validation démarre le stage.', 'signee');
  ajouterNombre(aTraiter.attestations_a_valider, 'Attestations à valider', 'Déposées, en attente d\'une décision.', 'stages');
  ajouterNombre(aTraiter.soutenances_a_planifier, 'Soutenances à planifier', 'Le rapport final est validé.', 'soutenances');
  for (const stage of aTraiter.stages_a_cloturer) {
    ajouterStage(stage, 'Stage à clôturer', 'Tout est validé et noté : il reste à clôturer le stage.');
  }

  if (liste.children.length === 0) {
    liste.appendChild(creerElement('p', 'font-body text-body-md text-text-secondary', 'Rien à traiter pour le moment.'));
  }
}

export async function chargerATraiter() {
  let chemin = '/indicateurs/a-traiter';
  if (lireDepartementFiltre() !== '') {
    chemin = chemin + '?departement_id=' + encodeURIComponent(lireDepartementFiltre());
  }
  try {
    afficherATraiter(await appelerApi('GET', chemin));
  } catch (err) {
    afficherErreur(alerte, err.message);
  }
}
