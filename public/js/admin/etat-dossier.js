// public/js/admin/etat-dossier.js
// Le stage dont le dossier est ouvert dans le tiroir, et comment le redessiner après une action.
// Les fenêtres du dossier (jalons, visites, notes, encadrant…) sont dans plusieurs fichiers :
// elles passent toutes par ici pour savoir sur quel stage elles travaillent.

let stageIdOuvert = null;
let fonctionRecharger = null;

export function definirDossier(stageId, recharger) {
  stageIdOuvert = stageId;
  fonctionRecharger = recharger;
}

export function stageDuDossier() {
  return stageIdOuvert;
}

// Redessine le dossier (et la liste de l'onglet qui l'a ouvert)
export async function rechargerDossier() {
  await fonctionRecharger();
}
