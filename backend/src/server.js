const config = require('./config');
const app = require('./app');
const worker = require('./workflow/worker');
const { pool } = require('./db/pool');

(async () => {
  try { await pool.query('SELECT 1'); } catch (e) {
    console.error(`Cannot connect to MySQL (${config.db.host}:${config.db.port}, db "${config.db.database}"): ${e.message}\nRun "npm run db:init" first and check backend/.env`);
    process.exit(1);
  }
  if (config.jwtSecret === 'dev-only-secret-change-me') console.warn('[warn] JWT_SECRET not set - using insecure development default');
  app.listen(config.port, () => console.log(`CampusFlow API listening on http://localhost:${config.port}`));
  await worker.start();
})();
