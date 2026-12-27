// public/js/admin/revision.js
// Renvoyer un jalon « à revoir » (PUT /jalons/:id/a-revoir) : utilisé par le dossier de stage
// et par la liste des attestations de l'onglet « Stages ».

import { appelerApi } from '../commun/api.js';
import { demanderConfirmation } from './confirmation.js';

// La date d'aujourd'hui à Dakar, au format AAAA-MM-JJ (« en-CA » écrit les dates dans cet ordre)
function dateDuJour() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Dakar' });
}

// texte : ce qui va se passer ; apres : redessiner la liste ou le dossier
export function demanderRevision(jalon, texte, apres) {
  // Date limite déjà passée : on en demande une nouvelle, sinon l'étudiant serait aussitôt « en retard »
  const datePassee = jalon.date_limite < dateDuJour();
  const options = {
    titre: 'Renvoyer « ' + jalon.libelle + ' »',
    texte: texte,
    bouton: 'Renvoyer',
    motif: 'obligatoire',
    dateMinimale: datePassee ? dateDuJour() : null,
  };
  demanderConfirmation(options, async function (motif, nouvelleDate) {
    const corps = { commentaire: motif };
    if (datePassee) {
      corps.date_limite = nouvelleDate;
    }
    await appelerApi('PUT', '/jalons/' + jalon.id + '/a-revoir', corps);
    await apres();
  });
}
