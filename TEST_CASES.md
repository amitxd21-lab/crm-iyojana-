# iYojana CRM — Automated Test Coverage & Cases

Executed via `npm test` (`tsx --test tests/*.test.ts`). Latest observed run: **47/47 subtests passing (0 failed)**.

## 1. Audit End-to-End Scenarios (`tests/audit_e2e.test.ts` — 6/6 Passing)

| # | Test Scenario | Verified Behavior |
|---|---|---|
| 1 | **Investment Scheme Catalog** | `getAvailableSchemesForCategory` populates active `Product Master`, `Mutual Fund Catalog` (`Mutual Funds` & `SIP`), `Insurance Master` plans, and `Fixed Deposits`/`NPS`/`AIF` options while filtering inactive products. |
| 2 | **Lead Lifecycle & Guards** | Lead creation with `nextFollowUpDate` auto-generates a deduplicated follow-up task; non-converted `CLOSED` (`Lost`) leads reopen to `WORKING`; conversion creates client + transfers goals/tasks; duplicate conversion returns `409`; deleting converted lead returns `400`. |
| 3 | **KYC, Nominees & Leap Year** | `validateKycTransition` blocks `Not Started -> Verified` without proof (`400` on `PUT /api/clients/:id`) and enforces `rejectionReason`; `validateNominees` enforces 100% split and minor guardian checks; `resolveAnnualDateInYear` & `getEighteenthBirthdayISO` clamp Feb 29 to Feb 28 in non-leap years. |
| 4 | **Missing Valuation & Auto-Tier** | `valuationStatus: 'Missing'` computes `currentAum: null` and `hasMissingAum: true` (never `0`); `POST /api/investments` auto-upgrades `Retail -> Ultra HNI` when non-overridden, while `classificationOverride.isOverridden` preserves manual tier. |
| 5 | **Task & Revenue Cancellation** | Cancelling a task without `cancelledReason` returns `400`; cancelling with reason excludes it from `buildConsolidatedOverdueActivities`; cancelled revenues require `reversalReason` (`400` without) and are excluded from `computeMonthlyRevenueMetrics`; zero revenue targets set `isZeroTarget: true` safely. |
| 6 | **Full RBAC Enforcement Matrix** | Unauthenticated requests return `401`; Reviewer mutations (`POST /api/leads`, `POST /api/investments`, `POST /api/revenues`, `POST /api/rules/run-automation`) return `403`; unassigned Advisor edit returns `403`; Admin rules run succeeds (`200`). |

## 2. Existing Domain Test Suites (41/41 Passing)

- `tests/client_master.test.ts` (20 subtests): Client validation, PAN/Indian phone/PIN rules, minor nominee 18th birthday transition, risk profile non-inference, classification rules, transactional lead conversion, CSV/Excel formula neutralization, history logs, RBAC (`401`/`403`), and SQLite v1->v2 persistence.
- `tests/client_master_aum.test.ts` (6 subtests): AUM bracket separation (`₹0` vs `N/A`), cash-flow ROI & XIRR solver, multi-criteria filtering & Top-N ranking, family joint-holding deduplication, RM summary analytics, and numeric AUM import validation + PDF export.
- `tests/dashboard_and_excel.test.ts` (5 subtests): Monthly revenue surplus & zero-target guard, advisor investment split percentages, consolidated overdue deduplication & priority sort, real PDF Client Directory + 286 LIC policy import integrity, and Excel workbook import/rollback API.
- `tests/insurance_master.test.ts` (7 subtests): AES-256-GCM `cryptoVault`, seeded proposals masking, minor nominee appointee + 100% split + medical guard, Client Master relational auto-fill, document upload validation & Reviewer PDF/Medical restrictions, policy issuance -> `Investment` creation, and dual PDF binaries.
- `tests/mf_selection.test.ts` (3 subtests): 15+ mutual fund filters & Scheme AUM ranges, suitability gating (`Not Assessed`, Riskometer mismatch, ELSS/SIP/STP/SWP, outdated factsheet warnings), and MF Selection API persistence + Investment Master integration.
