// public/js/commun/outils.js
// Petites fonctions d'affichage partagées par toutes les pages : créer un élément, formater une date,
// afficher un message, ouvrir et fermer une fenêtre.
// Règle de sécurité : une donnée (venant du serveur ou de l'utilisateur) s'affiche TOUJOURS avec textContent,
// jamais avec innerHTML, sinon un texte comme <img src=x onerror=…> serait exécuté comme du code.

// ---------- Éléments ----------

// creerElement('li', 'py-2 text-text-primary', jalon.libelle) : le texte passe par textContent
export function creerElement(balise, classes, texte) {
  const element = document.createElement(balise);
  if (classes) {
    element.className = classes;
  }
  if (texte !== undefined && texte !== null) {
    element.textContent = String(texte);
  }
  return element;
}

// creerIcone('upload_file') : une icône Material Symbols, à mettre devant le texte d'un bouton.
// aria-hidden : un lecteur d'écran lit le texte du bouton, pas le nom de l'icône.
export function creerIcone(nom, classes) {
  const icone = creerElement('span', 'material-symbols-outlined ' + (classes || 'text-label-lg'), nom);
  icone.setAttribute('aria-hidden', 'true');
  return icone;
}

// creerBouton('Déposer', 'upload_file', 'px-3 …') : un bouton avec son icône puis son texte.
// Le texte est dans son propre <span> : on peut le changer sans effacer l'icône.
export function creerBouton(texte, icone, classes) {
  const bouton = creerElement('button', 'inline-flex items-center gap-1.5 ' + classes);
  bouton.type = 'button';
  bouton.append(creerIcone(icone), creerElement('span', '', texte));
  return bouton;
}

// Une liste longue (un historique) : on ne montre que ses `nombre` derniers éléments, les plus récents,
// avec un bouton « Voir tout (N) » en tête qui affiche le reste. Pourquoi : un long historique
// rendait les fenêtres interminables (13 décembre). Les éléments doivent déjà être dans le conteneur,
// du plus ancien au plus récent. Dans une liste <ul>, le bouton est mis dans un <li>.
export function raccourcirListe(conteneur, nombre, texteBouton) {
  const elements = Array.from(conteneur.children);
  if (elements.length <= nombre) {
    return;
  }
  const elementsCaches = elements.slice(0, elements.length - nombre);
  for (const element of elementsCaches) {
    element.classList.add('hidden');
  }
  const bouton = creerBouton(texteBouton + ' (' + elements.length + ')', 'expand_more',
    'self-start font-label text-label-md text-primary hover:underline');
  let ligneDuBouton = bouton;
  if (conteneur.tagName === 'UL') {
    ligneDuBouton = creerElement('li', '');
    ligneDuBouton.appendChild(bouton);
  }
  bouton.addEventListener('click', function () {
    for (const element of elementsCaches) {
      element.classList.remove('hidden');
    }
    ligneDuBouton.remove();
  });
  conteneur.prepend(ligneDuBouton);
}

// Retire tout le contenu d'un élément (avant de redessiner une liste, par exemple)
export function viderElement(element) {
  element.replaceChildren();
}

// ---------- Lieux ----------

// Le lieu d'une entreprise : 'Dakar', 'Sénégal' → 'Dakar, Sénégal' (pays ajouté le 12 décembre, pour les stages à l'étranger).
// Une partie vide est sautée ; si les deux sont vides, on renvoie ''.
export function decrireLieu(ville, pays) {
  const morceaux = [];
  if (ville) {
    morceaux.push(ville);
  }
  if (pays) {
    morceaux.push(pays);
  }
  return morceaux.join(', ');
}

// ---------- Listes ----------

// Les éléments d'une liste qui appartiennent à un stage : par exemple, dans la liste de TOUS les jalons
// (GET /jalons), ceux du stage 9. Chaque élément porte son stage_id.
export function garderLesElementsDuStage(elements, stageId) {
  return elements.filter(function (element) {
    return element.stage_id === stageId;
  });
}

// ---------- Dates ----------

// '2026-12-07' → '07/12/2026'. Les colonnes DATE arrivent déjà en texte AAAA-MM-JJ :
// on découpe le texte, sans passer par new Date() qui pourrait décaler d'un jour selon le fuseau.
export function formaterDate(texteDate) {
  if (!texteDate) {
    return '';
  }
  const morceaux = texteDate.slice(0, 10).split('-');
  return morceaux[2] + '/' + morceaux[1] + '/' + morceaux[0];
}

// '2026-12-07T09:30:00.000Z' → '07/12/2026 à 09:30' (soutenances, notifications).
// Les colonnes TIMESTAMP arrivent en heure universelle (le Z final) : on les affiche à l'heure de Dakar,
// quel que soit le fuseau de l'ordinateur de l'utilisateur.
export function formaterDateHeure(texteDateHeure) {
  if (!texteDateHeure) {
    return '';
  }
  const moment = new Date(texteDateHeure);
  const date = moment.toLocaleDateString('fr-FR', { timeZone: 'Africa/Dakar' });
  const heure = moment.toLocaleTimeString('fr-FR', { timeZone: 'Africa/Dakar', hour: '2-digit', minute: '2-digit' });
  return date + ' à ' + heure;
}

// ---------- Messages ----------
// La zone est le <div role="alert"> des maquettes, caché au départ (classe hidden).
// On change seulement ses couleurs : ses autres classes (marges, arrondi) restent.
// Les classes sont écrites en entier pour que Tailwind les trouve (voir tailwind.config.js).

// Fait défiler jusqu'au message : dans une longue fenêtre, le bouton est en bas et le message en haut,
// on croirait que rien ne se passe (test utilisateur du 27 décembre).
// Dans une fenêtre, on le place au milieu : tout en haut, il serait caché par le titre, qui reste collé.
function montrerMessage(zone) {
  let position = 'nearest';
  if (zone.closest('[id^="fenetre-"]') !== null) {
    position = 'center';
  }
  zone.scrollIntoView({ behavior: 'smooth', block: position });
}

export function afficherErreur(zone, message) {
  zone.classList.remove('border-status-validated', 'bg-status-validated-bg', 'text-status-validated-text');
  zone.classList.add('border-status-refused', 'bg-status-refused-bg', 'text-status-refused-text');
  zone.textContent = message;
  zone.classList.remove('hidden');
  montrerMessage(zone);
}

export function afficherSucces(zone, message) {
  zone.classList.remove('border-status-refused', 'bg-status-refused-bg', 'text-status-refused-text');
  zone.classList.add('border-status-validated', 'bg-status-validated-bg', 'text-status-validated-text');
  zone.textContent = message;
  zone.classList.remove('hidden');
  montrerMessage(zone);
}

export function cacherMessage(zone) {
  zone.textContent = '';
  zone.classList.add('hidden');
}

// ---------- Fenêtres ----------
// Dans la page, une fenêtre est un bloc <div id="fenetre-<nom>" class="hidden fixed inset-0 …">
// copié d'une maquette. Sa croix et son bouton « Annuler » portent l'attribut data-fermer-fenetre.

// Les fenêtres ouvertes, dans l'ordre d'ouverture : la dernière est celle du dessus
let fenetresOuvertes = [];

// Les fenêtres où l'utilisateur a tapé ou choisi quelque chose, pas encore enregistré
const fenetresModifiees = new Set();

export function ouvrirFenetre(id) {
  const fenetre = document.getElementById(id);
  if (fenetre === null) {
    console.error('Fenêtre introuvable : ' + id);
    return;
  }
  // Déjà ouverte (un dossier qu'on redessine, par exemple) : elle garde sa place et ses saisies
  if (fenetresOuvertes.includes(id)) {
    return;
  }
  fenetresOuvertes.push(id);
  fenetre.classList.remove('hidden');
  // Le curseur va dans le premier champ : on peut taper tout de suite
  const premierChamp = fenetre.querySelector('input, select, textarea');
  if (premierChamp !== null) {
    premierChamp.focus();
  }
}

// Cache la fenêtre, vide ses formulaires et cache ses messages : à la prochaine ouverture, elle est propre
export function fermerFenetre(id) {
  const fenetre = document.getElementById(id);
  if (fenetre === null) {
    console.error('Fenêtre introuvable : ' + id);
    return;
  }
  fenetre.classList.add('hidden');
  fenetresOuvertes = fenetresOuvertes.filter((idOuverte) => idOuverte !== id);
  fenetresModifiees.delete(id);
  for (const formulaire of fenetre.querySelectorAll('form')) {
    formulaire.reset();
  }
  for (const zone of fenetre.querySelectorAll('[role="alert"]')) {
    cacherMessage(zone);
  }
}

// L'utilisateur veut fermer (croix, « Annuler », Échap) : s'il a saisi quelque chose, on lui demande d'abord.
// Après un enregistrement réussi, les modules appellent fermerFenetre directement : pas de question.
function demanderFermeture(id) {
  if (fenetresModifiees.has(id)) {
    const confirme = window.confirm('Fermer sans enregistrer ? Ce que vous avez saisi sera perdu.');
    if (!confirme) {
      return;
    }
  }
  fermerFenetre(id);
}

// Une saisie dans un formulaire de fenêtre. L'événement « input » ne vient que de l'utilisateur : un champ
// prérempli par la page ne compte pas. Un champ de recherche non plus (attribut data-sans-confirmation).
function noterSaisie(evenement) {
  const champ = evenement.target;
  const fenetre = champ.closest('[id^="fenetre-"]');
  if (fenetre === null || champ.closest('form') === null || champ.hasAttribute('data-sans-confirmation')) {
    return;
  }
  fenetresModifiees.add(fenetre.id);
  // L'ancien message d'erreur ne correspond plus à ce qui est écrit
  for (const zone of fenetre.querySelectorAll('[role="alert"].text-status-refused-text')) {
    cacherMessage(zone);
  }
}

// La croix, « Annuler » et la touche Échap ferment la fenêtre, sur toutes les pages, sans code dans les modules.
// On écoute la page entière une seule fois : un clic sur un élément [data-fermer-fenetre] ferme
// la fenêtre qui le contient. (Un module n'est exécuté qu'une fois, même s'il est importé par plusieurs fichiers.)
function ecouterFermetureDesFenetres() {
  document.addEventListener('click', function (evenement) {
    const bouton = evenement.target.closest('[data-fermer-fenetre]');
    if (bouton === null) {
      return;
    }
    const fenetre = bouton.closest('[id^="fenetre-"]');
    if (fenetre !== null) {
      demanderFermeture(fenetre.id);
    }
  });

  document.addEventListener('input', noterSaisie);

  document.addEventListener('keydown', function (evenement) {
    // Seulement la fenêtre du dessus : celle de derrière peut contenir une saisie en cours
    if (evenement.key === 'Escape' && fenetresOuvertes.length > 0) {
      demanderFermeture(fenetresOuvertes[fenetresOuvertes.length - 1]);
    }
  });
}

ecouterFermetureDesFenetres();

// Les deux années universitaires qu'on peut choisir (pour un stage ou une campagne) : la précédente et celle en cours.
// Même calcul que le serveur (services/dates.js) : l'année universitaire commence en septembre.
// Le 21 décembre 2026 → ['2025-2026', '2026-2027']. La date du jour est prise à Dakar, comme partout dans les pages.
export function listerAnneesPossibles() {
  const aujourdhui = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Dakar' });
  const annee = Number(aujourdhui.slice(0, 4));
  const mois = Number(aujourdhui.slice(5, 7));
  let debut = annee - 1;
  if (mois >= 9) {
    debut = annee;
  }
  const anneeEnCours = debut + '-' + (debut + 1);
  const anneePrecedente = debut - 1 + '-' + debut;
  return [anneePrecedente, anneeEnCours];
}
