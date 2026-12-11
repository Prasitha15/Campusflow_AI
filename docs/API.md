# REST API (all JSON, `Authorization: Bearer <jwt>` except auth)

| Method & path | Roles | Description |
|---|---|---|
| POST `/api/auth/register` | public | student self-registration |
| POST `/api/auth/login` | public | returns `{token,user}` |
| GET/PUT `/api/auth/me` | any / student | current user / update profile |
| POST `/api/requests` | student | multipart: `title`, `description`, `files[]`, `doc_types[]` → queues workflow |
| GET `/api/requests` | all (scoped) | list; filters `status`, `category`, `q` |
| GET `/api/requests/stats` | all (scoped) | counts by status (+ role-specific) |
| GET `/api/requests/types` | all | request categories, required fields/documents |
| GET `/api/requests/:id` | owner / dept staff / admin | detail, workflow, checkpoints, timeline |
| POST `/api/requests/:id/clarify` | student | multipart: `fields` (JSON), `files[]`, `doc_types[]` → resumes workflow |
| POST `/api/requests/:id/decision` | staff (own dept) / admin | `{decision: approved\|rejected\|clarify, remarks}` |
| GET `/api/requests/:id/documents/:docId/download` | scoped | uploaded attachment |
| GET `/api/requests/:id/generated/:genId/download` | scoped | generated PDF |
| GET `/api/notifications`, POST `/:id/read`, POST `/read-all` | any | in-app notifications |
| GET `/api/admin/analytics` | admin | status/category/department/daily aggregates, resolution time |
| GET `/api/admin/agents` | admin | per-agent stats, permissions, Ollama + worker health |
| GET `/api/admin/audit` | admin | filters: `agent`, `status`, `request_id`, `q`, `limit` |
| GET `/api/admin/workflows`, POST `/workflows/:id/retry` | admin | runs, checkpoints count, retry failed |
| GET/POST `/api/admin/users`, PATCH `/users/:id/active` | admin | manage staff/admin accounts |
