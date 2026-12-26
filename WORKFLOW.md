# iYojana CRM — End-to-End Business Workflows

This document describes the operational workflows implemented across the iYojana CRM frontend (`src/pages/*`, `src/context/CRMContext.tsx`) and Express + SQLite backend (`src/server/app.ts`, `src/server/db.ts`).

## 1. Lead-to-Client Conversion Lifecycle

```
New Lead (OPEN · Initial Contact)
  │
  ├── Auto-Scheduled Follow-up Task (TSK-* created if nextFollowUpDate is set & status !== CLOSED)
  │
  ▼
Working Stages (Initial Contact → Discovery / Need Analysis → Follow-up Required → Proposal Shared → Ready for Conversion)
  │
  ├── Non-Converted Closure (CLOSED · Unqualified | On Hold | Lost | Duplicate)
  │     └── Reopenable via PUT /api/leads/:id (CLOSED → WORKING)
  │
  └── Transactional Conversion (POST /api/leads/:id/convert)
        ├── Duplicate Guard: 409 Conflict if convertedClientId exists or closureOutcome === 'Converted'
        ├── Deletion Guard: DELETE /api/leads/:id returns 400 if converted
        ├── Creates new Client Master record (CL-*) OR links existing Client
        ├── Transfers linked Financial Goals (linkedType: 'Lead' → 'Client')
        ├── Transfers open/pending Lead Tasks (relatedType: 'Lead' → 'Client')
        ├── Prepends Conversion Activity Log & Client History entry
        └── Marks Lead CLOSED · Converted with convertedClientId
```

## 2. Client Onboarding, KYC & Account Opening Workflow

1. **Duplicate Detection (`POST /api/clients/check-duplicates` & `POST /api/clients`)**: Checks normalized mobile, email, PAN reference, and name+DOB before client creation (`409` unless `allowDuplicateOverride` is explicitly confirmed).
2. **KYC Verification Lifecycle**:
   - Statuses: `Not Started` → `Documents Requested` → `Under Review` → `Verified` / `Additional Information Required` / `Rejected` / `Expired`.
   - `Not Started` → `Verified` is blocked (`400`) unless PAN Verified, CKYC Completed, or uploaded KYC proof exists (`validateKycTransition`).
   - `Rejected` or `Additional Information Required` mandates a non-empty `rejectionReason`.
   - `Verified` automatically records `verifiedDate` and `verifiedByEmployeeId`.
3. **Rule Automation (`evaluateClientAutomation`, `POST /api/rules/run-automation`)**:
   - Evaluates active `BusinessRule` triggers on client save/update and manual run, idempotently generating deduplicated tasks via `automationKey` (e.g., KYC follow-up, missing nominee, annual review).

## 3. Investment & Scheme Allocation Workflow

1. **Category-Aware Scheme Selection (`src/lib/investmentCatalog.ts`)**:
   - Add Investment modals in `ClientDetailPage.tsx` and `InvestmentsPage.tsx` dynamically filter available schemes by `ProductCategory` from:
     - Active **Product Master** entries (`products`)
     - **Mutual Fund Catalog** (`mfSchemes` for `Mutual Funds` and `SIP`)
     - Active **Insurance Master** provider plans (`insuranceConfig.providers`)
     - **Standard Catalog** (FD, NPS, AIF)
   - Selecting a scheme auto-populates `productName`, `provider`, and relational `productId`; selecting `"Other / Custom Scheme..."` (`__CUSTOM_SCHEME__`) opens manual entry.
2. **Valuation & Cash-Flow Tracking**:
   - Supports explicit `valuationStatus`: `'Current'`, `'Stale'`, or `'Missing'` (`currentValue: null`, rendered as `N/A` and never coerced to `₹0`).
   - Supports dated contribution/redemption `cashFlows` for Net Investment and XIRR computation.
3. **Auto-Classification Synchronization**:
   - `POST/PUT/DELETE /api/investments` recalculates portfolio AUM inside the DB transaction (`syncAutoSegmentForClient`) and upgrades/re-evaluates `Retail` / `HNI` / `Ultra HNI` unless `classificationOverride.isOverridden` is enabled.

## 4. Mutual Fund Suitability & Insurance Proposal Workflows

- **Mutual Fund Selection (`ClientDetailPage.tsx` -> Mutual Fund Selection tab)**: Pre-populates Client Master demographics/goals/AUM without re-entry, enforces Risk Profile (`Not Assessed` blocked), evaluates Riskometer / SIP / STP / SWP / ELSS lock-in / outdated factsheet (>90 days) suitability checks, and can convert approved selections into `Investment` + `TaskItem`.
- **Insurance Master (`/insurance`)**: Multi-step proposal wizard linked relationally to Client Master (`clientId`), encrypted Aadhaar/PAN/Bank storage, minor nominee Appointee & 100% split validation, policy issuance (`InsurancePolicyRecord` + `Investment`), and dual PDF exports.

## 5. Task Queue, Revenue & Business Goals Workflows

- **Task Lifecycle (`TasksPage.tsx`)**: Statuses `Pending`, `In Progress`, `Overdue`, `Completed` (stamps `completionDate`), `Cancelled` (requires mandatory `cancelledReason`). Supports inline **Complete**, **Reschedule** (updates `dueDate`), and **Cancel** with audit `activityHistory`.
- **Revenue Lifecycle (`RevenuePage.tsx`)**: Tracks `Expected`, `Partially Received`, `Received`, and `Cancelled` (requires mandatory `reversalReason`). Cancelled entries remain visible in the ledger for audit traceability and are excluded from all monthly revenue KPIs, advisor splits, and charts.
- **Calendar & Reminders (`CalendarPage.tsx`, `DashboardPage.tsx`)**: Resolves birthdays, marriage anniversaries, KYC/review due dates, and investment renewals/maturities in IST (`Asia/Kolkata`) with Feb 29 leap-year clamping (`resolveAnnualDateInYear`).
