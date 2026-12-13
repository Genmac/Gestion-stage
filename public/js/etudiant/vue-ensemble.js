// L'onglet « Vue d'ensemble » : la carte du stage, les prochaines échéances, les 3 dernières notifications,
// et la liste « Stages précédents » (stages annulés ou d'années passées).

import { appelerApi } from '../commun/api.js';
import { creerElement, viderElement, formaterDate, decrireLieu } from '../commun/outils.js';
import {
  LIBELLES_STAGE,
  LIBELLES_CONVENTION,
  TONS_STAGE,
  TONS_CONVENTION,
  remplacerBadge,
  formaterEcheance,
  ecartEnJours,
} from './libelles.js';

function element(id) {
  return document.getElementById(id);
}

// ---------- La carte « Mon stage » ----------

function afficherCarteStage(ctx) {
  const stage = ctx.stage;
  element('vue-stage-vide').classList.toggle('hidden', stage !== null);
  element('vue-stage-contenu').classList.toggle('hidden', stage === null);
  if (stage === null) {
    return;
  }

  // Tant que le stage est seulement « déclaré », c'est la convention qui dit où on en est
  if (stage.statut === 'declare' && ctx.convention !== null) {
    remplacerBadge(
      element('vue-stage-statut'),
      LIBELLES_CONVENTION[ctx.convention.statut],
      TONS_CONVENTION[ctx.convention.statut],
    );
  } else {
    remplacerBadge(
      element('vue-stage-statut'),
      LIBELLES_STAGE[stage.statut],
      TONS_STAGE[stage.statut],
    );
  }

  let entreprise = stage.entreprise.raison_sociale;
  const lieu = decrireLieu(stage.entreprise.ville, stage.entreprise.pays);
  if (lieu !== '') {
    entreprise += ' — ' + lieu;
  }
  element('vue-stage-entreprise').textContent = entreprise;

  const maitre = [stage.maitre_stage.prenom, stage.maitre_stage.nom]
    .filter(Boolean)
    .join(' ');
  element('vue-stage-maitre').textContent =
    'Maître de stage : ' + (maitre || 'non renseigné');

  let periode = 'Période : à définir (convention)';
  if (
    ctx.convention !== null &&
    ctx.convention.date_debut &&
    ctx.convention.date_fin
  ) {
    periode =
      formaterDate(ctx.convention.date_debut) +
      ' — ' +
      formaterDate(ctx.convention.date_fin);
  }
  element('vue-stage-periode').textContent = periode;
}

// ---------- Les échéances ----------
// Les jalons pas encore validés, du plus proche au plus lointain

function afficherEcheances(ctx) {
  const liste = element('vue-echeances');
  viderElement(liste);

  const aVenir = ctx.jalons.filter(function (jalon) {
    return jalon.statut !== 'valide';
  });
  if (aVenir.length === 0) {
    liste.append(
      creerElement(
        'li',
        'text-text-secondary',
        'Aucune échéance pour le moment.',
      ),
    );
    return;
  }

  for (const jalon of aVenir) {
    // Les jalons arrivent déjà triés par date limite
    let classes = 'font-label text-text-secondary tabular-nums';
    if (jalon.en_retard) {
      classes = 'font-label text-status-refused-text tabular-nums';
    } else if (ecartEnJours(ctx.aujourdhui, jalon.date_limite) <= 7) {
      classes = 'font-label text-accent-dark tabular-nums';
    }
    const ligne = creerElement(
      'li',
      'flex items-center justify-between gap-3 text-body-sm',
    );
    ligne.append(creerElement('span', 'text-text-primary', jalon.libelle));
    ligne.append(
      creerElement(
        'span',
        classes,
        formaterEcheance(jalon.date_limite, ctx.aujourdhui),
      ),
    );
    liste.append(ligne);
  }
}

// ---------- Les notifications ----------

async function afficherNotifications() {
  const liste = element('vue-notifications');
  viderElement(liste);
  let notifications = [];
  try {
    const reponse = await appelerApi('GET', '/notifications');
    notifications = reponse.notifications.slice(0, 3);
  } catch (err) {
    console.error(err);
    liste.append(
      creerElement(
        'li',
        'text-text-secondary',
        'Les notifications ne sont pas disponibles.',
      ),
    );
    return;
  }

  if (notifications.length === 0) {
    liste.append(
      creerElement('li', 'text-text-secondary', 'Aucune notification.'),
    );
    return;
  }
  for (const notification of notifications) {
    let classes = 'text-text-secondary';
    if (!notification.lu) {
      classes = 'text-text-primary font-medium';
    }
    liste.append(creerElement('li', classes, notification.message));
  }
}

// ---------- Les stages précédents ----------

function afficherStagesPrecedents(ctx) {
  const carte = element('vue-precedents');
  const liste = element('vue-precedents-liste');
  viderElement(liste);
  carte.classList.toggle('hidden', ctx.stagesPrecedents.length === 0);

  for (const stage of ctx.stagesPrecedents) {
    const ligne = creerElement(
      'li',
      'flex flex-wrap items-center justify-between gap-2 text-body-sm',
    );
    const texte =
      stage.entreprise_raison_sociale +
      ' — ' +
      stage.poste +
      ' · ' +
      stage.annee_universitaire;
    ligne.append(creerElement('span', 'text-text-primary', texte));
    ligne.append(
      creerElement(
        'span',
        'font-label text-text-secondary',
        LIBELLES_STAGE[stage.statut],
      ),
    );
    liste.append(ligne);
  }
}

export async function chargerVueEnsemble(ctx) {
  afficherCarteStage(ctx);
  afficherEcheances(ctx);
  afficherStagesPrecedents(ctx);
  await afficherNotifications();
}
