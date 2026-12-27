// public/js/admin/campagne-envoi-cv.js
// « Envoyer par e-mail » (décidé le 27 décembre) : la fenêtre où l'admin écrit le destinataire, l'objet et le texte,
// et la liste des e-mails déjà envoyés pour une campagne. La plateforme joint elle-même les CV et les lettres.
//   POST /api/campagnes/:id/envois { candidature_ids, destinataire, objet, texte }

import { appelerApi } from '../commun/api.js';
import { lireUtilisateur } from '../commun/session.js';
import {
  creerElement,
  viderElement,
  formaterDateHeure,
  ouvrirFenetre,
  afficherErreur,
  cacherMessage,
} from '../commun/outils.js';
import { nomComplet } from './badges.js';
import { brancherFormulaire } from './formulaires.js';

// La même limite que le serveur (services/envois-cv.js) : au-delà, Gmail refuse l'e-mail
export const TAILLE_MAXIMALE_ENVOI = 18 * 1024 * 1024;

const champDestinataire = document.getElementById('champ-destinataire-envoi-cv');
const champObjet = document.getElementById('champ-objet-envoi-cv');
const champTexte = document.getElementById('champ-texte-envoi-cv');
const listePieces = document.getElementById('pieces-envoi-cv');
const texteBouton = document.getElementById('bouton-envoi-cv-texte');
const alerteFenetre = document.getElementById('alerte-envoi-cv');
const alerteDetail = document.getElementById('alerte-detail-campagne');

// Ce que la fenêtre ouverte doit envoyer, et quoi faire après
let campagneChoisie = null;
let candidaturesChoisies = [];
let apresEnvoi = null;

// ===================== La taille des fichiers =====================

export function calculerTaille(candidatures) {
  let total = 0;
  for (const candidature of candidatures) {
    total = total + candidature.cv_taille + (candidature.lettre_taille || 0);
  }
  return total;
}

// 250000 → « 0,2 Mo »
export function formaterTaille(octets) {
  return (octets / (1024 * 1024)).toFixed(1).replace('.', ',') + ' Mo';
}

// ===================== Le texte proposé (l'admin le modifie comme il veut) =====================

function nomEtudiant(candidature) {
  return nomComplet(candidature.etudiant_prenom, candidature.etudiant_nom, 'Étudiant');
}

function proposerObjet(campagne) {
  if (campagne.type === 'offre') {
    return 'Candidatures pour votre offre : ' + campagne.titre;
  }
  return 'CV de nos étudiants pour un stage';
}

function proposerTexte(campagne, candidatures) {
  let introduction = 'Nous vous proposons les CV de nos étudiants à la recherche d\'un stage. Vous les trouverez en pièces jointes :';
  if (campagne.type === 'offre') {
    introduction = 'Vous trouverez en pièces jointes les candidatures de nos étudiants pour votre offre « ' + campagne.titre + ' » :';
  }
  const lignes = candidatures.map(function (candidature) {
    const profil = [candidature.niveau, candidature.filiere].filter(Boolean).join(' ');
    return '- ' + nomEtudiant(candidature) + (profil === '' ? '' : ' (' + profil + ')');
  });
  const admin = lireUtilisateur();
  return [
    'Bonjour,',
    '',
    introduction,
    ...lignes,
    '',
    'Merci de nous indiquer les profils qui vous intéressent en répondant à cet e-mail.',
    '',
    'Cordialement,',
    nomComplet(admin.prenom, admin.nom, 'L\'administration'),
    'Polytech Diamniadio',
  ].join('\n');
}

// ===================== La fenêtre =====================

function afficherPieces(candidatures) {
  viderElement(listePieces);
  for (const candidature of candidatures) {
    let texte = nomEtudiant(candidature) + ' : CV';
    if (candidature.lettre_nom_original !== null) {
      texte = texte + ' et lettre de motivation';
    }
    listePieces.appendChild(creerElement('li', '', texte));
  }
  listePieces.appendChild(
    creerElement('li', 'font-label text-label-sm text-text-primary', 'Total : ' + formaterTaille(calculerTaille(candidatures))),
  );
}

// auSucces : une fonction async appelée après l'envoi (redessiner le détail de la campagne)
export function ouvrirEnvoiCv(campagne, candidatures, auSucces) {
  campagneChoisie = campagne;
  candidaturesChoisies = candidatures;
  apresEnvoi = auSucces;
  champDestinataire.value = '';
  if (campagne.type === 'offre' && campagne.entreprise_email) {
    champDestinataire.value = campagne.entreprise_email;
  }
  champObjet.value = proposerObjet(campagne);
  champTexte.value = proposerTexte(campagne, candidatures);
  document.getElementById('adresse-reponse-envoi-cv').textContent = lireUtilisateur().email;
  afficherPieces(candidatures);
  ouvrirFenetre('fenetre-envoi-cv');
}

brancherFormulaire('envoi-cv', async function () {
  cacherMessage(alerteFenetre);
  texteBouton.textContent = 'Envoi en cours…'; // avec des pièces jointes, l'envoi prend quelques secondes
  try {
    await appelerApi('POST', '/campagnes/' + campagneChoisie.id + '/envois', {
      candidature_ids: candidaturesChoisies.map((candidature) => candidature.id),
      destinataire: champDestinataire.value.trim(),
      objet: champObjet.value.trim(),
      texte: champTexte.value.trim(),
    });
  } finally {
    texteBouton.textContent = 'Envoyer';
  }
  // L'e-mail est parti : si le détail ne se recharge pas, on le dit derrière la fenêtre, qui se ferme quand même.
  // Sinon l'admin croirait à un échec et enverrait l'e-mail une deuxième fois.
  try {
    await apresEnvoi();
  } catch (err) {
    afficherErreur(alerteDetail, 'L\'e-mail est bien parti, mais la page ne s\'est pas mise à jour. Rechargez-la.');
  }
});

// ===================== Les e-mails déjà envoyés =====================

function creerLigneEnvoi(envoi) {
  const ligne = creerElement('details', 'rounded border border-border-subtle bg-surface p-3');
  const auteur = nomComplet(envoi.envoye_par_prenom, envoi.envoye_par_nom, 'un compte supprimé');
  ligne.append(
    creerElement('summary', 'cursor-pointer font-label text-label-md text-text-primary',
      envoi.destinataire + ' · ' + formaterDateHeure(envoi.created_at)),
    creerElement('p', 'mt-2 font-body text-body-sm text-text-secondary', 'Envoyé par ' + auteur),
    creerElement('p', 'font-body text-body-sm text-text-secondary', 'CV joints : ' + envoi.etudiants.join(', ')),
    creerElement('p', 'mt-2 font-label text-label-md text-text-primary', envoi.objet),
    creerElement('p', 'font-body text-body-sm text-text-secondary whitespace-pre-line', envoi.texte),
  );
  return ligne;
}

// Une ligne par e-mail ; un clic l'ouvre et montre les CV joints et le texte. Rien si aucun e-mail n'est parti.
export function afficherEnvois(zone, envois) {
  if (envois.length === 0) {
    return;
  }
  const section = creerElement('section', 'mt-5 flex flex-col gap-2 border-t border-border-subtle pt-5');
  section.appendChild(creerElement('h3', 'font-headline text-headline-sm text-text-primary', 'E-mails envoyés'));
  for (const envoi of envois) {
    section.appendChild(creerLigneEnvoi(envoi));
  }
  zone.appendChild(section);
}
