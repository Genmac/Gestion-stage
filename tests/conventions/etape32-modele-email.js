// tests/conventions/etape32-modele-email.js
// Étape 32 : le modèle commun des e-mails (services/modele-email.js, 27 décembre).
// Aucun appel au serveur : on vérifie le HTML fabriqué à partir du texte simple.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { habillerEmail } = require('../../src/services/modele-email');

describe('Étape 32 : le modèle des e-mails', () => {
  it('une ligne vide sépare deux paragraphes, un retour à la ligne reste un retour à la ligne', () => {
    const html = habillerEmail('Bonjour,\n\nLigne 1\nLigne 2');
    assert.equal(html.match(/<p /g).length, 2);
    assert.match(html, /Ligne 1<br>Ligne 2/);
    assert.match(html, /cid:logo-polytech/);
  });

  it('le lien seul sur sa ligne devient un bouton, avec l\'adresse exacte', () => {
    const lien = 'http://localhost:3000/reinitialiser-mot-de-passe.html#jeton=abc';
    const html = habillerEmail('Cliquez ici :\n' + lien, 'Choisir');
    assert.ok(html.includes('href="' + lien + '"'));
    assert.match(html, />Choisir<\/a>/);
  });

  it('sans texte de bouton, l\'adresse reste un lien', () => {
    const html = habillerEmail('https://exemple.test/a?b=1&c=2');
    assert.ok(html.includes('>https://exemple.test/a?b=1&amp;c=2</a>'));
  });

  it('du HTML écrit par une personne est affiché, jamais exécuté', () => {
    const html = habillerEmail('<script>alert(1)</script> <img src=x>\nhttps://x.test/"onclick="a', 'Voir <b>');
    assert.doesNotMatch(html, /<script|<img src=x|"onclick="|Voir <b>/);
    assert.match(html, /&lt;script&gt;/);
  });
});
