// db/creer-admin.js
// Crée le PREMIER compte de la plateforme : l'administration générale (« ALL »), à l'installation.
// En production, le seed est refusé : sans ce script, personne ne pourrait se connecter.
// Ensuite, cet admin crée tous les autres comptes depuis admin.html (onglet Utilisateurs).
//
// Utilisation : npm run admin:creer -- <email> <prénom> <nom>
//   ex. npm run admin:creer -- direction@polytech.sn Awa Ndiaye
// Le mot de passe provisoire s'affiche UNE seule fois ; il faut le changer à la première connexion.

const db = require('../src/config/db');
const { genererMotDePasseProvisoire, calculerEmpreinte } = require('../src/services/mots-de-passe');

// Renvoie un message d'erreur, ou null si les arguments sont corrects
function verifierArguments(email, prenom, nom) {
  if (!email || !prenom || !nom) {
    return 'Utilisation : npm run admin:creer -- <email> <prénom> <nom>';
  }
  if (!email.includes('@') || email.includes(' ')) {
    return `« ${email} » n'est pas une adresse e-mail valable.`;
  }
  return null;
}

async function creerAdmin(email, prenom, nom) {
  const existant = await db.query('SELECT id FROM utilisateurs WHERE LOWER(email) = LOWER($1)', [email]);
  if (existant.rows.length > 0) {
    return { erreur: `Un compte utilise déjà l'adresse ${email}.` };
  }
  const departement = await db.query("SELECT id FROM departements WHERE nom = 'ALL'");
  if (departement.rows.length === 0) {
    return { erreur: 'Le département « ALL » est introuvable : lancez d\'abord npm run db:schema.' };
  }
  const motDePasse = genererMotDePasseProvisoire();
  const empreinte = await calculerEmpreinte(motDePasse);
  await db.query(
    `INSERT INTO utilisateurs (nom, prenom, email, mot_de_passe, role, departement_id, premiere_connexion)
     VALUES ($1, $2, $3, $4, 'admin', $5, TRUE)`,
    [nom, prenom, email.toLowerCase(), empreinte, departement.rows[0].id]
  );
  return { motDePasse: motDePasse };
}

async function demarrer() {
  const [email, prenom, nom] = process.argv.slice(2);
  const message = verifierArguments(email, prenom, nom);
  if (message !== null) {
    console.error(message);
    process.exitCode = 1;
    await db.pool.end();
    return;
  }
  try {
    const resultat = await creerAdmin(email.trim(), prenom.trim(), nom.trim());
    if (resultat.erreur) {
      console.error(resultat.erreur);
      process.exitCode = 1;
    } else {
      console.log(`Compte de l'administration générale créé : ${email}`);
      console.log(`Mot de passe provisoire (à noter, il ne sera plus affiché) : ${resultat.motDePasse}`);
    }
  } catch (err) {
    console.error('Création impossible :', err.message);
    process.exitCode = 1;
  }
  await db.pool.end();
}

demarrer();
