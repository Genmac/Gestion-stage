// public/js/encadrant/etudiants.js
// L'onglet « etudiants » : le tableau des stages encadrés (recherche par nom, filtre par filière),
// et le tiroir « Dossier de stage » (jalons, documents, visites) ouvert par un clic sur une ligne.
// Routes : GET /stages, GET /stages/:id, GET /stages/:id/jalons, GET /stages/:id/visites, GET /documents/:id.
// La filière et le maître de stage ne sont pas dans la liste des stages : un appel de détail par étudiant (décidé).

import { appelerApi, telechargerFichier } from '../commun/api.js';
import { creerElement, viderElement, formaterDate, formaterDateHeure, afficherErreur, cacherMessage, ouvrirFenetre } from '../commun/outils.js';
import { creerBadgeStatutStage, creerBadgeJalon, creerBadgeVisite, libelleMode } from './badges.js';
import { chargerStagesSuivis, nomEtudiantDuStage } from './donnees.js';

const alerteListe = document.getElementById('alerte-etudiants');
const champRecherche = document.getElementById('champ-recherche-etudiant');
const filtreFiliere = document.getElementById('filtre-filiere');
const corpsTableau = document.getElementById('liste-etudiants');
const messageVide = document.getElementById('message-etudiants');
const alerteDossier = document.getElementById('alerte-dossier');

// Une ligne par étudiant : { stage, filiere, maitreStage, prochaine }
let lignes = [];

// ===================== PETITES FONCTIONS =====================

// Le premier jalon pas encore validé (le serveur les trie par date limite), ou null
function trouverProchaineEcheance(jalons) {
  for (const jalon of jalons) {
    if (jalon.statut !== 'valide') {
      return jalon;
    }
  }
  return null;
}

function nomDuMaitreStage(maitreStage) {
  if (maitreStage.nom === null || maitreStage.nom === undefined) {
    return 'Non renseigné';
  }
  if (maitreStage.prenom) {
    return maitreStage.prenom + ' ' + maitreStage.nom;
  }
  return maitreStage.nom;
}

// Lit le détail et les jalons d'un stage, et en fait une ligne du tableau
async function chargerLigne(stage) {
  const detail = await appelerApi('GET', '/stages/' + stage.id);
  const jalons = await appelerApi('GET', '/stages/' + stage.id + '/jalons');
  let filiere = '';
  if (detail.etudiant.filiere) {
    filiere = detail.etudiant.filiere;
  }
  return {
    stage: stage,
    filiere: filiere,
    maitreStage: nomDuMaitreStage(detail.maitre_stage),
    prochaine: trouverProchaineEcheance(jalons),
  };
}

// ===================== LE TABLEAU =====================

function creerCellule(texte, classes) {
  return creerElement('td', 'px-6 py-4 ' + classes, texte);
}

function creerCelluleEcheance(prochaine) {
  if (prochaine === null) {
    return creerCellule('Aucune', 'font-body text-body-md text-text-secondary');
  }
  let classes = 'font-body text-body-md text-text-secondary tabular-nums';
  if (prochaine.en_retard === true) {
    classes = 'font-body text-body-md text-status-refused-text tabular-nums';
  }
  return creerCellule(formaterDate(prochaine.date_limite), classes);
}

function creerLigneEtudiant(ligne) {
  const tr = creerElement('tr', 'hover:bg-background cursor-pointer');
  tr.appendChild(creerCellule(nomEtudiantDuStage(ligne.stage), 'font-body text-body-md font-medium'));
  let filiere = ligne.filiere;
  if (filiere === '') {
    filiere = 'Non renseignée';
  }
  tr.appendChild(creerCellule(filiere, 'font-body text-body-md text-text-secondary'));
  tr.appendChild(creerCellule(ligne.stage.entreprise_raison_sociale, 'font-body text-body-md text-text-secondary'));
  tr.appendChild(creerCellule(ligne.maitreStage, 'font-body text-body-md text-text-secondary'));

  const celluleStatut = creerCellule('', '');
  celluleStatut.appendChild(creerBadgeStatutStage(ligne.stage.statut));
  tr.appendChild(celluleStatut);

  tr.appendChild(creerCelluleEcheance(ligne.prochaine));
  tr.addEventListener('click', function () {
    ouvrirDossier(ligne);
  });
  return tr;
}

// Les lignes qui passent la recherche (nom ou prénom) et le filtre de filière
function filtrerLignes() {
  const texte = champRecherche.value.trim().toLowerCase();
  const filiere = filtreFiliere.value;
  return lignes.filter(function (ligne) {
    const nom = nomEtudiantDuStage(ligne.stage).toLowerCase();
    return nom.includes(texte) && (filiere === '' || ligne.filiere === filiere);
  });
}

function afficherTableau() {
  viderElement(corpsTableau);
  const visibles = filtrerLignes();
  if (visibles.length === 0) {
    messageVide.classList.remove('hidden');
    return;
  }
  messageVide.classList.add('hidden');
  for (const ligne of visibles) {
    corpsTableau.appendChild(creerLigneEtudiant(ligne));
  }
}

// Le filtre propose les filières présentes dans la liste ; la sélection en cours est conservée
function remplirFiltreFilieres() {
  const selection = filtreFiliere.value;
  while (filtreFiliere.options.length > 1) {
    filtreFiliere.remove(1);
  }
  const filieres = [];
  for (const ligne of lignes) {
    if (ligne.filiere !== '' && !filieres.includes(ligne.filiere)) {
      filieres.push(ligne.filiere);
    }
  }
  filieres.sort();
  for (const filiere of filieres) {
    const option = creerElement('option', null, filiere);
    option.value = filiere;
    filtreFiliere.appendChild(option);
  }
  filtreFiliere.value = selection;
}

// Appelée à chaque affichage de l'onglet
export async function chargerEtudiants() {
  cacherMessage(alerteListe);
  try {
    const stages = await chargerStagesSuivis();
    lignes = await Promise.all(stages.map(chargerLigne));
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }
  document.getElementById('compteur-etudiants').textContent = String(lignes.length);
  remplirFiltreFilieres();
  afficherTableau();
}

champRecherche.addEventListener('input', afficherTableau);
filtreFiliere.addEventListener('change', afficherTableau);

// ===================== LE TIROIR : DOSSIER DE STAGE =====================

function creerLigneDossier(badge, titre, sousTitre) {
  const ligne = creerElement('div', 'flex items-start justify-between gap-3 px-4 py-3 rounded border border-border-subtle');
  const textes = creerElement('div', 'flex flex-col gap-0.5');
  textes.appendChild(creerElement('p', 'font-label text-label-md text-text-primary', titre));
  if (sousTitre !== '') {
    textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary whitespace-pre-line', sousTitre));
  }
  ligne.appendChild(textes);
  if (badge !== null) {
    ligne.appendChild(badge);
  }
  return ligne;
}

function afficherMessageVide(conteneur, texte) {
  conteneur.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', texte));
}

function afficherJalons(jalons) {
  const conteneur = document.getElementById('dossier-jalons');
  viderElement(conteneur);
  if (jalons.length === 0) {
    afficherMessageVide(conteneur, 'Aucun jalon.');
    return;
  }
  for (const jalon of jalons) {
    let sousTitre = 'À rendre avant le ' + formaterDate(jalon.date_limite);
    if (jalon.commentaire) {
      sousTitre = sousTitre + '\nVotre remarque : ' + jalon.commentaire;
    }
    conteneur.appendChild(creerLigneDossier(creerBadgeJalon(jalon), jalon.libelle, sousTitre));
  }
}

// Un document se télécharge avec le jeton (un simple lien <a> répondrait 401)
async function telechargerDocument(fichier) {
  cacherMessage(alerteDossier);
  try {
    await telechargerFichier('/documents/' + fichier.id, fichier.nom_original);
  } catch (err) {
    afficherErreur(alerteDossier, err.message);
  }
}

function afficherDocuments(documents) {
  const conteneur = document.getElementById('dossier-documents');
  viderElement(conteneur);
  if (documents.length === 0) {
    afficherMessageVide(conteneur, 'Aucun document.');
    return;
  }
  for (const doc of documents) {
    const ligne = creerLigneDossier(null, doc.nom_original, 'Déposé le ' + formaterDateHeure(doc.created_at));
    const bouton = creerElement('button', 'px-3 py-1.5 rounded border border-border-strong text-text-primary font-label text-label-sm hover:bg-surface-muted', 'Télécharger');
    bouton.type = 'button';
    bouton.addEventListener('click', function () {
      telechargerDocument(doc);
    });
    ligne.appendChild(bouton);
    conteneur.appendChild(ligne);
  }
}

function afficherVisites(visites) {
  const conteneur = document.getElementById('dossier-visites');
  viderElement(conteneur);
  if (visites.length === 0) {
    afficherMessageVide(conteneur, 'Aucune visite.');
    return;
  }
  for (const visite of visites) {
    let sousTitre = libelleMode(visite.mode);
    if (visite.statut === 'realisee' && visite.compte_rendu) {
      sousTitre = sousTitre + '\n' + visite.compte_rendu;
    }
    conteneur.appendChild(creerLigneDossier(creerBadgeVisite(visite.statut), formaterDate(visite.date_visite), sousTitre));
  }
}

async function ouvrirDossier(ligne) {
  cacherMessage(alerteDossier);
  cacherMessage(alerteListe);
  const stageId = ligne.stage.id;
  let detail;
  let jalons;
  let visites;
  try {
    detail = await appelerApi('GET', '/stages/' + stageId);
    jalons = await appelerApi('GET', '/stages/' + stageId + '/jalons');
    visites = await appelerApi('GET', '/stages/' + stageId + '/visites');
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }

  document.getElementById('titre-dossier').textContent = 'Dossier de stage — ' + nomEtudiantDuStage(ligne.stage);
  document.getElementById('sous-titre-dossier').textContent = ligne.stage.entreprise_raison_sociale + ' · ' + ligne.stage.poste + ' · ' + ligne.stage.annee_universitaire;
  afficherJalons(jalons);
  afficherDocuments(detail.documents);
  afficherVisites(visites);
  ouvrirFenetre('fenetre-dossier-etudiant');
}