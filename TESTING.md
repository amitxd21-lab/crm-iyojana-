# TESTING — Automated Test Coverage & Verification Commands

## Running the Test Suite
```bash
npm test
```
Runs all test files via Node's native test runner with `--experimental-strip-types`:
- `tests/client_master.test.ts` (Client Master 13 sections, conditional marital/contact/nominee logic, IF/ELSE business rules, RBAC permissions, SQLite migrations & transactions, CSV/XLS formula injection safety)
- `tests/dashboard_and_excel.test.ts` (Monthly target & >100% / zero-target edge cases, Employee investment split 50/30/20 math & exclusion guards, Consolidated overdue deduplication & priority sorting, Anonymized seed privacy audit, Excel/CSV workbook parsing, HTTP `POST /api/imports/execute` + Reviewer 403 + Admin/Manager `POST /api/imports/:id/rollback`)

## Build & Static Verification
```bash
npm run lint    # TypeScript type-checking (tsc --noEmit)
npm run build   # Vite production bundle
```

## Production Smoke Check
```bash
PORT=3000 NODE_ENV=production node server.ts
```
Verify `/api/session`, `/api/state`, `/api/imports`, and root HTML `/` all respond with HTTP 200.
