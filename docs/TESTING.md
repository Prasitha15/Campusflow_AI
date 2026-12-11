# Testing

## 1. Unit tests (no Ollama needed; MySQL must be initialised)
```bash
cd backend
npm run db:init
npm test
```
Covers: injection detection/sanitisation (benign text not flagged, Unicode obfuscation, role tokens, SQL, fence escape); tool authorisation
(no agent can approve, status rules, human-actor requirement, denied tools audited).

## 2. End-to-end test (needs full stack: MySQL seeded, API running, Ollama + qwen2.5:3b)
```bash
cd backend
npm run db:reset && npm start      # terminal 1
npm run e2e                        # terminal 2 (takes 1-4 minutes on CPU)
```
Checks: login/RBAC, full bonafide workflow through human approval and PDF download (valid `%PDF`), department scoping,
cross-department approval blocked, clarification pause/resume with a document upload, prompt-injection flagging + no auto-approval, monitoring.
Because the AI step is a real 3B model, a classification that differs from expectations can fail assertion 3; re-run once or inspect Admin → Audit Logs.

## 3. Manual checklist
| Scenario | Expected |
|---|---|
| Student opens `/admin/audit` API | 403 |
| Staff of another department opens a request | 404 |
| Staff rejects without remarks | 400 |
| Second decision on a decided approval | 409 |
| Stop Ollama, submit request | retried 3×, then *failed*; Admin → Workflows → Retry after restarting Ollama |
| Kill the API mid-run, restart | log "recovered N interrupted workflow(s)"; run continues from checkpoint |
| Upload `.exe` as attachment | 400 (only PDF/PNG/JPG ≤ 5 MB) |
