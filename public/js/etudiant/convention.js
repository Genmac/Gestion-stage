// L'onglet « Convention » et la fenêtre « Demande de convention » en 4 étapes (maquette demande_convention).
// Routes de C : POST /api/conventions (créer), PUT /api/conventions/:id (enregistrer),
// POST /api/conventions/:id/soumettre, GET /api/conventions/:id/pdf, POST /api/conventions/:id/scan (depot.js).
// Le serveur vérifie tout (statuts, champs obligatoires) : la page affiche son message tel quel.

import { appelerApi, telechargerFichier } from '../commun/api.js';
import {
  creerElement,
  viderElement,
  formaterDate,
  formaterDateHeure,
  afficherErreur,
  cacherMessage,
  ouvrirFenetre,
  fermerFenetre,
  decrireLieu,
  raccourcirListe,
} from '../commun/outils.js';
import {
  LIBELLES_CONVENTION,
  LIBELLES_HISTORIQUE_CONVENTION,
  TONS_CONVENTION,
  remplacerBadge,
  ecartEnJours,
  formaterMontant,
} from './libelles.js';
import { lireContexte } from './contexte.js';
import { ouvrirDepot } from './depot.js';

const ID_FENETRE = 'fenetre-convention';
const NOMBRE_ETAPES = 4;

// Classes des ronds numérotés du bandeau d'étapes (une paire par état)
const CLASSES_ROND_ACTIF =
  'w-6 h-6 rounded-full bg-accent text-on-accent font-label text-label-sm flex items-center justify-center shrink-0 font-bold';
const CLASSES_ROND_FAIT =
  'w-6 h-6 rounded-full bg-status-validated text-white font-label text-label-sm flex items-center justify-center shrink-0';
const CLASSES_ROND_A_VENIR =
  'w-6 h-6 rounded-full bg-surface-muted text-text-secondary border border-border-strong font-label text-label-sm flex items-center justify-center shrink-0';
const CLASSES_NOM_ACTIF =
  'font-label text-label-sm text-primary-dark font-semibold';
const CLASSES_NOM_NORMAL = 'font-label text-label-sm text-text-secondary';

let rafraichirPage = null;
let etapeCourante = 1;
let conventionId = null; // la convention en cours d'édition (null tant qu'elle n'est pas créée)

function element(id) {
  return document.getElementById(id);
}

function zoneErreurFenetre() {
  return document.querySelector('#' + ID_FENETRE + ' [role="alert"]');
}

function nomMaitreStage(maitre) {
  return [maitre.prenom, maitre.nom].filter(Boolean).join(' ');
}

function afficherErreurPage(err) {
  afficherErreur(element('message-page'), err.message);
}

// ===================== L'ONGLET =====================

function afficherHistorique(ctx) {
  const liste = element('convention-historique');
  viderElement(liste);

  const lignes = ctx.historique.filter(function (ligne) {
    return ligne.objet === 'convention';
  });
  if (lignes.length === 0) {
    liste.append(
      creerElement('li', 'text-text-secondary', 'Aucune étape pour le moment.'),
    );
    return;
  }

  for (const ligne of lignes) {
    const probleme =
      ligne.nouveau_statut === 'a_corriger' ||
      ligne.nouveau_statut === 'refusee';
    let classes = 'flex items-center gap-2 text-status-validated-text';
    let icone = 'check_circle';
    if (probleme) {
      classes = 'flex items-center gap-2 text-status-refused-text';
      icone = 'error';
    }

    let texte =
      LIBELLES_HISTORIQUE_CONVENTION[ligne.nouveau_statut] ||
      ligne.nouveau_statut;
    texte += ' · ' + formaterDateHeure(ligne.fait_le);
    const auteur = [ligne.fait_par_prenom, ligne.fait_par_nom]
      .filter(Boolean)
      .join(' ');
    if (auteur !== '') {
      texte += ' · ' + auteur;
    }

    const item = creerElement('li', classes);
    const symbole = creerElement(
      'span',
      'material-symbols-outlined text-headline-sm',
      icone,
    );
    symbole.setAttribute('aria-hidden', 'true');
    item.append(symbole, creerElement('span', '', texte));
    liste.append(item);
  }
  raccourcirListe(liste, 5, "Voir tout l'historique");
}

function afficherResume(ctx) {
  const convention = ctx.convention;
  const stage = ctx.stage;
  element('convention-resume-entreprise').textContent =
    stage.entreprise.raison_sociale;
  element('convention-resume-maitre').textContent =
    nomMaitreStage(stage.maitre_stage) || 'Non renseigné';

  let periode = 'À définir';
  if (convention.date_debut && convention.date_fin) {
    periode =
      formaterDate(convention.date_debut) +
      ' — ' +
      formaterDate(convention.date_fin);
  }
  element('convention-resume-periode').textContent = periode;

  // Sujet, missions, gratification : l'étudiant doit pouvoir les relire après l'envoi
  const aRenseigner = 'Non renseigné';
  element('convention-resume-sujet').textContent = convention.sujet || aRenseigner;
  element('convention-resume-missions').textContent = convention.missions || aRenseigner;
  let gratification = 'Aucune';
  if (convention.gratification !== null && convention.gratification !== 0) {
    gratification = formaterMontant(convention.gratification) + ' / mois';
  }
  element('convention-resume-gratification').textContent = gratification;
}

// Les trois boutons ne s'affichent que si l'action est possible (le serveur vérifie quand même)
function afficherBoutons(ctx) {
  const statut = ctx.convention === null ? null : ctx.convention.statut;
  const modifiable = statut === 'brouillon' || statut === 'a_corriger';
  const pdf =
    statut === 'generee' || statut === 'signee' || statut === 'validee';

  element('convention-creer').classList.toggle(
    'hidden',
    !(ctx.convention === null && ctx.stage.statut === 'declare'),
  );
  element('convention-modifier').classList.toggle('hidden', !modifiable);
  element('convention-pdf').classList.toggle('hidden', !pdf);
  element('convention-scan').classList.toggle('hidden', statut !== 'generee');
}

export function chargerConvention(ctx) {
  const convention = ctx.convention;
  const sansStage = ctx.stage === null;

  // Sans stage, ou sans convention : un simple message et, si possible, le bouton « Créer »
  element('convention-entete').classList.toggle('hidden', sansStage);
  element('convention-message').classList.toggle('hidden', !sansStage);
  element('convention-detail').classList.toggle(
    'hidden',
    sansStage || convention === null,
  );
  if (sansStage) {
    return;
  }

  afficherBoutons(ctx);
  const badge = element('convention-statut');
  if (convention === null) {
    element('convention-titre').textContent = 'Convention de stage';
    viderElement(badge);
    return;
  }

  // Avant la génération, la convention n'a pas encore de numéro
  let titre = 'Convention';
  if (convention.numero) {
    titre = 'Convention N° ' + convention.numero;
  }
  element('convention-titre').textContent = titre;
  remplacerBadge(
    badge,
    LIBELLES_CONVENTION[convention.statut],
    TONS_CONVENTION[convention.statut],
  );

  afficherResume(ctx);
  afficherHistorique(ctx);

  const motif = element('convention-motif');
  motif.classList.toggle('hidden', !convention.motif);
  element('convention-motif-texte').textContent =
    'Motif de correction précédent : « ' + (convention.motif || '') + ' »';
}

// ===================== LA FENÊTRE EN 4 ÉTAPES =====================

function afficherEtape(numero) {
  etapeCourante = numero;
  for (let i = 1; i <= NOMBRE_ETAPES; i++) {
    element('etape-' + i).classList.toggle('hidden', i !== numero);

    const rond = element('rond-etape-' + i);
    const nom = element('nom-etape-' + i);
    if (i === numero) {
      rond.className = CLASSES_ROND_ACTIF;
      nom.className = CLASSES_NOM_ACTIF;
    } else if (i < numero) {
      rond.className = CLASSES_ROND_FAIT;
      nom.className = CLASSES_NOM_NORMAL;
    } else {
      rond.className = CLASSES_ROND_A_VENIR;
      nom.className = CLASSES_NOM_NORMAL;
    }
  }

  element('convention-precedent').classList.toggle('hidden', numero === 1);
  element('convention-suivant').classList.toggle(
    'hidden',
    numero === NOMBRE_ETAPES,
  );
  element('convention-soumettre').classList.toggle(
    'hidden',
    numero !== NOMBRE_ETAPES,
  );

  if (numero === NOMBRE_ETAPES) {
    remplirRecapitulatif();
  }
}

// « 12 semaines et 2 jours » (affichage seulement : le serveur ne contrôle pas la durée)
function calculerDuree() {
  const debut = element('convention-debut').value;
  const fin = element('convention-fin').value;
  const zone = element('convention-duree');
  if (debut === '' || fin === '' || fin <= debut) {
    zone.textContent = '—';
    return;
  }
  const jours = ecartEnJours(debut, fin);
  const semaines = Math.floor(jours / 7);
  const reste = jours % 7;
  const morceaux = [];
  if (semaines > 0) {
    morceaux.push(semaines + (semaines > 1 ? ' semaines' : ' semaine'));
  }
  if (reste > 0) {
    morceaux.push(reste + (reste > 1 ? ' jours' : ' jour'));
  }
  zone.textContent = morceaux.join(' et ');
}

// Les champs que l'étudiant a remplis : ceux qui sont vides ne sont pas envoyés
// (le serveur refuse un sujet ou des missions vides, et un brouillon peut rester incomplet)
function lireChamps() {
  const champs = {};
  const sujet = element('convention-sujet').value.trim();
  const missions = element('convention-missions').value.trim();
  const debut = element('convention-debut').value;
  const fin = element('convention-fin').value;
  const gratification = element('convention-gratification').value;

  if (sujet !== '') {
    champs.sujet = sujet;
  }
  if (missions !== '') {
    champs.missions = missions;
  }
  if (debut !== '') {
    champs.date_debut = debut;
  }
  if (fin !== '') {
    champs.date_fin = fin;
  }
  if (gratification !== '') {
    champs.gratification = Number(gratification); // un NOMBRE (75000), pas du texte
  }
  return champs;
}

function remplirRecapitulatif() {
  const stage = lireContexte().stage;
  const champs = lireChamps();
  const aRenseigner = 'À renseigner';

  element('recap-entreprise').textContent = stage.entreprise.raison_sociale;
  element('recap-maitre').textContent =
    nomMaitreStage(stage.maitre_stage) || aRenseigner;
  element('recap-sujet').textContent = champs.sujet || aRenseigner;
  element('recap-missions').textContent = champs.missions || aRenseigner;

  let periode = aRenseigner;
  if (champs.date_debut && champs.date_fin) {
    periode =
      formaterDate(champs.date_debut) +
      ' — ' +
      formaterDate(champs.date_fin) +
      ' (' +
      element('convention-duree').textContent +
      ')';
  }
  element('recap-periode').textContent = periode;

  let gratification = aRenseigner;
  if (champs.gratification !== undefined) {
    gratification = formaterMontant(champs.gratification) + ' / mois';
  }
  element('recap-gratification').textContent = gratification;
}

// Étape 1 : tout est en lecture seule, ça vient de la déclaration du stage
function remplirEtapeEntreprise(stage) {
  let entreprise = stage.entreprise.raison_sociale;
  const lieu = decrireLieu(stage.entreprise.ville, stage.entreprise.pays);
  if (lieu !== '') {
    entreprise += ' — ' + lieu;
  }
  element('convention-entreprise').textContent = entreprise;
  element('convention-maitre-nom').textContent =
    nomMaitreStage(stage.maitre_stage) || 'Non renseigné';
  element('convention-maitre-email').textContent =
    stage.maitre_stage.email || 'Non renseigné';
  element('convention-maitre-sans-compte').classList.toggle(
    'hidden',
    stage.maitre_stage.a_un_compte,
  );
}

// Pré-remplit les champs avec la convention existante (brouillon ou à corriger)
function remplirChamps(convention) {
  element('convention-debut').value =
    convention === null ? '' : convention.date_debut || '';
  element('convention-fin').value =
    convention === null ? '' : convention.date_fin || '';
  element('convention-sujet').value =
    convention === null ? '' : convention.sujet || '';
  element('convention-missions').value =
    convention === null ? '' : convention.missions || '';
  let gratification = '';
  if (convention !== null && convention.gratification !== null) {
    gratification = String(convention.gratification);
  }
  element('convention-gratification').value = gratification;
}

export function ouvrirConvention() {
  const ctx = lireContexte();
  if (ctx === null || ctx.stage === null) {
    return;
  }
  conventionId = ctx.convention === null ? null : ctx.convention.id;
  remplirEtapeEntreprise(ctx.stage);
  remplirChamps(ctx.convention);
  calculerDuree();
  afficherEtape(1);
  ouvrirFenetre(ID_FENETRE);
}

// Crée la convention si elle n'existe pas, sinon l'enregistre. Renvoie l'identifiant de la convention.
// Aucun champ n'est obligatoire tant que c'est un brouillon.
async function enregistrer() {
  const champs = lireChamps();
  if (conventionId === null) {
    const stageId = lireContexte().stage.id;
    const creee = await appelerApi('POST', '/conventions', {
      stage_id: stageId,
      ...champs,
    });
    conventionId = creee.id;
  } else if (Object.keys(champs).length > 0) {
    await appelerApi('PUT', '/conventions/' + conventionId, champs);
  }
  // Recharge la page derrière la fenêtre : elle connaît maintenant la convention
  await rafraichirPage();
  return conventionId;
}

async function enregistrerLeBrouillon() {
  const zone = zoneErreurFenetre();
  cacherMessage(zone);
  try {
    await enregistrer();
    fermerFenetre(ID_FENETRE);
  } catch (err) {
    afficherErreur(zone, err.message);
  }
}

// Enregistre d'abord, puis soumet : le serveur dit s'il manque un champ
async function soumettre() {
  const zone = zoneErreurFenetre();
  cacherMessage(zone);
  const bouton = element('convention-soumettre');
  bouton.disabled = true;
  try {
    const id = await enregistrer();
    await appelerApi('POST', '/conventions/' + id + '/soumettre');
    fermerFenetre(ID_FENETRE);
    await rafraichirPage();
  } catch (err) {
    afficherErreur(zone, err.message);
  } finally {
    bouton.disabled = false;
  }
}

// À appeler une fois (page.js) : branche les boutons de l'onglet et de la fenêtre
export function initialiserConvention(rafraichir) {
  rafraichirPage = rafraichir;

  // L'onglet
  element('convention-creer').addEventListener('click', ouvrirConvention);
  element('convention-modifier').addEventListener('click', ouvrirConvention);
  element('convention-pdf').addEventListener('click', async function () {
    const convention = lireContexte().convention;
    const nom = (convention.numero || 'convention') + '.pdf';
    try {
      await telechargerFichier('/conventions/' + convention.id + '/pdf', nom);
    } catch (err) {
      afficherErreurPage(err);
    }
  });
  element('convention-scan').addEventListener('click', function () {
    const convention = lireContexte().convention;
    ouvrirDepot(
      'Déposer la convention signée',
      '/conventions/' + convention.id + '/scan',
    );
  });

  // La fenêtre
  for (let i = 1; i <= NOMBRE_ETAPES; i++) {
    element('bouton-etape-' + i).addEventListener('click', function () {
      afficherEtape(i);
    });
  }
  element('convention-precedent').addEventListener('click', function () {
    afficherEtape(etapeCourante - 1);
  });
  element('convention-suivant').addEventListener('click', function () {
    afficherEtape(etapeCourante + 1);
  });
  element('convention-debut').addEventListener('input', calculerDuree);
  element('convention-fin').addEventListener('input', calculerDuree);
  element('convention-brouillon').addEventListener(
    'click',
    enregistrerLeBrouillon,
  );
  element('convention-soumettre').addEventListener('click', soumettre);
  element('formulaire-convention').addEventListener(
    'submit',
    function (evenement) {
      evenement.preventDefault();
    },
  );
}
