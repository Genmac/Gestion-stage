// public/js/admin/pagination.js
// La barre sous une liste découpée en pages de 50 (comptes, stages) : « Précédent · 51–100 sur 312 · Suivant ».
// Le serveur renvoie la page, le nombre par page et le total ; l'onglet dit quoi faire pour changer de page.

import { creerElement, viderElement, creerBouton } from '../commun/outils.js';

const CLASSES_BOUTON = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-border-strong bg-surface '
  + 'text-text-primary font-label text-label-md hover:bg-surface-muted disabled:opacity-50 disabled:cursor-not-allowed';

// zone : l'élément sous la liste ; reponse : { page, par_page, total } ;
// allerALaPage : la fonction de l'onglet, appelée avec le numéro de la page voulue.
export function afficherPagination(zone, reponse, allerALaPage) {
  viderElement(zone);
  // Une seule page : pas de barre
  if (reponse.total <= reponse.par_page) {
    return;
  }
  const premier = (reponse.page - 1) * reponse.par_page + 1;
  const dernier = Math.min(reponse.page * reponse.par_page, reponse.total);

  const precedent = creerBouton('Précédent', 'chevron_left', CLASSES_BOUTON);
  precedent.disabled = reponse.page === 1;
  precedent.addEventListener('click', function () {
    allerALaPage(reponse.page - 1);
  });

  const suivant = creerBouton('Suivant', 'chevron_right', CLASSES_BOUTON);
  suivant.disabled = dernier === reponse.total;
  suivant.addEventListener('click', function () {
    allerALaPage(reponse.page + 1);
  });

  const texte = creerElement('span', 'font-body text-body-sm text-text-secondary tabular-nums',
    premier + '–' + dernier + ' sur ' + reponse.total);
  zone.append(precedent, texte, suivant);
}
