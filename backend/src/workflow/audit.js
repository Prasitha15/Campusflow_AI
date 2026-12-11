const { exec } = require('../db/pool');

/** Writes an audit record. Never throws: auditing must not break the workflow. */
async function log({ requestId = null, runId = null, agent, action, status = 'success', summary = null,
  input = null, output = null, durationMs = null, actorId = null, synthetic = 0 }) {
  try {
    await exec(
      `INSERT INTO audit_logs (request_id, run_id, agent, action, status, decision_summary, input_summary, output, duration_ms, actor_user_id, is_synthetic)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [requestId, runId, agent, action, status, summary && String(summary).slice(0, 1000),
        input && String(input).slice(0, 500), output ? JSON.stringify(output) : null, durationMs, actorId, synthetic]);
  } catch (e) { console.error('[audit] failed to write:', e.message); }
}
module.exports = { log };
