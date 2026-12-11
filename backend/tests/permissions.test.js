// Needs MySQL running (tool denials are audited). Run after `npm run db:init`.
const test = require('node:test');
const assert = require('node:assert');
const { toolbox, isAllowed, PERMISSIONS, ToolDeniedError, STATUS_RULES } = require('../src/workflow/tools');
const { pool } = require('../src/db/pool');

test.after(() => pool.end());

test('no agent is permitted to decide approvals except the approval agent (and only with a human actor)', () => {
  for (const [agent, tools] of Object.entries(PERMISSIONS)) {
    assert.ok(!tools.includes('approval.decide'), `${agent} must not have approval.decide`);
    if (agent !== 'approval') assert.ok(!tools.includes('approval.recordHumanDecision'), `${agent} must not record approvals`);
  }
});
test('no agent can set request status to approved/rejected directly', () => {
  for (const [agent, list] of Object.entries(STATUS_RULES)) {
    assert.ok(!list.includes('approved') && !list.includes('rejected'), agent);
  }
});
test('classification agent is denied approval and pdf tools', async () => {
  const tb = toolbox('classification', { requestId: null });
  await assert.rejects(() => tb.call('approval.recordHumanDecision', { approvalId: 1, decision: 'approved' }), ToolDeniedError);
  await assert.rejects(() => tb.call('pdf.generate', { requestId: 1, approvalId: 1 }), ToolDeniedError);
  assert.strictEqual(isAllowed('classification', 'llm.generate'), true);
});
test('approval agent cannot record a decision without a human actor', async () => {
  await assert.rejects(() => toolbox('approval', {}).call('approval.recordHumanDecision', { approvalId: 1, decision: 'approved' }), /human/);
  await assert.rejects(() => toolbox('approval', { actor: { type: 'agent', role: 'staff' } }).call('approval.recordHumanDecision', { approvalId: 1, decision: 'approved' }), /human/);
  await assert.rejects(() => toolbox('approval', { actor: { type: 'human', role: 'student', id: 1 } }).call('approval.recordHumanDecision', { approvalId: 1, decision: 'approved' }), /human/);
});
test('agents cannot exceed their status permissions', async () => {
  await assert.rejects(() => toolbox('notification', {}).call('request.setStatus', { id: 1, status: 'approved' }), ToolDeniedError);
  await assert.rejects(() => toolbox('approval', {}).call('request.setStatus', { id: 1, status: 'completed' }), ToolDeniedError);
});
test('document agent has no way to write approvals or send notifications', () => {
  assert.strictEqual(isAllowed('document', 'notification.create'), false);
  assert.strictEqual(isAllowed('document', 'approval.recordHumanDecision'), false);
});
