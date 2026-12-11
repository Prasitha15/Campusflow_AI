// Creates the database (if needed) and applies schema.sql. Use --drop to start from scratch.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../config');

(async () => {
  const { database, ...conn } = config.db;
  const c = await mysql.createConnection({ ...conn, multipleStatements: true });
  if (process.argv.includes('--drop')) {
    await c.query(`DROP DATABASE IF EXISTS \`${database}\``);
    console.log(`Dropped database ${database}`);
  }
  await c.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await c.query(`USE \`${database}\``);
  await c.query(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'database', 'schema.sql'), 'utf8'));
  console.log(`Schema applied to database "${database}".`);
  await c.end();
})().catch((e) => { console.error('db:init failed:', e.message); process.exit(1); });
