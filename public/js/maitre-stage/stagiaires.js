// public/js/maitre-stage/stagiaires.js
// L'onglet « stagiaires » : les actions en attente, une carte par stagiaire, et le tiroir « Dossier stagiaire »
// (convention en lecture seule, jalons, tous les documents, visites : le dossier complet, comme pour l'encadrant).
// Les actions en attente sont DÉDUITES des données ; chaque bouton ouvre la fenêtre concernée.
// Routes : GET /stages (+ détail, jalons, convention : voir donnees.js), GET /conventions/a-traiter,
// GET /evaluations/a-traiter, GET /stages/:id/visites, GET /documents/:id.

import { appelerApi, telechargerFichier } from '../commun/api.js';
import { creerElement, viderElement, formaterDate, formaterDateHeure, afficherErreur, cacherMessage, ouvrirFenetre } from '../commun/outils.js';
import { creerBadgeStagiaire, creerBadgeJalon, creerBadgeVisite, libelleMode } from './badges.js';
import { chargerDossiers, garderStagesEnCours, dateDuJourADakar, nomEtudiantDuStage, decrireFiliere, trouverAttestation, attestationADeposer, trouverDossierParStage } from './donnees.js';
import { ouvrirConvention } from './conventions.js';
import { ouvrirEvaluation } from './evaluation.js';
import { ouvrirDepotAttestation } from './attestation.js';

const alerteOnglet = document.getElementById('alerte-stagiaires');
const listeActions = document.getElementById('liste-actions');
const messageActions = document.getElementById('message-actions');
const compteurActions = document.getElementById('compteur-actions');
const listeStagiaires = document.getElementById('liste-stagiaires');
const messageStagiaires = document.getElementById('message-stagiaires');
const alerteDossier = document.getElementById('alerte-dossier');

// ===================== LES ACTIONS EN ATTENTE =====================

// Une action = { titre, sousTitre, bouton, auClic }
function creerCarteAction(action) {
  const carte = creerElement('div', 'p-4 rounded-lg bg-background border border-border-subtle flex items-center justify-between gap-4');
  const textes = creerElement('div');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', action.titre));
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', action.sousTitre));
  carte.appendChild(textes);
  const bouton = creerElement('button', 'px-4 py-2 rounded bg-primary text-on-primary font-label text-label-md hover:bg-primary-dark shrink-0', action.bouton);
  bouton.type = 'button';
  bouton.addEventListener('click', action.auClic);
  carte.appendChild(bouton);
  return carte;
}

// Les conventions soumises, qui attendent la confirmation du maître de stage
function actionsConventions(conventions) {
  return conventions.map(function (convention) {
    return {
      titre: 'Confirmer la convention de ' + convention.etudiant_prenom + ' ' + convention.etudiant_nom,
      sousTitre: convention.entreprise,
      bouton: 'Confirmer',
      auClic: function () {
        ouvrirConvention(convention.id, chargerStagiaires);
      },
    };
  });
}

// L'attestation n'est « à déposer » qu'à partir de la fin du stage : sinon l'action apparaîtrait dès le premier jour
function actionsAttestations(dossiers) {
  const actions = [];
  const aujourdhui = dateDuJourADakar();
  for (const dossier of garderStagesEnCours(dossiers)) {
    const jalon = trouverAttestation(dossier);
    const finDeStageAtteinte = dossier.convention !== null && dossier.convention.date_fin !== null && dossier.convention.date_fin <= aujourdhui;
    if (attestationADeposer(jalon) && finDeStageAtteinte) {
      const nom = nomEtudiantDuStage(dossier.stage);
      actions.push({
        titre: 'Déposer l\'attestation de ' + nom,
        sousTitre: 'Fin de stage le ' + formaterDate(dossier.convention.date_fin),
        bouton: 'Déposer',
        auClic: function () {
          ouvrirDepotAttestation(jalon.id, nom, chargerStagiaires);
        },
      });
    }
  }
  return actions;
}

// Les stages dont la fin est arrivée et qui n'ont pas encore de note de stage (route de C)
function actionsEvaluations(stagesAEvaluer, dossiers) {
  return stagesAEvaluer.map(function (stage) {
    const nom = stage.etudiant_prenom + ' ' + stage.etudiant_nom;
    return {
      titre: 'Remplir l\'évaluation de ' + nom,
      sousTitre: 'Fin de stage le ' + formaterDate(stage.date_fin),
      bouton: 'Évaluer',
      auClic: function () {
        const dossier = trouverDossierParStage(dossiers, stage.stage_id);
        let filiere = '';
        if (dossier !== null) {
          filiere = decrireFiliere(dossier.detail);
        }
        ouvrirEvaluation(stage.stage_id, nom, filiere, chargerStagiaires);
      },
    };
  });
}

function afficherActions(actions) {
  viderElement(listeActions);
  if (actions.length === 0) {
    compteurActions.classList.add('hidden');
    messageActions.classList.remove('hidden');
    return;
  }
  messageActions.classList.add('hidden');
  let texte = actions.length + ' actions';
  if (actions.length === 1) {
    texte = '1 action';
  }
  compteurActions.textContent = texte;
  compteurActions.classList.remove('hidden');
  for (const action of actions) {
    listeActions.appendChild(creerCarteAction(action));
  }
}

// ===================== LES CARTES DES STAGIAIRES =====================

function decrireDates(convention) {
  if (convention === null || convention.date_debut === null || convention.date_fin === null) {
    return 'Dates à définir';
  }
  return formaterDate(convention.date_debut) + ' — ' + formaterDate(convention.date_fin);
}

function creerCarteStagiaire(dossier) {
  const carte = creerElement('div', 'bg-surface rounded-lg border border-border-subtle p-5 shadow-sm flex flex-col gap-2 hover:border-primary cursor-pointer');
  carte.setAttribute('role', 'button');
  carte.tabIndex = 0;

  const entete = creerElement('div', 'flex items-center justify-between gap-2');
  entete.appendChild(creerElement('h3', 'font-headline text-headline-sm text-text-primary', nomEtudiantDuStage(dossier.stage)));
  entete.appendChild(creerBadgeStagiaire(dossier.stage));
  carte.appendChild(entete);
  carte.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Polytech Diamniadio — ' + decrireFiliere(dossier.detail)));
  carte.appendChild(creerElement('p', 'font-body text-body-sm text-text-primary tabular-nums', decrireDates(dossier.convention)));

  carte.addEventListener('click', function () {
    ouvrirDossier(dossier);
  });
  carte.addEventListener('keydown', function (evenement) {
    if (evenement.key === 'Enter') {
      ouvrirDossier(dossier);
    }
  });
  return carte;
}

function afficherStagiaires(dossiers) {
  viderElement(listeStagiaires);
  if (dossiers.length === 0) {
    messageStagiaires.classList.remove('hidden');
    return;
  }
  messageStagiaires.classList.add('hidden');
  for (const dossier of dossiers) {
    listeStagiaires.appendChild(creerCarteStagiaire(dossier));
  }
}

// Appelée à chaque affichage de l'onglet (et après une action faite depuis cet onglet)
export async function chargerStagiaires() {
  cacherMessage(alerteOnglet);
  let dossiers;
  let conventions;
  let stagesAEvaluer;
  try {
    dossiers = await chargerDossiers();
    conventions = await appelerApi('GET', '/conventions/a-traiter');
    stagesAEvaluer = await appelerApi('GET', '/evaluations/a-traiter');
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
    return;
  }
  const actions = actionsConventions(conventions).concat(actionsAttestations(dossiers), actionsEvaluations(stagesAEvaluer, dossiers));
  afficherActions(actions);
  afficherStagiaires(dossiers);
}

// ===================== LE TIROIR : DOSSIER STAGIAIRE =====================

// La convention en lecture seule : sujet, dates, missions (les champs vides d'un brouillon sont ignorés)
function decrireConvention(convention) {
  if (convention === null) {
    return 'Pas encore de convention.';
  }
  const lignes = [];
  if (convention.sujet) {
    lignes.push('Sujet : ' + convention.sujet);
  }
  lignes.push(decrireDates(convention));
  if (convention.missions) {
    lignes.push('Missions : ' + convention.missions);
  }
  return lignes.join('\n');
}

function creerLigneDossier(titre, sousTitre) {
  const ligne = creerElement('div', 'p-3 rounded border border-border-subtle flex items-center justify-between gap-3');
  const textes = creerElement('div', 'flex flex-col gap-0.5');
  textes.appendChild(creerElement('span', 'text-text-primary', titre));
  // whitespace-pre-line : un retour à la ligne (\n) dans le texte s'affiche comme un vrai retour à la ligne
  textes.appendChild(creerElement('span', 'text-text-secondary whitespace-pre-line', sousTitre));
  ligne.appendChild(textes);
  return ligne;
}

// Les jalons du stage (déjà chargés avec le dossier), avec leur statut : le maître de stage suit l'avancement
// sans rien décider (c'est l'encadrant qui valide, l'administration pour l'attestation).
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
      sousTitre = sousTitre + '\nRemarque de l\'encadrant : ' + jalon.commentaire;
    }
    const ligne = creerLigneDossier(jalon.libelle, sousTitre);
    ligne.appendChild(creerBadgeJalon(jalon));
    conteneur.appendChild(ligne);
  }
}

// Ce qu'est un document, pour ceux qui ne sont pas rattachés à un jalon (leur nom de fichier ne le dit pas toujours)
function decrireDocument(fichier) {
  let description = 'Déposé le ' + formaterDateHeure(fichier.created_at);
  if (fichier.type === 'preuve_acceptation') {
    description = 'Preuve d\'acceptation · ' + description;
  }
  if (fichier.type === 'convention_signee') {
    description = 'Convention signée · ' + description;
  }
  return description;
}

function afficherMessageVide(conteneur, texte) {
  conteneur.appendChild(creerElement('p', 'text-text-secondary', texte));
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

// Tous les documents du dossier, comme pour l'encadrant : preuve d'acceptation, convention signée, rapports, attestation
function afficherDocuments(detail) {
  const conteneur = document.getElementById('dossier-documents');
  viderElement(conteneur);
  if (detail.documents.length === 0) {
    afficherMessageVide(conteneur, 'Aucun document déposé.');
    return;
  }
  for (const fichier of detail.documents) {
    const ligne = creerLigneDossier(fichier.nom_original, decrireDocument(fichier));
    const bouton = creerElement('button', 'text-primary-dark font-label hover:underline', 'Télécharger');
    bouton.type = 'button';
    bouton.addEventListener('click', function () {
      telechargerDocument(fichier);
    });
    ligne.appendChild(bouton);
    conteneur.appendChild(ligne);
  }
}

// Toutes les visites (prévues, réalisées avec leur compte rendu, annulées), comme pour l'encadrant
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
      sousTitre = sousTitre + '\nCompte rendu : ' + visite.compte_rendu;
    }
    const ligne = creerLigneDossier(formaterDate(visite.date_visite), sousTitre);
    ligne.appendChild(creerBadgeVisite(visite.statut));
    conteneur.appendChild(ligne);
  }
}

async function ouvrirDossier(dossier) {
  cacherMessage(alerteDossier);
  cacherMessage(alerteOnglet);
  let visites;
  try {
    visites = await appelerApi('GET', '/stages/' + dossier.stage.id + '/visites');
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
    return;
  }
  document.getElementById('titre-dossier').textContent = nomEtudiantDuStage(dossier.stage) + ' — Dossier stagiaire';
  document.getElementById('dossier-convention').textContent = decrireConvention(dossier.convention);
  afficherJalons(dossier.jalons);
  afficherDocuments(dossier.detail);
  afficherVisites(visites);
  ouvrirFenetre('fenetre-dossier-stagiaire');
}