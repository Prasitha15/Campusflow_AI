/**
 * Centralised tool authorisation.
 * Agents never touch the database directly: they call tools through a toolbox bound to their name.
 * Every call is checked against PERMISSIONS and recorded in tool_calls. Denials are audited.
 * No agent holds 'approval.decide' - approval can only be recorded via 'approval.recordHumanDecision',
 * which additionally demands an authenticated human staff/admin actor.
 */
const { query, one, exec, parseJson } = require('../db/pool');
const ollama = require('../ai/ollama');
const memory = require('./memory');
const audit = require('./audit');
const pdf = require('../services/pdf');

const PERMISSIONS = {
  classification: ['llm.generate', 'request.read', 'requestTypes.read', 'memory.read', 'memory.write', 'request.setClassification', 'request.setStatus', 'request.flagSecurity'],
  verification: ['llm.generate', 'request.read', 'requestTypes.read', 'documents.list', 'memory.read', 'memory.write', 'request.setStatus', 'clarification.create', 'workflow.pause'],
  routing: ['request.read', 'requestTypes.read', 'staff.load', 'routing.assign', 'memory.read', 'memory.write', 'request.setStatus'],
  approval: ['request.read', 'approval.createPending', 'approval.read', 'approval.recordHumanDecision', 'request.setStatus', 'clarification.create', 'workflow.pause', 'workflow.resume', 'memory.write'],
  document: ['request.read', 'approval.read', 'pdf.generate'],
  notification: ['request.read', 'approval.read', 'notification.create', 'users.staffByDepartment', 'users.admins', 'request.setStatus'],
  workflow_controller: ['request.read', 'request.setStatus', 'workflow.resume', 'clarification.answer', 'request.flagSecurity'],
};

// Which request statuses each agent may set (approval/rejection is NEVER settable here).
const STATUS_RULES = {
  classification: ['processing'],
  verification: ['processing', 'needs_clarification'],
  routing: ['processing'],
  approval: ['pending_approval'],
  notification: ['completed'],
  workflow_controller: ['submitted', 'processing', 'failed'],
};

class ToolDeniedError extends Error {
  constructor(agent, tool, reason) { super(`Tool "${tool}" denied for agent "${agent}": ${reason}`); this.code = 'TOOL_DENIED'; }
}

const isAllowed = (agent, tool) => !!PERMISSIONS[agent] && PERMISSIONS[agent].includes(tool);

async function loadRequest(id) {
  const r = await one(
    `SELECT r.*, u.name AS student_name, u.email AS student_email, u.roll_no, u.program, u.year_of_study
     FROM requests r JOIN users u ON u.id = r.student_id WHERE r.id = ?`, [id]);
  if (r) r.extracted_fields = parseJson(r.extracted_fields, {});
  return r;
}

const TOOLS = {
  'llm.generate': (a) => ollama.chatJson(a),
  'request.read': (a) => loadRequest(a.id),
  'requestTypes.read': async () => {
    const rows = await query('SELECT t.*, d.name AS department_name FROM request_types t JOIN departments d ON d.id=t.department_id ORDER BY t.id');
    return rows.map((t) => ({ ...t, required_fields: parseJson(t.required_fields, []), required_documents: parseJson(t.required_documents, []) }));
  },
  'memory.read': (a) => memory.get(a.scope, a.scopeId, a.key, a.fallback ?? null),
  'memory.write': (a) => memory.set(a.scope, a.scopeId, a.key, a.value),
  'request.setClassification': (a) => exec(
    'UPDATE requests SET category=?, urgency=?, ai_summary=?, ai_confidence=?, extracted_fields=? WHERE id=?',
    [a.category, a.urgency, a.summary, a.confidence, JSON.stringify(a.fields || {}), a.id]),
  'request.setStatus': (a, ctx) => {
    if (!(STATUS_RULES[ctx.agent] || []).includes(a.status)) throw new ToolDeniedError(ctx.agent, 'request.setStatus', `status "${a.status}" not permitted`);
    return exec('UPDATE requests SET status=?, completed_at=IF(?="completed", NOW(), completed_at) WHERE id=?', [a.status, a.status, a.id]);
  },
  'request.flagSecurity': (a) => exec('UPDATE requests SET security_flag=1 WHERE id=?', [a.id]),
  'documents.list': (a) => query('SELECT id, doc_type, original_name FROM request_documents WHERE request_id=?', [a.requestId]),
  'clarification.create': async (a) => {
    await exec("UPDATE clarifications SET status='answered', answered_at=NOW() WHERE request_id=? AND status='open'", [a.requestId]);
    const r = await exec('INSERT INTO clarifications (request_id, source, items, message) VALUES (?,?,?,?)',
      [a.requestId, a.source, JSON.stringify(a.items), String(a.message).slice(0, 2000)]);
    return r.insertId;
  },
  'clarification.answer': async (a) => {
    await exec("UPDATE clarifications SET status='answered', response=?, answered_at=NOW() WHERE id=? AND status='open'", [JSON.stringify(a.response), a.id]);
  },
  'staff.load': (a) => query(
    `SELECT u.id, u.name, (SELECT COUNT(*) FROM requests r WHERE r.assigned_staff_id=u.id AND r.status='pending_approval') AS open_count
     FROM users u WHERE u.role='staff' AND u.is_active=1 AND u.department_id=? ORDER BY open_count, u.id`, [a.departmentId]),
  'routing.assign': (a) => exec('UPDATE requests SET department_id=?, assigned_staff_id=? WHERE id=?', [a.departmentId, a.staffId || null, a.requestId]),
  'approval.createPending': async (a) => {
    const r = await exec("INSERT INTO approvals (request_id, department_id, status) VALUES (?,?, 'pending')", [a.requestId, a.departmentId]);
    return r.insertId;
  },
  'approval.read': (a) => one(
    `SELECT a.*, u.name AS decided_by_name, u.role AS decided_by_role, d.name AS department_name
     FROM approvals a LEFT JOIN users u ON u.id=a.decided_by JOIN departments d ON d.id=a.department_id
     WHERE a.request_id=? ORDER BY a.id DESC LIMIT 1`, [a.requestId]),
  // The ONLY way an approval/rejection is recorded: requires an authenticated human actor.
  'approval.recordHumanDecision': async (a, ctx) => {
    const actor = ctx.actor;
    if (!actor || actor.type !== 'human' || !['staff', 'admin'].includes(actor.role)) throw new ToolDeniedError(ctx.agent, 'approval.recordHumanDecision', 'requires an authenticated human staff/admin actor');
    if (!['approved', 'rejected', 'clarify'].includes(a.decision)) throw new ToolDeniedError(ctx.agent, 'approval.recordHumanDecision', 'invalid decision');
    const ap = await one('SELECT * FROM approvals WHERE id=?', [a.approvalId]);
    if (!ap) throw new ToolDeniedError(ctx.agent, 'approval.recordHumanDecision', 'approval not found');
    if (actor.role === 'staff' && ap.department_id !== actor.departmentId) throw new ToolDeniedError(ctx.agent, 'approval.recordHumanDecision', 'staff may only decide for their own department');
    const res = await exec("UPDATE approvals SET status=?, decided_by=?, remarks=?, decided_at=NOW() WHERE id=? AND status='pending'",
      [a.decision, actor.id, a.remarks ? String(a.remarks).slice(0, 1000) : null, a.approvalId]);
    if (res.affectedRows !== 1) throw new ToolDeniedError(ctx.agent, 'approval.recordHumanDecision', 'approval is not pending (already decided)');
    const statusMap = { approved: 'approved', rejected: 'rejected', clarify: 'needs_clarification' };
    await exec('UPDATE requests SET status=? WHERE id=?', [statusMap[a.decision], ap.request_id]);
    return ap;
  },
  'workflow.pause': (a) => exec("UPDATE workflow_runs SET status='paused', pause_reason=?, current_stage=? WHERE id=?", [a.reason, a.resumeStage, a.runId]),
  'workflow.resume': (a) => exec("UPDATE workflow_runs SET status='queued', pause_reason=NULL, run_after=NOW(), attempts=0 WHERE id=? AND status='paused'", [a.runId]),
  'pdf.generate': async (a) => {
    const request = await loadRequest(a.requestId);
    const approval = await one('SELECT * FROM approvals WHERE id=?', [a.approvalId]);
    if (!approval || approval.status !== 'approved' || !approval.decided_by) throw new ToolDeniedError('document', 'pdf.generate', 'no human approval on record');
    const approver = await one('SELECT id, name, role FROM users WHERE id=? AND role IN ("staff","admin")', [approval.decided_by]);
    if (!approver) throw new ToolDeniedError('document', 'pdf.generate', 'approver is not authorised staff');
    const dept = await one('SELECT name FROM departments WHERE id=?', [approval.department_id]);
    const out = await pdf.generate({ request, approval, approver, departmentName: dept.name });
    const r = await exec('INSERT INTO generated_documents (request_id, approval_id, title, file_name) VALUES (?,?,?,?)', [a.requestId, a.approvalId, out.title, out.fileName]);
    return { id: r.insertId, ...out };
  },
  'notification.create': (a) => exec('INSERT INTO notifications (user_id, request_id, type, title, message) VALUES (?,?,?,?,?)',
    [a.userId, a.requestId || null, a.type, String(a.title).slice(0, 200), String(a.message).slice(0, 600)]),
  'users.staffByDepartment': (a) => query("SELECT id, name FROM users WHERE role='staff' AND is_active=1 AND department_id=?", [a.departmentId]),
  'users.admins': () => query("SELECT id, name FROM users WHERE role='admin' AND is_active=1"),
};

/** Returns a toolbox for one agent. ctx: { requestId, actor } */
function toolbox(agent, ctx = {}) {
  return {
    async call(tool, args = {}) {
      const allowed = isAllowed(agent, tool) && !!TOOLS[tool];
      exec('INSERT INTO tool_calls (agent, tool, allowed, request_id) VALUES (?,?,?,?)', [agent, tool, allowed ? 1 : 0, ctx.requestId || null]).catch(() => {});
      if (!allowed) {
        const err = new ToolDeniedError(agent, tool, 'not in agent permission list');
        await audit.log({ requestId: ctx.requestId, agent, action: 'tool_denied', status: 'denied', summary: err.message });
        throw err;
      }
      try {
        return await TOOLS[tool](args, { ...ctx, agent });
      } catch (e) {
        if (e instanceof ToolDeniedError) await audit.log({ requestId: ctx.requestId, agent, action: 'tool_denied', status: 'denied', summary: e.message, actorId: ctx.actor?.id });
        throw e;
      }
    },
  };
}

module.exports = { toolbox, PERMISSIONS, STATUS_RULES, ToolDeniedError, isAllowed, loadRequest };
