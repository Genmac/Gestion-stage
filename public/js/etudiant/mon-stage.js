// L'onglet « Mon stage » : les jalons (avec « Déposer »), les documents (télécharger, retirer le dernier
// fichier), les remarques de l'encadrant (le cadre « Commentaires » : pas de messagerie) et les visites.
// Routes de B : /api/stages/:id/jalons, /api/stages/:id/visites, /api/jalons/:id/depot, /api/documents/:id.

import { appelerApi, telechargerFichier } from '../commun/api.js';
import { rendreLigneCliquable, dernierDocumentDuJalon } from '../commun/apercu.js';
import {
  creerElement,
  creerBouton,
  viderElement,
  formaterDate,
  afficherErreur,
  cacherMessage,
  ouvrirFenetre,
  fermerFenetre,
} from '../commun/outils.js';
import {
  LIBELLES_JALON,
  TONS_JALON,
  LIBELLES_VISITE,
  TONS_VISITE,
  LIBELLES_MODE_VISITE,
  creerBadge,
} from './libelles.js';
import { ouvrirDepotJalon } from './depot.js';

const ID_CONFIRMATION = 'fenetre-retirer-fichier';

let rafraichirPage = null;
let documentARetirer = null;

function element(id) {
  return document.getElementById(id);
}

// Télécharge avec le jeton ; une erreur (« Ce fichier n'est plus disponible. ») s'affiche en haut de la page
async function telecharger(doc) {
  try {
    await telechargerFichier('/documents/' + doc.id, doc.nom_original);
  } catch (err) {
    afficherErreur(element('message-page'), err.message);
  }
}

// ---------- Les jalons ----------

function creerLigneJalon(jalon) {
  const ligne = creerElement(
    'div',
    'flex flex-col gap-1.5 pb-3 border-b border-border-subtle last:border-b-0 last:pb-0',
  );

  const haut = creerElement('div', 'flex items-center justify-between gap-2');
  haut.append(
    creerElement(
      'span',
      'font-label text-label-md text-text-primary',
      jalon.libelle,
    ),
  );
  const badges = creerElement('div', 'flex items-center gap-1.5 shrink-0');
  badges.append(
    creerBadge(LIBELLES_JALON[jalon.statut], TONS_JALON[jalon.statut]),
  );
  if (jalon.en_retard) {
    badges.append(creerBadge('En retard', 'refuse'));
  }
  haut.append(badges);
  ligne.append(haut);

  const bas = creerElement('div', 'flex items-center justify-between gap-2');
  bas.append(
    creerElement(
      'span',
      'font-body text-body-sm text-text-secondary tabular-nums',
      'Date limite : ' + formaterDate(jalon.date_limite),
    ),
  );
  if (jalon.statut === 'a_faire' || jalon.statut === 'a_revoir') {
    const bouton = creerBouton(
      'Déposer',
      'upload_file',
      'px-2.5 py-1 rounded bg-accent text-on-accent font-label text-label-sm hover:bg-accent-dark',
    );
    bouton.addEventListener('click', function (evenement) {
      evenement.stopPropagation(); // sinon le clic ouvrirait aussi l'aperçu de la ligne
      ouvrirDepotJalon(jalon);
    });
    bas.append(bouton);
  }
  ligne.append(bas);

  // Un jalon déposé ou validé : un clic montre son fichier
  const fichier = dernierDocumentDuJalon(jalon);
  if (fichier !== null) {
    rendreLigneCliquable(ligne, fichier, ligne);
  }
  return ligne;
}

function afficherJalons(ctx) {
  const conteneur = element('stage-jalons');
  viderElement(conteneur);
  if (ctx.jalons.length === 0) {
    conteneur.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        'Aucun jalon pour le moment.',
      ),
    );
    return;
  }
  for (const jalon of ctx.jalons) {
    conteneur.append(creerLigneJalon(jalon));
  }
}

// ---------- Les documents ----------

// Le bouton « Retirer » : sur le DERNIER fichier d'un jalon, pour la personne qui l'a déposé,
// tant que le stage est en cours. Le serveur vérifie tout cela aussi.
function creerLigneDocument(doc, peutRetirer) {
  const ligne = creerElement(
    'div',
    'flex flex-wrap items-center justify-between gap-2 text-body-sm',
  );

  const texte = creerElement('div', 'min-w-0');
  texte.append(
    creerElement('p', 'text-text-primary break-all', doc.nom_original),
  );
  texte.append(
    creerElement(
      'p',
      'text-text-secondary tabular-nums',
      'Déposé le ' + formaterDate(doc.created_at),
    ),
  );
  ligne.append(texte);

  const actions = creerElement('div', 'flex items-center gap-1.5 shrink-0');
  const telechargement = creerBouton(
    'Télécharger',
    'download',
    'px-2.5 py-1 rounded bg-surface border border-border-strong text-text-primary font-label text-label-sm hover:bg-surface-muted',
  );
  telechargement.addEventListener('click', function () {
    telecharger(doc);
  });
  actions.append(telechargement);

  if (peutRetirer) {
    const retrait = creerBouton(
      'Retirer',
      'delete',
      'px-2.5 py-1 rounded bg-surface border border-status-refused text-status-refused-text font-label text-label-sm hover:bg-status-refused-bg',
    );
    retrait.addEventListener('click', function () {
      demanderRetrait(doc);
    });
    actions.append(retrait);
  }
  ligne.append(actions);
  return ligne;
}

function afficherDocuments(ctx) {
  const conteneur = element('stage-documents');
  viderElement(conteneur);

  const jalonsAvecFichiers = ctx.jalons.filter(function (jalon) {
    return jalon.documents.length > 0;
  });
  if (jalonsAvecFichiers.length === 0) {
    conteneur.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        'Aucun document déposé.',
      ),
    );
    return;
  }

  const stageEnCours = ctx.stage.statut === 'en_cours';
  for (const jalon of jalonsAvecFichiers) {
    const groupe = creerElement('div', 'flex flex-col gap-2');
    groupe.append(
      creerElement(
        'p',
        'font-label text-label-md text-text-primary',
        jalon.libelle,
      ),
    );
    const dernier = jalon.documents.length - 1;
    jalon.documents.forEach(function (doc, index) {
      const peutRetirer =
        stageEnCours &&
        index === dernier &&
        doc.depose_par === ctx.utilisateur.id;
      groupe.append(creerLigneDocument(doc, peutRetirer));
    });
    conteneur.append(groupe);
  }
}

// ---------- Les remarques de l'encadrant ----------

function afficherRemarques(ctx) {
  const conteneur = element('stage-commentaires');
  viderElement(conteneur);

  const jalonsCommentes = ctx.jalons.filter(function (jalon) {
    return jalon.commentaire;
  });
  if (jalonsCommentes.length === 0) {
    conteneur.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        'Aucune remarque de votre encadrant pour le moment.',
      ),
    );
    return;
  }
  for (const jalon of jalonsCommentes) {
    const bloc = creerElement(
      'div',
      'text-body-sm text-text-primary bg-background p-3 rounded',
    );
    bloc.append(
      creerElement(
        'p',
        'font-label text-label-sm text-text-secondary',
        jalon.libelle,
      ),
    );
    bloc.append(creerElement('p', '', '« ' + jalon.commentaire + ' »'));
    conteneur.append(bloc);
  }
}

// ---------- Les visites ----------

async function afficherVisites(ctx) {
  const conteneur = element('stage-visites');
  viderElement(conteneur);

  let visites = [];
  try {
    visites = await appelerApi('GET', '/stages/' + ctx.stage.id + '/visites');
  } catch (err) {
    conteneur.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        'Les visites ne sont pas disponibles.',
      ),
    );
    console.error(err);
    return;
  }
  if (visites.length === 0) {
    conteneur.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        'Aucune visite pour le moment.',
      ),
    );
    return;
  }

  for (const visite of visites) {
    const ligne = creerElement(
      'div',
      'flex flex-col gap-1 pb-3 border-b border-border-subtle last:border-b-0 last:pb-0',
    );
    const haut = creerElement('div', 'flex items-center justify-between gap-2');
    haut.append(
      creerElement(
        'span',
        'font-label text-label-md text-text-primary tabular-nums',
        formaterDate(visite.date_visite) +
          ' · ' +
          LIBELLES_MODE_VISITE[visite.mode],
      ),
    );
    haut.append(
      creerBadge(LIBELLES_VISITE[visite.statut], TONS_VISITE[visite.statut]),
    );
    ligne.append(haut);
    if (visite.statut === 'realisee' && visite.compte_rendu) {
      ligne.append(
        creerElement(
          'p',
          'font-body text-body-sm text-text-secondary',
          'Compte rendu : ' + visite.compte_rendu,
        ),
      );
    }
    conteneur.append(ligne);
  }
}

// ---------- Retirer un fichier ----------

function demanderRetrait(doc) {
  documentARetirer = doc;
  element('retirer-nom').textContent = doc.nom_original;
  ouvrirFenetre(ID_CONFIRMATION);
}

async function confirmerRetrait(evenement) {
  evenement.preventDefault();
  const zone = document.querySelector(
    '#' + ID_CONFIRMATION + ' [role="alert"]',
  );
  cacherMessage(zone);

  const bouton = element('retirer-confirmer');
  bouton.disabled = true;
  try {
    await appelerApi('DELETE', '/documents/' + documentARetirer.id);
    fermerFenetre(ID_CONFIRMATION);
    documentARetirer = null;
    await rafraichirPage();
  } catch (err) {
    afficherErreur(zone, err.message);
  } finally {
    bouton.disabled = false;
  }
}

// ---------- L'onglet ----------

export async function chargerMonStage(ctx) {
  const sansStage = ctx.stage === null;
  element('stage-vide').classList.toggle('hidden', !sansStage);
  element('stage-contenu').classList.toggle('hidden', sansStage);
  if (sansStage) {
    return;
  }
  afficherJalons(ctx);
  afficherDocuments(ctx);
  afficherRemarques(ctx);
  await afficherVisites(ctx);
}

export function initialiserMonStage(rafraichir) {
  rafraichirPage = rafraichir;
  element('formulaire-retirer').addEventListener('submit', confirmerRetrait);
}
