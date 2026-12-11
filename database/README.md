# Database

`schema.sql` is the complete MySQL 8 / MariaDB 10.5+ schema (14 tables). Apply it with `npm run db:init` from `backend/`
(it also creates the database named in `DB_NAME`). Demo data: `npm run db:seed`. Full rebuild: `npm run db:reset`.

Key tables: `requests`, `workflow_runs` (durable job queue + state), `workflow_checkpoints`, `approvals`, `clarifications`,
`audit_logs` (decision summaries), `tool_calls` (authorisation trail), `agent_memory` (persistent agent memory), `notifications`.
