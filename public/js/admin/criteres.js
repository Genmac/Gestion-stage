// public/js/admin/criteres.js
// L'onglet « Critères » : la liste des critères de la fiche d'évaluation du département
// (le maître de stage peut en ajouter pour sa fiche seulement, décidé le 12 décembre),
// et les salles de soutenance, communes à l'école (ajouter, renommer, retirer une salle qui n'a jamais servi).
// L'admin « ALL » ne voit pas les critères (ils sont propres à chaque département) ; il gère les salles :
// pour lui, l'onglet s'appelle « Salles ».

import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, ouvrirFenetre, afficherErreur, cacherMessage } from '../commun/outils.js';
import { creerPetitBouton, creerLigneDeListe } from './badges.js';
import { peutEcrire, estAdministrationGenerale } from './etat.js';
import { demanderConfirmation } from './confirmation.js';
import { brancherFormulaire } from './formulaires.js';

const alerteOnglet = document.getElementById('alerte-criteres');
const listeCriteres = document.getElementById('liste-criteres');
const message = document.getElementById('message-criteres');
const listeSalles = document.getElementById('liste-salles');

let critereModifie = null;   // null : nouveau critère
let salleModifiee = null;    // null : nouvelle salle

// Les boutons « Modifier » et « Supprimer » d'une ligne
function creerBoutons(auModifier, auSupprimer) {
  const boutons = creerElement('div', 'flex items-center gap-2');
  boutons.appendChild(creerPetitBouton('Modifier', 'edit', 'secondaire', auModifier));
  boutons.appendChild(creerPetitBouton('Supprimer', 'delete', 'danger', auSupprimer));
  return boutons;
}

// ===================== Les critères =====================

function creerLigneCritere(critere) {
  const ligne = creerLigneDeListe();
  const texte = creerElement('div', 'flex items-center gap-3');
  texte.append(
    creerElement('span', 'w-7 h-7 rounded-full bg-primary-tint text-primary font-label text-label-md inline-flex items-center justify-center', String(critere.ordre)),
    creerElement('span', 'font-label text-label-lg text-text-primary', critere.libelle)
  );
  ligne.appendChild(texte);
  if (peutEcrire()) {
    ligne.appendChild(creerBoutons(() => ouvrirCritere(critere), () => confirmerSuppressionCritere(critere)));
  }
  return ligne;
}

function ouvrirCritere(critere) {
  critereModifie = critere;
  ouvrirFenetre('fenetre-critere');
  document.getElementById('titre-critere').textContent = critere === null ? 'Nouveau critère' : 'Modifier le critère';
  if (critere !== null) {
    document.getElementById('champ-libelle-critere').value = critere.libelle;
    document.getElementById('champ-ordre-critere').value = critere.ordre;
  }
}

function confirmerSuppressionCritere(critere) {
  demanderConfirmation({ titre: 'Supprimer le critère', texte: '« ' + critere.libelle + ' » ne sera plus proposé. Les fiches déjà saisies le gardent.', bouton: 'Supprimer', motif: 'aucun' },
    async function () {
      await appelerApi('DELETE', '/criteres/' + critere.id);
      await chargerCriteres();
    });
}

brancherFormulaire('critere', async function () {
  const corps = {
    libelle: document.getElementById('champ-libelle-critere').value.trim(),
    ordre: Number(document.getElementById('champ-ordre-critere').value),
  };
  if (critereModifie === null) {
    await appelerApi('POST', '/criteres', corps);
  } else {
    await appelerApi('PUT', '/criteres/' + critereModifie.id, corps);
  }
  await chargerCriteres();
});

// ===================== Les salles =====================

function creerLigneSalle(salle) {
  const ligne = creerLigneDeListe();
  ligne.append(
    creerElement('span', 'font-label text-label-lg text-text-primary', salle.nom),
    creerBoutons(() => ouvrirSalle(salle), () => confirmerSuppressionSalle(salle))
  );
  return ligne;
}

function ouvrirSalle(salle) {
  salleModifiee = salle;
  ouvrirFenetre('fenetre-salle');
  document.getElementById('titre-salle').textContent = salle === null ? 'Nouvelle salle' : 'Renommer la salle';
  if (salle !== null) {
    document.getElementById('champ-nom-salle').value = salle.nom;
  }
}

function confirmerSuppressionSalle(salle) {
  demanderConfirmation({ titre: 'Retirer la salle', texte: '« ' + salle.nom + ' » sera retirée. Une salle qui a déjà servi à une soutenance ne peut pas être retirée : renommez-la plutôt.', bouton: 'Retirer', motif: 'aucun' },
    async function () {
      await appelerApi('DELETE', '/salles/' + salle.id);
      await chargerCriteres();
    });
}

brancherFormulaire('salle', async function () {
  const corps = { nom: document.getElementById('champ-nom-salle').value.trim() };
  if (salleModifiee === null) {
    await appelerApi('POST', '/salles', corps);
  } else {
    await appelerApi('PUT', '/salles/' + salleModifiee.id, corps);
  }
  await chargerCriteres();
});

// ===================== Le chargement de l'onglet =====================

async function chargerListeCriteres() {
  const criteres = await appelerApi('GET', '/criteres');
  viderElement(listeCriteres);
  message.classList.toggle('hidden', criteres.length > 0);
  for (const critere of criteres) {
    listeCriteres.appendChild(creerLigneCritere(critere));
  }
}

export async function chargerCriteres() {
  cacherMessage(alerteOnglet);
  try {
    if (!estAdministrationGenerale()) {
      await chargerListeCriteres();
    }
    const salles = await appelerApi('GET', '/salles');
    viderElement(listeSalles);
    for (const salle of salles) {
      listeSalles.appendChild(creerLigneSalle(salle));
    }
  } catch (err) {
    afficherErreur(alerteOnglet, err.message);
  }
}

document.getElementById('bouton-ajouter-critere').addEventListener('click', () => ouvrirCritere(null));
document.getElementById('bouton-ajouter-salle').addEventListener('click', () => ouvrirSalle(null));
