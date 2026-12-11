// Agent 3 - Routing: assigns the request to the correct department and the least-loaded staff member.
module.exports = {
  name: 'routing',
  stage: 'routing',
  async run({ request }, tools) {
    const types = await tools.call('requestTypes.read');
    const type = types.find((t) => t.slug === request.category) || types.find((t) => t.slug === 'general_inquiry');
    const staff = await tools.call('staff.load', { departmentId: type.department_id });
    const lastId = await tools.call('memory.read', { scope: 'department', scopeId: type.department_id, key: 'last_assigned_staff', fallback: null });
    // least open workload; break ties by rotating away from the previously assigned person
    const best = staff.length ? (staff.filter((s) => s.open_count === staff[0].open_count).find((s) => s.id !== lastId) || staff[0]) : null;

    await tools.call('routing.assign', { requestId: request.id, departmentId: type.department_id, staffId: best?.id });
    if (best) await tools.call('memory.write', { scope: 'department', scopeId: type.department_id, key: 'last_assigned_staff', value: best.id });
    await tools.call('request.setStatus', { id: request.id, status: 'processing' });

    return {
      next: 'approval',
      summary: `Routed to ${type.department_name} (category "${type.slug}"${request.urgency === 'high' ? ', HIGH urgency' : ''}). ${best ? `Assigned to ${best.name} (open approvals: ${best.open_count}).` : 'No active staff in department; visible to whole department queue.'}`,
      state: { departmentId: type.department_id, staffId: best?.id || null },
    };
  },
};
