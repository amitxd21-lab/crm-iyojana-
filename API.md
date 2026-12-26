# REST API Reference

Mounted under `/api` via Express (`src/server/app.ts`). All domain endpoints require `Authorization: Bearer <token>` issued by `/api/session`.

## Public / Session Endpoints

- `GET /api/health` — Returns `{ ok: true, service: "iyojana-crm", migrations }`.
- `GET /api/migrations` — Lists applied SQLite schema migrations.
- `GET /api/session` — Bootstraps demo session (primary Wealth Director) or validates an existing Bearer token.
- `POST /api/session` — Switches active demo employee session `{ employeeId }` and returns a signed HMAC-SHA256 Bearer token.

## Authenticated Endpoints

- `GET /api/state` — Returns RBAC-filtered, privacy-masked CRM state and priority-sorted tasks.
- `GET /api/clients` — Lists accessible clients with RBAC PII masking applied.
- `GET /api/clients/:id` — Returns single accessible client (`403` if unassigned Advisor/Reviewer, `404` if missing).
- `POST /api/clients/check-duplicates` — Checks incoming `{ mobile, email, panMasked, fullName, dob }` against active clients.
- `POST /api/clients` — Validates fields, rejects duplicates with `409` (unless `allowDuplicateOverride`), persists client + relational child rows in transaction, and runs business automation (`201`).
- `PUT /api/clients/:id` — Enforces `canEditClient`, validates fields, preserves underlying masked PAN/mobile when echoed unchanged, records Client History diffs, and executes idempotent automation.
- `DELETE /api/clients/:id` — Soft-archives client (`Admin`/`Manager` only, `403` otherwise) and logs audit entry.
- `POST /api/clients/bulk` — Executes bulk `assignRm`, `updateStatus`, or `updateClassification` (`Admin`/`Manager` only).
- `POST /api/clients/:id/documents` — Uploads document record into Client Document Vault (`canReviewClientKycOrDocs`).
- `GET /api/clients/:id/documents/:docId` — Enforces `canAccessDocument` and logs document access into Client History.
- `POST /api/leads`, `PUT /api/leads/:id`, `DELETE /api/leads/:id` — Lead Master CRUD.
- `POST /api/leads/:id/convert` — Transactional Lead-to-Client conversion (`create` or `link` mode), transferring goals, tasks, and activities without fabricating investments.
- Supporting CRUD: `/api/investments`, `/api/goals`, `/api/tasks`, `/api/reviews`, `/api/revenues`, `/api/products`, `/api/business-goals`.
- Governance & Admin: `PUT /api/settings`, `PUT /api/rules`, `POST /api/rules/run-automation`, `PUT /api/employees/:id/status`, `POST /api/demo/reset`, `POST /api/demo/backup`, `POST /api/demo/restore`.
