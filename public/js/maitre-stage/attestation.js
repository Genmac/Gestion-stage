// public/js/maitre-stage/attestation.js
// L'attestation de fin de stage : la liste (onglet « evaluation ») et la fenêtre de dépôt.
// Le maître de stage dépose, et c'est tout : il ne suit pas la décision de l'administration (décidé).
// Routes : GET /stages/:id/jalons (déjà lus dans les dossiers), POST /jalons/:id/depot (multipart, champ « fichier »).

import { envoyerFichier } from '../commun/api.js';
import { creerElement, viderElement, formaterDateHeure, afficherErreur, cacherMessage, ouvrirFenetre, fermerFenetre } from '../commun/outils.js';
import { creerBadge } from './badges.js';
import { garderStagesEnCours, nomEtudiantDuStage, trouverAttestation, attestationADeposer } from './donnees.js';

const listeAttestations = document.getElementById('liste-attestations');
const messageVide = document.getElementById('message-attestations');
const formulaire = document.getElementById('formulaire-deposer-attestation');
const alerteDepot = document.getElementById('alerte-depot');
const champFichier = document.getElementById('champ-fichier-attestation');
const etatEnvoi = document.getElementById('etat-envoi-attestation');
const boutonDeposer = document.getElementById('bouton-deposer-attestation');

// Le jalon ouvert dans la fenêtre, et ce qu'il faut recharger après le dépôt
let jalonOuvertId = null;
let apresDepot = null;

// Le dernier document déposé sur le jalon (le serveur les trie du plus ancien au plus récent), ou null
function trouverDernierDocument(jalon) {
  if (jalon.documents.length === 0) {
    return null;
  }
  return jalon.documents[jalon.documents.length - 1];
}

function creerLigneAttestation(dossier, jalon, apresSucces) {
  const ligne = creerElement('div', 'px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-background transition-colors duration-state-change');
  const nom = nomEtudiantDuStage(dossier.stage);
  const gauche = creerElement('div', 'flex items-center gap-4');
  const textes = creerElement('div', 'flex flex-col gap-0.5');
  textes.appendChild(creerElement('p', 'font-label text-label-lg text-text-primary', nom + ' — ' + dossier.stage.entreprise_raison_sociale));

  if (attestationADeposer(jalon)) {
    gauche.appendChild(creerBadge('À déposer', 'attente'));
    gauche.appendChild(textes);
    ligne.appendChild(gauche);
    const bouton = creerElement('button', 'px-4 py-2 rounded bg-primary text-on-primary font-label text-label-md hover:bg-primary-dark', 'Déposer');
    bouton.type = 'button';
    bouton.addEventListener('click', function () {
      ouvrirDepotAttestation(jalon.id, nom, apresSucces);
    });
    ligne.appendChild(bouton);
    return ligne;
  }

  // Déjà déposée : le nom du fichier et sa date, sans statut de décision
  gauche.appendChild(creerBadge('Déposée', 'valide'));
  const dernier = trouverDernierDocument(jalon);
  if (dernier !== null) {
    textes.appendChild(creerElement('p', 'font-body text-body-sm text-text-secondary', dernier.nom_original + ' · déposée le ' + formaterDateHeure(dernier.created_at)));
  }
  gauche.appendChild(textes);
  ligne.appendChild(gauche);
  return ligne;
}

// Dessine la liste à partir des dossiers déjà chargés. apresSucces : ce qu'il faut recharger après un dépôt.
export function afficherAttestations(dossiers, apresSucces) {
  viderElement(listeAttestations);
  let nombre = 0;
  for (const dossier of garderStagesEnCours(dossiers)) {
    const jalon = trouverAttestation(dossier);
    if (jalon !== null) {
      listeAttestations.appendChild(creerLigneAttestation(dossier, jalon, apresSucces));
      nombre = nombre + 1;
    }
  }
  if (nombre === 0) {
    messageVide.classList.remove('hidden');
  } else {
    messageVide.classList.add('hidden');
  }
}

// ===================== LA FENÊTRE DE DÉPÔT =====================

export function ouvrirDepotAttestation(jalonId, nomEtudiant, apresSucces) {
  jalonOuvertId = jalonId;
  apresDepot = apresSucces;
  etatEnvoi.classList.add('hidden');
  document.getElementById('titre-deposer-attestation').textContent = 'Déposer l\'attestation de fin de stage';
  document.getElementById('sous-titre-deposer-attestation').textContent = nomEtudiant;
  ouvrirFenetre('fenetre-deposer-attestation');
}

formulaire.addEventListener('submit', async function (evenement) {
  evenement.preventDefault();
  cacherMessage(alerteDepot);

  const fichier = champFichier.files[0];
  if (fichier === undefined) {
    afficherErreur(alerteDepot, 'Choisissez le fichier à déposer.');
    return;
  }

  // Le serveur attend le fichier dans le champ « fichier » d'un formulaire multipart
  const donnees = new FormData();
  donnees.append('fichier', fichier);

  boutonDeposer.disabled = true;
  etatEnvoi.classList.remove('hidden');
  try {
    await envoyerFichier('/jalons/' + jalonOuvertId + '/depot', donnees);
  } catch (err) {
    afficherErreur(alerteDepot, err.message);
    etatEnvoi.classList.add('hidden');
    boutonDeposer.disabled = false;
    return;
  }
  boutonDeposer.disabled = false;
  fermerFenetre('fenetre-deposer-attestation');
  await apresDepot();
});