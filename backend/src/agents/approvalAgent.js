// Agent 4 - Approval: manages the human approval gate and pauses/resumes the workflow.
// This agent can NEVER approve on its own: decisions only enter via recordDecision() with a human actor.
module.exports = {
  name: 'approval',
  stage: 'approval',

  /** Workflow stage: open an approval request and pause, or continue based on the human decision. */
  async run({ request, run }, tools) {
    const approval = await tools.call('approval.read', { requestId: request.id });

    if (approval && approval.status === 'approved') {
      if (!approval.decided_by) throw new Error('Invariant violated: approved without human decider');
      return { next: 'document', summary: `Human approval on record: approved by ${approval.decided_by_name} (${approval.decided_by_role}, ${approval.department_name}). Continuing to document generation.`, state: { approvalId: approval.id } };
    }
    if (approval && approval.status === 'rejected') {
      return { next: 'notification', summary: `Human rejection on record by ${approval.decided_by_name}. Skipping document generation.`, state: { approvalId: approval.id, outcome: 'rejected' } };
    }

    // none yet, still pending, or staff asked for clarification earlier and the student has answered -> (re)open
    let id = approval && approval.status === 'pending' ? approval.id : null;
    if (!id) id = await tools.call('approval.createPending', { requestId: request.id, departmentId: request.department_id });
    await tools.call('request.setStatus', { id: request.id, status: 'pending_approval' });
    await tools.call('workflow.pause', { runId: run.id, reason: 'approval', resumeStage: 'approval' });
    return {
      paused: true, events: [{ type: 'approval_requested' }],
      summary: `Approval #${id} opened for department staff. Workflow paused until a human decides; AI cannot approve official requests.`,
      state: { approvalId: id },
    };
  },

  /** Called from the API when a human decides. Records the decision (authorised centrally) and resumes the workflow. */
  async recordDecision({ actor, request, run, approvalId, decision, remarks }, tools) {
    await tools.call('approval.recordHumanDecision', { approvalId, decision, remarks });
    if (decision === 'clarify') {
      await tools.call('clarification.create', {
        requestId: request.id, source: `staff:${actor.id}`,
        items: [{ type: 'field', key: 'staff_response', label: remarks || 'Please provide the additional information requested by staff' }],
        message: remarks || 'Staff requested additional information.',
      });
      await tools.call('workflow.pause', { runId: run.id, reason: 'clarification', resumeStage: 'approval' });
    } else {
      await tools.call('workflow.resume', { runId: run.id });
    }
    return { decision };
  },
};
