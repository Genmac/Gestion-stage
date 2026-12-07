// public/js/commun/onglets.js
// Affiche un onglet à la fois, selon la fin de l'adresse : etudiant.html#convention montre l'onglet « convention ».
// Dans la page : chaque bouton porte data-onglet="convention", chaque section porte id="onglet-convention".
// Pourquoi l'adresse (#…) : un lien de notification (etudiant.html#convention) ouvre directement le bon onglet,
// et le bouton « précédent » du navigateur revient à l'onglet d'avant.

// Classes de la maquette : onglet actif (souligné en bleu) et onglet inactif (gris).
// On ne change que ces deux paires ; les autres classes du bouton restent.
function marquerBouton(bouton, estActif) {
  if (estActif) {
    bouton.classList.remove('border-transparent', 'text-text-secondary');
    bouton.classList.add('border-primary', 'text-primary-dark');
    bouton.setAttribute('aria-selected', 'true');
  } else {
    bouton.classList.remove('border-primary', 'text-primary-dark');
    bouton.classList.add('border-transparent', 'text-text-secondary');
    bouton.setAttribute('aria-selected', 'false');
  }
}

// Le nom de l'onglet demandé par l'adresse ; s'il n'existe pas (ou pas de #), le premier onglet de la page
function lireOngletDemande() {
  const nom = window.location.hash.slice(1);   // '#convention' → 'convention'
  if (nom !== '' && document.getElementById('onglet-' + nom) !== null) {
    return nom;
  }
  const premierBouton = document.querySelector('[data-onglet]');
  return premierBouton.dataset.onglet;
}

// Montre la section demandée, cache les autres, puis demande à la page de charger ses données
async function afficherOnglet(chargerOnglet) {
  const nomActif = lireOngletDemande();

  for (const bouton of document.querySelectorAll('[data-onglet]')) {
    marquerBouton(bouton, bouton.dataset.onglet === nomActif);
  }
  for (const section of document.querySelectorAll('[id^="onglet-"]')) {
    if (section.id === 'onglet-' + nomActif) {
      section.classList.remove('hidden');
    } else {
      section.classList.add('hidden');
    }
  }

  // Les données sont rechargées à chaque affichage : on voit toujours l'état à jour.
  // Une erreur dans un onglet ne doit pas casser les autres : on la note dans la console.
  try {
    await chargerOnglet(nomActif);
  } catch (err) {
    console.error('Erreur au chargement de l\'onglet ' + nomActif, err);
  }
}

// À appeler une fois dans page.js : activerOnglets(chargerOnglet).
// chargerOnglet(nom) est la fonction de la page qui remplit l'onglet « nom ».
export function activerOnglets(chargerOnglet) {
  // Un clic change seulement l'adresse ; c'est le changement d'adresse qui affiche l'onglet
  for (const bouton of document.querySelectorAll('[data-onglet]')) {
    bouton.addEventListener('click', function () {
      window.location.hash = bouton.dataset.onglet;
    });
  }

  // hashchange : clic sur un onglet, bouton « précédent », ou lien de notification vers la même page
  window.addEventListener('hashchange', function () {
    afficherOnglet(chargerOnglet);
  });

  afficherOnglet(chargerOnglet);
}
