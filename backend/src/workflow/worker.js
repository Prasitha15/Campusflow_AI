/**
 * Background workflow worker. Polls MySQL for queued runs (durable queue, no Redis).
 * Crash recovery: on boot, runs left in 'running' are re-queued and resume from their last checkpoint stage.
 */
const { query, exec } = require('../db/pool');
const config = require('../config');
const audit = require('./audit');
const controller = require('./controller');

const active = new Set();
let timer = null; let lastPoll = null;

async function recover() {
  const stuck = await query("SELECT id, request_id, current_stage FROM workflow_runs WHERE status='running'");
  for (const r of stuck) {
    await exec("UPDATE workflow_runs SET status='queued', run_after=NOW() WHERE id=?", [r.id]);
    await audit.log({ requestId: r.request_id, runId: r.id, agent: 'workflow_controller', action: 'run_recovered',
      summary: `Server restarted mid-run. Re-queued from checkpoint stage "${r.current_stage}".` });
  }
  return stuck.length;
}

async function tick() {
  lastPoll = new Date();
  const slots = config.worker.concurrency - active.size;
  if (slots <= 0) return;
  const rows = await query("SELECT id FROM workflow_runs WHERE status='queued' AND run_after <= NOW() ORDER BY run_after, id LIMIT ?", [slots]);
  for (const { id } of rows) {
    const claim = await exec("UPDATE workflow_runs SET status='running', started_at=COALESCE(started_at, NOW()) WHERE id=? AND status='queued'", [id]);
    if (claim.affectedRows !== 1) continue; // another worker claimed it
    active.add(id);
    controller.executeRun(id)
      .catch((e) => console.error(`[worker] run ${id} crashed:`, e))
      .finally(() => active.delete(id));
  }
}

async function start() {
  const n = await recover();
  if (n) console.log(`[worker] recovered ${n} interrupted workflow(s)`);
  timer = setInterval(() => tick().catch((e) => console.error('[worker] poll error:', e.message)), config.worker.pollMs);
  console.log(`[worker] started (poll ${config.worker.pollMs}ms, concurrency ${config.worker.concurrency})`);
}
function stop() { if (timer) clearInterval(timer); }
const status = () => ({ running: !!timer, activeRuns: active.size, lastPoll });

module.exports = { start, stop, status, tick, recover };
