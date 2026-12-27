// public/js/admin/conventions.js
// L'onglet « Conventions » et la fenêtre « Convention de stage » (maquette traiter_conventionbyadmin).
// La liste vient de GET /stages (chaque stage donne le résumé de sa convention) : un seul appel.
// Dans la fenêtre, les boutons dépendent du statut. L'admin de département peut aussi faire chaque étape
// à la place des autres (décidé le 12 décembre) : la personne concernée est prévenue par le serveur.

import { appelerApi, telechargerFichier } from '../commun/api.js';
import {
  creerElement, viderElement, formaterDate, decrireLieu, afficherErreur, cacherMessage, ouvrirFenetre, fermerFenetre, raccourcirListe,
} from '../commun/outils.js';
import { ouvrirApercu } from '../commun/apercu.js';
import {
  creerBadgeStatutConvention, creerPetitBouton, creerLigneDeListe, nomComplet, creerBadge, decrireHistorique, STATUTS_CONVENTION_A_TRAITER,
} from './badges.js';
import { definirDossier } from './etat-dossier.js';
import { ouvrirChoixEncadrant } from './dossier-personnes.js';
import { peutEcrire, estDuDepartementChoisi } from './etat.js';
import { demanderConfirmation } from './confirmation.js';
import { ouvrirDepot } from './depot.js';

const liste = document.getElementById('liste-conventions');
const message = document.getElementById('message-conventions');
const compteur = document.getElementById('compteur-liste-conventions');
const alerteOnglet = document.getElementById('alerte-conventions');
const champRecherche = document.getElementById('recherche-convention');
const filtreStatut = document.getElementById('filtre-statut-convention');
const filtreOrigine = document.getElementById('filtre-origine-convention');

let stagesAvecConvention = [];

// ===================== La liste =====================

function libelleOrigine(origine) {
  const libelles = {
    individuelle: 'Recherche individuelle',
    offre: "Offre d'entreprise",
    envoi_cv: 'Envoi de CV',
  };

  return libelles[origine] || 'Origine inconnue';
}

// Confirmée par le maître de stage, mais personne ne peut la valider : l'admin doit affecter un encadrant
function attendUnEncadrant(stage) {
  return stage.convention_statut === 'confirmee' && stage.encadrant_id === null;
}

function attendLAdministration(stage) {
  return STATUTS_CONVENTION_A_TRAITER.includes(stage.convention_statut) || attendUnEncadrant(stage);
}

function correspondAuxFiltres(stage) {
  const recherche = champRecherche.value.trim().toLowerCase();
  const nom = (stage.etudiant_prenom + ' ' + stage.etudiant_nom).toLowerCase();

  if (recherche !== '' && !nom.includes(recherche)) {
    return false;
  }

  const statut = filtreStatut.value;

  if (
    statut === 'a_traiter'
    && !attendLAdministration(stage)
  ) {
    return false;
  }

  if (
    statut !== ''
    && statut !== 'a_traiter'
    && stage.convention_statut !== statut
  ) {
    return false;
  }

  const origine = filtreOrigine.value;

  return origine === '' || stage.origine === origine;
}

function creerLigneConvention(stage) {
  const ligne = creerLigneDeListe();
  const gauche = creerElement('div', 'flex flex-col gap-0.5 min-w-0');

  gauche.append(
    creerElement('span', 'font-label text-label-lg text-text-primary', nomComplet(stage.etudiant_prenom, stage.etudiant_nom, 'Étudiant')),
    creerElement('span', 'font-body text-body-sm text-text-secondary', stage.entreprise_raison_sociale + ' · ' + stage.annee_universitaire + ' · ' + (stage.convention_sujet || 'Sujet à préciser')),
    creerElement(
      'span',
      'font-body text-body-sm text-text-secondary',
      'Origine : ' + libelleOrigine(stage.origine)
        + (stage.campagne_titre ? ' · Campagne : ' + stage.campagne_titre : '')
    )
  );

  const droite = creerElement('div', 'flex items-center gap-2');
  let texteBouton = 'Voir';
  let genre = 'secondaire';

  if (attendUnEncadrant(stage)) {
    droite.appendChild(creerBadge('Encadrant à affecter', 'refuse'));
  }
  if (attendLAdministration(stage) && peutEcrire()) {
    texteBouton = 'Traiter';
    genre = 'principal';
  }

  droite.append(
    creerBadgeStatutConvention(stage.convention_statut),
    creerPetitBouton(texteBouton, 'description', genre, function () {
      ouvrirConvention(stage.convention_id, chargerConventions);
    })
  );

  ligne.append(gauche, droite);
  return ligne;
}

function afficherListe() {
  viderElement(liste);
  const visibles = stagesAvecConvention.filter(correspondAuxFiltres);
  compteur.textContent = visibles.length;
  message.classList.toggle('hidden', visibles.length > 0);

  for (const stage of visibles) {
    liste.appendChild(creerLigneConvention(stage));
  }
}

// Les conventions à traiter d'abord, puis les autres
function trierConventions(stages) {
  return stages.sort(function (a, b) {
    const aTraiterA = attendLAdministration(a) ? 0 : 1;
    const aTraiterB = attendLAdministration(b) ? 0 : 1;
    return aTraiterA - aTraiterB;
  });
}

export async function chargerConventions() {
  cacherMessage(alerteOnglet);
  try {
    const stages = await appelerApi('GET', '/stages');
    stagesAvecConvention = trierConventions(stages.filter((stage) => stage.convention_id !== null && estDuDepartementChoisi(stage)));
    afficherListe();
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

champRecherche.addEventListener('input', afficherListe);
filtreStatut.addEventListener('change', afficherListe);
filtreOrigine.addEventListener('change', afficherListe);

// ===================== La fenêtre « Convention de stage » =====================

const contenu = document.getElementById('contenu-convention');
const actions = document.getElementById('actions-convention');
const alerteFenetre = document.getElementById('alerte-convention');
const sousTitre = document.getElementById('sous-titre-convention');

// La convention ouverte, et ce qu'il faut redessiner après une action (la liste, ou le dossier du stage)
let conventionOuverte = null;
let apresChangement = null;

function formaterGratification(montant) {
  // Vide : pas encore renseignée ; 0 : il n'y en a pas
  if (montant === null || montant === undefined) {
    return 'Non renseignée';
  }
  if (Number(montant) === 0) {
    return 'Aucune';
  }
  return Number(montant).toLocaleString('fr-FR') + ' FCFA par mois';
}

function creerInformation(libelle, valeur) {
  const bloc = creerElement('div', 'flex flex-col gap-0.5');
  bloc.append(
    creerElement('span', 'font-label text-label-sm text-text-secondary', libelle),
    creerElement('span', 'font-body text-body-md text-text-primary whitespace-pre-line', valeur || '—')
  );
  return bloc;
}

function creerBlocInformations(convention) {
  const grille = creerElement('div', 'grid grid-cols-1 sm:grid-cols-2 gap-4');
  const etudiant = convention.etudiant;
  grille.append(
    creerInformation('Étudiant', nomComplet(etudiant.prenom, etudiant.nom, '') + ' (' + (etudiant.code_permanent || 'sans code permanent') + ')'),
    creerInformation('Filière', [etudiant.filiere, etudiant.niveau].filter(Boolean).join(' · ')),
    creerInformation('Entreprise', convention.entreprise.raison_sociale + ' · ' + decrireLieu(convention.entreprise.ville, convention.entreprise.pays)),
    creerInformation('Poste', convention.stage.poste),
    creerInformation('Maître de stage', convention.maitre_stage ? nomComplet(convention.maitre_stage.prenom, convention.maitre_stage.nom, '') : 'Sans compte'),
    creerInformation('Encadrant', convention.encadrant ? nomComplet(convention.encadrant.prenom, convention.encadrant.nom, '') : 'Pas encore affecté'),
    creerInformation('Période', formaterDate(convention.date_debut) + ' au ' + formaterDate(convention.date_fin)),
    creerInformation('Gratification', formaterGratification(convention.gratification))
  );
  const bloc = creerElement('div', 'flex flex-col gap-4');
  bloc.append(grille, creerInformation('Sujet', convention.sujet), creerInformation('Missions', convention.missions));
  if (convention.motif) {
    bloc.appendChild(creerInformation('Dernier motif (correction ou refus)', convention.motif));
  }
  return bloc;
}

// Les pièces : la preuve d'acceptation, le scan signé (s'il existe) et le PDF généré (s'il existe)
function creerBlocPieces(convention, documents) {
  const bloc = creerElement('div', 'flex flex-col gap-2');
  bloc.appendChild(creerElement('h3', 'font-label text-label-md text-text-secondary', 'Pièces'));
  const types = { preuve_acceptation: 'Preuve d\'acceptation', convention_signee: 'Convention signée (scan)' };
  for (const piece of documents) {
    if (types[piece.type]) {
      const ligne = creerLigneDeListe();
      ligne.append(
        creerElement('span', 'font-body text-body-md text-text-primary', types[piece.type] + ' · ' + piece.nom_original),
        creerPetitBouton('Voir', 'visibility', 'secondaire', function () {
          ouvrirApercu(piece.id, piece.nom_original);
        })
      );
      bloc.appendChild(ligne);
    }
  }
  if (convention.pdf_disponible) {
    const ligne = creerLigneDeListe();
    ligne.append(
      creerElement('span', 'font-body text-body-md text-text-primary', 'Convention générée (PDF officiel)'),
      creerPetitBouton('Télécharger', 'download', 'secondaire', function () {
        telechargerFichier('/conventions/' + convention.id + '/pdf', (convention.numero || 'convention') + '.pdf');
      })
    );
    bloc.appendChild(ligne);
  }
  return bloc;
}

function creerBlocHistorique(lignesHistorique) {
  const bloc = creerElement('div', 'flex flex-col gap-2');
  bloc.appendChild(creerElement('h3', 'font-label text-label-md text-text-secondary', 'Historique'));
  const lignes = lignesHistorique.filter((ligne) => ligne.objet === 'convention');
  if (lignes.length === 0) {
    bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Aucune étape enregistrée.'));
  }
  const listeLignes = creerElement('div', 'flex flex-col gap-2');
  for (const ligne of lignes) {
    const texte = formaterDate(ligne.fait_le) + ' · ' + decrireHistorique(ligne)
      + ' · ' + nomComplet(ligne.fait_par_prenom, ligne.fait_par_nom, '');
    const element = creerElement('p', 'font-body text-body-sm text-text-primary', texte);
    if (ligne.commentaire) {
      element.appendChild(creerElement('span', 'block text-text-secondary', ligne.commentaire));
    }
    listeLignes.appendChild(element);
  }
  raccourcirListe(listeLignes, 5, 'Voir tout l\'historique');
  bloc.appendChild(listeLignes);
  return bloc;
}

// Une action simple (sans motif) : POST /conventions/:id/<action>, puis on redessine
function creerBoutonAction(texte, icone, genre, action) {
  return creerPetitBouton(texte, icone, genre, async function (bouton) {
    bouton.disabled = true;
    cacherMessage(alerteFenetre);
    try {
      await appelerApi('POST', '/conventions/' + conventionOuverte.id + '/' + action);
      await rafraichirApresAction();
    } catch (err) {
      afficherErreur(alerteFenetre, err.message);
      bouton.disabled = false;
    }
  });
}

// Une action importante (numéro attribué, stage démarré) : on explique ce qui va se passer, puis on demande de confirmer
function creerBoutonAConfirmer(texte, icone, action, explication) {
  return creerPetitBouton(texte, icone, 'principal', function () {
    demanderConfirmation({ titre: texte, texte: explication, bouton: texte, motif: 'aucun' }, async function () {
      await appelerApi('POST', '/conventions/' + conventionOuverte.id + '/' + action);
      await rafraichirApresAction();
    });
  });
}

// Une action avec motif (correction, refus) : la fenêtre de confirmation demande le motif
// Rouge pour un refus, simple bordure pour une demande de correction
function creerBoutonAvecMotif(texte, icone, action, explication) {
  let genre = 'danger';
  if (action === 'corriger') {
    genre = 'secondaire';
  }
  return creerPetitBouton(texte, icone, genre, function () {
    demanderConfirmation({ titre: texte, texte: explication, bouton: texte, motif: 'obligatoire' }, async function (motif) {
      await appelerApi('POST', '/conventions/' + conventionOuverte.id + '/' + action, { motif: motif });
      await rafraichirApresAction();
    });
  });
}

// Les boutons de la fenêtre, selon le statut
// dossier : le stage de la convention (GET /stages/:id), pour savoir s'il a un encadrant
function creerBoutonsSelonStatut(convention, dossier) {
  const boutons = [];
  const statut = convention.statut;
  const correction = 'La convention revient à l\'étudiant, avec votre motif.';
  if (statut === 'brouillon' || statut === 'a_corriger') {
    boutons.push(creerPetitBouton('Modifier le contenu', 'edit', 'secondaire', function () {
      ouvrirContenuConvention(convention, null, rafraichirApresAction);
    }));
    boutons.push(creerBoutonAction('Soumettre à la place de l\'étudiant', 'send', 'principal', 'soumettre'));
  }
  if (statut === 'soumise') {
    boutons.push(creerBoutonAvecMotif('Demander une correction', 'undo', 'corriger', correction));
    boutons.push(creerBoutonAction('Confirmer à la place du maître de stage', 'task_alt', 'principal', 'confirmer'));
  }
  if (statut === 'confirmee' && dossier.encadrant === null) {
    boutons.push(creerPetitBouton('Affecter un encadrant', 'person_add', 'principal', function () {
      definirDossier(dossier.id, rafraichirApresAction);
      ouvrirChoixEncadrant(dossier);
    }));
  }
  if (statut === 'confirmee') {
    boutons.push(creerBoutonAvecMotif('Demander une correction', 'undo', 'corriger', correction));
    boutons.push(creerBoutonAction('Valider à la place de l\'encadrant', 'verified', 'principal', 'valider'));
  }
  if (statut === 'validee_encadrant') {
    boutons.push(creerBoutonAvecMotif('Refuser et annuler le stage', 'block', 'refuser', 'Le stage sera ANNULÉ : à utiliser seulement s\'il n\'est pas recevable (preuve non valable, par exemple). Pour une erreur à corriger, choisissez plutôt « Demander une correction ».'));
    boutons.push(creerBoutonAvecMotif('Demander une correction', 'undo', 'corriger', correction));
    boutons.push(creerBoutonAConfirmer('Générer le PDF officiel', 'picture_as_pdf', 'generer', 'La convention reçoit son numéro officiel et son contenu est figé. Vérifiez les informations avant de continuer.'));
  }
  if (statut === 'generee') {
    boutons.push(creerBoutonAvecMotif('Demander une correction', 'undo', 'corriger', correction));
    boutons.push(creerPetitBouton('Déposer le scan signé', 'upload_file', 'principal', function () {
      ouvrirDepot('Scan signé de la convention', '/conventions/' + convention.id + '/scan', rafraichirApresAction);
    }));
  }
  if (statut === 'signee') {
    boutons.push(creerBoutonAvecMotif('Refuser le scan', 'block', 'refuser-scan', 'L\'étudiant devra déposer un nouveau scan.'));
    boutons.push(creerBoutonAConfirmer('Valider le scan signé', 'verified', 'valider-scan', 'Ouvrez d\'abord le scan pour vérifier les signatures. Après validation, le stage passe « en cours » et ses jalons sont créés.'));
  }
  return boutons;
}

async function afficherConvention(conventionId) {
  const convention = await appelerApi('GET', '/conventions/' + conventionId);
  const dossier = await appelerApi('GET', '/stages/' + convention.stage_id);
  const historique = await appelerApi('GET', '/stages/' + convention.stage_id + '/historique');
  conventionOuverte = convention;

  sousTitre.textContent = (convention.numero || 'Pas encore de numéro') + ' · ';
  sousTitre.appendChild(creerBadgeStatutConvention(convention.statut));
  viderElement(contenu);
  contenu.append(creerBlocInformations(convention), creerBlocPieces(convention, dossier.documents), creerBlocHistorique(historique));
  viderElement(actions);
  if (peutEcrire()) {
    actions.append(...creerBoutonsSelonStatut(convention, dossier));
  }
}

async function rafraichirApresAction() {
  await afficherConvention(conventionOuverte.id);
  if (apresChangement) {
    await apresChangement();
  }
}

// ouvrirConvention(7, chargerConventions) : apres est appelée après chaque action (pour redessiner la liste ou le dossier)
export async function ouvrirConvention(conventionId, apres) {
  apresChangement = apres;
  cacherMessage(alerteFenetre);
  viderElement(contenu);
  viderElement(actions);
  contenu.appendChild(creerElement('p', 'font-body text-body-md text-text-secondary', 'Chargement…'));
  ouvrirFenetre('fenetre-convention');
  try {
    await afficherConvention(conventionId);
  } catch (err) {
    viderElement(contenu);
    afficherErreur(alerteFenetre, err.message);
  }
}

// ===================== Créer ou modifier le contenu (à la place de l'étudiant) =====================

const champSujet = document.getElementById('champ-sujet-convention');
const champMissions = document.getElementById('champ-missions-convention');
const champDebut = document.getElementById('champ-debut-convention');
const champFin = document.getElementById('champ-fin-convention');
const champGratification = document.getElementById('champ-gratification-convention');
const alerteContenu = document.getElementById('alerte-contenu-convention');
const boutonContenu = document.getElementById('bouton-contenu-convention');

// Soit on modifie une convention (conventionAModifier), soit on la crée pour un stage (stageACompleter)
let conventionAModifier = null;
let stageACompleter = null;
let apresContenu = null;

// convention : la convention à modifier, ou null pour en créer une pour le stage stageId
export function ouvrirContenuConvention(convention, stageId, apres) {
  conventionAModifier = convention;
  stageACompleter = stageId;
  apresContenu = apres;
  ouvrirFenetre('fenetre-contenu-convention');
  if (convention) {
    champSujet.value = convention.sujet || '';
    champMissions.value = convention.missions || '';
    champDebut.value = convention.date_debut || '';
    champFin.value = convention.date_fin || '';
    champGratification.value = convention.gratification === null ? '' : convention.gratification;
  }
}

// Un champ vide vaut null : le serveur efface alors l'ancienne valeur
// (pour la gratification, 0 veut dire « pas de gratification », null « pas encore renseignée »).
function lireContenu() {
  const corps = {
    sujet: null,
    missions: null,
    date_debut: null,
    date_fin: null,
    gratification: null,
  };
  if (champSujet.value.trim() !== '') {
    corps.sujet = champSujet.value.trim();
  }
  if (champMissions.value.trim() !== '') {
    corps.missions = champMissions.value.trim();
  }
  if (champDebut.value !== '') {
    corps.date_debut = champDebut.value;
  }
  if (champFin.value !== '') {
    corps.date_fin = champFin.value;
  }
  if (champGratification.value !== '') {
    corps.gratification = Number(champGratification.value);
  }
  return corps;
}

document.getElementById('formulaire-contenu-convention').addEventListener('submit', async function (evenement) {
  evenement.preventDefault();
  const corps = lireContenu();
  boutonContenu.disabled = true;
  try {
    if (conventionAModifier) {
      await appelerApi('PUT', '/conventions/' + conventionAModifier.id, corps);
    } else {
      corps.stage_id = stageACompleter;
      await appelerApi('POST', '/conventions', corps);
    }
    fermerFenetre('fenetre-contenu-convention');
    await apresContenu();
  } catch (err) {
    afficherErreur(alerteContenu, err.message);
  } finally {
    boutonContenu.disabled = false;
  }
});
