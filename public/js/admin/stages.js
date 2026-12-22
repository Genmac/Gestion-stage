// public/js/admin/stages.js
// L'onglet « Stages » : les attestations à valider, une carte par stage (le dossier s'ouvre dans le tiroir,
// voir dossier.js), et « Déclarer un stage » à la place d'un étudiant (décidé le 12 décembre).

import { appelerApi, envoyerFichier } from '../commun/api.js';
import {
  creerElement, viderElement, formaterDate, afficherErreur, cacherMessage, ouvrirFenetre, fermerFenetre,
  listerAnneesPossibles,
} from '../commun/outils.js';
import { creerBadgeStatutStage, creerBadgeStatutConvention, creerPetitBouton, creerLigneDeListe, nomComplet, remplirListeDeroulante } from './badges.js';
import { peutEcrire, estDuDepartementChoisi, lireDepartementFiltre } from './etat.js';
import { afficherPagination } from './pagination.js';
import { demanderConfirmation } from './confirmation.js';
import { ouvrirDossier } from './dossier.js';

const liste = document.getElementById('liste-stages');
const message = document.getElementById('message-stages');
const compteur = document.getElementById('compteur-liste-stages');
const alerteOnglet = document.getElementById('alerte-stages');
const champRecherche = document.getElementById('recherche-stage');
const filtreStatut = document.getElementById('filtre-statut-stage');
const listeAttestations = document.getElementById('liste-attestations');
const compteurAttestations = document.getElementById('compteur-attestations');
const zonePagination = document.getElementById('pagination-stages');

let pageAffichee = 1;   // la liste est découpée en pages de 50 par le serveur

// ===================== Les attestations à valider =====================

function creerLigneAttestation(jalon) {
  const ligne = creerLigneDeListe();
  const gauche = creerElement('div', 'flex flex-col gap-0.5');
  gauche.append(
    creerElement('span', 'font-label text-label-lg text-text-primary', nomComplet(jalon.etudiant_prenom, jalon.etudiant_nom, 'Étudiant')),
    creerElement('span', 'font-body text-body-sm text-text-secondary', 'Déposée le ' + formaterDate(jalon.dernier_depot))
  );
  const droite = creerElement('div', 'flex flex-wrap items-center gap-2');
  droite.appendChild(creerPetitBouton('Voir le dossier', 'folder_open', 'secondaire', function () {
    ouvrirDossier(jalon.stage_id, chargerStages);
  }));
  if (peutEcrire()) {
    droite.appendChild(creerPetitBouton('Renvoyer', 'undo', 'danger', function () {
      demanderConfirmation({ titre: 'Renvoyer l\'attestation', texte: 'Le maître de stage devra déposer une nouvelle attestation.', bouton: 'Renvoyer', motif: 'obligatoire' },
        async function (motif) {
          await appelerApi('PUT', '/jalons/' + jalon.id + '/a-revoir', { commentaire: motif });
          await chargerStages();
        });
    }));
    droite.appendChild(creerPetitBouton('Valider', 'verified', 'principal', async function (bouton) {
      bouton.disabled = true;
      try {
        await appelerApi('PUT', '/jalons/' + jalon.id + '/valider', {});
        await chargerStages();
      } catch (err) {
        afficherErreur(alerteOnglet, err.message);
        bouton.disabled = false;
      }
    }));
  }
  ligne.append(gauche, droite);
  return ligne;
}

async function chargerAttestations() {
  const jalons = await appelerApi('GET', '/jalons/a-traiter');
  const attestations = jalons.filter((jalon) => jalon.type === 'attestation' && estDuDepartementChoisi(jalon));
  viderElement(listeAttestations);
  compteurAttestations.textContent = attestations.length;
  if (attestations.length === 0) {
    listeAttestations.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Aucune attestation en attente.'));
  }
  for (const jalon of attestations) {
    listeAttestations.appendChild(creerLigneAttestation(jalon));
  }
}

// ===================== Les cartes des stages =====================

function libelleOrigine(origine) {
  const libelles = {
    individuelle: 'Recherche individuelle',
    offre: "Offre d'entreprise",
    envoi_cv: 'Envoi de CV',
  };

  return libelles[origine] || 'Origine inconnue';
}

// Les filtres (statut, recherche sur l'étudiant ou l'entreprise, département de l'administration générale)
// sont appliqués par le serveur, qui renvoie une page de 50 stages et le total
function construireChemin(page) {
  const parametres = new URLSearchParams();
  parametres.append('page', String(page));
  if (filtreStatut.value !== '') {
    parametres.append('statut', filtreStatut.value);
  }
  if (champRecherche.value.trim() !== '') {
    parametres.append('recherche', champRecherche.value.trim());
  }
  if (lireDepartementFiltre() !== '') {
    parametres.append('departement_id', lireDepartementFiltre());
  }
  return '/stages?' + parametres.toString();
}

function creerCarteStage(stage) {
  const carte = creerElement('article', 'bg-surface rounded-lg border border-border-subtle p-5 shadow-sm flex flex-col gap-3');
  const haut = creerElement('div', 'flex items-start justify-between gap-2');
  const identite = creerElement('div', 'flex flex-col gap-0.5 min-w-0');
  identite.append(
    creerElement('span', 'font-headline text-headline-sm text-text-primary', nomComplet(stage.etudiant_prenom, stage.etudiant_nom, 'Étudiant')),
    creerElement('span', 'font-body text-body-sm text-text-secondary', [stage.etudiant_filiere, stage.etudiant_niveau, stage.annee_universitaire].filter(Boolean).join(' · '))
  );
  haut.append(identite, creerBadgeStatutStage(stage.statut));

  const details = creerElement('div', 'flex flex-col gap-1 font-body text-body-sm text-text-secondary');
  details.append(
    creerElement('span', '', stage.entreprise_raison_sociale + ' · ' + stage.poste),
    creerElement('span', '', 'Origine : ' + libelleOrigine(stage.origine)
      + (stage.campagne_titre ? ' · Campagne : ' + stage.campagne_titre : '')),
    creerElement('span', '', 'Encadrant : ' + nomComplet(stage.encadrant_prenom, stage.encadrant_nom, 'pas encore affecté')),
    creerElement('span', '', 'Maître de stage : ' + nomComplet(stage.maitre_stage_prenom, stage.maitre_stage_nom, stage.ms_nom || 'non renseigné'))
  );

  const bas = creerElement('div', 'mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border-subtle');
  if (stage.convention_statut) {
    bas.appendChild(creerBadgeStatutConvention(stage.convention_statut));
  } else {
    bas.appendChild(creerElement('span', 'font-body text-body-sm text-text-secondary', 'Pas encore de convention'));
  }
  bas.appendChild(creerPetitBouton('Voir le dossier', 'folder_open', 'principal', function () {
    ouvrirDossier(stage.id, chargerStages);
  }));
  carte.append(haut, details, bas);
  return carte;
}

async function chargerPage(page) {
  cacherMessage(alerteOnglet);
  try {
    const reponse = await appelerApi('GET', construireChemin(page));
    // La page demandée n'existe plus (un filtre a changé, un élément a disparu) : on revient à la première
    if (reponse.stages.length === 0 && reponse.page > 1) {
      await chargerPage(1);
      return;
    }
    pageAffichee = reponse.page;
    viderElement(liste);
    compteur.textContent = reponse.total;
    message.classList.toggle('hidden', reponse.total > 0);
    for (const stage of reponse.stages) {
      liste.appendChild(creerCarteStage(stage));
    }
    afficherPagination(zonePagination, reponse, chargerPage);
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

// À l'ouverture de l'onglet et après une action dans un dossier : on reste sur la même page
export async function chargerStages() {
  await chargerPage(pageAffichee);
  try {
    await chargerAttestations();
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

// Un filtre change : on repart de la première page. La recherche part 300 ms après la dernière touche.
function rechargerDepuisLaPremierePage() {
  chargerPage(1);
}

let minuterieRecherche = null;
champRecherche.addEventListener('input', function () {
  clearTimeout(minuterieRecherche);
  minuterieRecherche = setTimeout(rechargerDepuisLaPremierePage, 300);
});
filtreStatut.addEventListener('change', rechargerDepuisLaPremierePage);

// ===================== Déclarer un stage à la place d'un étudiant =====================

const champEtudiant = document.getElementById('champ-etudiant-declaration');
const rechercheEtudiant = document.getElementById('recherche-etudiant-declaration');
const champEntreprise = document.getElementById('champ-entreprise-declaration');
const champAnnee = document.getElementById('champ-annee-declaration');
const champPoste = document.getElementById('champ-poste-declaration');
const champDate = document.getElementById('champ-date-acceptation');
const champMaitre = document.getElementById('champ-maitre-declaration');
const blocCoordonnees = document.getElementById('bloc-coordonnees-maitre');
const champPreuve = document.getElementById('champ-preuve-declaration');
const alerteDeclaration = document.getElementById('alerte-declarer-stage');
const boutonDeclaration = document.getElementById('bouton-declarer-stage');

async function chargerMaitresDeLEntreprise() {
  const entrepriseId = champEntreprise.value;
  let maitres = [];
  if (entrepriseId !== '') {
    maitres = await appelerApi('GET', '/entreprises/' + entrepriseId + '/maitres-stage');
  }
  remplirListeDeroulante(champMaitre, 'Pas encore de compte : saisir ses coordonnées', maitres,
    (maitre) => nomComplet(maitre.prenom, maitre.nom, '') + (maitre.fonction ? ' · ' + maitre.fonction : ''),
    (maitre) => maitre.utilisateur_id);
  blocCoordonnees.classList.remove('hidden');
}

// Les étudiants actifs qui correspondent à la recherche : la première page (50 au plus).
// Avec des milliers d'étudiants, une liste complète serait trop longue : on cherche par nom ou code permanent.
async function chercherEtudiants() {
  const parametres = new URLSearchParams({ page: '1', role: 'etudiant', statut: 'actif' });
  if (rechercheEtudiant.value.trim() !== '') {
    parametres.append('recherche', rechercheEtudiant.value.trim());
  }
  const reponse = await appelerApi('GET', '/utilisateurs?' + parametres.toString());
  let premierTexte = 'Choisir l\'étudiant';
  if (reponse.total > reponse.comptes.length) {
    premierTexte = 'Choisir l\'étudiant (' + reponse.comptes.length + ' sur ' + reponse.total + ' : précisez la recherche)';
  }
  remplirListeDeroulante(champEtudiant, premierTexte, reponse.comptes,
    (etudiant) => nomComplet(etudiant.prenom, etudiant.nom, '') + ' (' + (etudiant.code_permanent || 'sans code permanent') + ')', (etudiant) => etudiant.id);
}

let minuterieEtudiants = null;
rechercheEtudiant.addEventListener('input', function () {
  clearTimeout(minuterieEtudiants);
  minuterieEtudiants = setTimeout(async function () {
    try {
      await chercherEtudiants();
    } catch (err) {
      afficherErreur(alerteDeclaration, err.message);
    }
  }, 300);
});

async function ouvrirDeclaration() {
  // L'année précédente ou celle en cours, sans valeur choisie d'office : l'admin doit choisir (le serveur l'exige)
  remplirListeDeroulante(champAnnee, 'Choisir l\'année', listerAnneesPossibles(), (annee) => annee, (annee) => annee);
  ouvrirFenetre('fenetre-declarer-stage');
  try {
    await chercherEtudiants();
    const entreprises = await appelerApi('GET', '/entreprises');
    remplirListeDeroulante(champEntreprise, 'Choisir l\'entreprise', entreprises, (entreprise) => entreprise.raison_sociale, (entreprise) => entreprise.id);
    await chargerMaitresDeLEntreprise();
  } catch (err) {
    afficherErreur(alerteDeclaration, err.message);
  }
}

// Les champs du formulaire, dans un FormData (la preuve est un fichier : envoi « multipart »)
function lireDeclaration() {
  const donnees = new FormData();
  donnees.append('etudiant_id', champEtudiant.value);
  donnees.append('annee_universitaire', champAnnee.value);
  donnees.append('entreprise_id', champEntreprise.value);
  donnees.append('poste', champPoste.value.trim());
  donnees.append('date_acceptation', champDate.value);
  if (champMaitre.value !== '') {
    donnees.append('maitre_stage_id', champMaitre.value);
  } else {
    donnees.append('ms_nom', document.getElementById('champ-ms-nom').value.trim());
    donnees.append('ms_email', document.getElementById('champ-ms-email').value.trim());
    donnees.append('ms_telephone', document.getElementById('champ-ms-telephone').value.trim());
  }
  donnees.append('fichier', champPreuve.files[0]);
  return donnees;
}

document.getElementById('formulaire-declarer-stage').addEventListener('submit', async function (evenement) {
  evenement.preventDefault();
  if (champEtudiant.value === '' || champEntreprise.value === '') {
    afficherErreur(alerteDeclaration, 'Choisissez l\'étudiant et l\'entreprise.');
    return;
  }
  if (champAnnee.value === '') {
    afficherErreur(alerteDeclaration, 'Choisissez l\'année universitaire du stage.');
    return;
  }
  if (champPreuve.files.length === 0) {
    afficherErreur(alerteDeclaration, 'La preuve d\'acceptation est obligatoire.');
    return;
  }
  boutonDeclaration.disabled = true;
  try {
    await envoyerFichier('/stages', lireDeclaration());
    fermerFenetre('fenetre-declarer-stage');
    await chargerStages();
  } catch (err) {
    afficherErreur(alerteDeclaration, err.message);
  } finally {
    boutonDeclaration.disabled = false;
  }
});

champEntreprise.addEventListener('change', function () {
  chargerMaitresDeLEntreprise().catch((err) => afficherErreur(alerteDeclaration, err.message));
});
champMaitre.addEventListener('change', function () {
  blocCoordonnees.classList.toggle('hidden', champMaitre.value !== '');
});
document.getElementById('bouton-ouvrir-declaration').addEventListener('click', ouvrirDeclaration);
