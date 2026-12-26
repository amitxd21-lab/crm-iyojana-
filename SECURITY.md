# iYojana CRM — Security, Authentication & RBAC Controls

Security enforcement resides in `src/server/rbac.ts`, `src/server/cryptoVault.ts`, `src/server/app.ts`, and `src/lib/exportUtils.ts`.

## 1. Session Authentication (`src/server/rbac.ts`)

- **Signed Bearer Tokens**: `GET /api/session` and `POST /api/session` issue stateless HMAC-SHA256 tokens (`<base64url-payload>.<base64url-signature>`) signed with `process.env.SESSION_SECRET` (or a per-process 256-bit `EPHEMERAL_SECRET` generated via `crypto.randomBytes(32)`).
- **Verification**: `resolveActorFromRequest` validates token signatures using constant-time `crypto.timingSafeEqual` and resolves the live employee record (`accessRole`, `branch`) from SQLite.
- **Fail-Closed Middleware**: All `/api/*` CRM endpoints (except `/api/health`, `/api/migrations`, and `/api/session`) require a valid `Authorization: Bearer <token>` header; missing or tampered tokens return **HTTP 401**.

## 2. Field-Level Encryption (`src/server/cryptoVault.ts`)

- Sensitive PII fields on Insurance Master records (`aadhaarNumber`, `panNumber`, and bank `accountNumber`) are encrypted at rest in SQLite using **AES-256-GCM** with randomized IVs and authentication tags, and returned masked in API responses (`maskPanDisplay`, `maskPhoneDisplay`, `maskAadhaarDisplay`, `maskBankAccountDisplay`).

## 3. Role-Based Access Control (RBAC) Matrix

| Capability / Endpoint Scope | Admin (`EMP-01`) | Manager (`EMP-02`) | Advisor (`EMP-03/04/07`) | Reviewer (`EMP-05/06`) |
|---|---|---|---|---|
| **View Clients (`canAccessClient`)** | All clients | Team/Branch/Unassigned clients (`reportingManagerId`, `primaryRmId`, `secondaryAdvisorId`, `investmentHeadId`, or unassigned) | Assigned clients only (`primaryRmId`, `secondaryAdvisorId`, `relationshipManagerId`) | Assigned Ops/KYC clients only (`operationsEmployeeId`, `kycReviewerId`) |
| **View Unmasked Contact & Financial Surplus** | Yes | Team clients | Primary RM clients only | **Masked** (`canViewSensitiveFinancials = false`) |
| **Create / Edit Clients & Bulk Client Ops** | Yes | Team clients + Bulk ops | Assigned clients (no Bulk ops / Archive) | **Blocked (403)** except KYC/Document review on assigned clients |
| **Leads, Investments, Goals, Revenues (`canModifyCrmRecord`)** | Full CRUD | Full CRUD | Assigned clients CRUD | **Blocked (403)** on Create/Edit/Delete/Convert |
| **Tasks (`PUT /api/tasks/:id`)** | All tasks | All tasks | Create + Update | Can update **only own assigned tasks** (`403` otherwise; cannot create) |
| **Products, Business Goals & Settings** | Yes | Yes | **Blocked (403)** | **Blocked (403)** |
| **Business Automation Rules & Employee Status** | Yes | Run automation (`403` on `/rules` & `/employees/:id/status`) | **Blocked (403)** | **Blocked (403)** |
| **Database Backup / Restore** | Yes | **Blocked (403)** | **Blocked (403)** | **Blocked (403)** |
| **Insurance Medical Details & PDF Export** | Yes | Yes | Assigned/Created proposals | **Restricted (`restrictedAccess: true`, PDF blocked `403`)** |

## 4. Import / Export Hardening

- **Spreadsheet Formula Injection Protection (`src/lib/exportUtils.ts`)**: CSV and Excel SpreadsheetML exports neutralize leading `=`, `+`, `-`, `@`, tab, and CR characters by prefixing an apostrophe before serialization.
- **No Unmasked Secret Exposure**: No API keys, credentials, or hardcoded fallback PAN values (`ABCPK4829L` removed) appear in client bundles or conversion forms.
