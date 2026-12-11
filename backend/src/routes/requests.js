const router = require('express').Router();
const path = require('path');
const fs = require('fs');
const { query, one, parseJson } = require('../db/pool');
const config = require('../config');
const { authenticate, requireRole } = require('../middleware/auth');
const { upload, docTypesFrom } = require('../middleware/upload');
const controller = require('../workflow/controller');
const { loadRequest } = require('../workflow/tools');

router.use(authenticate);

/** SQL scope restricting which requests a user can see. */
function scope(user, alias = 'r') {
  if (user.role === 'student') return { sql: `${alias}.student_id = ?`, params: [user.id] };
  if (user.role === 'staff') return { sql: `${alias}.department_id = ?`, params: [user.department_id] };
  return { sql: '1=1', params: [] };
}
function canAccess(user, r) {
  if (!r) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'student') return r.student_id === user.id;
  return !!r.department_id && r.department_id === user.department_id;
}
async function getAccessible(req, res) {
  const r = await loadRequest(parseInt(req.params.id, 10));
  if (!r || !canAccess(req.user, r)) { res.status(404).json({ error: 'Request not found' }); return null; }
  return r;
}
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.post('/', requireRole('student'), upload.array('files', 5), wrap(async (req, res) => {
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();
  if (title.length < 4 || title.length > 200) return res.status(400).json({ error: 'Title must be 4-200 characters' });
  if (description.length < 10 || description.length > 4000) return res.status(400).json({ error: 'Description must be 10-4000 characters' });
  const files = req.files || [];
  const id = await controller.submitRequest({ student: req.user, title, description, files, docTypes: docTypesFrom(req.body, files.length) });
  res.status(201).json({ id });
}));

router.get('/stats', wrap(async (req, res) => {
  const sc = scope(req.user);
  const rows = await query(`SELECT r.status, COUNT(*) AS n FROM requests r WHERE ${sc.sql} GROUP BY r.status`, sc.params);
  const byStatus = Object.fromEntries(rows.map((x) => [x.status, x.n]));
  const total = rows.reduce((a, x) => a + x.n, 0);
  const extra = { total, byStatus };
  if (req.user.role === 'staff') {
    extra.myAssigned = (await one("SELECT COUNT(*) n FROM requests WHERE assigned_staff_id=? AND status='pending_approval'", [req.user.id])).n;
    extra.decidedByMe = (await one('SELECT COUNT(*) n FROM approvals WHERE decided_by=?', [req.user.id])).n;
  }
  if (req.user.role === 'student') {
    extra.unread = (await one('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND is_read=0', [req.user.id])).n;
  }
  res.json(extra);
}));

router.get('/', wrap(async (req, res) => {
  const sc = scope(req.user);
  const where = [sc.sql]; const params = [...sc.params];
  if (req.query.status) { where.push('r.status=?'); params.push(req.query.status); }
  if (req.query.category) { where.push('r.category=?'); params.push(req.query.category); }
  if (req.query.q) { where.push('(r.title LIKE ? OR r.ref_no LIKE ?)'); params.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  const rows = await query(
    `SELECT r.id, r.ref_no, r.title, r.category, r.urgency, r.status, r.security_flag, r.created_at, r.updated_at, r.completed_at,
            s.name AS student_name, d.name AS department_name, a.name AS assigned_staff_name
     FROM requests r JOIN users s ON s.id=r.student_id LEFT JOIN departments d ON d.id=r.department_id LEFT JOIN users a ON a.id=r.assigned_staff_id
     WHERE ${where.join(' AND ')} ORDER BY r.created_at DESC LIMIT 300`, params);
  if (req.user.role === 'student') rows.forEach((r) => delete r.security_flag);
  res.json({ requests: rows });
}));

router.get('/types', wrap(async (req, res) => {
  const rows = await query('SELECT slug, label, description, required_fields, required_documents FROM request_types ORDER BY id');
  res.json({ types: rows.map((t) => ({ ...t, required_fields: parseJson(t.required_fields, []), required_documents: parseJson(t.required_documents, []) })) });
}));

router.get('/:id', wrap(async (req, res) => {
  const r = await getAccessible(req, res); if (!r) return;
  const isStudent = req.user.role === 'student';
  const [docs, generated, approval, clar, run, checkpoints, audit, dept, assignee] = await Promise.all([
    query('SELECT id, doc_type, original_name, mime, size, created_at FROM request_documents WHERE request_id=? ORDER BY id', [r.id]),
    query('SELECT id, title, file_name, created_at FROM generated_documents WHERE request_id=? ORDER BY id', [r.id]),
    one(`SELECT a.id, a.status, a.remarks, a.decided_at, a.created_at, u.name AS decided_by_name FROM approvals a LEFT JOIN users u ON u.id=a.decided_by WHERE a.request_id=? ORDER BY a.id DESC LIMIT 1`, [r.id]),
    query('SELECT id, source, items, message, status, response, created_at, answered_at FROM clarifications WHERE request_id=? ORDER BY id', [r.id]),
    controller.runForRequest(r.id),
    query('SELECT stage, next_stage, created_at FROM workflow_checkpoints WHERE request_id=? ORDER BY id', [r.id]),
    query('SELECT agent, action, status, decision_summary, duration_ms, is_synthetic, created_at FROM audit_logs WHERE request_id=? ORDER BY id', [r.id]),
    r.department_id ? one('SELECT name FROM departments WHERE id=?', [r.department_id]) : null,
    r.assigned_staff_id ? one('SELECT name FROM users WHERE id=?', [r.assigned_staff_id]) : null,
  ]);
  const out = {
    request: { id: r.id, ref_no: r.ref_no, title: r.title, description: r.description, category: r.category, urgency: r.urgency, status: r.status,
      ai_summary: r.ai_summary, ai_confidence: r.ai_confidence, extracted_fields: r.extracted_fields, student_name: r.student_name, student_email: r.student_email,
      roll_no: r.roll_no, program: r.program, year_of_study: r.year_of_study, department_name: dept?.name || null, assigned_staff_name: assignee?.name || null,
      created_at: r.created_at, completed_at: r.completed_at, is_synthetic: r.is_synthetic },
    documents: docs, generated, approval,
    clarifications: clar.map((c) => ({ ...c, items: parseJson(c.items, []), response: parseJson(c.response, null) })),
    workflow: run ? { status: run.status, stage: run.current_stage, pause_reason: run.pause_reason, attempts: run.attempts, last_error: isStudent ? null : run.last_error, checkpoints } : null,
  };
  if (isStudent) {
    out.timeline = audit.filter((a) => a.agent !== 'workflow_controller' || a.action === 'request_submitted').map((a) => ({ agent: a.agent, action: a.action, status: 'success', created_at: a.created_at }));
  } else {
    out.request.security_flag = r.security_flag;
    out.timeline = audit;
  }
  res.json(out);
}));

router.post('/:id/clarify', requireRole('student'), upload.array('files', 5), wrap(async (req, res) => {
  const r = await getAccessible(req, res); if (!r) return;
  let fields = req.body.fields;
  if (typeof fields === 'string') fields = parseJson(fields, {});
  const files = req.files || [];
  await controller.answerClarification({ request: r, student: req.user, fields: fields || {}, files, docTypes: docTypesFrom(req.body, files.length) });
  res.json({ ok: true });
}));

router.post('/:id/decision', requireRole('staff', 'admin'), wrap(async (req, res) => {
  const r = await getAccessible(req, res); if (!r) return;
  const { decision, remarks } = req.body || {};
  if (!['approved', 'rejected', 'clarify'].includes(decision)) return res.status(400).json({ error: 'decision must be approved, rejected or clarify' });
  if (['rejected', 'clarify'].includes(decision) && !String(remarks || '').trim()) return res.status(400).json({ error: 'Remarks are required to reject or request clarification' });
  await controller.submitDecision({ actor: req.user, request: r, decision, remarks });
  res.json({ ok: true });
}));

router.get('/:id/documents/:docId/download', wrap(async (req, res) => {
  const r = await getAccessible(req, res); if (!r) return;
  const d = await one('SELECT * FROM request_documents WHERE id=? AND request_id=?', [req.params.docId, r.id]);
  const p = d && path.join(config.uploadDir, path.basename(d.stored_name));
  if (!d || !fs.existsSync(p)) return res.status(404).json({ error: 'File not found (synthetic demo records have no attachment file)' });
  res.download(p, d.original_name);
}));

router.get('/:id/generated/:genId/download', wrap(async (req, res) => {
  const r = await getAccessible(req, res); if (!r) return;
  const g = await one('SELECT * FROM generated_documents WHERE id=? AND request_id=?', [req.params.genId, r.id]);
  const p = g && path.join(config.generatedDir, path.basename(g.file_name));
  if (!g || !fs.existsSync(p)) return res.status(404).json({ error: 'File not found' });
  res.download(p, g.file_name);
}));

module.exports = router;
