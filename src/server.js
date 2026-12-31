// src/server.js

const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const express = require("express");
const cors = require("cors");
const db = require("./config/db");
const gererErreurs = require("./middleware/erreurs");
const journaliserRequetes = require("./middleware/journal");
const {
  ajouterEntetesDeSecurite,
  interdireLeCache,
} = require("./middleware/entetes");
const { ouvrirJournal } = require("./services/journal");

// Sans clé secrète, les jetons seraient signés avec une clé vide : le serveur refuse de démarrer
if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET manquant dans .env : le serveur ne démarre pas.");
  process.exit(1);
}

const app = express();
app.disable("x-powered-by"); // ne pas annoncer qu'on utilise Express
app.use(ajouterEntetesDeSecurite);
app.use("/api", interdireLeCache);

// En production, le serveur est derrière un serveur intermédiaire (nginx…) qui reçoit les visiteurs :
// TRUST_PROXY=1 dans .env indique d'en croire son en-tête X-Forwarded-For pour connaître la vraie
// adresse IP de chaque visiteur (sinon tous auraient l'adresse de nginx, pour la limite de connexion).
if (process.env.TRUST_PROXY === "1") {
  app.set("trust proxy", 1);
}

// Le journal des requêtes de l'API (pas des images ni du CSS), écrit dans logs/. Placé avant express.json
// pour noter aussi les requêtes au JSON invalide. Pas pendant les tests, qui importent « app » sans démarrer le serveur.
if (require.main === module) {
  ouvrirJournal();
  app.use("/api", journaliserRequetes);
}

// CORS : quelles adresses ont le droit d'appeler l'API depuis un navigateur.
// '*' = toutes.
let originesAutorisees = "*";
if (process.env.CORS_ORIGINS && process.env.CORS_ORIGINS !== "*") {
  originesAutorisees = process.env.CORS_ORIGINS.split(",");
}
app.use(cors({ origin: originesAutorisees }));

// Lit le corps des requêtes JSON et le range dans req.body.
// 2 Mo au plus : assez pour l'import CSV de plusieurs milliers d'étudiants (le défaut, 100 Ko, n'y suffit pas).
app.use(express.json({ limit: "2mb" }));

// ===================== ROUTES =====================

// Santé : (premier test Postman)
app.get("/api/sante", async (req, res, next) => {
  try {
    await db.query("SELECT 1");
    res.json({ success: true, data: { serveur: "ok", base: "ok" } });
  } catch (err) {
    next(err);
  }
});

// Les routes
app.use("/api/auth", require("./routes/auth"));
app.use("/api/entreprises", require("./routes/entreprises"));
app.use("/api/stages", require("./routes/stages"));
app.use("/api/documents", require("./routes/documents"));
app.use("/api/jalons", require("./routes/jalons"));
app.use("/api/visites", require("./routes/visites"));
app.use("/api/conventions", require("./routes/conventions"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/utilisateurs", require("./routes/utilisateurs"));
app.use("/api/criteres", require("./routes/criteres"));
app.use("/api/evaluations", require("./routes/evaluations"));
app.use("/api/salles", require("./routes/salles"));
app.use("/api/departements", require("./routes/departements"));
app.use("/api/indicateurs", require("./routes/indicateurs"));
app.use("/api/soutenances", require("./routes/soutenances"));
app.use("/api/campagnes", require("./routes/campagnes"));
app.use("/api/candidatures", require("./routes/candidatures"));

// ===================== PAGES DU NAVIGATEUR =====================

// Les pages, le CSS et le JavaScript du front sont servis tels quels depuis public/.
// SEUL public/ est servi : uploads/ (les fichiers déposés) ne l'est jamais, on y accède par l'API avec contrôle d'accès.
app.use(express.static(path.join(__dirname, "../public")));

// L'adresse du site sans page (http://localhost:3000/) mène à la connexion
app.get("/", (req, res) => {
  res.redirect("/login.html");
});

// ===================== FIN DE CHAÎNE =====================

// Aucune route n'a répondu : l'adresse n'existe pas
app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    error: { code: "INTROUVABLE", message: "Cette adresse n'existe pas." },
  });
});

// Gestion des erreurs non gerées par les routes
app.use(gererErreurs);

// ===================== DÉMARRAGE =====================

// Les tests, eux, importent « app » sans ouvrir de port, et sans lancer les rappels automatiques.
if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Serveur démarré sur http://localhost:${port}`);
    // Le rappel « échéance proche » : maintenant, puis toutes les 24 heures
    require("./services/rappels").demarrerRappelsAutomatiques();
  });
}

module.exports = app;
