const mysql = require('mysql2/promise');
const config = require('../config');

const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
});

async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}
async function one(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}
/** Runs INSERT/UPDATE/DELETE and returns the result header (insertId, affectedRows). */
async function exec(sql, params = []) {
  const [res] = await pool.query(sql, params);
  return res;
}
/** MySQL returns parsed JSON, MariaDB returns strings: normalise both. */
function parseJson(v, fallback = null) {
  if (v === null || v === undefined) return fallback;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return fallback; }
}

module.exports = { pool, query, one, exec, parseJson };
