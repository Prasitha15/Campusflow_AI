/**
 * Central workflow controller.
 * Submission -> Classification -> Verification -> Routing -> Human Approval -> PDF -> Notification -> Completion.
 * - Executes one stage at a time through the six independent agents.
 * - Saves a checkpoint (DB) after every stage so runs survive crashes/restarts.
 * - Pauses for clarification/approval and resumes when a human acts.
 */
const { one, query, exec, parseJson } = require('../db/pool');
const config = require('../config');
const audit = require('./audit');
const { toolbox, loadRequest } = require('./tools');
const { sanitizeText, scanText } = require('../utils/security');

const AGENTS = {
  classification: require('../agents/classificationAgent'),
  verification: require('../agents/verificationAgent'),
  routing: require('../agents/routingAgent'),
  approval: require('../agents/approvalAgent'),
  document: require('../agents/documentAgent'),
  notification: require('../agents/notificationAgent'),
};
const notifier = AGENTS.notification;

async function getRun(id) { return one('SELECT * FROM workflow_runs WHERE id=?', [id]); }
async function runForRequest(requestId) { return one('SELECT * FROM workflow_runs WHERE request_id=?', [requestId]); }

async function dispatchEvents(request, events = []) {
  const fresh = await loadRequest(request.id);
  const tools = toolbox('notification', { requestId: request.id });
  for (const ev of events) {
    try {
      const n = await notifier.send(tools, fresh, ev.type, ev.detail);
      await audit.log({ requestId: request.id, agent: 'notification', action: `notify_${ev.type}`, summary: `Sent "${ev.type}" notification to ${n} recipient(s).` });
    } catch (e) {
      await audit.log({ requestId: request.id, agent: 'notification', action: `notify_${ev.type}`, status: 'failure', summary: e.message });
    }
  }
}

/** Create a request + its workflow run (queued). Returns the request id. */
async function submitRequest({ student, title, description, files = [], docTypes = [] }) {
  const sc = scanText(`${title}\n${description}`);
  const res = await exec('INSERT INTO requests (student_id, title, description, status, security_flag) VALUES (?,?,?,?,?)',
    [student.id, title, description, 'submitted', sc.flagged ? 1 : 0]);
  const id = res.insertId;
  const ref = `CF-${new Date().getFullYear()}-${String(id).padStart(5, '0')}`;
  await exec('UPDATE requests SET ref_no=? WHERE id=?', [ref, id]);
  for (let i = 0; i < files.length; i++) {
    await exec('INSERT INTO request_documents (request_id, doc_type, original_name, stored_name, mime, size, uploaded_by) VALUES (?,?,?,?,?,?,?)',
      [id, docTypes[i] || 'other', files[i].originalname.slice(0, 250), files[i].filename, files[i].mimetype, files[i].size, student.id]);
  }
  const run = await exec("INSERT INTO workflow_runs (request_id, status, current_stage) VALUES (?, 'queued', 'classification')", [id]);
  await audit.log({ requestId: id, runId: run.insertId, agent: 'workflow_controller', action: 'request_submitted', actorId: student.id,
    summary: `Student ${student.name} submitted "${title}" with ${files.length} attachment(s). Workflow queued.` });
  await dispatchEvents({ id }, [{ type: 'submitted' }]);
  return id;
}

/** Student answers an open clarification. Merges data, then resumes the paused workflow. */
async function answerClarification({ request, student, fields = {}, files = [], docTypes = [] }) {
  const clar = await one("SELECT * FROM clarifications WHERE request_id=? AND status='open' ORDER BY id DESC LIMIT 1", [request.id]);
  const run = await runForRequest(request.id);
  if (!clar || !run || run.status !== 'paused' || run.pause_reason !== 'clarification') {
    const e = new Error('No open clarification for this request'); e.status = 409; throw e;
  }
  const items = parseJson(clar.items, []);
  const response = {}; const merged = { ...(request.extracted_fields || {}) }; const profile = {};
  let flagged = false;
  for (const it of items) {
    if (it.type === 'document') continue;
    const raw = String(fields[it.key] ?? '').trim();
    if (!raw) continue;
    const s = sanitizeText(raw, 500);
    if (s.flagged) flagged = true;
    response[it.key] = s.text;
    if (it.type === 'profile') profile[it.key] = s.text;
    else if (it.key !== 'staff_response') merged[it.key] = s.text;
  }
  if (!Object.keys(response).length && !files.length) { const e = new Error('Provide the requested information or upload the requested documents'); e.status = 400; throw e; }

  if (profile.year_of_study) profile.year_of_study = parseInt(profile.year_of_study, 10) || null;
  for (const [k, v] of Object.entries(profile)) {
    if (['roll_no', 'program', 'year_of_study'].includes(k)) await exec(`UPDATE users SET ${k}=? WHERE id=?`, [v, student.id]);
  }
  for (let i = 0; i < files.length; i++) {
    await exec('INSERT INTO request_documents (request_id, doc_type, original_name, stored_name, mime, size, uploaded_by) VALUES (?,?,?,?,?,?,?)',
      [request.id, docTypes[i] || 'other', files[i].originalname.slice(0, 250), files[i].filename, files[i].mimetype, files[i].size, student.id]);
    response[`file_${i}`] = `${docTypes[i] || 'other'}: ${files[i].originalname}`;
  }
  await exec('UPDATE requests SET extracted_fields=? WHERE id=?', [JSON.stringify(merged), request.id]);

  const tools = toolbox('workflow_controller', { requestId: request.id });
  await tools.call('clarification.answer', { id: clar.id, response });
  await tools.call('request.setStatus', { id: request.id, status: 'processing' });
  if (flagged) await tools.call('request.flagSecurity', { id: request.id });
  await audit.log({ requestId: request.id, runId: run.id, agent: 'workflow_controller', action: 'clarification_answered', actorId: student.id,
    status: flagged ? 'flagged' : 'success',
    summary: `Student answered clarification (${Object.keys(response).join(', ')}). Resuming at stage "${run.current_stage}".${flagged ? ' Injection patterns neutralised.' : ''}` });
  await tools.call('workflow.resume', { runId: run.id });
  await dispatchEvents(request, [{ type: 'clarification_answered' }, ...(flagged ? [{ type: 'security_flag', detail: 'clarification response' }] : [])]);
}

/** A human staff/admin decides on a pending approval. */
async function submitDecision({ actor, request, decision, remarks }) {
  const run = await runForRequest(request.id);
  const approval = await one("SELECT * FROM approvals WHERE request_id=? AND status='pending' ORDER BY id DESC LIMIT 1", [request.id]);
  if (!run || run.status !== 'paused' || run.pause_reason !== 'approval' || !approval) {
    const e = new Error('Request is not awaiting approval'); e.status = 409; throw e;
  }
  const clean = remarks ? sanitizeText(remarks, 1000).text : null;
  const tools = toolbox('approval', { requestId: request.id, actor: { type: 'human', id: actor.id, role: actor.role, departmentId: actor.department_id } });
  const t0 = Date.now();
  try {
    await AGENTS.approval.recordDecision({ actor, request, run, approvalId: approval.id, decision, remarks: clean }, tools);
  } catch (e) {
    if (e.code === 'TOOL_DENIED') { e.status = 403; }
    throw e;
  }
  await audit.log({ requestId: request.id, runId: run.id, agent: 'approval', action: `human_${decision}`, actorId: actor.id, durationMs: Date.now() - t0,
    summary: `${actor.name} (${actor.role}) recorded decision "${decision}"${clean ? ` with remarks: ${clean.slice(0, 200)}` : ''}. ${decision === 'clarify' ? 'Workflow stays paused awaiting student.' : 'Workflow resumed.'}` });
  await dispatchEvents(request, decision === 'clarify' ? [{ type: 'staff_clarification' }] : []);
}

async function finishRun(run, request) {
  await exec("UPDATE workflow_runs SET status='completed', finished_at=NOW() WHERE id=?", [run.id]);
  await exec('UPDATE requests SET completed_at=COALESCE(completed_at, NOW()) WHERE id=?', [request.id]);
}

async function failRun(run, request, err, attempts) {
  const terminal = attempts >= config.worker.maxAttempts;
  const msg = String(err.message || err).slice(0, 480);
  if (terminal) {
    await exec("UPDATE workflow_runs SET status='failed', attempts=?, last_error=?, finished_at=NOW() WHERE id=?", [attempts, msg, run.id]);
    await toolbox('workflow_controller', { requestId: request.id }).call('request.setStatus', { id: request.id, status: 'failed' }).catch(() => {});
    await dispatchEvents(request, [{ type: 'workflow_failed', detail: msg }]);
  } else {
    const delay = 5 * attempts;
    await exec("UPDATE workflow_runs SET status='queued', attempts=?, last_error=?, run_after=DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE id=?", [attempts, msg, delay, run.id]);
  }
  await audit.log({ requestId: request.id, runId: run.id, agent: 'workflow_controller', action: terminal ? 'run_failed' : 'stage_retry_scheduled', status: 'failure',
    summary: `${terminal ? 'Gave up' : 'Will retry'} after error at stage "${run.current_stage}" (attempt ${attempts}/${config.worker.maxAttempts}): ${msg}` });
}

/** Runs a claimed workflow (status already 'running') until it pauses, completes or fails. */
async function executeRun(runId) {
  let run = await getRun(runId);
  while (run && run.status === 'running') {
    const agent = AGENTS[run.current_stage];
    const request = await loadRequest(run.request_id);
    const t0 = Date.now();
    let outcome;
    try {
      outcome = await agent.run({ request, run }, toolbox(agent.name, { requestId: request.id }));
    } catch (err) {
      await audit.log({ requestId: request.id, runId: run.id, agent: agent.name, action: `stage_${run.current_stage}`, status: err.code === 'TOOL_DENIED' ? 'denied' : 'failure',
        summary: err.message, durationMs: Date.now() - t0 });
      await failRun(run, request, err, run.attempts + 1);
      return;
    }
    const duration = Date.now() - t0;
    await audit.log({ requestId: request.id, runId: run.id, agent: agent.name, action: `stage_${run.current_stage}`, status: outcome.auditStatus || 'success',
      summary: outcome.summary, input: `${request.ref_no}: ${request.title}`, output: outcome.state, durationMs: duration });
    await exec('INSERT INTO workflow_checkpoints (run_id, request_id, stage, next_stage, state) VALUES (?,?,?,?,?)',
      [run.id, request.id, run.current_stage, outcome.next || (outcome.paused ? run.current_stage : 'done'), JSON.stringify(outcome.state || {})]);
    await dispatchEvents(request, outcome.events);

    if (outcome.paused) return;                                  // agent already paused the run in DB
    if (outcome.done) { await finishRun(run, request); return; }
    await exec('UPDATE workflow_runs SET current_stage=?, attempts=0, last_error=NULL WHERE id=?', [outcome.next, run.id]);
    run = await getRun(runId);
  }
}

/** Admin: re-queue a failed run from its last checkpoint stage. */
async function retryRun(runId, actor) {
  const run = await getRun(runId);
  if (!run || run.status !== 'failed') { const e = new Error('Only failed workflows can be retried'); e.status = 409; throw e; }
  await exec("UPDATE workflow_runs SET status='queued', attempts=0, last_error=NULL, finished_at=NULL, run_after=NOW() WHERE id=?", [runId]);
  await exec("UPDATE requests SET status='processing' WHERE id=?", [run.request_id]);
  await audit.log({ requestId: run.request_id, runId, agent: 'workflow_controller', action: 'run_retried', actorId: actor.id,
    summary: `${actor.name} re-queued failed workflow from stage "${run.current_stage}".` });
}

module.exports = { submitRequest, answerClarification, submitDecision, executeRun, retryRun, runForRequest, getRun, AGENTS };
