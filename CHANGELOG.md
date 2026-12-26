# Changelog — iYojana CRM Audit & Scheme Dropdown Enhancement

## Added
- **`src/lib/investmentCatalog.ts`**: Category-filtered scheme resolver (`getAvailableSchemesForCategory`, `CUSTOM_SCHEME_VALUE`) aggregating active `Product Master`, `Mutual Fund Catalog` (`mfSchemes`), active `Insurance Master` plans, and standard FD/NPS/AIF catalogs.
- **`tests/audit_e2e.test.ts`**: 6 end-to-end tests covering scheme resolution, lead lifecycle/conversion guards, KYC transitions & Feb 29 clamping, missing AUM (`N/A`) & auto-segmentation, task/revenue cancellations & zero-target guards, and full RBAC matrix (`401`/`403`/`200`).
- **Documentation Suite**: `WORKFLOW.md`, `BUSINESS_LOGIC.md`, `DATA_RELATIONSHIPS.md`, `VALIDATION_RULES.md`, `SECURITY.md`, `TEST_CASES.md`, `AUDIT_REPORT.md`, `CHANGELOG.md`.

## Changed
- **Types (`src/types/crm.ts`) & Migrations (`src/lib/migrations.ts`)**: Added expanded `ClosureOutcome` (`Unqualified`, `On Hold`, `Lost`, `Duplicate`), `Client.servicingPriority`, `Investment` (`productId`, `linkedGoalId`, `valuationStatus`), `RevenueStatus` `'Cancelled'` + `reversalReason`, and `TaskStatus` `'Cancelled'` + `completionDate` / `cancelledReason` / `activityHistory`.
- **Validators & Formatters (`src/lib/validators.ts`, `src/lib/formatters.ts`)**: Added `validateKycTransition`, `validateInvestmentPayload`, `validateRevenuePayload`, `isLeapYear`, `resolveAnnualDateInYear`, leap-year safe `getEighteenthBirthdayISO`, and `Cancelled` task urgency handling.
- **Analytics & Rules (`src/lib/analytics.ts`, `src/lib/clientAum.ts`, `src/lib/clientRules.ts`)**: Excluded `Cancelled` tasks/revenues, added `valuationStatus: 'Missing'` (`null` AUM / `N/A`), and added `evaluateAutoSegmentFromAum`.
- **Server RBAC & API (`src/server/rbac.ts`, `src/server/app.ts`)**: Removed Manager `|| true` bypass, added `canModifyCrmRecord`, enforced KYC transition, investment/revenue validation, duplicate conversion (`409`), converted-lead deletion (`400`), automatic lead follow-up tasks, and transactional auto-segmentation (`syncAutoSegmentForClient`).
- **State Context (`src/context/CRMContext.tsx`)**: Hydrated `mfSchemes` and `insuranceConfig`, removed fake PAN fallback, excluded cancelled tasks from `sortedPendingTasks`, added automatic lead follow-up task sync, stamped `completionDate`/`activityHistory`, and synced AUM auto-segmentation.
- **UI Pages**:
  - `src/pages/ClientDetailPage.tsx` & `src/pages/InvestmentsPage.tsx`: Category-filtered Scheme `<NativeSelect>` dropdown + custom scheme fallback, `Missing` valuation toggle, KYC transition/rejection validation, cash-flow `+Flow` modal, and Reviewer UI gating.
  - `src/pages/DashboardPage.tsx` & `src/pages/CalendarPage.tsx`: Fixed Feb 29 leap-year rollover, excluded cancelled/rejected items, and gated Reviewer Calendar Done button.
  - `src/pages/ClientsPage.tsx`: Fixed `visibleCols` localStorage initializer and gated Reviewer mutations.
  - `src/pages/LeadsPage.tsx`: Added closure outcomes, reopen closed leads workflow, disabled Delete on converted leads, removed hardcoded fallback PAN, and gated Reviewer mutations.
  - `src/pages/TasksPage.tsx`: Added `Cancelled` filter tab, Reschedule & Cancel (with mandatory reason) modals, `completionDate` stamping, and Reviewer task ownership gating.
  - `src/pages/RevenuePage.tsx`: Excluded cancelled revenues from KPIs/charts, guarded zero targets (`N/A`), switched category filter to `PRODUCT_CATEGORIES`, added Cancel/Reverse modal, and gated Reviewer mutations.
  - `src/pages/BusinessGoalsPage.tsx`, `src/pages/EmployeesPage.tsx`, `src/pages/ProductsPage.tsx`, `src/pages/ReportsPage.tsx`: Guarded zero targets (`N/A`), computed employee `overdueTasks` dynamically, fixed primary RM & active client filters, excluded cancelled/rejected/missing items from metrics/exports, and gated Reviewer mutations.
