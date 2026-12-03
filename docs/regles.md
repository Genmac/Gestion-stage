# Règles de l'équipe

Ces règles valent pour **toute l'équipe** (A, B, C). En cas de doute : on en parle avant de coder.

---

## 1. Git

### Branches

- `main` contient toujours un code **qui démarre et dont les tests passent**. On n'y travaille jamais directement.
- **Une branche par fonctionnalité**, préfixée par la lettre de la personne :

  | Exemple | Pour |
  |---|---|
  | `a/notifications`, `a/utilisateurs` | A |
  | `b/entreprises`, `b/declaration-stage` | B |
  | `c/conventions-circuit`, `c/conventions-pdf` | C |

- Nom de branche : en minuscules, mots séparés par des tirets, sans accents.
- On fusionne vers `main` **quand tous les tests Postman de la fonctionnalité passent**.
- Avant de fusionner : récupérer `main` (`git pull`), relancer `npm run db:reset` et les tests.

### Messages de commit

Format :

```
type(partie): ce que fait le commit
```

- **En français**, à l'infinitif ou au présent, **sans point final**, 72 caractères maximum sur la première ligne.
- `partie` = le module touché : `auth`, `entreprises`, `stages`, `conventions`, `notifications`, `utilisateurs`, `db`, `upload`…
- Si besoin, une ligne vide puis quelques lignes qui expliquent **pourquoi**.

| Type | Quand | Exemple |
|---|---|---|
| `feat` | nouvelle fonctionnalité (route, page…) | `feat(entreprises): ajouter la validation d'une entreprise par l'admin` |
| `fix` | correction d'un bug | `fix(auth): refuser la connexion d'un compte désactivé` |
| `db` | changement de `schema.sql` ou `seed.sql` | `db: ajouter la colonne numero à conventions` |
| `test` | tests Postman | `test(stages): ajouter les cas 403 et 404 de la déclaration` |
| `docs` | documentation (README, règles…) | `docs: décrire l'installation dans le README` |
| `refactor` | réécriture sans changer le comportement | `refactor(stages): découper verifierDeclaration en deux fonctions` |
| `chore` | configuration, dépendances, `.gitignore` | `chore: ignorer le dossier uploads` |

- **Un commit = un changement** cohérent. Pas de « divers », « update », « fix bug ».
- Un commit `db` doit être **annoncé à l'équipe** : chacun relance `npm run db:reset` après l'avoir récupéré.

### Ce qu'on ne commite jamais

- `.env` (mots de passe), `uploads/` (fichiers déposés), `node_modules/`. Ils sont dans `.gitignore`.
- Les documents internes (conception, consignes, maquettes) restent hors du dépôt.

### Interdit sans accord de l'équipe

- `git push --force`, `git reset --hard` sur une branche partagée.
- Modifier les fichiers d'un autre membre.
- Ajouter une dépendance (`npm install quelque-chose`).

---

## 2. Format des réponses de l'API

Toutes les routes répondent en JSON, sous l'une de ces deux formes :

```json
{ "success": true, "data": { "...": "..." } }
```

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "La raison sociale est obligatoire." } }
```

Dans le code :

```js
// Succès
return res.json({ success: true, data: entreprise });
return res.status(201).json({ success: true, data: entreprise });   // après une création

// Erreur
return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'La raison sociale est obligatoire.' } });
```

| Statut | Code | Quand |
|---|---|---|
| 400 | `VALIDATION_ERROR` | champ manquant ou invalide, identifiant d'URL invalide, JSON mal formé |
| 401 | `NON_AUTHENTIFIE` | pas connecté, jeton invalide ou expiré, compte désactivé |
| 403 | `ACCES_REFUSE` | mauvais rôle, ou mot de passe à changer (première connexion) |
| 404 | `INTROUVABLE` | n'existe pas, **ou** l'utilisateur n'a pas le droit de le voir |
| 409 | `CONFLIT` | mauvais statut, doublon, créneau déjà pris |
| 413 | `FICHIER_TROP_GROS` | fichier de plus de 10 Mo |
| 429 | `TROP_DE_TENTATIVES` | trop d'échecs de connexion (connexion uniquement) |
| 500 | `ERREUR_SERVEUR` | erreur imprévue : on fait `next(err)`, le gestionnaire final répond |

- Messages **en français, compréhensibles par l'utilisateur**.
- **Jamais** de détail technique dans un message (`err.message`, nom de table, requête SQL).
- Un identifiant dans l'URL est vérifié (entier positif) **avant** toute requête : sinon `400`.

---

## 3. Écriture du code

Le code doit pouvoir être **lu et expliqué à l'oral** par quelqu'un qui ne l'a pas écrit.

- Noms **en français, complets** : `etudiantId`, `conventionSoumise`, `verifierDates`. Pas d'abréviations (sauf `id`, `req`, `res`, `err`).
- Fonctions **courtes** (environ 30 lignes) qui font **une seule chose**.
- Vérifications **écrites à la main** avec des `if`, et **sortie tôt** (`return` dès que ça ne va pas).
- `async` / `await`, jamais de `.then()` en chaîne.
- **SQL écrit en clair** avec des paramètres `$1, $2`. Jamais de texte collé dans une requête. Pas d'ORM.
- Pas d'abstraction « maligne » : mieux vaut répéter trois lignes simples.
- Chaque fichier commence par un commentaire qui dit à quoi il sert ; les commentaires expliquent le **pourquoi**.
- Vocabulaire : on dit **« maître de stage »**, jamais « tuteur ».

### Rôle de chaque fichier

| Fichier | Contient | Ne contient pas |
|---|---|---|
| `src/routes/x.js` | les URL et leurs middlewares | aucune logique |
| `src/controllers/x.js` | lire la requête, vérifier, appeler le service, répondre | aucun SQL |
| `src/services/x.js` | les requêtes SQL et les transactions | aucun `res` |

### Règles du serveur

- Chaque route protégée : `authentifier`, puis `exigerRole(...)` si besoin, puis la règle d'accès (`trouverStageAccessible`) pour un stage précis.
- **Changement de statut** : vérifier le statut actuel, puis mettre à jour **et** écrire dans `historique`, dans **une même transaction**.
- **Notifications** : appelées **après** le `COMMIT` ; elles ne bloquent jamais l'action.

---

## 4. Base de données

- **Pas de migrations** : toute la structure est dans `db/schema.sql`. Pour la changer, on modifie ce fichier, on fait un commit `db`, on prévient l'équipe, chacun relance `npm run db:reset`.
- Chacun a **sa propre base** locale (`DB_NAME` dans `.env`).
- **L'ordre des comptes du seed ne change jamais** (les tests utilisent les id) : on ajoute les nouveaux comptes **à la fin**.
- En production : `schema.sql` seulement à l'installation, **jamais** le seed.

---

## 5. Tests

- Chaque fonctionnalité a sa collection Postman dans `tests/postman/`, sur le modèle de `auth.json`.
- Avant chaque série : `npm run db:reset` puis `npm run dev`.
- Pour chaque route, au minimum : le cas qui marche, chaque champ manquant ou invalide, un identifiant invalide (`abc`, `-1`, `0`), un mauvais rôle (`403`), un dossier d'un autre (`404`), un mauvais statut (`409`).
