# iYojana CRM — Wealth Advisory & Client Operations Platform

**iYojana CRM** is a full-stack TypeScript web application for Indian wealth advisory teams. It standardizes **INR (`₹`)** formatting, **`DD/MM/YYYY`** dates, and **`Asia/Kolkata` (IST)** scheduling across every module, with zero external database setup required to run locally.

This README is written as a complete onboarding & handover guide for any developer or technical intern taking over the project.

---

## 1. Tech Stack Overview

| Layer | Technologies |
| :--- | :--- |
| **Frontend (UI)** | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router DOM 7, Radix UI primitives, Recharts, Lucide icons, Sonner toasts, Motion |
| **Backend (API Server)** | Node.js 22+ + Express 4 (`server.ts`, mounts Vite dev middleware in dev and serves `dist/` in prod on port `3000`) |
| **Database** | Built-in **SQLite** via `node:sqlite` (`DatabaseSync`), stored locally at **`data/iyojana_crm.db`** (52 tables, WAL mode) |
| **Documents & Imports** | `xlsx` (Excel/CSV import & export), `pdfjs-dist` (text-based PDF import for Clients & Leads), `jspdf` + `jspdf-autotable` (PDF proposals & reports), `tesseract.js` (visiting card OCR) |
| **Auth & Security** | Common team login (`scrypt` salted hash + HMAC-signed Bearer session token kept in memory), RBAC (`Admin` / `Manager` / `Advisor` / `Reviewer`), optional AES-256-GCM field encryption (`INSURANCE_VAULT_KEY`) |
| **Google Workspace & Cloud Backup** | Firebase Auth client-side sign-in (`firebase-applet-config.json`) for **Gmail**, **Google Calendar** (yearly recurring birthday reminders with Email + Popup alerts), and **Firebase Firestore Cloud Backup & Restore** (optional chunked snapshots in `/crmBackups/{backupId}/chunks/{chunkId}`, alongside local SQLite + JSON Backup/Restore) |
| **Optional AI** | `@google/genai` via server-side `GEMINI_API_KEY` (core CRM works deterministically without it) |

---

## 2. Project Structure

```text
├── server.ts                         # Express entry point (port 3000, Vite dev / static prod)
├── firebase-applet-config.json       # Firebase web config (Google sign-in & Firestore Cloud Backup)
├── firebase-blueprint.json           # Firestore schema blueprint (CrmBackup & CrmBackupChunk)
├── firestore.rules                   # Deployed Firestore security rules (team-only cloud backups)
├── .env.example                      # Safe template of all supported env vars (no secrets)
├── data/
│   └── iyojana_crm.db                # Local SQLite database (gitignored — do NOT commit real client data)
├── src/
│   ├── App.tsx                       # Route tree & common login gate (/reschedule/:token stays public)
│   ├── context/CRMContext.tsx        # Central client state, auth token (in-memory), CRUD helpers
│   ├── data/
│   │   ├── cleanState.ts             # Clean production defaults (4 team accounts, 0 partners/clients/leads)
│   │   └── seedData.ts               # Demo fixtures used only by automated tests (seedDemo: true)
│   ├── lib/
│   │   ├── standardSip.ts            # Standard Google/Groww nominal monthly SIP & Lumpsum math
│   │   ├── sipProposalEngine.ts      # Scenario & trajectory engine (aligned on annualRate / 12)
│   │   ├── sipProposalPdf.ts         # Clean client-ready SIP Proposal PDF generator
│   │   ├── aiGoalPlanner.ts          # Deterministic goal & retirement calculations
│   │   ├── pdfImport.ts              # Text-based PDF parser (tabular & directory lines)
│   │   ├── excelImport.ts            # .xlsx / .xls / .csv parser & validator
│   │   ├── googleWorkspace.ts        # Google OAuth pop-up, Gmail & recurring Calendar sync
│   │   ├── analytics.ts              # Dashboard KPIs & advisor split chart config
│   │   ├── whatsappTemplates.ts      # Indian mobile formatter & Click-to-Chat templates
│   │   └── migrations.ts             # Schema normalization & migrations
│   ├── components/
│   │   ├── auth/LoginPage.tsx        # Common team login screen
│   │   ├── calculators/              # Standard SIP, Lumpsum, Goal Planning & SWP panels
│   │   ├── import/ExcelImportModal.tsx # Shared PDF / Excel / CSV import modal (Clients & Leads)
│   │   ├── layout/AppShell.tsx       # Sidebar, global search, command palette (Ctrl/Cmd+K), notifications
│   │   └── planner/                  # Saved SIP proposals panel
│   ├── pages/                        # 23 module pages (Dashboard, Leads, Clients, Products, Partners, etc.)
│   └── server/
│       ├── app.ts                    # 121 Express API routes (/api/*) with auth & RBAC checks
│       ├── db.ts                     # SQLite schema, migrations, transactions & CRUD helpers
│       ├── rbac.ts                   # Role checks, scrypt password hashing, HMAC session tokens
│       ├── cryptoVault.ts            # Optional AES-256-GCM encryption for sensitive insurance fields
│       └── aiAgent.ts                # RBAC-scoped CRM query engine with deterministic fallback
└── tests/                            # 12 automated test files (78 tests using node:test)
```

---

## 3. Team Accounts (Clean Production Seed)

| ID | Name | Role | Access Role | Email |
| :--- | :--- | :--- | :--- | :--- |
| `EMP-08` | Amit Adkar | Admin | `Admin` | `amitadkhar123@gmail.com` |
| `EMP-03` | Supriya Rajan Kubal | Principal Advisor | `Admin` | `supriyaa@iyojana.com` |
| `EMP-07` | Aditya Hirve | Senior Relationship Manager | `Advisor` | `adityahirve95@gmail.com` |
| `EMP-04` | Devashree Naik | Relationship Manager | `Advisor` | `naikdevashree22@gmail.com` |

- Chart display names in `src/lib/analytics.ts` use plain first names: `Amit`, `Supriya`, `Devashree`, `Aditya`.
- Clean production startup (`seedDemo: false` in `server.ts`) creates **0 clients, 0 leads, 0 products, and 0 pre-listed partners** so the office only enters real data.

---

## 4. Key Modules & How They Work

- **Common Team Login (`LoginPage.tsx` + `/api/auth/login`)**:
  - `server.ts` runs with `requireCommonLogin: true`. Unauthenticated requests to `/api/*` (except `/api/health`, `/api/auth/status`, `/api/auth/login`, and `/api/public/reschedule/:token`) return `401`.
  - Never hardcode plaintext passwords in code or docs. Override credentials anytime via server environment variables `CRM_LOGIN_USERNAME` and `CRM_LOGIN_PASSWORD` (and set `SESSION_SECRET` for persistent token signing).
- **Dashboard (`/`)**: Monthly revenue target progress, advisor investment split, overdue servicing items, upcoming birthdays, and meetings at risk.
- **Leads (`/leads`)**: 4-stage guided Lead Journey (`OPEN` → `WORKING` → `CONVERTED` / `CLOSED`), closed-by-default **Extra Options** dropdown (Discovery Meeting & KYC checklist), and **Import PDF / Excel**.
- **Clients (`/clients`, `/clients/:id`)**: Indian AUM bracket filters, **Import PDF / Excel**, front header quick buttons (**WhatsApp**, **Email**, **New Product**), family AUM, mutual fund screening, insurance portfolio, and partner/basket links.
- **Product Master (`/products`)**: Add, edit, and delete products (with confirmation dialog) across Mutual Funds, SIP, PMS, SIF, configurable NIF, AIF, Insurance, Fixed Deposits, and NPS. Backed by `POST/PUT/DELETE /api/products`.
- **Partners & Docs (`/partners`)**: Starts clean with **0 pre-listed partners**. Admin can add/edit/delete partners, manage 12-stage client onboarding, record/delete approved baskets, and manage/delete documentation checklists (LIC Form 300 & MF CKYC templates). Backed by `POST/PUT/DELETE /api/partners`, `/api/baskets`, `/api/doc-templates`, and `/api/partner-onboardings`.
- **Unified SIP Calculator & SIP Proposal PDF (`/calculators`, `/planner`)**:
  - **One unified formula across the entire app:** Standard Indian nominal monthly compounding (`monthlyRate = annualRate / 100 / 12`, annuity due) matching Google, Groww, and ClearTax.
    - Verified check: `₹10,000/month`, `12% p.a.`, `10 years` → Invested **`₹12,00,000`**, Est. Returns **`₹11,23,391`**, Total **`₹23,23,391`**.
  - On **SIP Calculator**, type an optional **Client Name** and click **Download PDF** directly for walk-in clients, or click **Risk Profile & Save** to carry the exact values into `/planner` (`?mode=quick&...`).
  - `/planner` supports **Walk-in / Quick Client**, **Saved Lead**, and **Saved Client**, defaulting to Walk-in when no leads/clients exist.
- **PDF & Excel Import (`ExcelImportModal.tsx`, `src/lib/pdfImport.ts`)**:
  - Supports `.pdf` (text-based PDFs; scanned/image PDFs show a friendly error), `.xlsx`, `.xls`, and `.csv` for both **Clients** and **Leads**.
  - Includes one-click `.xlsx` and `.csv` templates and Admin batch rollback via `/api/imports/:id/rollback`.
- **Google Workspace — Gmail & Birthday Calendar (`src/lib/googleWorkspace.ts`)**:
  - Uses client-side Firebase popup OAuth (`firebase-applet-config.json`).
  - Google access tokens live **in browser memory only** (closing the tab requires clicking **Sign in with Google** again).
  - Once birthdays are synced using **Sync My Birthdays**, the recurring yearly Google Calendar events (with Email + Popup reminders) stay permanently inside **Google Calendar**, even if the CRM is closed or republished.

---

## 5. Database, Backups & Republishing (IMPORTANT)

- All live working data is stored locally in **`data/iyojana_crm.db`** (52 tables, SQLite WAL mode).
- **Free Cloud Backup & Restore (Firebase Firestore)** is now connected inside **Masters & Settings**:
  - Sign in with a verified iYojana office Google account (`amitxd21@gmail.com`, `amitadkhar123@gmail.com`, `supriyaa@iyojana.com`, `adityahirve95@gmail.com`, or `naikdevashree22@gmail.com`).
  - Click **Save to Cloud Now** to store a chunked snapshot (`native Maps/Lists`, no JSON string blobs) in Firestore under `/crmBackups/{backupId}/chunks/{chunkId}`.
  - Click **Restore** on any saved snapshot anytime (for example, after republishing or remixing the app).
  - Existing **Backup JSON** / **Restore JSON** buttons remain available as an offline file backup option.
- **What survives vs. what can reset:**
  - Refreshing, closing the browser, or normal restarts on the same disk → **Local SQLite & Cloud Backups stay safe.**
  - Republishing to a fresh cloud container or remixing to a new account → **Local `data/iyojana_crm.db` can reset, but Firebase Cloud Backups and downloaded JSON backups let you restore everything in one click.**
  - Running `npm run clean` → **Deletes `dist/`, `server.js`, and `data/`!** Never run this on a live database.
- **Recommended handover habit:** Click **Save to Cloud Now** (and optionally download **Backup JSON**) weekly and before every republish.

---

## 6. Environment Variables (`.env.example`)

Copy `.env.example` to `.env` for local runs. Never commit real `.env` files or secrets, and never prefix server secrets with `VITE_`:

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `CRM_LOGIN_USERNAME` | Optional | Overrides default common login username (server-side only) |
| `CRM_LOGIN_PASSWORD` | Optional | Overrides default common login password (server-side only) |
| `SESSION_SECRET` | Recommended in prod | Persistent HMAC signing secret for Bearer session tokens |
| `INSURANCE_VAULT_KEY` | Optional | AES-256-GCM key for encrypting sensitive insurance fields |
| `ADMIN_PASSCODE` | Optional | Extra passcode gate for admin setup |
| `GEMINI_API_KEY` | Optional | Enables Gemini AI responses in the AI Assistant |
| `APP_URL` | Auto-injected | Base URL for public meeting-reschedule links |

---

## 7. Local Setup, Scripts & Testing

Requires **Node.js 22+** (for built-in `node:sqlite`).

```bash
# 1. Install packages
npm install

# 2. Configure local environment
cp .env.example .env

# 3. Start full-stack dev server (Express API + Vite on http://localhost:3000)
npm run dev

# 4. Type check (tsc --noEmit)
npm run lint

# 5. Run full automated test suite (78 tests across 12 files)
npm test

# 6. Build frontend & run production server
npm run build
npm start
```

> **Note:** `npm test` runs against isolated `:memory:` / temp databases so it never modifies `data/iyojana_crm.db`.

---

## 8. Key API Endpoints Overview (`src/server/app.ts` — 121 routes)

- **Health & Auth:** `GET /api/health`, `GET /api/auth/status`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/state`
- **Core CRM:** `/api/clients`, `/api/leads`, `/api/leads/:id/convert`, `/api/investments`, `/api/goals`, `/api/tasks`, `/api/reviews`, `/api/revenues`, `/api/business-goals`
- **Catalog & Partners:** `POST/PUT/DELETE /api/products`, `/api/partners`, `/api/baskets`, `/api/doc-templates`, plus `POST/PUT /api/partner-onboardings`
- **Imports:** `GET /api/imports`, `POST /api/imports/execute`, `POST /api/imports/:id/rollback`
- **Wealth & Planning:** `/api/risk-assessments`, `/api/sip-proposals`, `/api/ai-goal-plans`, `/api/mf-selection/*`
- **Insurance:** `/api/insurance/overview`, `/api/insurance/proposals/*`, `/api/insurance/config`
- **Contacts, Comms & Meetings:** `/api/contacts`, `/api/communications`, `/api/meetings`, public `/api/public/reschedule/:token`
- **Google Workspace Links:** `/api/google-accounts/*`, `/api/google-event-links/*`
- **Reports & Admin:** `/api/reports/fortnightly/generate`, `/api/targets`, `/api/settings`, `/api/rules`, `/api/employees/:id/status`

---

## 9. Quick Notes for New Technical Interns

1. **Keep client data out of Git:** `data/*.db*` and `.env*` are ignored in `.gitignore`. Double-check `git status` before pushing.
2. **Don't mix SIP formulas:** Reuse `src/lib/standardSip.ts` / `src/lib/sipProposalEngine.ts` / `src/lib/aiGoalPlanner.ts` (all use nominal `annualRate / 12`) instead of writing new compounding formulas.
3. **Preserve RBAC on new API routes:** Always call `getActor(req, res)` and check `actor.accessRole` on write/delete routes in `src/server/app.ts`.
4. **Always run checks before pushing:** `npm run lint && npm run build && npm test`.
