// public/js/maitre-stage/stagiaires.js
// L'onglet « stagiaires » (maquette « version améliorée ») : les actions en attente, une carte par stagiaire
// avec des filtres, les prochaines échéances, et le tiroir « Dossier stagiaire »
// (convention en lecture seule, jalons, tous les documents, visites, et les deux notes en lecture seule :
// le dossier complet, comme pour l'encadrant ; les notes ajoutées le 21 décembre).
// Les actions en attente sont DÉDUITES des données ; chaque bouton ouvre la fenêtre concernée.
// Routes : GET /stages et GET /jalons (voir donnees.js), GET /conventions/a-traiter, GET /evaluations/a-traiter :
// quatre appels pour l'onglet, quel que soit le nombre de stagiaires.
// À l'ouverture d'un dossier : GET /stages/:id (documents), GET /conventions/:id, GET /stages/:id/visites,
// GET /evaluations/:stageId (les notes), et GET /documents/:id pour un téléchargement.

import { appelerApi, telechargerFichier } from '../commun/api.js';
import { rendreLigneCliquable, dernierDocumentDuJalon } from '../commun/apercu.js';
import { creerElement, creerIcone, creerBouton, viderElement, formaterDate, formaterDateHeure, afficherErreur, cacherMessage, ouvrirFenetre, fermerFenetre } from '../commun/outils.js';
import { creerBadgeStagiaire, creerBadgeJalon, creerBadgeVisite, libelleMode, afficherCompteurOnglet } from './badges.js';
import { chargerDossiers, garderStagesEnCours, dateDuJourADakar, nomEtudiantDuStage, decrireFiliere, trouverAttestation, attestationADeposer, trouverDossierParStage } from './donnees.js';
import { ouvrirConvention, formaterGratification } from './conventions.js';
import { creerCarteNoteStage, creerCarteResultatJury } from '../commun/notes.js';
import { ouvrirEvaluation } from './evaluation.js';
import { ouvrirDepotAttestation } from './attestation.js';

const alerteOnglet = document.getElementById('alerte-stagiaires');
const listeActions = document.getElementById('liste-actions');
const sectionActions = document.getElementById('section-actions');
const bandeauAJour = document.getElementById('bandeau-a-jour');
const compteurActions = document.getElementById('compteur-actions');
const listeStagiaires = document.getElementById('liste-stagiaires');
const messageStagiaires = document.getElementById('message-stagiaires');

// Les dossiers chargés, et le filtre choisi : un clic sur un filtre redessine les cartes sans recharger
let dossiersCharges = [];
let filtreActif = 'tous';
const alerteDossier = document.getElementById('alerte-dossier');

// ===================== LES ACTIONS EN ATTENTE =====================

// Une action = { titre, sousTitre, bouton, auClic }
function creerCarteAction(action) {
  const carte = creerElement('div', 'p-4 rounded-lg bg-background border border-border-subtle flex items-center justify-between gap-4');
  const textes = creerElement('div');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', action.titre));
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', action.sousTitre));
  carte.appendChild(textes);
  const bouton = creerBouton(action.bouton, action.icone, 'px-4 py-2 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark shrink-0');
  bouton.addEventListener('click', action.auClic);
  carte.appendChild(bouton);
  return carte;
}

// Les conventions soumises, qui attendent la confirmation du maître de stage
function actionsConventions(conventions) {
  return conventions.map(function (convention) {
    return {
      titre: 'Confirmer la convention de ' + convention.etudiant_prenom + ' ' + convention.etudiant_nom,
      sousTitre: convention.entreprise + ' · ' + convention.annee_universitaire,
      bouton: 'Confirmer',
      icone: 'check',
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
        icone: 'upload_file',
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
      icone: 'grade',
      auClic: function () {
        const dossier = trouverDossierParStage(dossiers, stage.stage_id);
        let filiere = '';
        if (dossier !== null) {
          filiere = decrireFiliere(dossier.stage);
        }
        ouvrirEvaluation(stage.stage_id, nom, filiere, chargerStagiaires);
      },
    };
  });
}

// Rien à faire : le bandeau vert « à jour » ; sinon, la liste des actions
function afficherActions(actions) {
  viderElement(listeActions);
  const rienAFaire = actions.length === 0;
  bandeauAJour.classList.toggle('hidden', !rienAFaire);
  sectionActions.classList.toggle('hidden', rienAFaire);
  if (rienAFaire) {
    return;
  }
  let texte = actions.length + ' actions';
  if (actions.length === 1) {
    texte = '1 action';
  }
  compteurActions.textContent = texte;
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

// Les couleurs d'une carte selon le statut du stage : le rond des initiales et la barre
const COULEURS_CARTE = {
  declare: { rond: 'bg-primary-tint text-primary-dark', barre: 'bg-primary' },
  en_cours: { rond: 'bg-status-validated-bg text-status-validated-text', barre: 'bg-status-validated' },
  cloture: { rond: 'bg-surface-muted text-text-secondary', barre: 'bg-status-draft' },
};

// L'étape vue par le maître de stage : 1 la convention, 2 le stage, 3 la fin de stage (attestation, évaluation)
function decrireEtape(dossier, aujourdhui) {
  if (dossier.stage.statut === 'declare') {
    return 'Étape 1/3 · Convention en préparation';
  }
  if (dossier.stage.statut === 'cloture') {
    return 'Étape 3/3 · Stage clôturé';
  }
  const convention = dossier.convention;
  if (convention !== null && convention.date_fin !== null && convention.date_fin <= aujourdhui) {
    return 'Étape 3/3 · Attestation et évaluation';
  }
  return 'Étape 2/3 · Stage en cours';
}

// La part de la période de stage déjà écoulée, de 0 à 100, ou null si les dates manquent.
// Les dates sont du texte AAAA-MM-JJ : Date.parse les lit toutes de la même façon, la différence est juste.
function calculerPeriodeEcoulee(convention, aujourdhui) {
  if (convention === null || convention.date_debut === null || convention.date_fin === null) {
    return null;
  }
  const debut = Date.parse(convention.date_debut);
  const fin = Date.parse(convention.date_fin);
  const maintenant = Date.parse(aujourdhui);
  if (fin <= debut) {
    return 100;
  }
  const part = Math.round(((maintenant - debut) / (fin - debut)) * 100);
  return Math.min(100, Math.max(0, part));
}

// « Étape 2/3 · Stage en cours   65 % de la période », puis la barre
function creerProgression(dossier, aujourdhui) {
  const bloc = creerElement('div', 'flex flex-col gap-1');
  const ligne = creerElement('div', 'flex items-center justify-between gap-2 text-text-secondary');
  ligne.appendChild(creerElement('span', 'font-body text-body-sm', decrireEtape(dossier, aujourdhui)));

  let pourcentage = calculerPeriodeEcoulee(dossier.convention, aujourdhui);
  if (dossier.stage.statut === 'cloture') {
    pourcentage = 100;
  }
  if (pourcentage !== null) {
    ligne.appendChild(creerElement('span', 'font-label text-label-md tabular-nums shrink-0', pourcentage + ' % de la période'));
  }
  bloc.appendChild(ligne);

  const fond = creerElement('div', 'w-full h-1.5 rounded-full bg-surface-muted overflow-hidden');
  const barre = creerElement('div', 'h-full rounded-full ' + COULEURS_CARTE[dossier.stage.statut].barre);
  barre.style.width = (pourcentage || 0) + '%'; // une largeur calculée : style, pas une classe Tailwind
  fond.appendChild(barre);
  bloc.appendChild(fond);
  return bloc;
}

// Les dates, ou « Dates à définir » en orange si la convention ne les a pas encore
function creerDates(convention) {
  const texte = decrireDates(convention);
  if (texte === 'Dates à définir') {
    const zone = creerElement('span', 'inline-flex items-center gap-1 text-status-pending-text');
    zone.append(creerIcone('schedule', 'text-headline-sm'), creerElement('span', 'font-body text-body-sm', texte));
    return zone;
  }
  const zone = creerElement('span', 'inline-flex items-center gap-1 text-text-secondary tabular-nums');
  zone.append(creerIcone('calendar_today', 'text-headline-sm'), creerElement('span', 'font-body text-body-sm', texte));
  return zone;
}

// Une convention à confirmer : le bouton ouvre la convention ; sinon il ouvre le dossier
function creerBoutonCarte(dossier) {
  if (dossier.convention !== null && dossier.convention.statut === 'soumise') {
    const bouton = creerBouton('Relire la convention', 'description', 'px-3 py-1.5 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark shrink-0');
    bouton.addEventListener('click', function () {
      ouvrirConvention(dossier.convention.id, chargerStagiaires);
    });
    return bouton;
  }
  const bouton = creerBouton('Voir le dossier', 'folder_open', 'px-3 py-1.5 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark shrink-0');
  bouton.addEventListener('click', function () {
    ouvrirDossier(dossier);
  });
  return bouton;
}

function creerCarteStagiaire(dossier, aujourdhui) {
  const carte = creerElement('article', 'bg-surface rounded-lg border border-border-subtle p-5 shadow-sm flex flex-col justify-between gap-4');
  const haut = creerElement('div', 'flex flex-col gap-3');

  const entete = creerElement('div', 'flex items-center justify-between gap-2');
  const stage = dossier.stage;
  const initiales = (stage.etudiant_prenom.charAt(0) + stage.etudiant_nom.charAt(0)).toUpperCase();
  entete.appendChild(creerElement('span', 'w-10 h-10 rounded-full flex items-center justify-center font-label text-label-lg shrink-0 ' + COULEURS_CARTE[stage.statut].rond, initiales));
  entete.appendChild(creerBadgeStagiaire(stage));
  haut.appendChild(entete);

  const identite = creerElement('div');
  identite.appendChild(creerElement('h3', 'font-headline text-headline-sm text-text-primary', nomEtudiantDuStage(stage)));
  identite.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', decrireFiliere(dossier.stage) + ' · ' + stage.annee_universitaire));
  haut.appendChild(identite);

  // Le sujet vient de la convention : avant qu'elle soit remplie, on donne le poste déclaré
  let sujet = stage.poste;
  if (dossier.convention !== null && dossier.convention.sujet) {
    sujet = dossier.convention.sujet;
  }
  haut.appendChild(creerElement('p', 'font-body text-body-md text-text-primary', sujet));
  haut.appendChild(creerProgression(dossier, aujourdhui));
  carte.appendChild(haut);

  const pied = creerElement('footer', 'pt-4 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2');
  pied.append(creerDates(dossier.convention), creerBoutonCarte(dossier));
  carte.appendChild(pied);
  return carte;
}

// Le filtre « tous », ou un statut de stage : declare, en_cours, cloture
function correspondAuFiltre(dossier) {
  return filtreActif === 'tous' || dossier.stage.statut === filtreActif;
}

function afficherStagiaires() {
  viderElement(listeStagiaires);
  const dossiers = dossiersCharges.filter(correspondAuFiltre);
  messageStagiaires.classList.toggle('hidden', dossiers.length > 0);
  messageStagiaires.textContent = 'Aucun stagiaire pour le moment.';
  if (filtreActif !== 'tous') {
    messageStagiaires.textContent = 'Aucun stagiaire dans cette catégorie.';
  }
  const aujourdhui = dateDuJourADakar();
  for (const dossier of dossiers) {
    listeStagiaires.appendChild(creerCarteStagiaire(dossier, aujourdhui));
  }
}

function compterParStatut(statut) {
  return dossiersCharges.filter(function (dossier) {
    return dossier.stage.statut === statut;
  }).length;
}

// Les nombres : à côté du titre, dans les filtres, dans la colonne de droite et sur l'onglet
function afficherCompteurs() {
  const total = dossiersCharges.length;
  document.getElementById('compteur-stagiaires').textContent = String(total);
  document.getElementById('nombre-filtre-tous').textContent = String(total);
  document.getElementById('nombre-filtre-en_cours').textContent = String(compterParStatut('en_cours'));
  document.getElementById('nombre-filtre-declare').textContent = String(compterParStatut('declare'));
  document.getElementById('nombre-filtre-cloture').textContent = String(compterParStatut('cloture'));
  document.getElementById('chiffre-en-cours').textContent = String(compterParStatut('en_cours'));
  document.getElementById('chiffre-preparation').textContent = String(compterParStatut('declare'));
  afficherCompteurOnglet('compteur-onglet-stagiaires', total);
}

// Un clic sur un filtre : il devient le seul « appuyé » (couleur foncée), puis on redessine les cartes
function choisirFiltre(boutonChoisi) {
  filtreActif = boutonChoisi.dataset.filtre;
  for (const bouton of document.querySelectorAll('[data-filtre]')) {
    const choisi = bouton === boutonChoisi;
    bouton.setAttribute('aria-pressed', String(choisi));
    bouton.classList.toggle('bg-primary-dark', choisi);
    bouton.classList.toggle('text-white', choisi);
    bouton.classList.toggle('bg-surface-muted', !choisi);
    bouton.classList.toggle('text-text-secondary', !choisi);
    bouton.classList.toggle('hover:bg-border-subtle', !choisi);
  }
  afficherStagiaires();
}

for (const bouton of document.querySelectorAll('[data-filtre]')) {
  bouton.addEventListener('click', function () {
    choisirFiltre(bouton);
  });
}

// ===================== LES PROCHAINES ÉCHÉANCES =====================

// Les jalons que l'étudiant (ou le maître de stage, pour l'attestation) doit encore déposer, les plus proches d'abord
function trouverEcheances() {
  const echeances = [];
  for (const dossier of garderStagesEnCours(dossiersCharges)) {
    for (const jalon of dossier.jalons) {
      if (jalon.statut === 'a_faire' || jalon.statut === 'a_revoir') {
        echeances.push({ jalon: jalon, nom: nomEtudiantDuStage(dossier.stage) });
      }
    }
  }
  echeances.sort(function (a, b) {
    return a.jalon.date_limite < b.jalon.date_limite ? -1 : 1;
  });
  return echeances.slice(0, 5);
}

function afficherEcheances() {
  const liste = document.getElementById('liste-echeances');
  viderElement(liste);
  const echeances = trouverEcheances();
  if (echeances.length === 0) {
    liste.appendChild(creerElement('li', 'font-body text-body-sm text-text-secondary', 'Aucune échéance à venir.'));
    return;
  }
  for (const echeance of echeances) {
    const ligne = creerElement('li', 'flex items-start justify-between gap-2');
    const textes = creerElement('div');
    textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', echeance.jalon.libelle));
    textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', echeance.nom));
    ligne.appendChild(textes);
    let classesDate = 'font-label text-label-md text-text-secondary tabular-nums shrink-0';
    let texteDate = formaterDate(echeance.jalon.date_limite);
    if (echeance.jalon.en_retard === true) {
      classesDate = 'font-label text-label-md text-status-refused-text tabular-nums shrink-0';
      texteDate = 'En retard · ' + texteDate;
    }
    ligne.appendChild(creerElement('span', classesDate, texteDate));
    liste.appendChild(ligne);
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
  dossiersCharges = dossiers;
  afficherCompteurs();
  afficherStagiaires();
  afficherEcheances();
  afficherCompteurOnglet('compteur-onglet-conventions', conventions.length);
}

// ===================== LE TIROIR : DOSSIER STAGIAIRE =====================

// La convention en lecture seule : sujet, dates, gratification, missions (les champs vides d'un brouillon sont ignorés)
function decrireConvention(convention) {
  if (convention === null) {
    return 'Pas encore de convention.';
  }
  const lignes = [];
  if (convention.sujet) {
    lignes.push('Sujet : ' + convention.sujet);
  }
  lignes.push(decrireDates(convention));
  lignes.push('Gratification : ' + formaterGratification(convention.gratification));
  if (convention.missions) {
    lignes.push('Missions : ' + convention.missions);
  }
  return lignes.join('\n');
}

// Une convention confirmée, pas encore validée par l'encadrant : le maître de stage peut encore
// la renvoyer en correction s'il voit une erreur (décision du 12 décembre)
function afficherBoutonCorrection(convention) {
  if (convention === null || convention.statut !== 'confirmee') {
    return;
  }
  const bouton = creerBouton('Demander une correction', 'edit_note', 'px-3 py-1.5 rounded border border-border-strong text-text-primary font-label text-label-sm hover:bg-surface-muted');
  bouton.addEventListener('click', function () {
    fermerFenetre('fenetre-dossier-stagiaire');
    ouvrirConvention(convention.id, chargerStagiaires, 'corriger');
  });
  document.getElementById('dossier-convention-pdf').appendChild(bouton);
}

// Le PDF n'existe qu'à partir de la génération : avant, pas de bouton
function afficherBoutonPdf(convention) {
  const zone = document.getElementById('dossier-convention-pdf');
  viderElement(zone);
  afficherBoutonCorrection(convention);
  const statutsAvecPdf = ['generee', 'signee', 'validee'];
  if (convention === null || !statutsAvecPdf.includes(convention.statut)) {
    return;
  }
  const bouton = creerBouton('Télécharger le PDF', 'download', 'px-3 py-1.5 rounded border border-border-strong text-text-primary font-label text-label-sm hover:bg-surface-muted');
  bouton.addEventListener('click', async function () {
    try {
      await telechargerFichier('/conventions/' + convention.id + '/pdf', (convention.numero || 'convention') + '.pdf');
    } catch (err) {
      afficherErreur(alerteDossier, err.message);
    }
  });
  zone.appendChild(bouton);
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
    // Un jalon déposé ou validé : un clic montre son fichier
    const fichier = dernierDocumentDuJalon(jalon);
    if (fichier !== null) {
      rendreLigneCliquable(ligne, fichier, ligne.firstChild); // sous le titre
    }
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
    const bouton = creerBouton('Télécharger', 'download', 'text-primary-dark font-label hover:underline');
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

// La note de stage (la sienne) et le résultat du jury (dont il est membre), en lecture seule
function afficherNotes(evaluation) {
  const conteneur = document.getElementById('dossier-notes');
  viderElement(conteneur);
  conteneur.appendChild(creerCarteNoteStage(evaluation.note_stage));
  conteneur.appendChild(creerCarteResultatJury(evaluation.note_jury));
}

// Le tiroir lit ce que la carte n'a pas : la convention complète (gratification, missions, numéro),
// les documents, les visites et les notes. Quatre appels, pour ce seul stagiaire.
async function ouvrirDossier(dossier) {
  cacherMessage(alerteDossier);
  cacherMessage(alerteOnglet);
  let detail;
  let visites;
  let evaluation;
  let convention = null;
  try {
    detail = await appelerApi('GET', '/stages/' + dossier.stage.id);
    visites = await appelerApi('GET', '/stages/' + dossier.stage.id + '/visites');
    evaluation = await appelerApi('GET', '/evaluations/' + dossier.stage.id);
    if (dossier.convention !== null) {
      convention = await appelerApi('GET', '/conventions/' + dossier.convention.id);
    }
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
    return;
  }
  document.getElementById('titre-dossier').textContent = nomEtudiantDuStage(dossier.stage) + ' — Dossier stagiaire';
  document.getElementById('sous-titre-dossier').textContent = dossier.stage.entreprise_raison_sociale + ' · ' + dossier.stage.annee_universitaire;
  document.getElementById('dossier-convention').textContent = decrireConvention(convention);
  afficherBoutonPdf(convention);
  afficherJalons(dossier.jalons);
  afficherDocuments(detail);
  afficherVisites(visites);
  afficherNotes(evaluation);
  ouvrirFenetre('fenetre-dossier-stagiaire');
}