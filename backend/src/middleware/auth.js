const jwt = require('jsonwebtoken');
const config = require('../config');
const { one } = require('../db/pool');

const sign = (u) => jwt.sign({ sub: u.id, role: u.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

async function authenticate(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const p = jwt.verify(token, config.jwtSecret);
    // re-load the user so role changes / deactivation take effect immediately
    const user = await one('SELECT id, name, email, role, department_id, roll_no, program, year_of_study, is_active FROM users WHERE id=?', [p.sub]);
    if (!user || !user.is_active) return res.status(401).json({ error: 'Account unavailable' });
    req.user = user;
    next();
  } catch { res.status(401).json({ error: 'Invalid or expired token' }); }
}
const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Forbidden: insufficient role' });

module.exports = { sign, authenticate, requireRole };
