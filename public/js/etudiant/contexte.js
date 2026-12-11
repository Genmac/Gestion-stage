// Charge UNE fois par affichage tout ce que le haut de page et les onglets ont en commun :
// le stage de l'étudiant, sa convention, ses jalons, son historique, sa soutenance.
// page.js appelle chargerContexte() à chaque affichage d'onglet, puis passe le résultat aux modules des onglets.
// Les écouteurs de boutons (posés une seule fois) relisent le contexte avec lireContexte() au moment du clic.

import { appelerApi } from '../commun/api.js';
import { lireUtilisateur } from '../commun/session.js';
import { dateDuJour } from './libelles.js';

let contexte = null;

export function lireContexte() {
  return contexte;
}

// Une requête secondaire (historique, soutenances) qui échoue ne doit pas vider toute la page :
// on note l'erreur dans la console et on continue avec une valeur par défaut.
async function essayer(promesse, valeurParDefaut) {
  try {
    return await promesse;
  } catch (err) {
    console.error(err);
    return valeurParDefaut;
  }
}

// Le stage affiché : le plus récent qui n'est pas annulé (année universitaire, puis numéro).
// Les autres stages (annulés, ou d'années passées) vont dans « Stages précédents ».
function choisirStageCourant(stages) {
  const actifs = stages.filter(function (stage) {
    return stage.statut !== 'annule';
  });
  if (actifs.length === 0) {
    return null;
  }
  actifs.sort(function (a, b) {
    if (a.annee_universitaire !== b.annee_universitaire) {
      return a.annee_universitaire < b.annee_universitaire ? 1 : -1;
    }
    return b.id - a.id;
  });
  return actifs[0];
}

// Remplit le contexte avec tout ce qui dépend du stage choisi
async function completerAvecLeStage(ctx, stageId) {
  ctx.stage = await appelerApi('GET', '/stages/' + stageId);

  let demandeConvention = Promise.resolve(null);
  if (ctx.stage.convention !== null) {
    demandeConvention = appelerApi(
      'GET',
      '/conventions/' + ctx.stage.convention.id,
    );
  }

  const resultats = await Promise.all([
    appelerApi('GET', '/stages/' + stageId + '/jalons'),
    essayer(appelerApi('GET', '/stages/' + stageId + '/historique'), []),
    essayer(appelerApi('GET', '/soutenances'), []),
    demandeConvention,
  ]);

  ctx.jalons = resultats[0];
  ctx.historique = resultats[1];
  ctx.convention = resultats[3];

  const soutenanceDuStage = resultats[2].find(function (soutenance) {
    return soutenance.stage_id === stageId && soutenance.statut !== 'annulee';
  });
  if (soutenanceDuStage !== undefined) {
    ctx.soutenance = soutenanceDuStage;
  }
}

export async function chargerContexte() {
  const stages = await appelerApi('GET', '/stages');
  const stageCourant = choisirStageCourant(stages);

  const ctx = {
    utilisateur: lireUtilisateur(),
    aujourdhui: dateDuJour(),
    stage: null,
    stagesPrecedents: stages.filter(function (stage) {
      return stageCourant === null || stage.id !== stageCourant.id;
    }),
    convention: null,
    historique: [],
    jalons: [],
    soutenance: null,
  };

  if (stageCourant !== null) {
    await completerAvecLeStage(ctx, stageCourant.id);
  }

  contexte = ctx;
  return ctx;
}
