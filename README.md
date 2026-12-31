# Gestion des stages

Plateforme de gestion des stages de Polytech Diamniadio (Université Amadou Mahtar Mbow).
Projet tutoré de L3, réalisé par une équipe de trois étudiants.

La plateforme suit le stage d'un étudiant de bout en bout, **sans échange de documents hors plateforme** :
déclaration du stage, convention (remplie, confirmée, validée, générée en PDF, signée), suivi, fin de stage et soutenance.
Le périmètre actuel couvre le **parcours 1** : l'étudiant a trouvé son stage lui-même.

## Rôles

| Rôle | Qui |
|---|---|
| Étudiant | déclare son stage, remplit sa convention, dépose ses documents |
| Maître de stage | la personne de l'entreprise qui suit l'étudiant |
| Encadrant | l'enseignant de l'école qui encadre le stage |
| Admin | l'administration d'un département, ou de toute l'école |

## Pile technique

- **Serveur** : Node.js, Express 4, PostgreSQL (`pg`, sans ORM), JWT, `bcryptjs`, `multer`
- **PDF** : `pdf-lib` (convention de stage)
- **Front** : HTML, Tailwind, JavaScript sans framework
- **Tests** : collections Postman (`tests/postman/`)

## Installation

Prérequis : Node.js (voir `engines` dans `package.json`) et PostgreSQL.

```bash
npm install
cp .env.example .env        # puis remplir .env (base de données, JWT_SECRET d'au moins 64 caractères)
```

Créer une base vide dans PostgreSQL (son nom va dans `DB_NAME`), puis :

```bash
npm run db:reset            # crée les tables et insère les données de démonstration
npm run dev                 # démarre le serveur sur http://localhost:3000
```

Vérification : `GET http://localhost:3000/api/sante` doit répondre `{ "success": true, ... }`.

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` | lance le serveur (redémarre à chaque modification) |
| `npm run db:schema` | efface et recrée toutes les tables (vides) |
| `npm run db:seed` | insère les données de démonstration (refusé si `NODE_ENV=production`) |
| `npm run db:reset` | les deux à la suite, puis vide les fichiers de `logs/` |
| `npm test` | lance les tests |

## Comptes de démonstration

Après `npm run db:reset`, tous les comptes ont le mot de passe `password123`. Quelques exemples :

| Compte | Email |
|---|---|
| Admin de toute l'école | `admin@ecole.test` |
| Admin Informatique | `admin.informatique@ecole.test` |
| Encadrant Informatique | `mamadou.diagne@ecole.test` |
| Étudiant | `cheikh.faye@ecole.test` |
| Maître de stage | `lamine.thiam@teranga-digital.test` |

La liste complète est en tête de `db/seed.sql`.

## Organisation du code

```
src/
  server.js          crée l'application et monte les routes
  config/db.js       connexion PostgreSQL
  routes/            les URL et leurs middlewares
  controllers/       lecture de la requête, vérifications, réponse
  services/          requêtes SQL
  middleware/        authentification, dépôt de fichiers, gestion des erreurs
db/
  schema.sql         toute la structure de la base
  seed.sql           données de démonstration
public/              pages du front, une par rôle (à venir)
ressources/          modèle officiel de la convention (PDF)
tests/postman/       collections de tests
```

## Règles de l'équipe

Branches, messages de commit, format des réponses de l'API, écriture du code : voir [docs/regles.md](docs/regles.md).

## Sécurité

- Le fichier `.env` contient les mots de passe : il n'est **jamais** commité.
- Le dossier `uploads/` (fichiers déposés) n'est jamais servi directement : un fichier ne sort que par une route qui vérifie les droits.
