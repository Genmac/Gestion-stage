// src/config/db.js
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env')});
const { Pool, types } = require('pg');

// Les colonnes DATE (date_acceptation, date_debut, date_limite…) : PostgreSQL les envoie en texte « 2026-11-20 ».
// Par défaut, pg en fait un objet Date à minuit heure locale, que res.json réécrit en heure UTC :
// sur un serveur réglé en UTC+1, le 20 novembre deviendrait « 2026-11-19T23:00:00.000Z », la veille.
// On garde donc le texte tel quel. 1082 est le numéro du type DATE dans PostgreSQL.
// (Les colonnes TIMESTAMP, comme created_at, ne sont pas concernées : ce sont de vrais instants.)
const TYPE_DATE = 1082;
types.setTypeParser(TYPE_DATE, function (texte) {
  return texte;
});

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});


module.exports = {
  query: (text, params) => pool.query(text, params),
  getTransactionClient: async () => {
    const client = await pool.connect();
    return client;
  },
  pool,
};