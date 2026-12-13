// L'onglet « Fin de stage » : la checklist (rapport final, attestation, note de stage), la soutenance
// (date, heures, salle, jury) et les deux notes, que l'étudiant voit dès leur saisie :
// la note de stage (maître de stage) et le résultat du jury (saisi par l'encadrant, décision du 12 décembre).
// Routes : GET /api/evaluations/:stageId, GET /api/soutenances. Les jalons viennent du contexte.

import { appelerApi } from '../commun/api.js';
import { rendreLigneCliquable, dernierDocumentDuJalon } from '../commun/apercu.js';
import { creerElement, creerBouton, viderElement, formaterDate } from '../commun/outils.js';
import { creerJurySoutenance, creerResultatJury } from '../commun/soutenance.js';
import {
  LIBELLES_JALON,
  TONS_JALON,
  LIBELLES_NIVEAU,
  creerBadge,
  formaterNote,
} from './libelles.js';
import { ouvrirDepotJalon } from './depot.js';

function element(id) {
  return document.getElementById(id);
}

// ---------- La checklist ----------

function creerLigneJalon(jalon, libelleParDefaut) {
  const ligne = creerElement('div', 'flex items-center justify-between gap-2');
  if (jalon === undefined) {
    ligne.append(creerElement('span', '', libelleParDefaut));
    ligne.append(
      creerElement(
        'span',
        'text-text-secondary font-label text-label-sm',
        'Pas encore prévu',
      ),
    );
    return ligne;
  }

  const gauche = creerElement('div', 'flex flex-col gap-0.5');
  gauche.append(creerElement('span', '', jalon.libelle));
  ligne.append(gauche);
  const droite = creerElement('div', 'flex items-center gap-2 shrink-0');
  droite.append(
    creerBadge(LIBELLES_JALON[jalon.statut], TONS_JALON[jalon.statut]),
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
    droite.append(bouton);
  }
  ligne.append(droite);

  // Un jalon déposé ou validé : un clic montre son fichier
  const fichier = dernierDocumentDuJalon(jalon);
  if (fichier !== null) {
    rendreLigneCliquable(ligne, fichier, gauche);
  }
  return ligne;
}

function trouverJalon(ctx, type) {
  return ctx.jalons.find(function (jalon) {
    return jalon.type === type;
  });
}

function afficherChecklist(ctx, notes) {
  const liste = element('fin-checklist');
  viderElement(liste);

  const rapport = trouverJalon(ctx, 'rapport_final');
  const attestation = trouverJalon(ctx, 'attestation');
  liste.append(creerLigneJalon(rapport, 'Rapport final'));
  liste.append(creerLigneJalon(attestation, 'Attestation de stage'));

  // La note de stage est saisie par le maître de stage : l'étudiant ne fait que la voir arriver
  const noteRecue = notes !== null && notes.note_stage !== null;
  const ligneNote = creerElement(
    'div',
    'flex items-center justify-between gap-2',
  );
  ligneNote.append(creerElement('span', '', 'Note de stage (maître de stage)'));
  if (noteRecue) {
    ligneNote.append(
      creerElement(
        'span',
        'text-status-validated-text font-label text-label-sm',
        'Reçue',
      ),
    );
  } else {
    ligneNote.append(
      creerElement(
        'span',
        'text-text-secondary font-label text-label-sm',
        'En attente',
      ),
    );
  }
  liste.append(ligneNote);

  // « Complet » : les deux documents sont déposés (ou déjà validés) et la note de stage est arrivée
  const estDepose = function (jalon) {
    return (
      jalon !== undefined &&
      (jalon.statut === 'depose' || jalon.statut === 'valide')
    );
  };
  const complet = estDepose(rapport) && estDepose(attestation) && noteRecue;
  const badge = element('fin-badge');
  viderElement(badge);
  if (complet) {
    badge.append(creerBadge('Complet', 'valide'));
  } else {
    badge.append(creerBadge('Incomplet', 'attente'));
  }
}

// ---------- La soutenance ----------

function afficherSoutenance(ctx) {
  const conteneur = element('fin-soutenance');
  viderElement(conteneur);
  const soutenance = ctx.soutenance;
  if (soutenance === null) {
    conteneur.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        'Pas encore planifiée',
      ),
    );
    return;
  }

  const lignes = [
    ['Date', formaterDate(soutenance.date)],
    ['Horaire', soutenance.heure_debut + ' – ' + soutenance.heure_fin],
    ['Salle', soutenance.salle],
  ];
  for (const [nom, valeur] of lignes) {
    const ligne = creerElement(
      'p',
      'font-body text-body-sm text-text-secondary',
      nom + ' : ',
    );
    ligne.append(creerElement('strong', 'text-text-primary', valeur));
    conteneur.append(ligne);
  }
  conteneur.append(creerJurySoutenance(soutenance));
}

// ---------- Les notes ----------

function creerBlocNote(titre, note) {
  const bloc = creerElement('div', 'flex flex-col gap-1');
  bloc.append(
    creerElement('p', 'font-label text-label-md text-text-primary', titre),
  );
  if (note === null) {
    bloc.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        'Pas encore saisie',
      ),
    );
    return bloc;
  }

  bloc.append(
    creerElement(
      'p',
      'font-headline text-headline-sm text-text-primary tabular-nums',
      formaterNote(note.note) + ' / 20',
    ),
  );
  if (note.appreciation) {
    bloc.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        '« ' + note.appreciation + ' »',
      ),
    );
  }
  // Les niveaux par critère ; ceux que le maître de stage a ajoutés pour cette fiche sont signalés
  if (note.niveaux.length > 0) {
    const liste = creerElement('ul', 'flex flex-col gap-0.5 mt-1');
    for (const niveau of note.niveaux) {
      let texte = niveau.critere + ' : ' + LIBELLES_NIVEAU[niveau.niveau];
      if (niveau.ajoute) {
        texte = texte + ' (critère ajouté par le maître de stage)';
      }
      liste.append(
        creerElement('li', 'font-body text-body-sm text-text-secondary', texte),
      );
    }
    bloc.append(liste);
  }
  if (note.missions_realisees) {
    bloc.append(
      creerElement(
        'p',
        'font-label text-label-sm text-text-primary mt-1',
        'Missions réalisées',
      ),
    );
    // whitespace-pre-line : les retours à la ligne écrits par le maître de stage sont gardés
    bloc.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary whitespace-pre-line',
        note.missions_realisees,
      ),
    );
  }
  bloc.append(
    creerElement(
      'p',
      'font-body text-body-sm text-text-secondary',
      'Saisie par ' + note.saisie_par_nom + ' le ' + formaterDate(note.saisie_le),
    ),
  );
  return bloc;
}

function afficherNotes(notes) {
  const conteneur = element('fin-notes');
  viderElement(conteneur);
  if (notes === null) {
    conteneur.append(
      creerElement(
        'p',
        'font-body text-body-sm text-text-secondary',
        'Les notes ne sont pas disponibles pour le moment.',
      ),
    );
    return;
  }
  conteneur.append(creerBlocNote('Note de stage', notes.note_stage));
  conteneur.append(creerResultatJury(notes.note_jury));
}

// ---------- L'onglet ----------

export async function chargerFinDeStage(ctx) {
  const sansStage = ctx.stage === null;
  element('fin-vide').classList.toggle('hidden', !sansStage);
  element('fin-contenu').classList.toggle('hidden', sansStage);
  if (sansStage) {
    return;
  }

  let notes = null;
  try {
    notes = await appelerApi('GET', '/evaluations/' + ctx.stage.id);
  } catch (err) {
    console.error(err);
  }

  afficherChecklist(ctx, notes);
  afficherSoutenance(ctx);
  afficherNotes(notes);
}
