// public/js/encadrant/etudiants.js
// L'onglet « etudiants » : une carte par stage encadré (recherche par nom, filtres par filière et par statut),
// les prochaines échéances, et le tiroir « Dossier de stage » (convention, jalons, documents, visites,
// et les deux notes en lecture seule, ajoutées le 21 décembre).
// Routes : GET /stages et GET /jalons pour les cartes (deux appels, quel que soit le nombre d'étudiants) ;
// GET /stages/:id, GET /stages/:id/jalons, GET /stages/:id/visites, GET /evaluations/:stageId, GET /conventions/:id
// à l'ouverture d'un dossier.

import { appelerApi, telechargerFichier } from '../commun/api.js';
import { rendreLigneCliquable, dernierDocumentDuJalon } from '../commun/apercu.js';
import { creerElement, creerIcone, creerBouton, viderElement, garderLesElementsDuStage, formaterDate, formaterDateHeure, afficherErreur, cacherMessage, ouvrirFenetre, fermerFenetre } from '../commun/outils.js';
import { creerBadgeStatutStage, creerBadgeJalon, creerBadgeVisite, libelleMode } from './badges.js';
import { chargerStagesSuivis, nomEtudiantDuStage } from './donnees.js';
import { LIBELLES_STATUTS, formaterGratification } from './conventions.js';
import { creerCarteNoteStage, creerCarteResultatJury } from '../commun/notes.js';

const alerteListe = document.getElementById('alerte-etudiants');
const champRecherche = document.getElementById('champ-recherche-etudiant');
const filtreFiliere = document.getElementById('filtre-filiere');
const listeCartes = document.getElementById('liste-etudiants');
const messageVide = document.getElementById('message-etudiants');
const alerteDossier = document.getElementById('alerte-dossier');

// Une ligne par étudiant : { stage, filiere, maitreStage, jalons, prochaine }
let lignes = [];
// Le filtre de statut choisi : 'tous', 'en_cours', 'declare' ou 'cloture'
let filtreActif = 'tous';
// L'étudiant dont le dossier est ouvert, et le jalon qu'on modifie ou qu'on supprime
let ligneOuverte = null;
let jalonChoisi = null;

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

// Le maître de stage d'une ligne de GET /stages : son compte s'il en a un, sinon le nom saisi par l'étudiant
function nomDuMaitreStage(stage) {
  if (stage.maitre_stage_id) {
    return stage.maitre_stage_prenom + ' ' + stage.maitre_stage_nom;
  }
  if (stage.ms_nom) {
    return stage.ms_nom;
  }
  return 'Non renseigné';
}

// Une ligne par étudiant, à partir de son stage et de TOUS les jalons (on garde ceux de son stage)
function creerLigne(stage, tousLesJalons) {
  const jalons = garderLesElementsDuStage(tousLesJalons, stage.id);
  let filiere = '';
  if (stage.etudiant_filiere) {
    filiere = stage.etudiant_filiere;
  }
  return {
    stage: stage,
    filiere: filiere,
    maitreStage: nomDuMaitreStage(stage),
    jalons: jalons,
    prochaine: trouverProchaineEcheance(jalons),
  };
}

// ===================== LES CARTES =====================

// Les couleurs d'une carte selon le statut du stage : le rond des initiales et la barre des jalons
const COULEURS_CARTE = {
  declare: { rond: 'bg-primary-tint text-primary-dark', barre: 'bg-primary' },
  en_cours: { rond: 'bg-status-validated-bg text-status-validated-text', barre: 'bg-status-validated' },
  cloture: { rond: 'bg-surface-muted text-text-secondary', barre: 'bg-status-draft' },
};

// « 3/5 jalons validés » et la barre : l'avancement réel du suivi
function creerProgression(ligne) {
  const total = ligne.jalons.length;
  const valides = ligne.jalons.filter(function (jalon) {
    return jalon.statut === 'valide';
  }).length;

  const bloc = creerElement('div', 'flex flex-col gap-1');
  let texte = 'Pas encore de jalons (ils arrivent avec la convention validée)';
  if (total > 0) {
    texte = valides + '/' + total + ' jalons validés';
  }
  bloc.appendChild(creerElement('span', 'font-body text-body-sm text-text-secondary', texte));

  const fond = creerElement('div', 'w-full h-1.5 rounded-full bg-surface-muted overflow-hidden');
  const barre = creerElement('div', 'h-full rounded-full ' + COULEURS_CARTE[ligne.stage.statut].barre);
  let pourcentage = 0;
  if (total > 0) {
    pourcentage = Math.round((valides / total) * 100);
  }
  barre.style.width = pourcentage + '%'; // une largeur calculée : style, pas une classe Tailwind
  fond.appendChild(barre);
  bloc.appendChild(fond);
  return bloc;
}

// La prochaine échéance (en rouge si elle est en retard), ou « Aucune échéance »
function creerEcheanceCarte(prochaine) {
  if (prochaine === null) {
    const zone = creerElement('span', 'inline-flex items-center gap-1 text-text-secondary');
    zone.append(creerIcone('event_available', 'text-headline-sm'), creerElement('span', 'font-body text-body-sm', 'Aucune échéance'));
    return zone;
  }
  let classes = 'inline-flex items-center gap-1 text-text-secondary tabular-nums';
  let texte = prochaine.libelle + ' · ' + formaterDate(prochaine.date_limite);
  if (prochaine.en_retard === true) {
    classes = 'inline-flex items-center gap-1 text-status-refused-text tabular-nums';
    texte = 'En retard · ' + texte;
  }
  const zone = creerElement('span', classes);
  zone.append(creerIcone('calendar_today', 'text-headline-sm'), creerElement('span', 'font-body text-body-sm', texte));
  return zone;
}

function creerCarteEtudiant(ligne) {
  const carte = creerElement('article', 'bg-surface rounded-lg border border-border-subtle p-5 shadow-sm flex flex-col justify-between gap-4');
  const haut = creerElement('div', 'flex flex-col gap-3');

  const stage = ligne.stage;
  const entete = creerElement('div', 'flex items-center justify-between gap-2');
  const initiales = (stage.etudiant_prenom.charAt(0) + stage.etudiant_nom.charAt(0)).toUpperCase();
  entete.appendChild(creerElement('span', 'w-10 h-10 rounded-full flex items-center justify-center font-label text-label-lg shrink-0 ' + COULEURS_CARTE[stage.statut].rond, initiales));
  entete.appendChild(creerBadgeStatutStage(stage.statut));
  haut.appendChild(entete);

  const identite = creerElement('div');
  identite.appendChild(creerElement('h3', 'font-headline text-headline-sm text-text-primary', nomEtudiantDuStage(stage)));
  let filiere = ligne.filiere;
  if (filiere === '') {
    filiere = 'Filière non renseignée';
  }
  identite.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', filiere));
  haut.appendChild(identite);

  const entreprise = creerElement('p', 'inline-flex items-center gap-1 font-body text-body-md text-text-primary');
  entreprise.append(creerIcone('business', 'text-headline-sm text-primary-dark'), creerElement('span', '', stage.entreprise_raison_sociale + ' · ' + ligne.maitreStage + ' · ' + stage.annee_universitaire));
  haut.appendChild(entreprise);
  haut.appendChild(creerProgression(ligne));
  carte.appendChild(haut);

  const pied = creerElement('footer', 'pt-4 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2');
  const bouton = creerBouton('Voir le dossier', 'folder_open', 'px-3 py-1.5 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark shrink-0');
  bouton.addEventListener('click', function () {
    ouvrirDossier(ligne);
  });
  pied.append(creerEcheanceCarte(ligne.prochaine), bouton);
  carte.appendChild(pied);
  return carte;
}

// Les lignes qui passent la recherche (nom ou prénom), le filtre de filière et le filtre de statut
function filtrerLignes() {
  const texte = champRecherche.value.trim().toLowerCase();
  const filiere = filtreFiliere.value;
  return lignes.filter(function (ligne) {
    const nom = nomEtudiantDuStage(ligne.stage).toLowerCase();
    const bonStatut = filtreActif === 'tous' || ligne.stage.statut === filtreActif;
    return nom.includes(texte) && (filiere === '' || ligne.filiere === filiere) && bonStatut;
  });
}

function afficherCartes() {
  viderElement(listeCartes);
  const visibles = filtrerLignes();
  if (visibles.length === 0) {
    messageVide.classList.remove('hidden');
    return;
  }
  messageVide.classList.add('hidden');
  for (const ligne of visibles) {
    listeCartes.appendChild(creerCarteEtudiant(ligne));
  }
}

function compterParStatut(statut) {
  return lignes.filter(function (ligne) {
    return ligne.stage.statut === statut;
  }).length;
}

// Les nombres : à côté du titre, dans les filtres et dans la colonne de droite
function afficherNombres() {
  document.getElementById('compteur-liste-etudiants').textContent = String(lignes.length);
  document.getElementById('nombre-filtre-tous').textContent = String(lignes.length);
  document.getElementById('nombre-filtre-en_cours').textContent = String(compterParStatut('en_cours'));
  document.getElementById('nombre-filtre-declare').textContent = String(compterParStatut('declare'));
  document.getElementById('nombre-filtre-cloture').textContent = String(compterParStatut('cloture'));
  document.getElementById('chiffre-en-cours').textContent = String(compterParStatut('en_cours'));
  document.getElementById('chiffre-preparation').textContent = String(compterParStatut('declare'));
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
  afficherCartes();
}

// ===================== LES PROCHAINES ÉCHÉANCES =====================

// Les jalons encore à déposer des stages en cours, les plus proches d'abord (5 au plus)
function trouverEcheances() {
  const echeances = [];
  for (const ligne of lignes) {
    if (ligne.stage.statut !== 'en_cours') {
      continue;
    }
    for (const jalon of ligne.jalons) {
      if (jalon.statut === 'a_faire' || jalon.statut === 'a_revoir') {
        echeances.push({ jalon: jalon, nom: nomEtudiantDuStage(ligne.stage) });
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
    const tousLesJalons = await appelerApi('GET', '/jalons');
    lignes = stages.map(function (stage) {
      return creerLigne(stage, tousLesJalons);
    });
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }
  document.getElementById('compteur-etudiants').textContent = String(lignes.length);
  remplirFiltreFilieres();
  afficherNombres();
  afficherCartes();
  afficherEcheances();
}

champRecherche.addEventListener('input', afficherCartes);
filtreFiliere.addEventListener('change', afficherCartes);
for (const bouton of document.querySelectorAll('[data-filtre]')) {
  bouton.addEventListener('click', function () {
    choisirFiltre(bouton);
  });
}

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

// La convention en lecture seule, à toutes les étapes (après la validation, elle n'est plus « à traiter »).
// Le PDF n'existe qu'à partir de la génération : le bouton n'apparaît qu'à ce moment.
function afficherConvention(convention) {
  const conteneur = document.getElementById('dossier-convention');
  viderElement(conteneur);
  if (convention === null) {
    afficherMessageVide(conteneur, 'Pas encore de convention.');
    return;
  }

  const lignes = [];
  if (convention.date_debut && convention.date_fin) {
    lignes.push('Période : ' + formaterDate(convention.date_debut) + ' — ' + formaterDate(convention.date_fin));
  }
  lignes.push('Gratification : ' + formaterGratification(convention.gratification));
  lignes.push('Sujet : ' + (convention.sujet || 'Non renseigné'));
  lignes.push('Missions : ' + (convention.missions || 'Non renseignées'));
  const titre = 'Convention ' + (convention.numero || '') + ' · ' + LIBELLES_STATUTS[convention.statut];
  conteneur.appendChild(creerLigneDossier(null, titre, lignes.join('\n')));

  const statutsAvecPdf = ['generee', 'signee', 'validee'];
  if (statutsAvecPdf.includes(convention.statut)) {
    const bouton = creerBouton('Télécharger le PDF', 'download', 'self-start px-3 py-1.5 rounded border border-border-strong text-text-primary font-label text-label-sm hover:bg-surface-muted');
    bouton.addEventListener('click', async function () {
      try {
        await telechargerFichier('/conventions/' + convention.id + '/pdf', (convention.numero || 'convention') + '.pdf');
      } catch (err) {
        afficherErreur(alerteDossier, err.message);
      }
    });
    conteneur.appendChild(bouton);
  }
}

// Les boutons d'un jalon pas encore validé. « Supprimer » : seulement un jalon ajouté (type « autre »),
// et tant qu'aucun fichier n'est déposé (le serveur vérifie les mêmes règles).
function creerBoutonsJalon(jalon) {
  const boutons = creerElement('div', 'flex flex-wrap items-center gap-4 mt-1');
  const boutonModifier = creerBouton('Modifier', 'edit', 'text-primary-dark font-label text-label-sm hover:underline');
  boutonModifier.addEventListener('click', function (evenement) {
    evenement.stopPropagation(); // sinon le clic ouvrirait aussi l'aperçu de la ligne
    ouvrirModificationJalon(jalon);
  });
  boutons.appendChild(boutonModifier);
  if (jalon.type === 'autre' && jalon.documents.length === 0) {
    const boutonSupprimer = creerBouton('Supprimer', 'delete', 'text-status-refused-text font-label text-label-sm hover:underline');
    boutonSupprimer.addEventListener('click', function (evenement) {
      evenement.stopPropagation();
      ouvrirSuppressionJalon(jalon);
    });
    boutons.appendChild(boutonSupprimer);
  }
  return boutons;
}

// stageEnCours : un jalon ne change que pendant le stage, et pas une fois validé (règle du serveur)
function afficherJalons(jalons, stageEnCours) {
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
    const ligne = creerLigneDossier(creerBadgeJalon(jalon), jalon.libelle, sousTitre);
    if (stageEnCours && jalon.statut !== 'valide') {
      ligne.firstChild.appendChild(creerBoutonsJalon(jalon)); // sous le titre et la date, à gauche du badge
    }
    // Un jalon déposé ou validé : un clic montre son fichier
    const fichier = dernierDocumentDuJalon(jalon);
    if (fichier !== null) {
      rendreLigneCliquable(ligne, fichier, ligne.firstChild); // sous le titre
    }
    conteneur.appendChild(ligne);
  }
}

// ===================== MODIFIER OU SUPPRIMER UN JALON =====================

// Un jalon ajouté : le nom et la date. Un jalon automatique (rapports, attestation) : la date seulement.
function ouvrirModificationJalon(jalon) {
  jalonChoisi = jalon;
  document.getElementById('bloc-libelle-jalon-modifie').classList.toggle('hidden', jalon.type !== 'autre');
  ouvrirFenetre('fenetre-date-jalon');
  document.getElementById('champ-nouveau-libelle-jalon').value = jalon.libelle;
  document.getElementById('nom-jalon-date').textContent = jalon.libelle;
  document.getElementById('champ-nouvelle-date-jalon').value = jalon.date_limite;
}

async function envoyerModificationJalon(libelle, dateLimite) {
  if (jalonChoisi.type === 'autre') {
    await appelerApi('PUT', '/jalons/' + jalonChoisi.id, { libelle: libelle, date_limite: dateLimite });
    return;
  }
  await appelerApi('PUT', '/jalons/' + jalonChoisi.id + '/date-limite', { date_limite: dateLimite });
}

async function enregistrerJalonModifie(evenement) {
  evenement.preventDefault();
  const alerte = document.getElementById('alerte-date-jalon');
  const bouton = document.getElementById('bouton-enregistrer-date-jalon');
  cacherMessage(alerte);
  const libelle = document.getElementById('champ-nouveau-libelle-jalon').value.trim();
  const dateLimite = document.getElementById('champ-nouvelle-date-jalon').value;
  if (libelle === '') {
    afficherErreur(alerte, 'Le libellé est obligatoire.');
    return;
  }
  if (dateLimite === '') {
    afficherErreur(alerte, 'Choisissez une date.');
    return;
  }
  bouton.disabled = true; // contre le double clic
  try {
    await envoyerModificationJalon(libelle, dateLimite);
  } catch (err) {
    afficherErreur(alerte, err.message);
    return;
  } finally {
    bouton.disabled = false;
  }
  fermerFenetre('fenetre-date-jalon');
  // On redessine le dossier ouvert et les cartes (la prochaine échéance a pu changer)
  await ouvrirDossier(ligneOuverte);
  await chargerEtudiants();
}

document.getElementById('formulaire-date-jalon').addEventListener('submit', enregistrerJalonModifie);

function ouvrirSuppressionJalon(jalon) {
  jalonChoisi = jalon;
  document.getElementById('nom-jalon-supprime').textContent = jalon.libelle;
  ouvrirFenetre('fenetre-supprimer-jalon');
}

async function supprimerJalon(evenement) {
  evenement.preventDefault();
  const alerte = document.getElementById('alerte-supprimer-jalon');
  const bouton = document.getElementById('bouton-confirmer-suppression-jalon');
  cacherMessage(alerte);
  bouton.disabled = true; // contre le double clic
  try {
    await appelerApi('DELETE', '/jalons/' + jalonChoisi.id);
  } catch (err) {
    afficherErreur(alerte, err.message);
    return;
  } finally {
    bouton.disabled = false;
  }
  fermerFenetre('fenetre-supprimer-jalon');
  await ouvrirDossier(ligneOuverte);
  await chargerEtudiants();
}

document.getElementById('formulaire-supprimer-jalon').addEventListener('submit', supprimerJalon);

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
    const bouton = creerBouton('Télécharger', 'download', 'px-3 py-1.5 rounded border border-border-strong text-text-primary font-label text-label-sm hover:bg-surface-muted');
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

// La note de stage (du maître de stage) et le résultat du jury, en lecture seule
function afficherNotes(evaluation) {
  const conteneur = document.getElementById('dossier-notes');
  viderElement(conteneur);
  conteneur.appendChild(creerCarteNoteStage(evaluation.note_stage));
  conteneur.appendChild(creerCarteResultatJury(evaluation.note_jury));
}

async function ouvrirDossier(ligne) {
  ligneOuverte = ligne;
  cacherMessage(alerteDossier);
  cacherMessage(alerteListe);
  const stageId = ligne.stage.id;
  let detail;
  let jalons;
  let visites;
  let evaluation;
  let convention = null;
  try {
    detail = await appelerApi('GET', '/stages/' + stageId);
    jalons = await appelerApi('GET', '/stages/' + stageId + '/jalons');
    visites = await appelerApi('GET', '/stages/' + stageId + '/visites');
    evaluation = await appelerApi('GET', '/evaluations/' + stageId);
    // Un seul appel de plus, à l'ouverture du tiroir (pas un par étudiant de la liste)
    if (detail.convention !== null) {
      convention = await appelerApi('GET', '/conventions/' + detail.convention.id);
    }
  } catch (err) {
    afficherErreur(alerteListe, err.message);
    return;
  }

  document.getElementById('titre-dossier').textContent = 'Dossier de stage — ' + nomEtudiantDuStage(ligne.stage);
  document.getElementById('sous-titre-dossier').textContent = ligne.stage.entreprise_raison_sociale + ' · ' + ligne.stage.poste + ' · ' + ligne.stage.annee_universitaire;
  afficherConvention(convention);
  afficherJalons(jalons, detail.statut === 'en_cours');
  afficherDocuments(detail.documents);
  afficherVisites(visites);
  afficherNotes(evaluation);
  ouvrirFenetre('fenetre-dossier-etudiant');
}