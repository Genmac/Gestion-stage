// tests/conventions/etape25-interface-transmission.js
// Étape 25 : l'interface admin de la transmission des CV (C3), revue le 20 décembre :
// la transmission se fait hors plateforme (l'admin télécharge les CV et les envoie lui-même),
// puis « Marquer comme transmis », pour les offres comme pour les envois de CV.
//
// Ces tests lisent le code des pages : ils vérifient le contrat entre le module, la page admin et l'API.
// Les interactions réelles se vérifient dans le navigateur.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RACINE = path.resolve(__dirname, '../..');

function lireFichier(chemin) {
  return fs.readFileSync(path.join(RACINE, chemin), 'utf8');
}

describe('C3 : interface admin de la transmission des CV (hors plateforme)', () => {
  const moduleTransmission = lireFichier('public/js/admin/campagne-transmission.js');
  const pageCampagnes = lireFichier('public/js/admin/campagnes.js');
  const pageAdmin = lireFichier('public/admin.html');

  it('expose afficherTransmission, appelé par le détail de campagne', () => {
    assert.match(moduleTransmission, /export function afficherTransmission\s*\(/);
    assert.match(
      pageCampagnes,
      /import\s*\{\s*afficherTransmission\s*\}\s*from\s*["']\.\/campagne-transmission\.js["']/,
    );
    assert.match(
      pageCampagnes,
      /afficherTransmission\s*\(\s*zoneTransmission\s*,\s*campagne\s*,\s*campagne\.candidatures\s*,\s*rechargerDetail\s*,?\s*\)/s,
    );
  });

  it('utilise la zone HTML prévue dans le détail de campagne', () => {
    assert.match(pageAdmin, /id=["']zone-transmission-campagne["']/);
    assert.match(pageCampagnes, /getElementById\s*\(\s*["']zone-transmission-campagne["']\s*,?\s*\)/);
  });

  it('sert pour les deux types de campagne (plus de test sur envoi_cv)', () => {
    assert.doesNotMatch(moduleTransmission, /campagne\.type\s*!==\s*["']envoi_cv["']/);
  });

  it('propose les candidatures envoyées, et les transmises (à renvoyer à une autre entreprise)', () => {
    assert.match(moduleTransmission, /candidature\.statut\s*===\s*["']envoyee["']/);
    assert.match(moduleTransmission, /candidature\.statut\s*===\s*["']transmise["']/);
  });

  it("n'a pas de limite de 20 CV (la limite est la taille : 18 Mo)", () => {
    assert.doesNotMatch(moduleTransmission, /NOMBRE_MAX_CV/);
  });

  it('fait télécharger chaque CV avec le jeton (telechargerFichier)', () => {
    assert.match(moduleTransmission, /telechargerFichier\s*\(\s*["']\/candidatures\/["']\s*\+\s*candidature\.id\s*\+\s*["']\/cv["']/);
  });

  it("utilise le mode lecture seule de l'administration générale", () => {
    assert.match(moduleTransmission, /import\s*\{\s*peutEcrire\s*\}\s*from\s*["']\.\/etat\.js["']/);
    assert.match(moduleTransmission, /if\s*\(\s*peutEcrire\(\)\s*\)\s*\{\s*afficherSelection\(/);
  });

  it('appelle la route de transmission avec les identifiants cochés', () => {
    assert.match(
      moduleTransmission,
      /appelerApi\s*\(\s*["']PUT["']\s*,\s*["']\/campagnes\/["']\s*\+\s*campagne\.id\s*\+\s*["']\/transmettre["']/s,
    );
    assert.match(moduleTransmission, /candidature_ids\s*:\s*Array\.from\(selection\)/);
  });

  it('affiche le nombre marqué et recharge le détail après succès', () => {
    assert.match(moduleTransmission, /resultat\.nombre_transmis/);
    assert.match(moduleTransmission, /await\s+recharger\(\)/);
  });

  it('affiche les messages avec les fonctions communes', () => {
    assert.match(moduleTransmission, /afficherErreur\s*\(\s*message\s*,\s*err\.message/s);
    assert.match(moduleTransmission, /afficherSucces/);
  });

  it("plus aucune trace du statut « annulée » (une campagne annulée est supprimée)", () => {
    assert.doesNotMatch(moduleTransmission, /annulee/);
    assert.doesNotMatch(pageCampagnes, /annulee/);
    assert.doesNotMatch(pageAdmin, /value=["']annulee["']/);
  });

  it('la page admin a la fenêtre « Rouvrir » et la liste des entreprises de « Retenir »', () => {
    assert.match(pageAdmin, /id=["']fenetre-rouvrir-campagne["']/);
    assert.match(pageAdmin, /id=["']champ-entreprise-retenir["']/);
    assert.match(pageAdmin, /id=["']champ-annee-campagne["']/);
    assert.match(pageCampagnes, /["']\/rouvrir["']/);
  });
});
