require('dotenv').config();
const path = require('path');
const int = (v, d) => (v !== undefined && v !== '' ? parseInt(v, 10) : d);

module.exports = {
  port: int(process.env.PORT, 5000),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: int(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'campusflow',
  },
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  ollama: {
    url: (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, ''),
    model: process.env.OLLAMA_MODEL || 'qwen2.5:3b',
    timeoutMs: int(process.env.OLLAMA_TIMEOUT_MS, 120000),
  },
  worker: {
    pollMs: int(process.env.WORKER_POLL_MS, 2000),
    concurrency: int(process.env.WORKER_CONCURRENCY, 2),
    maxAttempts: int(process.env.MAX_STAGE_ATTEMPTS, 3),
  },
  uploadDir: path.join(__dirname, '..', 'storage', 'uploads'),
  generatedDir: path.join(__dirname, '..', 'storage', 'generated'),
};
