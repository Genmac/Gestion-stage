// public/js/admin/dossier-suivi.js
// Les jalons et les visites dans le tiroir du dossier. L'admin du département peut tout faire à la place
// de l'encadrant et des autres (décidé le 12 décembre) : ajouter un jalon, le modifier, le supprimer, déposer un fichier,
// valider ou renvoyer « à revoir », retirer un fichier ; planifier une visite, la marquer réalisée, l'annuler.
// Le serveur vérifie chaque règle (stage en cours, jalon pas validé…) : un refus s'affiche en haut du dossier.

import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, formaterDate, ouvrirFenetre, afficherErreur } from '../commun/outils.js';
import { rendreLigneCliquable, dernierDocumentDuJalon } from '../commun/apercu.js';
import { creerBadgeJalon, creerBadge, creerPetitBouton, nomComplet } from './badges.js';
import { peutEcrire } from './etat.js';
import { demanderConfirmation } from './confirmation.js';
import { demanderRevision } from './revision.js';
import { ouvrirDepot } from './depot.js';
import { brancherFormulaire } from './formulaires.js';
import { stageDuDossier, rechargerDossier } from './etat-dossier.js';

const zoneJalons = document.getElementById('dossier-jalons');
const zoneVisites = document.getElementById('dossier-visites');
const alerteDossier = document.getElementById('alerte-dossier-stage');
const boutonAjouterJalon = document.getElementById('bouton-dossier-ajouter-jalon');
const boutonPlanifierVisite = document.getElementById('bouton-dossier-planifier-visite');

// Le jalon ou la visite sur lequel travaille la petite fenêtre ouverte
let jalonChoisi = null;
let visiteChoisie = null;

// Une action d'un bouton du dossier : l'appel au serveur, puis on redessine ; en cas de refus, le message en haut
async function agir(bouton, appel) {
  bouton.disabled = true;
  try {
    await appel();
    await rechargerDossier();
  } catch (err) {
    afficherErreur(alerteDossier, err.message);
    bouton.disabled = false;
  }
}

// ===================== Les jalons =====================

// Un jalon ajouté (type « autre ») : le nom et la date. Un jalon automatique : la date seulement.
function ouvrirModificationJalon(jalon) {
  jalonChoisi = jalon;
  document.getElementById('nom-jalon-date').textContent = jalon.libelle;
  document.getElementById('bloc-libelle-jalon-modifie').classList.toggle('hidden', jalon.type !== 'autre');
  document.getElementById('champ-nouveau-libelle-jalon').value = jalon.libelle;
  document.getElementById('champ-nouvelle-date-jalon').value = jalon.date_limite;
  ouvrirFenetre('fenetre-date-jalon');
}

function confirmerSuppressionJalon(jalon) {
  demanderConfirmation({ titre: 'Supprimer le jalon', texte: '« ' + jalon.libelle + ' » sera supprimé définitivement. L\'étudiant et l\'encadrant sont prévenus.', bouton: 'Supprimer', motif: 'aucun' },
    async function () {
      await appelerApi('DELETE', '/jalons/' + jalon.id);
      await rechargerDossier();
    });
}

function creerBoutonsJalon(jalon, fichier) {
  const boutons = creerElement('div', 'flex flex-wrap items-center gap-2');
  if (jalon.statut !== 'valide') {
    boutons.appendChild(creerPetitBouton('Modifier', 'edit', 'secondaire', function () {
      ouvrirModificationJalon(jalon);
    }));
    if (jalon.type === 'autre' && jalon.documents.length === 0) {
      boutons.appendChild(creerPetitBouton('Supprimer', 'delete', 'danger', function () {
        confirmerSuppressionJalon(jalon);
      }));
    }
    boutons.appendChild(creerPetitBouton('Déposer', 'upload_file', 'secondaire', function () {
      ouvrirDepot(jalon.libelle, '/jalons/' + jalon.id + '/depot', rechargerDossier);
    }));
  }
  if (jalon.statut === 'depose') {
    boutons.appendChild(creerPetitBouton('À revoir', 'undo', 'danger', function () {
      demanderRevision(jalon, 'La personne qui a déposé le fichier devra en déposer un nouveau.', rechargerDossier);
    }));
    boutons.appendChild(creerPetitBouton('Valider', 'verified', 'principal', function (bouton) {
      agir(bouton, () => appelerApi('PUT', '/jalons/' + jalon.id + '/valider', {}));
    }));
  }
  if (fichier !== null) {
    boutons.appendChild(creerPetitBouton('Retirer le fichier', 'delete', 'danger', function () {
      demanderConfirmation({ titre: 'Retirer le fichier', texte: '« ' + fichier.nom_original + ' » sera supprimé. S\'il n\'y a plus de fichier, le jalon revient « à faire ».', bouton: 'Retirer', motif: 'aucun' },
        async function () {
          await appelerApi('DELETE', '/documents/' + fichier.id);
          await rechargerDossier();
        });
    }));
  }
  return boutons;
}

function creerLigneJalon(jalon) {
  const ligne = creerElement('div', 'rounded border border-border-subtle px-3 py-2.5 flex flex-col gap-2');
  const haut = creerElement('div', 'flex items-start justify-between gap-2');
  const texte = creerElement('div', 'flex flex-col gap-0.5');
  texte.append(
    creerElement('span', 'font-label text-label-lg text-text-primary', jalon.libelle),
    creerElement('span', 'font-body text-body-sm text-text-secondary', 'Avant le ' + formaterDate(jalon.date_limite))
  );
  const mention = creerElement('span', 'font-body text-body-sm text-primary');
  texte.appendChild(mention);
  haut.append(texte, creerBadgeJalon(jalon));
  ligne.appendChild(haut);
  if (jalon.commentaire) {
    ligne.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Remarque : ' + jalon.commentaire));
  }
  const fichier = dernierDocumentDuJalon(jalon);
  if (fichier !== null) {
    rendreLigneCliquable(ligne, fichier, mention);
  }
  if (peutEcrire()) {
    ligne.appendChild(creerBoutonsJalon(jalon, fichier));
  }
  return ligne;
}

export function afficherJalons(jalons) {
  viderElement(zoneJalons);
  if (jalons.length === 0) {
    zoneJalons.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary',
      'Pas encore de jalons : ils sont créés quand le scan de la convention est validé.'));
  }
  for (const jalon of jalons) {
    zoneJalons.appendChild(creerLigneJalon(jalon));
  }
}

boutonAjouterJalon.addEventListener('click', function () {
  ouvrirFenetre('fenetre-jalon');
});

brancherFormulaire('jalon', async function () {
  await appelerApi('POST', '/stages/' + stageDuDossier() + '/jalons', {
    libelle: document.getElementById('champ-libelle-jalon').value.trim(),
    date_limite: document.getElementById('champ-date-jalon').value,
  });
  await rechargerDossier();
});

brancherFormulaire('date-jalon', async function () {
  const dateLimite = document.getElementById('champ-nouvelle-date-jalon').value;
  if (jalonChoisi.type === 'autre') {
    await appelerApi('PUT', '/jalons/' + jalonChoisi.id, {
      libelle: document.getElementById('champ-nouveau-libelle-jalon').value.trim(),
      date_limite: dateLimite,
    });
  } else {
    await appelerApi('PUT', '/jalons/' + jalonChoisi.id + '/date-limite', { date_limite: dateLimite });
  }
  await rechargerDossier();
});

// ===================== Les visites =====================

const LIBELLES_MODE = { sur_place: 'Sur place', a_distance: 'À distance' };

function creerBadgeVisite(statut) {
  if (statut === 'realisee') {
    return creerBadge('Réalisée', 'valide');
  }
  if (statut === 'annulee') {
    return creerBadge('Annulée', 'brouillon');
  }
  return creerBadge('Planifiée', 'enCours');
}

function creerBoutonsVisite(visite) {
  const boutons = creerElement('div', 'flex flex-wrap items-center gap-2');
  boutons.appendChild(creerPetitBouton('Annuler', 'event_busy', 'danger', function () {
    demanderConfirmation({ titre: 'Annuler la visite', texte: 'La visite du ' + formaterDate(visite.date_visite) + ' sera annulée.', bouton: 'Annuler la visite', motif: 'facultatif' },
      async function (motif) {
        await appelerApi('PUT', '/visites/' + visite.id + '/annuler', { motif: motif });
        await rechargerDossier();
      });
  }));
  boutons.appendChild(creerPetitBouton('Marquer réalisée', 'task_alt', 'principal', function () {
    visiteChoisie = visite;
    ouvrirFenetre('fenetre-compte-rendu');
  }));
  return boutons;
}

function creerLigneVisite(visite) {
  const ligne = creerElement('div', 'rounded border border-border-subtle px-3 py-2.5 flex flex-col gap-2');
  const haut = creerElement('div', 'flex items-start justify-between gap-2');
  const texte = creerElement('div', 'flex flex-col gap-0.5');
  texte.append(
    creerElement('span', 'font-label text-label-lg text-text-primary', formaterDate(visite.date_visite) + ' · ' + (LIBELLES_MODE[visite.mode] || visite.mode)),
    creerElement('span', 'font-body text-body-sm text-text-secondary', 'Encadrant : ' + nomComplet(visite.encadrant_prenom, visite.encadrant_nom, '—'))
  );
  haut.append(texte, creerBadgeVisite(visite.statut));
  ligne.appendChild(haut);
  if (visite.compte_rendu) {
    ligne.appendChild(creerElement('p', 'font-body text-body-sm text-text-primary whitespace-pre-line', visite.compte_rendu));
  }
  if (peutEcrire() && visite.statut === 'planifiee') {
    ligne.appendChild(creerBoutonsVisite(visite));
  }
  return ligne;
}

export function afficherVisites(visites) {
  viderElement(zoneVisites);
  if (visites.length === 0) {
    zoneVisites.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', 'Aucune visite.'));
  }
  for (const visite of visites) {
    zoneVisites.appendChild(creerLigneVisite(visite));
  }
}

boutonPlanifierVisite.addEventListener('click', function () {
  ouvrirFenetre('fenetre-visite');
});

brancherFormulaire('visite', async function () {
  await appelerApi('POST', '/stages/' + stageDuDossier() + '/visites', {
    date_visite: document.getElementById('champ-date-visite').value,
    mode: document.getElementById('champ-mode-visite').value,
  });
  await rechargerDossier();
});

brancherFormulaire('compte-rendu', async function () {
  await appelerApi('PUT', '/visites/' + visiteChoisie.id + '/realiser', {
    compte_rendu: document.getElementById('champ-compte-rendu').value.trim(),
  });
  await rechargerDossier();
});
