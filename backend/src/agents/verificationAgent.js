// Agent 2 - Verification: checks required profile data, request details and documents; asks for what's missing.
const PROFILE = [
  { key: 'roll_no', label: 'Roll number' },
  { key: 'program', label: 'Program / course' },
  { key: 'year_of_study', label: 'Year of study' },
];

function templateMessage(missing) {
  return `To continue processing your request we still need: ${missing.map((m) => m.label).join('; ')}. Please provide these and your request will resume automatically.`;
}

module.exports = {
  name: 'verification',
  stage: 'verification',
  async run({ request, run }, tools) {
    const types = await tools.call('requestTypes.read');
    const type = types.find((t) => t.slug === request.category) || types.find((t) => t.slug === 'general_inquiry');
    const docs = await tools.call('documents.list', { requestId: request.id });
    const missing = [];

    for (const p of PROFILE) {
      if (!request[p.key]) missing.push({ type: 'profile', key: p.key, label: p.label });
    }
    for (const f of type.required_fields) {
      const v = request.extracted_fields?.[f.key];
      if (v === undefined || v === null || String(v).trim() === '') missing.push({ type: 'field', key: f.key, label: f.label });
    }
    for (const d of type.required_documents) {
      if (!docs.some((x) => x.doc_type === d.key)) missing.push({ type: 'document', key: d.key, label: d.label });
    }

    await tools.call('memory.write', { scope: 'request', scopeId: request.id, key: 'last_verification', value: { at: new Date().toISOString(), missing: missing.map((m) => m.key) } });

    if (missing.length === 0) {
      return {
        next: 'routing',
        summary: `Verification passed for "${type.slug}": ${PROFILE.length} profile fields, ${type.required_fields.length} required details and ${type.required_documents.length} required documents present.`,
        state: { missing: [] },
      };
    }

    // Ask the LLM to phrase the clarification; fall back to a template if the model output is unusable.
    let message = templateMessage(missing); let source = 'template';
    try {
      const out = await tools.call('llm.generate', {
        system: 'You are the Verification Agent of a college office. Write ONE short, polite message (max 60 words) asking the student to provide the listed missing items. Do not promise approval. JSON only: {"message":"..."}',
        user: `Request category: ${type.label}\nMissing items: ${missing.map((m) => m.label).join('; ')}`, maxTokens: 150,
      });
      if (typeof out.message === 'string' && out.message.length > 10 && out.message.length < 500 && !/approv/i.test(out.message)) { message = out.message.trim(); source = 'llm'; }
    } catch { /* keep template */ }

    await tools.call('clarification.create', { requestId: request.id, source: 'verification_agent', items: missing, message });
    await tools.call('request.setStatus', { id: request.id, status: 'needs_clarification' });
    await tools.call('workflow.pause', { runId: run.id, reason: 'clarification', resumeStage: 'verification' });
    return {
      paused: true, events: [{ type: 'clarification_requested' }],
      summary: `Missing ${missing.length} item(s): ${missing.map((m) => m.label).join(', ')}. Workflow paused for clarification (message source: ${source}).`,
      state: { missing },
    };
  },
};
