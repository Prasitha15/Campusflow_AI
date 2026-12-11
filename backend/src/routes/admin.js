const router = require('express').Router();
const bcrypt = require('bcrypt');
const { query, one, exec } = require('../db/pool');
const { authenticate, requireRole } = require('../middleware/auth');
const controller = require('../workflow/controller');
const worker = require('../workflow/worker');
const ollama = require('../ai/ollama');
const { PERMISSIONS } = require('../workflow/tools');

router.use(authenticate, requireRole('admin'));
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.get('/analytics', wrap(async (req, res) => {
  const [byStatus, byCategory, byDept, daily, timing, approvals, totals] = await Promise.all([
    query('SELECT status, COUNT(*) n FROM requests GROUP BY status'),
    query('SELECT COALESCE(category,"unclassified") category, COUNT(*) n FROM requests GROUP BY category ORDER BY n DESC'),
    query('SELECT COALESCE(d.name,"Unrouted") department, COUNT(*) n, SUM(r.status="pending_approval") pending FROM requests r LEFT JOIN departments d ON d.id=r.department_id GROUP BY d.name ORDER BY n DESC'),
    query(`SELECT DATE(created_at) day, COUNT(*) submitted, SUM(status IN ('completed','rejected')) resolved FROM requests WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY) GROUP BY DATE(created_at) ORDER BY day`),
    one("SELECT AVG(TIMESTAMPDIFF(MINUTE, created_at, completed_at)) AS avg_minutes FROM requests WHERE completed_at IS NOT NULL"),
    query('SELECT status, COUNT(*) n FROM approvals GROUP BY status'),
    one(`SELECT COUNT(*) total, SUM(security_flag) flagged, SUM(is_synthetic) synthetic FROM requests`),
  ]);
  const needClar = (await one('SELECT COUNT(DISTINCT request_id) n FROM clarifications')).n;
  res.json({ byStatus, byCategory, byDept, daily, avgResolutionMinutes: timing.avg_minutes === null ? null : Math.round(timing.avg_minutes),
    approvals, totals: { total: totals.total, flagged: Number(totals.flagged || 0), synthetic: Number(totals.synthetic || 0) }, clarificationRequests: needClar });
}));

router.get('/agents', wrap(async (req, res) => {
  const stats = await query(
    `SELECT agent, COUNT(*) total, SUM(status='success') success, SUM(status='failure') failure, SUM(status='denied') denied, SUM(status='flagged') flagged,
            ROUND(AVG(duration_ms)) avg_ms, MAX(created_at) last_active FROM audit_logs GROUP BY agent`);
  const tools = await query('SELECT agent, SUM(allowed=1) allowed, SUM(allowed=0) denied FROM tool_calls GROUP BY agent');
  const runs = await query('SELECT status, COUNT(*) n FROM workflow_runs GROUP BY status');
  const recentDenied = await query("SELECT id, agent, action, decision_summary, created_at FROM audit_logs WHERE status IN ('denied','flagged') ORDER BY id DESC LIMIT 10");
  const agents = ['classification', 'verification', 'routing', 'approval', 'document', 'notification', 'workflow_controller'].map((name) => ({
    name, permissions: PERMISSIONS[name] || [],
    ...(stats.find((s) => s.agent === name) || { total: 0, success: 0, failure: 0, denied: 0, flagged: 0, avg_ms: null, last_active: null }),
    toolCalls: tools.find((t) => t.agent === name) || { allowed: 0, denied: 0 },
  }));
  res.json({ agents, runs, worker: worker.status(), ollama: await ollama.health(), recentDenied });
}));

router.get('/audit', wrap(async (req, res) => {
  const where = ['1=1']; const params = [];
  for (const k of ['agent', 'status']) if (req.query[k]) { where.push(`a.${k}=?`); params.push(req.query[k]); }
  if (req.query.request_id) { where.push('a.request_id=?'); params.push(req.query.request_id); }
  if (req.query.q) { where.push('a.decision_summary LIKE ?'); params.push(`%${req.query.q}%`); }
  const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);
  const rows = await query(
    `SELECT a.id, a.request_id, r.ref_no, a.agent, a.action, a.status, a.decision_summary, a.input_summary, a.duration_ms, a.is_synthetic, a.created_at, u.name AS actor
     FROM audit_logs a LEFT JOIN requests r ON r.id=a.request_id LEFT JOIN users u ON u.id=a.actor_user_id
     WHERE ${where.join(' AND ')} ORDER BY a.id DESC LIMIT ?`, [...params, limit]);
  res.json({ logs: rows });
}));

router.get('/workflows', wrap(async (req, res) => {
  const rows = await query(
    `SELECT w.id, w.request_id, r.ref_no, r.title, w.status, w.current_stage, w.pause_reason, w.attempts, w.last_error, w.updated_at,
            (SELECT COUNT(*) FROM workflow_checkpoints c WHERE c.run_id=w.id) AS checkpoints
     FROM workflow_runs w JOIN requests r ON r.id=w.request_id ORDER BY w.updated_at DESC LIMIT 100`);
  res.json({ workflows: rows });
}));
router.post('/workflows/:id/retry', wrap(async (req, res) => { await controller.retryRun(parseInt(req.params.id, 10), req.user); res.json({ ok: true }); }));

router.get('/users', wrap(async (req, res) => {
  res.json({
    users: await query('SELECT u.id, u.name, u.email, u.role, u.is_active, u.roll_no, d.name AS department_name, u.created_at FROM users u LEFT JOIN departments d ON d.id=u.department_id ORDER BY u.role, u.name'),
    departments: await query('SELECT id, code, name FROM departments ORDER BY name'),
  });
}));
router.post('/users', wrap(async (req, res) => {
  const { name, email, password, role, department_id } = req.body || {};
  if (!name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '') || (password || '').length < 8) return res.status(400).json({ error: 'Name, valid email and password (8+ chars) required' });
  if (!['staff', 'admin'].includes(role)) return res.status(400).json({ error: 'Role must be staff or admin' });
  if (role === 'staff' && !(await one('SELECT id FROM departments WHERE id=?', [department_id]))) return res.status(400).json({ error: 'Staff need a valid department' });
  if (await one('SELECT id FROM users WHERE email=?', [email.toLowerCase()])) return res.status(409).json({ error: 'Email already registered' });
  const r = await exec('INSERT INTO users (name,email,password_hash,role,department_id) VALUES (?,?,?,?,?)',
    [name.trim(), email.toLowerCase(), await bcrypt.hash(password, 10), role, role === 'staff' ? department_id : null]);
  res.status(201).json({ id: r.insertId });
}));
router.patch('/users/:id/active', wrap(async (req, res) => {
  if (parseInt(req.params.id, 10) === req.user.id) return res.status(400).json({ error: 'You cannot deactivate yourself' });
  await exec('UPDATE users SET is_active=? WHERE id=?', [req.body?.active ? 1 : 0, req.params.id]);
  res.json({ ok: true });
}));

module.exports = router;
