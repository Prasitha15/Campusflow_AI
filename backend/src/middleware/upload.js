const multer = require('multer');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const config = require('../config');

fs.mkdirSync(config.uploadDir, { recursive: true });
const ALLOWED = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg' };

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + (ALLOWED[file.mimetype] || '')),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (req, file, cb) => (ALLOWED[file.mimetype] ? cb(null, true) : cb(Object.assign(new Error('Only PDF, PNG and JPG files up to 5 MB are allowed'), { status: 400 }))),
});

/** doc_types come as repeated form fields aligned with the files. */
function docTypesFrom(body, n) {
  const arr = [].concat(body.doc_types || []).map((t) => (/^[a-z_]{2,40}$/.test(String(t)) ? String(t) : 'other'));
  return Array.from({ length: n }, (_, i) => arr[i] || 'other');
}
module.exports = { upload, docTypesFrom, path };
