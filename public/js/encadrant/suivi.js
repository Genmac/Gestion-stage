// public/js/encadrant/suivi.js
// L'onglet « suivi » : les prochaines visites et soutenances (liste datée à la place du calendrier),
// les rapports et jalons à relire (valider / à revoir, télécharger), l'ajout d'un jalon,
// et les visites de suivi (planifier, compte rendu, annuler).
// Routes de B : /jalons/a-traiter, /jalons/:id/valider, /jalons/:id/a-revoir, /stages/:id/jalons,
// /visites (toutes les visites en un seul appel), /stages/:id/visites, /visites/:id/realiser, /visites/:id/annuler,
// /documents/:id.

import { appelerApi, telechargerFichier } from '../commun/api.js';
import { creerElement, creerBouton, viderElement, garderLesElementsDuStage, formaterDate, formaterDateHeure, afficherErreur, afficherSucces, cacherMessage, ouvrirFenetre, fermerFenetre } from '../commun/outils.js';
import { creerBadge, creerBadgeVisite, libelleMode } from './badges.js';
import { chargerStagesSuivis, dateDuJourADakar, nomEtudiantDuStage } from './donnees.js';
import { chargerCompteurs, attendUneVisite } from './compteurs.js';
import { ouvrirApercu } from '../commun/apercu.js';

const alerteSuivi = document.getElementById('alerte-suivi');
const listeEvenements = document.getElementById('liste-prochains-evenements');
const messageEvenements = document.getElementById('message-prochains-evenements');
const listeARelire = document.getElementById('liste-a-relire');
const messageARelire = document.getElementById('message-a-relire');
const listeVisitesAPlanifier = document.getElementById('liste-visites-a-planifier');
const listeVisites = document.getElementById('liste-visites');
const messageVisites = document.getElementById('message-visites');

// Les stages en cours : les seuls où l'on peut ajouter un jalon ou planifier une visite (le serveur le vérifie aussi)
let stagesEnCours = [];
// Pour retrouver l'entreprise d'un stage à partir de son id
let stagesParId = {};

// ===================== PETITES FONCTIONS D'AFFICHAGE =====================

function creerLigne() {
  return creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-background transition-colors duration-state-change');
}

// creerBouton (socle) met l'icône devant le texte ; ici on ajoute le style et l'action au clic
function creerBoutonPrincipal(texte, icone, auClic) {
  const bouton = creerBouton(texte, icone, 'px-4 py-2 rounded bg-accent text-on-accent font-label text-label-md hover:bg-accent-dark');
  bouton.addEventListener('click', auClic);
  return bouton;
}

function creerBoutonSecondaire(texte, icone, auClic) {
  const bouton = creerBouton(texte, icone, 'px-4 py-2 rounded bg-surface border border-border-strong text-text-primary font-label text-label-md hover:bg-surface-muted');
  bouton.addEventListener('click', auClic);
  return bouton;
}

// Le bloc « badge + deux lignes de texte » du côté gauche d'une ligne
function creerGauche(badge, titre, sousTitre) {
  const gauche = creerElement('div', 'flex items-center gap-4');
  gauche.appendChild(badge);
  const textes = creerElement('div', 'flex flex-col gap-0.5');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', titre));
  textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary whitespace-pre-line', sousTitre));
  gauche.appendChild(textes);
  return gauche;
}

function afficherListe(conteneur, messageVide, lignes) {
  viderElement(conteneur);
  if (lignes.length === 0) {
    messageVide.classList.remove('hidden');
    return;
  }
  messageVide.classList.add('hidden');
  for (const ligne of lignes) {
    conteneur.appendChild(ligne);
  }
}

// Après une action réussie : on redessine l'onglet et les compteurs du haut
async function actualiser() {
  await chargerSuivi();
  await chargerCompteurs();
}

// Un petit raccourci : bouton grisé pendant l'envoi, erreur dans la zone de la fenêtre, fermeture si tout va bien.
// envoyer : la fonction qui fait l'appel au serveur (elle peut lever une erreur).
// messageSucces : la phrase affichée en haut de l'onglet une fois l'action faite.
async function envoyerDepuisFenetre(idFenetre, alerte, bouton, messageSucces, envoyer) {
  cacherMessage(alerte);
  bouton.disabled = true;
  try {
    await envoyer();
  } catch (err) {
    afficherErreur(alerte, err.message);
    bouton.disabled = false;
    return;
  }
  bouton.disabled = false;
  fermerFenetre(idFenetre);
  await actualiser();
  afficherSucces(alerteSuivi, messageSucces);
}

// ===================== PROCHAINES VISITES ET SOUTENANCES =====================

// Les visites et les soutenances planifiées d'aujourd'hui ou plus tard, triées par date
function construireEvenements(visites, soutenances, aujourdhui) {
  const evenements = [];
  for (const element of visites) {
    if (element.visite.statut === 'planifiee' && element.visite.date_visite >= aujourdhui) {
      evenements.push({
        type: 'Visite',
        date: element.visite.date_visite,
        etudiant: nomEtudiantDuStage(element.stage),
        detail: libelleMode(element.visite.mode),
      });
    }
  }
  for (const soutenance of soutenances) {
    if (soutenance.statut === 'planifiee' && soutenance.date >= aujourdhui) {
      evenements.push({
        type: 'Soutenance',
        date: soutenance.date,
        etudiant: soutenance.etudiant_prenom + ' ' + soutenance.etudiant_nom,
        detail: soutenance.salle + ' · ' + soutenance.heure_debut + ' – ' + soutenance.heure_fin,
      });
    }
  }
  evenements.sort(function (a, b) {
    return a.date.localeCompare(b.date);
  });
  return evenements;
}

function creerLigneEvenement(evenement) {
  let couleur = 'enCours';
  if (evenement.type === 'Soutenance') {
    couleur = 'accent';
  }
  const ligne = creerLigne();
  ligne.appendChild(creerGauche(creerBadge(evenement.type, couleur), evenement.etudiant, formaterDate(evenement.date) + ' · ' + evenement.detail));
  return ligne;
}

// ===================== LES RAPPORTS ET JALONS À RELIRE =====================

function creerLigneARelire(jalon) {
  const ligne = creerLigne();
  const nom = jalon.etudiant_prenom + ' ' + jalon.etudiant_nom;
  let sousTitre = 'À rendre avant le ' + formaterDate(jalon.date_limite);
  if (jalon.dernier_depot) {
    sousTitre = 'Déposé le ' + formaterDateHeure(jalon.dernier_depot);
  }
  ligne.appendChild(creerGauche(creerBadge('À relire', 'attente'), nom + ' — ' + jalon.libelle, sousTitre));
  ligne.appendChild(creerBoutonPrincipal('Relire', 'rate_review', function () {
    ouvrirRelecture(jalon);
  }));
  return ligne;
}

// ===================== LES VISITES =====================

// Les visites à venir d'abord (la plus proche en premier), puis les autres (la plus récente en premier)
function trierVisites(visites) {
  const planifiees = visites.filter(function (element) {
    return element.visite.statut === 'planifiee';
  });
  const autres = visites.filter(function (element) {
    return element.visite.statut !== 'planifiee';
  });
  planifiees.sort(function (a, b) {
    return a.visite.date_visite.localeCompare(b.visite.date_visite);
  });
  autres.sort(function (a, b) {
    return b.visite.date_visite.localeCompare(a.visite.date_visite);
  });
  return planifiees.concat(autres);
}

function creerLigneVisite(element, aujourdhui) {
  const visite = element.visite;
  const ligne = creerLigne();
  let sousTitre = formaterDate(visite.date_visite) + ' · ' + libelleMode(visite.mode);
  if (visite.statut === 'realisee' && visite.compte_rendu) {
    sousTitre = sousTitre + '\n' + visite.compte_rendu;
  }
  const titre = nomEtudiantDuStage(element.stage) + ' — ' + element.stage.entreprise_raison_sociale;
  ligne.appendChild(creerGauche(creerBadgeVisite(visite.statut), titre, sousTitre));

  if (visite.statut === 'planifiee') {
    const actions = creerElement('div', 'flex items-center gap-2');
    // Le compte rendu n'a de sens qu'une fois la visite faite (le serveur refuse une visite à venir)
    if (visite.date_visite <= aujourdhui) {
      actions.appendChild(creerBoutonPrincipal('Compte rendu', 'edit_note', function () {
        ouvrirCompteRendu(visite, titre);
      }));
    }
    actions.appendChild(creerBoutonSecondaire('Annuler', 'event_busy', function () {
      ouvrirAnnulationVisite(visite, titre);
    }));
    ligne.appendChild(actions);
  }
  return ligne;
}

// Un stage en cours sans aucune visite : « Planifier » ouvre la fenêtre avec cet étudiant déjà choisi
function creerLigneVisiteAPlanifier(stage) {
  const ligne = creerLigne();
  const titre = nomEtudiantDuStage(stage) + ' — ' + stage.entreprise_raison_sociale;
  ligne.appendChild(creerGauche(creerBadge('À planifier', 'attente'), titre, 'Aucune visite pour le moment'));
  ligne.appendChild(creerBoutonSecondaire('Planifier', 'event', function () {
    ouvrirSiStageEnCours('fenetre-planifier-visite', choixStageVisite, champDateVisite);
    choixStageVisite.value = String(stage.id);
  }));
  return ligne;
}

function afficherVisitesAPlanifier(visites) {
  viderElement(listeVisitesAPlanifier);
  for (const stage of stagesEnCours) {
    const sesVisites = visites
      .filter((element) => element.stage.id === stage.id)
      .map((element) => element.visite);
    if (attendUneVisite(stage, sesVisites)) {
      listeVisitesAPlanifier.appendChild(creerLigneVisiteAPlanifier(stage));
    }
  }
}

// ===================== LE CHARGEMENT DE L'ONGLET =====================

// Les visites de chaque stage suivi, chacune avec son stage : [ { visite, stage }, … ].
// Un seul appel (GET /visites) ; les visites d'un stage annulé ne sont pas gardées (stage absent de « stages »).
async function chargerVisites(stages) {
  const toutesLesVisites = await appelerApi('GET', '/visites');
  const resultat = [];
  for (const stage of stages) {
    for (const visite of garderLesElementsDuStage(toutesLesVisites, stage.id)) {
      resultat.push({ visite: visite, stage: stage });
    }
  }
  return resultat;
}

function memoriserStages(stages) {
  stagesEnCours = stages.filter(function (stage) {
    return stage.statut === 'en_cours';
  });
  stagesParId = {};
  for (const stage of stages) {
    stagesParId[stage.id] = stage;
  }
}

// Appelée à chaque affichage de l'onglet
export async function chargerSuivi() {
  cacherMessage(alerteSuivi);
  try {
    const stages = await chargerStagesSuivis();
    memoriserStages(stages);
    const aRelire = await appelerApi('GET', '/jalons/a-traiter');
    const soutenances = await appelerApi('GET', '/soutenances');
    const visites = await chargerVisites(stages);
    const aujourdhui = dateDuJourADakar();

    afficherListe(listeEvenements, messageEvenements, construireEvenements(visites, soutenances, aujourdhui).map(creerLigneEvenement));
    afficherListe(listeARelire, messageARelire, aRelire.map(creerLigneARelire));
    afficherVisitesAPlanifier(visites);
    afficherListe(listeVisites, messageVisites, trierVisites(visites).map(function (element) {
      return creerLigneVisite(element, aujourdhui);
    }));
  } catch (err) {
    afficherErreur(alerteSuivi, err.message);
  }
}

// ===================== FENÊTRE : RELIRE UN RAPPORT =====================

const alerteRelecture = document.getElementById('alerte-relecture');
const choixVersion = document.getElementById('choix-version');
const champCommentaire = document.getElementById('champ-commentaire-relecture');
const boutonTelecharger = document.getElementById('bouton-telecharger-version');
const boutonValiderJalon = document.getElementById('bouton-valider-jalon');
const boutonARevoir = document.getElementById('bouton-a-revoir-jalon');

const blocNouvelleDate = document.getElementById('bloc-nouvelle-date-relecture');
const champNouvelleDate = document.getElementById('champ-nouvelle-date-relecture');

let jalonOuvertId = null;
// Les documents du jalon, du plus récent au plus ancien
let versions = [];

function afficherVersion(version) {
  document.getElementById('relecture-nom-fichier').textContent = version.nom_original;
  document.getElementById('relecture-date-depot').textContent = 'Déposé le ' + formaterDateHeure(version.created_at);
}

// Le serveur renvoie les documents du plus ancien au plus récent : la version 1 est la plus ancienne
function remplirVersions(documents) {
  versions = documents.slice().reverse();
  viderElement(choixVersion);
  for (let i = 0; i < versions.length; i = i + 1) {
    const numero = versions.length - i;
    const option = creerElement('option', null, 'Version ' + numero + ' (' + formaterDate(versions[i].created_at) + ')');
    option.value = String(i);
    choixVersion.appendChild(option);
  }
  afficherVersion(versions[0]);
}

async function ouvrirRelecture(jalonATraiter) {
  cacherMessage(alerteSuivi);
  let jalons;
  try {
    jalons = await appelerApi('GET', '/stages/' + jalonATraiter.stage_id + '/jalons');
  } catch (err) {
    afficherErreur(alerteSuivi, err.message);
    return;
  }
  const jalon = jalons.find(function (element) {
    return element.id === jalonATraiter.id;
  });
  if (jalon === undefined || jalon.documents.length === 0) {
    afficherErreur(alerteSuivi, 'Ce jalon n\'a pas de document à relire.');
    return;
  }

  jalonOuvertId = jalon.id;
  const stage = stagesParId[jalon.stage_id];
  document.getElementById('titre-relecture').textContent = 'Relire un rapport — ' + jalonATraiter.etudiant_prenom + ' ' + jalonATraiter.etudiant_nom;
  let sousTitre = jalon.libelle;
  if (stage !== undefined) {
    sousTitre = jalon.libelle + ' · ' + stage.entreprise_raison_sociale;
  }
  document.getElementById('sous-titre-relecture').textContent = sousTitre;
  remplirVersions(jalon.documents);
  blocNouvelleDate.classList.toggle('hidden', jalon.date_limite >= dateDuJourADakar());
  champNouvelleDate.min = dateDuJourADakar();
  ouvrirFenetre('fenetre-relire-rapport');
}

choixVersion.addEventListener('change', function () {
  afficherVersion(versions[Number(choixVersion.value)]);
});

document.getElementById('bouton-voir-version').addEventListener('click', function () {
  const version = versions[Number(choixVersion.value)];
  ouvrirApercu(version.id, version.nom_original);
});

boutonTelecharger.addEventListener('click', async function () {
  cacherMessage(alerteRelecture);
  const version = versions[Number(choixVersion.value)];
  try {
    await telechargerFichier('/documents/' + version.id, version.nom_original);
  } catch (err) {
    afficherErreur(alerteRelecture, err.message);
  }
});

// « Valider » : le commentaire est facultatif. « À revoir » : il est obligatoire.
boutonValiderJalon.addEventListener('click', function () {
  const commentaire = champCommentaire.value.trim();
  envoyerDepuisFenetre('fenetre-relire-rapport', alerteRelecture, boutonValiderJalon, 'Document validé. L\'étudiant est prévenu.', function () {
    return appelerApi('PUT', '/jalons/' + jalonOuvertId + '/valider', { commentaire: commentaire });
  });
});

boutonARevoir.addEventListener('click', function () {
  const commentaire = champCommentaire.value.trim();
  if (commentaire === '') {
    afficherErreur(alerteRelecture, 'Le commentaire est obligatoire pour demander une révision.');
    return;
  }
  const corps = { commentaire: commentaire };
  if (!blocNouvelleDate.classList.contains('hidden')) {
    if (champNouvelleDate.value === '') {
      afficherErreur(alerteRelecture, 'La date limite est passée : donnez une nouvelle date limite.');
      return;
    }
    corps.date_limite = champNouvelleDate.value;
  }
  envoyerDepuisFenetre('fenetre-relire-rapport', alerteRelecture, boutonARevoir, 'Révision demandée. L\'étudiant est prévenu et doit déposer une nouvelle version.', function () {
    return appelerApi('PUT', '/jalons/' + jalonOuvertId + '/a-revoir', corps);
  });
});

// ===================== FENÊTRES : AJOUTER UN JALON ET PLANIFIER UNE VISITE =====================
// Les deux fenêtres commencent par choisir l'étudiant parmi les stages en cours.

function remplirChoixStage(select) {
  viderElement(select);
  for (const stage of stagesEnCours) {
    const option = creerElement('option', null, nomEtudiantDuStage(stage) + ' — ' + stage.entreprise_raison_sociale);
    option.value = String(stage.id);
    select.appendChild(option);
  }
}

function ouvrirSiStageEnCours(idFenetre, select, champDate) {
  cacherMessage(alerteSuivi);
  if (stagesEnCours.length === 0) {
    afficherErreur(alerteSuivi, 'Aucun de vos stages n\'est en cours.');
    return;
  }
  remplirChoixStage(select);
  champDate.min = dateDuJourADakar();
  ouvrirFenetre(idFenetre);
}

// --- Ajouter un jalon (le type est toujours « autre » : les trois autres naissent automatiquement) ---

const formulaireJalon = document.getElementById('formulaire-ajouter-jalon');
const alerteJalon = document.getElementById('alerte-ajouter-jalon');
const choixStageJalon = document.getElementById('choix-stage-jalon');
const champLibelleJalon = document.getElementById('champ-libelle-jalon');
const champDateJalon = document.getElementById('champ-date-jalon');
const boutonEnregistrerJalon = document.getElementById('bouton-enregistrer-jalon');

document.getElementById('bouton-ajouter-jalon').addEventListener('click', function () {
  ouvrirSiStageEnCours('fenetre-ajouter-jalon', choixStageJalon, champDateJalon);
});

formulaireJalon.addEventListener('submit', function (evenement) {
  evenement.preventDefault();
  const libelle = champLibelleJalon.value.trim();
  if (libelle === '' || champDateJalon.value === '') {
    afficherErreur(alerteJalon, 'Le libellé et la date limite sont obligatoires.');
    return;
  }
  envoyerDepuisFenetre('fenetre-ajouter-jalon', alerteJalon, boutonEnregistrerJalon, 'Jalon ajouté. L\'étudiant est prévenu.', function () {
    return appelerApi('POST', '/stages/' + choixStageJalon.value + '/jalons', { libelle: libelle, date_limite: champDateJalon.value });
  });
});

// --- Planifier une visite (date et mode seulement : décidé) ---

const formulaireVisite = document.getElementById('formulaire-planifier-visite');
const alerteVisite = document.getElementById('alerte-planifier-visite');
const choixStageVisite = document.getElementById('choix-stage-visite');
const champDateVisite = document.getElementById('champ-date-visite');
const choixModeVisite = document.getElementById('choix-mode-visite');
const boutonEnregistrerVisite = document.getElementById('bouton-enregistrer-visite');

document.getElementById('bouton-planifier-visite').addEventListener('click', function () {
  ouvrirSiStageEnCours('fenetre-planifier-visite', choixStageVisite, champDateVisite);
});

formulaireVisite.addEventListener('submit', function (evenement) {
  evenement.preventDefault();
  if (champDateVisite.value === '') {
    afficherErreur(alerteVisite, 'La date de la visite est obligatoire.');
    return;
  }
  envoyerDepuisFenetre('fenetre-planifier-visite', alerteVisite, boutonEnregistrerVisite, 'Visite planifiée. L\'étudiant et le maître de stage sont prévenus.', function () {
    return appelerApi('POST', '/stages/' + choixStageVisite.value + '/visites', { date_visite: champDateVisite.value, mode: choixModeVisite.value });
  });
});

// ===================== FENÊTRES : COMPTE RENDU ET ANNULATION D'UNE VISITE =====================

let visiteOuverteId = null;

const formulaireCompteRendu = document.getElementById('formulaire-compte-rendu');
const alerteCompteRendu = document.getElementById('alerte-compte-rendu');
const champCompteRendu = document.getElementById('champ-compte-rendu');
const boutonEnregistrerCompteRendu = document.getElementById('bouton-enregistrer-compte-rendu');

function ouvrirCompteRendu(visite, titre) {
  visiteOuverteId = visite.id;
  document.getElementById('sous-titre-compte-rendu').textContent = titre + ' · ' + formaterDate(visite.date_visite);
  ouvrirFenetre('fenetre-compte-rendu');
}

formulaireCompteRendu.addEventListener('submit', function (evenement) {
  evenement.preventDefault();
  const compteRendu = champCompteRendu.value.trim();
  if (compteRendu === '') {
    afficherErreur(alerteCompteRendu, 'Le compte rendu est obligatoire.');
    return;
  }
  envoyerDepuisFenetre('fenetre-compte-rendu', alerteCompteRendu, boutonEnregistrerCompteRendu, 'Compte rendu enregistré.', function () {
    return appelerApi('PUT', '/visites/' + visiteOuverteId + '/realiser', { compte_rendu: compteRendu });
  });
});

const formulaireAnnulation = document.getElementById('formulaire-annuler-visite');
const alerteAnnulation = document.getElementById('alerte-annuler-visite');
const champMotifAnnulation = document.getElementById('champ-motif-annulation-visite');
const boutonConfirmerAnnulation = document.getElementById('bouton-confirmer-annulation-visite');

function ouvrirAnnulationVisite(visite, titre) {
  visiteOuverteId = visite.id;
  document.getElementById('sous-titre-annulation-visite').textContent = titre + ' · ' + formaterDate(visite.date_visite);
  ouvrirFenetre('fenetre-annuler-visite');
}

// Le motif est facultatif : il part dans l'historique et dans la notification de l'étudiant et du maître de stage
formulaireAnnulation.addEventListener('submit', function (evenement) {
  evenement.preventDefault();
  const motif = champMotifAnnulation.value.trim();
  envoyerDepuisFenetre('fenetre-annuler-visite', alerteAnnulation, boutonConfirmerAnnulation, 'Visite annulée. L\'étudiant et le maître de stage sont prévenus.', function () {
    return appelerApi('PUT', '/visites/' + visiteOuverteId + '/annuler', { motif: motif });
  });
});