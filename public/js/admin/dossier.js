// public/js/admin/dossier.js
// Le tiroir « Dossier de stage » de l'admin : tout le dossier d'un stage sur un seul écran,
// et toutes les actions que l'admin du département peut faire à la place des autres (décidé le 12 décembre).
// Les parties du dossier sont dans plusieurs fichiers : dossier-suivi.js (jalons, visites),
// dossier-notes.js (notes), dossier-personnes.js (encadrant, maître de stage), conventions.js (convention).
// L'admin « ALL » voit le même dossier, sans aucun bouton (peutEcrire).

import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, formaterDate, formaterDateHeure, decrireLieu, ouvrirFenetre, fermerFenetre, cacherMessage, afficherErreur, raccourcirListe } from '../commun/outils.js';
import { creerBadgeStatutStage, creerBadgeStatutConvention, creerPetitBouton, nomComplet, decrireHistorique } from './badges.js';
import { ouvrirApercu } from '../commun/apercu.js';
import { peutEcrire } from './etat.js';
import { demanderConfirmation } from './confirmation.js';
import { ouvrirConvention, ouvrirContenuConvention } from './conventions.js';
import { definirDossier } from './etat-dossier.js';
import { afficherJalons, afficherVisites } from './dossier-suivi.js';
import { afficherNotes } from './dossier-notes.js';
import { ouvrirChoixEncadrant, ouvrirChoixMaitreStage } from './dossier-personnes.js';
import { ouvrirCreationMaitreStage } from './utilisateurs.js';

const alerte = document.getElementById('alerte-dossier-stage');
const zoneInformations = document.getElementById('dossier-informations');
const zoneConvention = document.getElementById('dossier-convention');
const zoneHistorique = document.getElementById('dossier-historique');
const zoneActions = document.getElementById('actions-dossier-stage');
const boutonAjouterJalon = document.getElementById('bouton-dossier-ajouter-jalon');
const boutonPlanifierVisite = document.getElementById('bouton-dossier-planifier-visite');

// ===================== Les informations =====================

// Une ligne « Nom : valeur », avec un petit bouton à droite si besoin
function creerLigne(nom, valeur, bouton) {
  const ligne = creerElement('div', 'flex flex-wrap items-center justify-between gap-2');
  const texte = creerElement('p', 'font-body text-body-sm text-text-secondary', nom + ' : ');
  texte.appendChild(creerElement('strong', 'text-text-primary', valeur));
  ligne.appendChild(texte);
  if (bouton) {
    ligne.appendChild(bouton);
  }
  return ligne;
}

function creerBoutonEncadrant(dossier) {
  if (!peutEcrire() || dossier.statut === 'cloture' || dossier.statut === 'annule') {
    return null;
  }
  const texte = dossier.encadrant === null ? 'Affecter' : 'Changer';
  return creerPetitBouton(texte, 'person_edit', 'secondaire', () => ouvrirChoixEncadrant(dossier));
}

// Sans compte : le créer avec les coordonnées de l'étudiant, ou rattacher un compte qui existe déjà.
// « Créer son compte » attend que l'entreprise soit validée : le serveur refuse un compte dans une entreprise à valider.
function creerBoutonsMaitreStage(dossier) {
  if (!peutEcrire() || dossier.maitre_stage.a_un_compte || dossier.statut === 'cloture' || dossier.statut === 'annule') {
    return null;
  }
  const boutons = creerElement('div', 'flex flex-wrap items-center gap-2');
  if (dossier.entreprise.statut === 'validee') {
    boutons.appendChild(creerPetitBouton('Créer son compte', 'person_add', 'principal', () => ouvrirCreationMaitreStage(dossier)));
  }
  boutons.appendChild(creerPetitBouton('Rattacher un compte', 'link', 'secondaire', () => ouvrirChoixMaitreStage(dossier)));
  return boutons;
}

// La preuve déposée à la déclaration : l'admin doit pouvoir la vérifier sans attendre la convention
function creerLignePreuve(dossier) {
  const preuve = dossier.documents.find((piece) => piece.type === 'preuve_acceptation');
  if (preuve === undefined) {
    return creerLigne('Preuve d\'acceptation', 'aucune');
  }
  return creerLigne('Preuve d\'acceptation', preuve.nom_original, creerPetitBouton('Voir', 'visibility', 'secondaire', function () {
    ouvrirApercu(preuve.id, preuve.nom_original);
  }));
}

// Sans compte de maître de stage, l'étudiant est bloqué : on dit à l'admin quoi faire, dans l'ordre
function creerAideCompteMaitreStage(dossier) {
  let etapes = 'Cliquez sur « Créer son compte » (ou « Rattacher un compte » s\'il en a déjà un) : '
    + 'l\'étudiant pourra alors envoyer sa convention.';
  if (dossier.entreprise.statut !== 'validee') {
    etapes = '1. Validez d\'abord l\'entreprise (onglet « Entreprises »). '
      + '2. Revenez ici : le bouton « Créer son compte » apparaîtra.';
  }
  return creerElement('p', 'px-3 py-2 rounded bg-status-pending-bg text-status-pending-text font-body text-body-sm',
    'L\'étudiant ne peut pas envoyer sa convention tant que son maître de stage n\'a pas de compte. ' + etapes);
}

function libelleOrigine(origine) {
  const libelles = {
    individuelle: 'Recherche individuelle',
    offre: "Offre d'entreprise",
    envoi_cv: 'Envoi de CV',
  };

  return libelles[origine] || 'Origine inconnue';
}

function afficherInformations(dossier) {
  viderElement(zoneInformations);
  const etudiant = dossier.etudiant;
  const encadrant = dossier.encadrant === null ? 'Pas encore affecté' : nomComplet(dossier.encadrant.prenom, dossier.encadrant.nom, '');
  const maitre = dossier.maitre_stage;
  const nomMaitre = nomComplet(maitre.prenom, maitre.nom, 'Non renseigné') + (maitre.a_un_compte ? '' : ' (sans compte)');
  zoneInformations.append(
    creerLigne('Statut', '', creerBadgeStatutStage(dossier.statut)),
    creerLigne('Origine', libelleOrigine(dossier.origine)
      + (dossier.campagne_titre ? ' · Campagne : ' + dossier.campagne_titre : '')),
    creerLigne('Étudiant', nomComplet(etudiant.prenom, etudiant.nom, '') + ' · ' + (etudiant.code_permanent || 'sans code permanent')),
    creerLigne('Formation', [etudiant.filiere, etudiant.niveau, etudiant.departement].filter(Boolean).join(' · ')),
    creerLigne('Entreprise', dossier.entreprise.raison_sociale + ' · ' + decrireLieu(dossier.entreprise.ville, dossier.entreprise.pays)),
    creerLigne('Poste', dossier.poste + ' · accepté le ' + formaterDate(dossier.date_acceptation)),
    creerLignePreuve(dossier),
    creerLigne('Encadrant', encadrant, creerBoutonEncadrant(dossier)),
    creerLigne('Maître de stage', nomMaitre, creerBoutonsMaitreStage(dossier)),
    // Sans compte, ce sont les coordonnées saisies par l'étudiant : l'admin en a besoin pour créer le compte
    creerLigne('E-mail du maître de stage', maitre.email || 'Non renseigné'),
    creerLigne('Téléphone du maître de stage', maitre.telephone || 'Non renseigné')
  );
  if (!maitre.a_un_compte && dossier.statut === 'declare' && peutEcrire()) {
    zoneInformations.appendChild(creerAideCompteMaitreStage(dossier));
  }
  if (dossier.motif_annulation) {
    zoneInformations.appendChild(creerLigne('Motif de l\'annulation', dossier.motif_annulation));
  }
}

// ===================== La convention =====================

function afficherConvention(dossier, recharger) {
  viderElement(zoneConvention);
  const ligne = creerElement('div', 'flex flex-wrap items-center justify-between gap-2');
  if (dossier.convention === null) {
    ligne.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Pas encore de convention.'));
    if (peutEcrire() && dossier.statut === 'declare') {
      ligne.appendChild(creerPetitBouton('Créer la convention', 'note_add', 'secondaire', () => ouvrirContenuConvention(null, dossier.id, recharger)));
    }
  } else {
    ligne.appendChild(creerBadgeStatutConvention(dossier.convention.statut));
    ligne.appendChild(creerPetitBouton('Ouvrir la convention', 'description', 'secondaire', () => ouvrirConvention(dossier.convention.id, recharger)));
  }
  zoneConvention.appendChild(ligne);
}

// ===================== L'historique =====================

function afficherHistorique(lignes) {
  viderElement(zoneHistorique);
  if (lignes.length === 0) {
    zoneHistorique.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Rien pour l\'instant.'));
  }
  for (const ligne of lignes) {
    const bloc = creerElement('div', 'border-l-2 border-border-subtle pl-3 flex flex-col gap-0.5');
    bloc.appendChild(creerElement('p', 'font-label text-label-md text-text-primary', decrireHistorique(ligne)));
    bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary',
      formaterDateHeure(ligne.fait_le) + ' · ' + nomComplet(ligne.fait_par_prenom, ligne.fait_par_nom, 'Système')));
    if (ligne.commentaire) {
      bloc.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', '« ' + ligne.commentaire + ' »'));
    }
    zoneHistorique.appendChild(bloc);
  }
  raccourcirListe(zoneHistorique, 5, 'Voir tout l\'historique');
}

// ===================== Les actions sur le stage =====================

// action : appel au serveur ; le motif vient de la fenêtre de confirmation
function creerBoutonStage(texte, icone, genre, options, chemin, recharger) {
  return creerPetitBouton(texte, icone, genre, function () {
    demanderConfirmation(options, async function (motif) {
      await appelerApi('PUT', chemin, { motif: motif });
      await recharger();
    });
  });
}

// Supprimer définitivement un stage annulé : le dossier n'existe plus, on ferme le tiroir
// et on redessine seulement l'onglet qui l'avait ouvert.
function creerBoutonSupprimer(dossier, apres) {
  return creerPetitBouton('Supprimer définitivement', 'delete_forever', 'danger', function () {
    const options = {
      titre: 'Supprimer définitivement ce stage',
      texte: 'Tout le dossier sera effacé : convention, jalons, fichiers, visites, notes, soutenances et historique. '
        + 'Cette action est irréversible. L\'étudiant sera prévenu.',
      bouton: 'Supprimer définitivement',
      motif: 'aucun',
    };
    demanderConfirmation(options, async function () {
      await appelerApi('DELETE', '/stages/' + dossier.id);
      fermerFenetre('fenetre-dossier-stage');
      await apres();
    });
  });
}

function afficherActions(dossier, recharger, apres) {
  viderElement(zoneActions);
  const chemin = '/stages/' + dossier.id;
  // Un stage annulé : l'admin le rouvre (il revient à l'étape d'avant l'annulation) ou le supprime
  if (dossier.statut === 'annule') {
    zoneActions.appendChild(creerBoutonStage('Rouvrir le stage', 'restart_alt', 'principal',
      { titre: 'Rouvrir le stage', texte: 'Le stage reviendra à l\'étape où il était avant l\'annulation. Une convention refusée repassera « à corriger ». L\'étudiant sera prévenu.', bouton: 'Rouvrir', motif: 'aucun' },
      chemin + '/rouvrir', recharger));
    zoneActions.appendChild(creerBoutonSupprimer(dossier, apres));
  }
  if (dossier.statut === 'declare' || dossier.statut === 'en_cours') {
    zoneActions.appendChild(creerBoutonStage('Annuler le stage', 'cancel', 'danger',
      { titre: 'Annuler le stage', texte: 'Le stage sera annulé (rupture, abandon…). Sa soutenance planifiée sera annulée aussi.', bouton: 'Annuler le stage', motif: 'obligatoire' },
      chemin + '/annuler', recharger));
  }
  if (dossier.statut === 'en_cours') {
    zoneActions.appendChild(creerBoutonStage('Clôturer le stage', 'lock', 'principal',
      { titre: 'Clôturer le stage', texte: 'Le dossier sera figé. Le serveur vérifie qu\'il ne manque rien (rapport final, attestation, notes, soutenance).', bouton: 'Clôturer', motif: 'aucun' },
      chemin + '/cloturer', recharger));
  }
  if (dossier.statut === 'cloture') {
    zoneActions.appendChild(creerBoutonStage('Annuler la clôture', 'lock_open', 'secondaire',
      { titre: 'Annuler la clôture', texte: 'Le stage redeviendra « en cours » et pourra de nouveau être modifié.', bouton: 'Annuler la clôture', motif: 'facultatif' },
      chemin + '/decloturer', recharger));
  }
}

// ===================== Ouvrir et redessiner le dossier =====================

async function chargerDossier(stageId, apres) {
  const recharger = async function () {
    await chargerDossier(stageId, apres);
    await apres();
  };
  definirDossier(stageId, recharger);
  const dossier = await appelerApi('GET', '/stages/' + stageId);
  const jalons = await appelerApi('GET', '/stages/' + stageId + '/jalons');
  const visites = await appelerApi('GET', '/stages/' + stageId + '/visites');
  const evaluation = await appelerApi('GET', '/evaluations/' + stageId);
  const historique = await appelerApi('GET', '/stages/' + stageId + '/historique');

  const nomEtudiant = nomComplet(dossier.etudiant.prenom, dossier.etudiant.nom, '');
  document.getElementById('titre-dossier-stage').textContent = nomEtudiant;
  document.getElementById('sous-titre-dossier-stage').textContent = dossier.entreprise.raison_sociale + ' · ' + dossier.annee_universitaire;
  const enCours = dossier.statut === 'en_cours';
  boutonAjouterJalon.classList.toggle('hidden', !enCours || !peutEcrire());
  boutonPlanifierVisite.classList.toggle('hidden', !enCours || !peutEcrire());

  afficherInformations(dossier);
  afficherConvention(dossier, recharger);
  afficherJalons(jalons);
  afficherVisites(visites);
  afficherNotes(stageId, evaluation, nomEtudiant, enCours, recharger);
  afficherHistorique(historique);
  afficherActions(dossier, recharger, apres);
}

// stageId : le stage à montrer ; apres : redessiner l'onglet qui a ouvert le dossier, après chaque action
export async function ouvrirDossier(stageId, apres) {
  cacherMessage(alerte);
  ouvrirFenetre('fenetre-dossier-stage');
  try {
    await chargerDossier(stageId, apres);
  } catch (err) {
    afficherErreur(alerte, err.message);
  }
}
