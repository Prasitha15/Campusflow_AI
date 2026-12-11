# Architecture

## Components
* **Express API** (`routes/`) – REST endpoints, JWT auth, RBAC, Multer uploads. Routes never run AI; they enqueue work or record human actions.
* **Workflow controller** (`workflow/controller.js`) – the only component that sequences agents.
* **Worker** (`workflow/worker.js`) – polls `workflow_runs WHERE status='queued'`, claims atomically (`UPDATE … WHERE status='queued'`), runs `controller.executeRun`.
* **Agents** (`agents/`) – stateless modules; all side effects go through a toolbox bound to the agent's name.
* **Tool layer** (`workflow/tools.js`) – single choke point: permission check → `tool_calls` record → execution. Denials are written to `audit_logs`.
* **Ollama client** (`ai/ollama.js`) – `POST /api/chat` with `format: json`, temperature 0.1, timeout. Errors surface; nothing is simulated.

## State machine (`workflow_runs`)
`queued → running → (paused | completed | failed)`; `paused` has `pause_reason` ∈ {`clarification`, `approval`}; `current_stage` is where the run resumes.

| Stage | Agent | Outcome |
|---|---|---|
| classification | Classification | LLM → category/urgency/fields (validated against whitelists) |
| verification | Verification | profile + required fields + required documents; missing → clarification + **pause** |
| routing | Routing | department from request type; least-loaded staff (memory-based rotation) |
| approval | Approval | opens approval row, **pauses**; resumes only after a human decision |
| document | Document | refuses without human approval; PDFKit PDF saved + recorded |
| notification | Notification | notifies student, completes request |

Notifications for other events (submitted, clarification requested/answered, approval requested, security flag, failure) are sent by the Notification Agent via controller events.

## Checkpoints & recovery
After each stage the controller writes `workflow_checkpoints(stage, next_stage, state)` and updates `current_stage`. Stage errors → `attempts++`, re-queued with back-off (5 s × attempt) up to `MAX_STAGE_ATTEMPTS`, then `failed` (admins notified). On server start any `running` run is re-queued from its `current_stage`.

## Human approval gate
1. Approval Agent creates `approvals(status='pending')`, request → `pending_approval`, run → `paused/approval`.
2. Staff/admin calls `POST /api/requests/:id/decision`. Controller builds a toolbox with `actor={type:'human', role, departmentId}`.
3. `approval.recordHumanDecision` verifies actor type/role/department, updates only if `status='pending'` (prevents double decisions), then the run is resumed (or paused for student clarification if the staff member asked a question).

## Prompt-injection defence layers
1. Scan + flag (`security_flag`, audit `flagged`, admin notification).  2. Sanitise (NFKC, zero-width removal, role-token removal, neutralise matches, truncate, escape `<>`).
3. Fence untrusted text in `<student_request>` with explicit system rule.  4. Whitelist/validate every LLM output (category, urgency, field keys, lengths).
5. LLM holds no tools; agents decide.  6. Structural invariants (no approve tool; PDF requires human approval row).

## Persistent memory (`agent_memory`)
`student/request_history` (Classification context), `request/last_verification`, `department/last_assigned_staff` (Routing rotation).
