// public/js/admin/tableau-de-bord.js
// L'onglet « Tableau de bord » : les indicateurs, en un seul appel
// (GET /api/indicateurs). Toujours UNE année universitaire, l'année en cours par défaut (décidé le 12 décembre).
// La seule alerte : les jalons en retard (date limite passée sans fichier déposé).
// Changer d'année met aussi à jour les 4 compteurs du haut de la page.

import { parametreDepartement } from './etat.js';
import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, formaterDate, afficherErreur, cacherMessage } from '../commun/outils.js';
import { LIBELLES_STATUT_CONVENTION, nomComplet } from './badges.js';
import { afficherCompteurs } from './compteurs.js';
import { chargerATraiter } from './a-traiter.js';

const filtreAnnee = document.getElementById('filtre-annee');
const alerte = document.getElementById('alerte-tableau-de-bord');

// Remplit la liste des années : celles qui ont des stages, plus l'année en cours, en gardant l'année choisie
function remplirFiltreAnnee(indicateurs) {
  const annees = indicateurs.annees.slice();
  if (!annees.includes(indicateurs.annee_en_cours)) {
    annees.unshift(indicateurs.annee_en_cours);
  }
  // L'année affichée reste dans la liste, même si le département choisi n'a aucun stage cette année-là
  if (!annees.includes(indicateurs.annee)) {
    annees.push(indicateurs.annee);
  }
  annees.sort().reverse();
  filtreAnnee.replaceChildren();
  for (const annee of annees) {
    const option = creerElement('option', '', annee);
    option.value = annee;
    filtreAnnee.appendChild(option);
  }
  filtreAnnee.value = indicateurs.annee;
}

// Une barre horizontale : le libellé, le nombre, et une barre dont la longueur est la part du total
function creerBarre(libelle, nombre, total, couleur) {
  const ligne = creerElement('li', 'flex flex-col gap-1');
  const haut = creerElement('div', 'flex items-center justify-between gap-2 font-body text-body-md');
  haut.append(creerElement('span', 'text-text-primary', libelle), creerElement('span', 'font-label text-label-lg text-text-primary tabular-nums', String(nombre)));
  const fond = creerElement('div', 'h-2 rounded-full bg-surface-muted overflow-hidden');
  const barre = creerElement('div', 'h-2 rounded-full ' + couleur);
  let part = 0;
  if (total > 0) {
    part = Math.round((nombre / total) * 100);
  }
  barre.style.width = part + '%';
  fond.appendChild(barre);
  ligne.append(haut, fond);
  return ligne;
}

function afficherParStatut(indicateurs) {
  const liste = document.getElementById('liste-stages-par-statut');
  viderElement(liste);
  const statuts = indicateurs.stages_par_statut;
  // Les stages annulés ne sont pas comptés (décidé le 12 décembre) ; les retards ont leur propre carte.
  const total = statuts.declare + statuts.en_cours + statuts.cloture;
  liste.append(
    creerBarre('Déclarés', statuts.declare, total, 'bg-status-draft-text'),
    creerBarre('En cours', statuts.en_cours, total, 'bg-primary'),
    creerBarre('Terminés (clôturés)', statuts.cloture, total, 'bg-status-validated-text')
  );
}

function afficherRetards(indicateurs) {
  const liste = document.getElementById('liste-jalons-en-retard');
  const texte = document.getElementById('texte-alerte-retard');
  viderElement(liste);
  const retards = indicateurs.jalons_en_retard;
  if (retards.length === 0) {
    texte.textContent = 'Aucun jalon en retard.';
    return;
  }
  texte.textContent = retards.length + ' jalon(s) en retard : la date limite est passée et un dépôt est attendu.';
  for (const jalon of retards) {
    // « À revoir » : un fichier a bien été déposé, mais l'encadrant attend une nouvelle version
    let attendu = 'rien n\'a été déposé';
    if (jalon.statut === 'a_revoir') {
      attendu = 'nouvelle version attendue';
    }
    const ligne = creerElement('li', 'px-3 py-2 rounded bg-status-refused-bg flex flex-col');
    ligne.append(
      creerElement('span', 'font-label text-label-md text-status-refused-text', nomComplet(jalon.etudiant_prenom, jalon.etudiant_nom, 'Étudiant')),
      creerElement('span', 'font-body text-body-sm text-text-secondary', jalon.libelle + ' · date limite ' + formaterDate(jalon.date_limite) + ' · ' + attendu)
    );
    liste.appendChild(ligne);
  }
}

function afficherPlacementEtDuree(indicateurs) {
  const placement = indicateurs.placement;
  let taux = '–';
  if (placement.taux !== null) {
    taux = placement.taux + ' %';
  }
  document.getElementById('texte-placement').textContent = taux;
  document.getElementById('detail-placement').textContent =
    placement.places + ' étudiant(s) avec un stage en cours ou terminé, sur ' + placement.etudiants + ' étudiant(s) actif(s).';
  let duree = '–';
  if (indicateurs.duree_moyenne_semaines !== null) {
    duree = String(indicateurs.duree_moyenne_semaines).replace('.', ',') + ' semaines';
  }
  document.getElementById('texte-duree-moyenne').textContent = duree;
}

// Les conventions par statut : seulement les statuts qui ont au moins une convention
function afficherConventions(indicateurs) {
  const liste = document.getElementById('liste-conventions-par-statut');
  viderElement(liste);
  for (const statut of Object.keys(indicateurs.conventions_par_statut)) {
    const nombre = indicateurs.conventions_par_statut[statut];
    if (nombre > 0) {
      const ligne = creerElement('li', 'flex items-center justify-between gap-2 font-body text-body-md');
      ligne.append(creerElement('span', 'text-text-primary', LIBELLES_STATUT_CONVENTION[statut] || statut),
        creerElement('span', 'font-label text-label-lg text-text-primary tabular-nums', String(nombre)));
      liste.appendChild(ligne);
    }
  }
  if (liste.children.length === 0) {
    liste.appendChild(creerElement('li', 'font-body text-body-md text-text-secondary', 'Aucune convention cette année.'));
  }
}

// Répartition des stages selon leur origine
function afficherParOrigine(indicateurs) {
  const liste = document.getElementById('liste-stages-par-origine');
  viderElement(liste);

  const origines = indicateurs.par_origine;
  const total = origines.individuelle + origines.offre + origines.envoi_cv;

  liste.append(
    creerBarre('Recherche individuelle', origines.individuelle, total, 'bg-primary'),
    creerBarre("Offre d'entreprise", origines.offre, total, 'bg-status-draft-text'),
    creerBarre('Envoi de CV', origines.envoi_cv, total, 'bg-status-validated-text')
  );
}

// Indicateurs des campagnes pour l'année et le département sélectionnés
function afficherCampagnes(indicateurs) {
  const liste = document.getElementById('liste-indicateurs-campagnes');
  viderElement(liste);

  const campagnes = indicateurs.campagnes;

  const lignes = [
    ['Nombre de campagnes', campagnes.nombre],
    ['Candidatures (hors retirées)', campagnes.candidatures],
    ['Candidatures retenues', campagnes.retenues],
  ];

  // Échelle commune pour visualiser les trois valeurs.
  const maximum = Math.max(...lignes.map((ligne) => ligne[1]), 1);

  liste.append(
    ...lignes.map(([libelle, nombre]) =>
      creerBarre(libelle, nombre, maximum, 'bg-primary')
    )
  );
}
// Secteurs ou entreprises : [{ secteur ou entreprise, nombre }], déjà triés par le serveur
function afficherRepartition(idListe, lignes, nomDuChamp) {
  const liste = document.getElementById(idListe);
  viderElement(liste);
  let total = 0;
  for (const ligne of lignes) {
    total = total + ligne.nombre;
  }
  if (lignes.length === 0) {
    liste.appendChild(creerElement('li', 'font-body text-body-md text-text-secondary', 'Aucun stage cette année.'));
  }
  for (const ligne of lignes) {
    liste.appendChild(creerBarre(ligne[nomDuChamp], ligne.nombre, total, 'bg-primary'));
  }
}

// annee : '2025-2026', ou '' pour l'année en cours (le serveur choisit)
async function charger(annee) {
  cacherMessage(alerte);
  try {
    const indicateurs = await appelerApi('GET', '/indicateurs?annee=' + encodeURIComponent(annee) + parametreDepartement());
    remplirFiltreAnnee(indicateurs);
    afficherCompteurs(indicateurs);
    afficherParStatut(indicateurs);
    afficherRetards(indicateurs);
    afficherPlacementEtDuree(indicateurs);
    afficherConventions(indicateurs);
    afficherParOrigine(indicateurs);
    afficherCampagnes(indicateurs);
    afficherRepartition('liste-stages-par-secteur', indicateurs.secteurs, 'secteur');
    afficherRepartition('liste-stages-par-entreprise', indicateurs.entreprises, 'entreprise');
  } catch (err) {
    afficherErreur(alerte, err.message);
  }
}

export async function chargerTableauDeBord() {
  await charger(filtreAnnee.value);
  await chargerATraiter();
}

filtreAnnee.addEventListener('change', function () {
  charger(filtreAnnee.value);
});