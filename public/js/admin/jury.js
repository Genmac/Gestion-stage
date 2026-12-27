// public/js/admin/jury.js
// Les membres du jury dans la fenêtre « Planifier une soutenance » : une ligne par personne (qualité et nom).
// Le nombre de membres n'est pas fixe (27 décembre) : l'admin ajoute et retire des lignes.
// Le serveur vérifie les règles : exactement un président, au moins un rapporteur.

import { creerElement, creerIcone, viderElement } from '../commun/outils.js';
import { LIBELLES_QUALITE_JURY } from '../commun/soutenance.js';

const liste = document.getElementById('liste-membres-jury');

function creerChoixQualite(qualite) {
  const choix = creerElement('select', 'w-40 px-3 py-2.5 rounded border border-border-strong font-body text-body-md');
  choix.setAttribute('aria-label', 'Qualité du membre');
  for (const code of Object.keys(LIBELLES_QUALITE_JURY)) {
    const option = creerElement('option', '', LIBELLES_QUALITE_JURY[code]);
    option.value = code;
    choix.appendChild(option);
  }
  choix.value = qualite;
  return choix;
}

function creerChampNom(nom) {
  const champ = creerElement('input', 'flex-1 min-w-0 px-3.5 py-2.5 rounded border border-border-strong font-body text-body-md');
  champ.type = 'text';
  champ.maxLength = 150;
  champ.required = true;
  champ.placeholder = 'Ex. : Pr Aminata Fall';
  champ.setAttribute('aria-label', 'Nom du membre');
  champ.value = nom;
  return champ;
}

// Renvoie le champ du nom, pour y placer le curseur après « Ajouter un membre »
function ajouterLigneMembre(nom, qualite) {
  const ligne = creerElement('div', 'flex items-center gap-2');
  const champNom = creerChampNom(nom);
  const boutonRetirer = creerElement('button', 'w-9 h-9 shrink-0 rounded inline-flex items-center justify-center text-status-refused-text hover:bg-surface-muted');
  boutonRetirer.type = 'button';
  boutonRetirer.setAttribute('aria-label', 'Retirer ce membre');
  boutonRetirer.appendChild(creerIcone('delete', 'text-label-lg'));
  boutonRetirer.addEventListener('click', function () {
    // Retirer un membre est une modification : la fenêtre doit demander avant de se fermer (commun/outils.js)
    champNom.dispatchEvent(new Event('input', { bubbles: true }));
    ligne.remove();
  });
  ligne.append(creerChoixQualite(qualite), champNom, boutonRetirer);
  liste.appendChild(ligne);
  return champNom;
}

// jury : les membres déjà enregistrés, ou une liste vide pour une nouvelle soutenance.
// Le cas le plus courant est alors prêt à remplir : un président et un rapporteur.
export function remplirJury(jury) {
  viderElement(liste);
  if (jury.length === 0) {
    ajouterLigneMembre('', 'president');
    ajouterLigneMembre('', 'rapporteur');
    return;
  }
  for (const membre of jury) {
    ajouterLigneMembre(membre.nom, membre.qualite);
  }
}

export function lireJury() {
  const jury = [];
  for (const ligne of liste.children) {
    jury.push({
      nom: ligne.querySelector('input').value.trim(),
      qualite: ligne.querySelector('select').value,
    });
  }
  return jury;
}

document.getElementById('bouton-ajouter-membre-jury').addEventListener('click', function () {
  ajouterLigneMembre('', 'examinateur').focus();
});
