// Le modèle commun à tous les e-mails de la plateforme : le logo en haut, le texte, un bouton, un pied de page.
// Chaque e-mail est écrit en texte simple ; habillerEmail fabrique la version présentable (HTML) de ce texte.
// Les deux versions partent ensemble : une messagerie qui n'affiche pas le HTML montre le texte simple.
//
// Pourquoi des tableaux et des « style="…" » partout, sans Tailwind : beaucoup de messageries (Outlook, Gmail)
// ignorent les feuilles de style et les mises en page modernes. C'est la seule écriture qui marche chez toutes.

const path = require('path');

// Les couleurs du site (tailwind.config.js)
const TERRE_CUITE = '#ae5e46';
const BLEU_FONCE = '#004C69';
const TEXTE = '#1f2933';
const TEXTE_SECONDAIRE = '#52606d';
const BORDURE = '#D9E4ED';
const FOND = '#f7f7f7';

const POLICE = 'font-family:Inter,Arial,sans-serif;';

// Le logo voyage DANS l'e-mail (« cid ») : il s'affiche même si la plateforme n'est pas accessible sur Internet
const LOGO = {
  filename: 'logo.png',
  path: path.resolve(__dirname, '../../public/images/embleme-uam.png'),
  cid: 'logo-polytech',
  contentDisposition: 'inline',
};

// Une personne peut écrire « <b> » dans un titre ou un texte : on l'affiche tel quel, on ne l'exécute jamais.
// (C'est la règle « textContent, jamais innerHTML » du site, appliquée aux e-mails.)
function echapperHtml(texte) {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Vrai si la ligne ne contient qu'une adresse web
function estUnLien(ligne) {
  return /^https?:\/\/\S+$/.test(ligne.trim());
}

function creerBouton(lien, texteBouton) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr>
<td style="background:${TERRE_CUITE};border-radius:6px;">
<a href="${echapperHtml(lien)}" style="display:inline-block;padding:12px 24px;${POLICE}font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${echapperHtml(texteBouton)}</a>
</td></tr></table>`;
}

function creerLien(lien) {
  const adresse = echapperHtml(lien);
  return `<a href="${adresse}" style="color:${BLEU_FONCE};word-break:break-all;">${adresse}</a>`;
}

function creerParagraphe(lignes) {
  return `<p style="margin:0 0 16px;${POLICE}font-size:15px;line-height:1.6;color:${TEXTE};">${lignes.join('<br>')}</p>`;
}

// Un paragraphe du texte simple → son HTML. Une adresse web seule sur sa ligne devient un bouton
// (si l'e-mail a un texteBouton), sinon un lien.
function habillerParagraphe(paragraphe, texteBouton) {
  let html = '';
  let lignes = [];
  for (const ligne of paragraphe.split('\n')) {
    if (estUnLien(ligne) && texteBouton) {
      if (lignes.length > 0) {
        html = html + creerParagraphe(lignes);
      }
      html = html + creerBouton(ligne.trim(), texteBouton);
      lignes = [];
    } else if (estUnLien(ligne)) {
      lignes.push(creerLien(ligne.trim()));
    } else {
      lignes.push(echapperHtml(ligne));
    }
  }
  if (lignes.length > 0) {
    html = html + creerParagraphe(lignes);
  }
  return html;
}

// Le texte simple → la page HTML complète. Une ligne vide sépare deux paragraphes.
function habillerEmail(texte, texteBouton) {
  const paragraphes = texte
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraphe) => habillerParagraphe(paragraphe, texteBouton))
    .join('\n');

  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:${FOND};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOND};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${BORDURE};border-top:4px solid ${TERRE_CUITE};">
<tr><td style="padding:20px 32px;border-bottom:1px solid ${BORDURE};">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:12px;"><img src="cid:${LOGO.cid}" width="42" height="40" alt="" style="display:block;"></td>
<td style="${POLICE}"><span style="font-size:17px;font-weight:700;color:${TERRE_CUITE};">Polytech Diamniadio</span><br><span style="font-size:13px;color:${TEXTE_SECONDAIRE};">Plateforme des stages</span></td>
</tr></table>
</td></tr>
<tr><td style="padding:28px 32px 12px;">
${paragraphes}
</td></tr>
<tr><td style="padding:16px 32px;border-top:1px solid ${BORDURE};${POLICE}font-size:12px;color:${TEXTE_SECONDAIRE};">E-mail envoyé depuis la plateforme des stages de Polytech Diamniadio.</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

module.exports = { habillerEmail, LOGO };
