# iYojana CRM — Wealth Advisory & Client Operations Platform

iYojana CRM is a full-stack TypeScript web application (`React 19`, `Vite`, `Express`, `SQLite` via Node's built-in `node:sqlite`) tailored for Indian financial advisory practices. It standardizes **Client** terminology, **INR (`₹`)** currency formatting, **`DD/MM/YYYY`** date presentation, and **`Asia/Kolkata` (IST)** scheduling across every module.

---

## Core Modules

- **Dashboard & Daily Command Centre** (`/dashboard`): Monthly Revenue Goal progress, Investment Brought In (`50% / 30% / 20%` current-month asset split), split **Overdue Activities** & **Upcoming Birthdays/Anniversaries** panels, Daily Command Centre action queue, and RM pipeline metrics.
- **Lead Master & Kanban Pipeline** (`/leads`): Multi-stage funnel (`New Lead` → `Converted to Client` + `Lost`/`Unqualified` with mandatory loss reason), drag-and-drop Kanban, stage ageing & duration history (`stageHistory`), archive/restore workflow, and lead-source analytics.
- **Client Master & Portfolio Analytics** (`/clients`, `/clients/:id`): Summary KPIs, non-overlapping Indian AUM range brackets (`₹0 No Investment` kept separate from `Missing/N/A` and custom brackets), 18+ simultaneous filters, column customizer, paginated directory, XIRR/ROI portfolio analytics, family consolidated AUM, Mutual Fund Selection Criteria, Insurance Portfolio, and Partner Onboarding/Approved Baskets tab.
- **Insurance Master & Digital Proposal Engine** (`/insurance`): Life (including 286 imported LIC policies) and Health proposal workflows, client relational auto-fill without silent overwrite, conditional nominee/appointee/medical rules, AES-256-GCM vaulting for sensitive identifiers, and multi-template PDF export (`Original Style`, `Professional Proposal`, `Blank Form`).
- **Smart Contacts & Visiting Card Scanner** (`/contacts`): Dedicated pre-lead networking book with browser-side OCR (`tesseract.js`), QR/vCard/MECARD parsing, duplicate phone/email detection with explicit override, configurable contact tags, `.vcf` export, and explicit **Convert to Lead** workflow.
- **Partner Master & Onboarding Tracker** (`/partners`): Configured Indian distributor partners (`NJ Wealth`, `Prudent Corporate Advisory`, `Motilal Oswal Wealth / AMC`, `AssetPlus`, plus `Quantrimian` marked `Partner Verification Pending` / `Manual Workflow`), 12-stage guided client onboarding, Approved Baskets tracker, and verified **LIC Form 300** (4-section adult own-life checklist) + **MF CKYC/CAN** documentation templates.
- **Tasks, Reviews, Calendar & `.ics` Export** (`/tasks`, `/reviews`, `/calendar`): Automated & manual tasks, mandatory cancellation reasons, monthly calendar view, and RFC-5545 `.ics` export (`TZID=Asia/Kolkata`) for Apple/Google/Outlook calendar import.
- **Connected iYojana AI Operations Assistant** (`/ai-assistant` + collapsible right drawer): RBAC-scoped CRM query engine (`Gemini` via `GEMINI_API_KEY` → optional `OLLAMA_BASE_URL` → deterministic SQLite Rule Engine), WhatsApp follow-up drafter, hard compliance blocks on KYC approval & fund recommendation, human-in-the-loop confirmation gate before any task write, and `ai_audit_logs`.
- **Excel/CSV Importer & Rollback** (`/clients`, `/leads`, `/investments`, `/contacts`): Multi-sheet `.xlsx`/`.csv` import with anomaly detection, duplicate policy (`skip`/`update`), and Admin-only batch rollback.

---

## Strictly Configured 3-Member Team Roster

| ID | Name | Role | Access Role | Reporting Manager |
| :--- | :--- | :--- | :--- | :--- |
| `EMP-03` | Supriya Rajan Kubal | Principal Advisor | `Admin` | — |
| `EMP-07` | Aditya Pramod Pendse | Senior Relationship Manager | `Advisor` | `EMP-03` |
| `EMP-04` | Devashree Naik | Relationship Manager | `Advisor` | `EMP-03` |

- Legacy employee IDs (`EMP-01`, `EMP-02`, `EMP-05`, `EMP-06`) are automatically remapped to `EMP-03` during SQLite migration `v7`.
- **Authentication & Visibility**: Zero hardcoded passwords exist in the repository. On first setup, employees claim individual `scrypt`-hashed passwords via `/api/auth/setup` (or Admin sets/resets member passwords in **Masters & Settings**). Bearer session tokens are validated server-side, and `sharedTeamVisibility` defaults to `false` (each Advisor sees only their own assigned records unless Admin enables shared team visibility).

---

## Local Setup & Scripts

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment** (copy `.env.example` to `.env`):
   - `GEMINI_API_KEY`: Server-side Gemini API key (never prefixed with `VITE_`).
   - `SESSION_SECRET`, `INSURANCE_VAULT_KEY`, `ADMIN_PASSCODE`: Optional server-side keys.
   - `OLLAMA_BASE_URL`, `OLLAMA_MODEL`: Optional LAN/local Ollama fallback (`http://127.0.0.1:11434`).
   - `IYJ_DB_PATH` (optional override, defaults to `./data/iyojana_crm.sqlite`).
3. **Run development server** (Express API + Vite middleware on port `3000`):
   ```bash
   npm run dev
   ```
4. **Run automated test suite** (53 tests across 7 test files):
   ```bash
   npm test
   ```
5. **Typecheck & Production Build**:
   ```bash
   npm run lint
   npm run build
   npm start
   ```
