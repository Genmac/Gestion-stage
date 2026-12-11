// Le haut de la page, toujours visible : « Bonjour », la barre de progression et « Actions à faire ».
// Tout est DÉDUIT de ce que renvoie le serveur (aucune route en plus). La notification n'est jamais
// le seul moyen de savoir qu'il y a quelque chose à faire : c'est la règle de l'équipe.

import { creerElement, viderElement, formaterDate } from '../commun/outils.js';
import { ouvrirDeclaration } from './obtenir-stage.js';
import { ouvrirConvention } from './convention.js';
import { ouvrirDepot, ouvrirDepotJalon } from './depot.js';

const ETAPES = [
  'Stage obtenu',
  'Convention',
  'Stage en cours',
  'Fin de stage',
  'Soutenance',
];

// ---------- La barre de progression ----------

// Renvoie l'index de l'étape actuelle (0 à 4), ou -1 s'il n'y a pas encore de stage
function calculerEtape(ctx) {
  if (ctx.stage === null) {
    return -1;
  }
  if (ctx.stage.statut === 'cloture' || ctx.soutenance !== null) {
    return 4;
  }
  if (ctx.stage.statut === 'en_cours') {
    // Les dates sont du texte AAAA-MM-JJ : la comparaison de texte est la bonne
    if (ctx.convention !== null && ctx.convention.date_fin < ctx.aujourdhui) {
      return 3;
    }
    return 2;
  }
  if (ctx.convention !== null) {
    return 1;
  }
  return 0;
}

function creerEtape(nom, etat) {
  const bloc = creerElement('div', 'flex flex-col gap-2');
  if (etat === 'a-venir') {
    bloc.append(creerElement('div', 'h-2 rounded-full bg-surface-muted'));
    bloc.append(
      creerElement('span', 'font-label text-label-sm text-text-secondary', nom),
    );
    return bloc;
  }

  bloc.append(creerElement('div', 'h-2 rounded-full bg-primary'));
  const ligne = creerElement('div', 'flex items-center gap-1.5');
  let icone;
  let classesNom;
  if (etat === 'fait') {
    icone = creerElement(
      'span',
      'material-symbols-outlined text-status-validated text-headline-sm',
      'check_circle',
    );
    classesNom = 'font-label text-label-sm text-text-primary';
  } else {
    icone = creerElement(
      'span',
      'material-symbols-outlined text-primary-dark text-headline-sm',
      'radio_button_checked',
    );
    classesNom = 'font-label text-label-sm text-primary-dark font-semibold';
  }
  icone.setAttribute('aria-hidden', 'true');
  ligne.append(icone, creerElement('span', classesNom, nom));
  bloc.append(ligne);
  return bloc;
}

function afficherProgression(ctx) {
  const etape = calculerEtape(ctx);
  const termine = ctx.stage !== null && ctx.stage.statut === 'cloture';

  const conteneur = document.getElementById('progression');
  viderElement(conteneur);
  ETAPES.forEach(function (nom, index) {
    let etat = 'a-venir';
    if (termine || index < etape) {
      etat = 'fait';
    } else if (index === etape) {
      etat = 'courant';
    }
    conteneur.append(creerEtape(nom, etat));
  });

  let texte = 'Étape actuelle : Déclarer votre stage';
  if (termine) {
    texte = 'Stage clôturé';
  } else if (etape >= 0) {
    texte = 'Étape actuelle : ' + ETAPES[etape];
  }
  document.getElementById('etape-actuelle').textContent = texte;
}

// ---------- Les actions à faire ----------

function aller(onglet) {
  window.location.hash = onglet;
}

// Pour une convention existante : l'action éventuelle qu'elle attend de l'étudiant
function actionConvention(ctx) {
  const convention = ctx.convention;
  if (convention === null) {
    return {
      titre: 'Créer votre convention',
      detail: ctx.stage.entreprise.raison_sociale,
      bouton: 'Créer',
      auClic: function () {
        aller('convention');
        ouvrirConvention();
      },
    };
  }
  if (convention.statut === 'brouillon' || convention.statut === 'a_corriger') {
    let detail = ctx.stage.entreprise.raison_sociale;
    if (convention.statut === 'a_corriger' && convention.motif) {
      detail = 'Correction demandée : ' + convention.motif;
    }
    return {
      titre: 'Compléter votre convention',
      detail: detail,
      bouton: 'Compléter',
      auClic: function () {
        aller('convention');
        ouvrirConvention();
      },
    };
  }
  if (convention.statut === 'generee') {
    return {
      titre: 'Déposer le scan signé',
      detail: 'Convention ' + convention.numero,
      bouton: 'Déposer',
      auClic: function () {
        aller('convention');
        ouvrirDepot(
          'Déposer la convention signée',
          '/conventions/' + convention.id + '/scan',
        );
      },
    };
  }
  return null;
}

function actionJalon(jalon) {
  let detail = 'Avant le ' + formaterDate(jalon.date_limite);
  if (jalon.en_retard) {
    detail = 'En retard : date limite le ' + formaterDate(jalon.date_limite);
  }
  if (jalon.statut === 'a_revoir') {
    detail = 'À revoir · ' + detail;
  }
  return {
    titre: 'Déposer : ' + jalon.libelle,
    detail: detail,
    bouton: 'Déposer',
    auClic: function () {
      ouvrirDepotJalon(jalon);
    },
  };
}

function deduireActions(ctx) {
  const actions = [];

  if (ctx.stage === null) {
    actions.push({
      titre: 'Déclarer le stage que vous avez obtenu',
      detail: "Avec votre preuve d'acceptation",
      bouton: 'Déclarer mon stage',
      auClic: function () {
        aller('obtenir-stage');
        ouvrirDeclaration();
      },
    });
    return actions;
  }

  if (ctx.stage.statut === 'declare') {
    const action = actionConvention(ctx);
    if (action !== null) {
      actions.push(action);
    }
  }

  if (ctx.stage.statut === 'en_cours') {
    for (const jalon of ctx.jalons) {
      if (jalon.statut === 'a_faire' || jalon.statut === 'a_revoir') {
        actions.push(actionJalon(jalon));
      }
    }
  }
  return actions;
}

function creerLigneAction(action, estPrincipale) {
  const ligne = creerElement(
    'div',
    'flex items-center justify-between gap-3 p-3 rounded bg-background border border-border-subtle',
  );
  const texte = creerElement('div', 'min-w-0');
  texte.append(
    creerElement(
      'p',
      'font-label text-label-md text-text-primary',
      action.titre,
    ),
  );
  texte.append(
    creerElement(
      'p',
      'font-body text-body-sm text-text-secondary',
      action.detail,
    ),
  );

  let classes =
    'px-3 py-1.5 rounded bg-surface border border-border-strong text-text-primary font-label text-label-sm hover:bg-surface-muted shrink-0';
  if (estPrincipale) {
    classes =
      'px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm hover:bg-primary-soft shrink-0';
  }
  const bouton = creerElement('button', classes, action.bouton);
  bouton.type = 'button';
  bouton.addEventListener('click', action.auClic);

  ligne.append(texte, bouton);
  return ligne;
}

function afficherActions(ctx) {
  const actions = deduireActions(ctx);
  document.getElementById('compteur-actions').textContent = String(
    actions.length,
  );

  const liste = document.getElementById('liste-actions');
  viderElement(liste);
  if (actions.length === 0) {
    liste.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        'Rien à faire pour le moment.',
      ),
    );
    return;
  }
  actions.forEach(function (action, index) {
    liste.append(creerLigneAction(action, index === 0));
  });
}

// ---------- L'ensemble ----------

function afficherSalutation(ctx) {
  document.getElementById('salutation').textContent =
    'Bonjour ' + ctx.utilisateur.prenom;

  const morceaux = [];
  if (ctx.stage !== null) {
    const profil = [ctx.stage.etudiant.niveau, ctx.stage.etudiant.filiere]
      .filter(Boolean)
      .join(' ');
    if (profil !== '') {
      morceaux.push(profil);
    }
    morceaux.push('Année universitaire ' + ctx.stage.annee_universitaire);
  }
  document.getElementById('sous-salutation').textContent = morceaux.join(' · ');
}

export function afficherHautDePage(ctx) {
  afficherSalutation(ctx);
  afficherProgression(ctx);
  afficherActions(ctx);
}
