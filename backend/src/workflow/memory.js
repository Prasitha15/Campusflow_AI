// Persistent agent memory stored in MySQL (table agent_memory).
const { one, exec, parseJson } = require('../db/pool');

async function get(scope, scopeId, key, fallback = null) {
  const row = await one('SELECT value FROM agent_memory WHERE scope=? AND scope_id=? AND mem_key=?', [scope, scopeId, key]);
  return row ? parseJson(row.value, fallback) : fallback;
}
async function set(scope, scopeId, key, value) {
  await exec(
    `INSERT INTO agent_memory (scope, scope_id, mem_key, value) VALUES (?,?,?,?)
     ON DUPLICATE KEY UPDATE value=VALUES(value)`, [scope, scopeId, key, JSON.stringify(value)]);
}
module.exports = { get, set };
