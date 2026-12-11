const router = require('express').Router();
const bcrypt = require('bcrypt');
const { one, exec } = require('../db/pool');
const { sign, authenticate } = require('../middleware/auth');

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const pub = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, department_id: u.department_id, roll_no: u.roll_no, program: u.program, year_of_study: u.year_of_study });

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password, roll_no, program, year_of_study } = req.body || {};
    if (!name?.trim() || !emailRe.test(email || '') || (password || '').length < 8) return res.status(400).json({ error: 'Name, valid email and a password of at least 8 characters are required' });
    if (await one('SELECT id FROM users WHERE email=?', [email.toLowerCase()])) return res.status(409).json({ error: 'Email already registered' });
    const hash = await bcrypt.hash(password, 10);
    const yr = parseInt(year_of_study, 10);
    const r = await exec("INSERT INTO users (name,email,password_hash,role,roll_no,program,year_of_study) VALUES (?,?,?,'student',?,?,?)",
      [name.trim().slice(0, 100), email.toLowerCase(), hash, roll_no?.trim() || null, program?.trim() || null, yr >= 1 && yr <= 8 ? yr : null]);
    const u = await one('SELECT * FROM users WHERE id=?', [r.insertId]);
    res.status(201).json({ token: sign(u), user: pub(u) });
  } catch (e) { next(e); }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const u = await one('SELECT * FROM users WHERE email=?', [String(email || '').toLowerCase()]);
    const ok = u && u.is_active && (await bcrypt.compare(String(password || ''), u.password_hash));
    if (!ok) return res.status(401).json({ error: 'Invalid email or password' });
    res.json({ token: sign(u), user: pub(u) });
  } catch (e) { next(e); }
});

router.get('/me', authenticate, (req, res) => res.json({ user: pub(req.user) }));

router.put('/me', authenticate, async (req, res, next) => {
  try {
    if (req.user.role !== 'student') return res.status(403).json({ error: 'Only students edit profile here' });
    const { roll_no, program, year_of_study } = req.body || {};
    const yr = parseInt(year_of_study, 10);
    await exec('UPDATE users SET roll_no=?, program=?, year_of_study=? WHERE id=?', [roll_no?.trim() || null, program?.trim() || null, yr >= 1 && yr <= 8 ? yr : null, req.user.id]);
    res.json({ user: pub(await one('SELECT * FROM users WHERE id=?', [req.user.id])) });
  } catch (e) { next(e); }
});

module.exports = router;
