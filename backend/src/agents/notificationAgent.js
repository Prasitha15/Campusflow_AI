// Agent 6 - Notification: tells students and staff about updates (in-app notifications stored in MySQL).
const copy = {
  submitted: (r) => ({ to: 'student', title: 'Request received', message: `Your request ${r.ref_no} has been received and is being processed by our automated assistants.` }),
  clarification_requested: (r) => ({ to: 'student', title: 'Action needed', message: `Request ${r.ref_no} is paused: more information is needed. Open the request to respond.` }),
  clarification_answered: (r) => ({ to: 'student', title: 'Response received', message: `Thanks - request ${r.ref_no} has resumed processing.` }),
  approval_requested: (r) => ({ to: 'staff', title: 'Approval required', message: `Request ${r.ref_no} "${r.title}" is waiting for your review.` }),
  approved_ready: (r) => ({ to: 'student', title: 'Request approved', message: `Request ${r.ref_no} was approved by staff and your document is ready to download.` }),
  rejected: (r) => ({ to: 'student', title: 'Request not approved', message: `Request ${r.ref_no} was not approved. Open it to read the staff remarks.` }),
  staff_clarification: (r) => ({ to: 'student', title: 'Staff need more information', message: `Staff reviewing ${r.ref_no} have asked you a question. Open the request to respond.` }),
  security_flag: (r, d) => ({ to: 'admin', title: 'Prompt-injection attempt flagged', message: `Request ${r.ref_no} contained suspicious instructions (${d}). Content was neutralised; a human must review.` }),
  workflow_failed: (r, d) => ({ to: 'admin', title: 'Workflow failed', message: `Request ${r.ref_no}: ${d}. Open Workflows to retry.` }),
};

async function send(tools, request, type, detail) {
  const c = copy[type]?.(request, detail);
  if (!c) return 0;
  let ids = [];
  if (c.to === 'student') ids = [request.student_id];
  else if (c.to === 'staff') {
    ids = request.assigned_staff_id ? [request.assigned_staff_id]
      : (await tools.call('users.staffByDepartment', { departmentId: request.department_id })).map((s) => s.id);
  } else ids = (await tools.call('users.admins')).map((a) => a.id);
  for (const userId of ids) await tools.call('notification.create', { userId, requestId: request.id, type, title: c.title, message: c.message });
  return ids.length;
}

module.exports = {
  name: 'notification',
  stage: 'notification',
  send,

  /** Final workflow stage: notify the student of the outcome and complete the request. */
  async run({ request }, tools) {
    const approval = await tools.call('approval.read', { requestId: request.id });
    const rejected = approval?.status === 'rejected';
    const n = await send(tools, request, rejected ? 'rejected' : 'approved_ready');
    if (!rejected) await tools.call('request.setStatus', { id: request.id, status: 'completed' });
    return {
      done: true,
      summary: `${rejected ? 'Rejection' : 'Completion'} notice sent to student (${n} notification). Workflow ${rejected ? 'closed as rejected' : 'completed'}.`,
      state: { outcome: rejected ? 'rejected' : 'completed' },
    };
  },
};
