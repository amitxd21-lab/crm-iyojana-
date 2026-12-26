# iYojana CRM — Financial Formulas & Business Logic

This document codifies the canonical calculations and domain rules implemented in `src/lib/analytics.ts`, `src/lib/clientAum.ts`, `src/lib/clientRules.ts`, `src/lib/formatters.ts`, `src/lib/validators.ts`, and `src/lib/mfSelection.ts`.

## 1. Portfolio & AUM Calculations (`src/lib/clientAum.ts`)

### Active Holding Filtering (`getValidClientHoldings`)
- Excludes investments with `transactionStatus === 'Cancelled'` or `'Rejected'`.
- Deduplicates identical `folioOrPolicyNo + productName + investedAmount` combinations on the same client.

### Gross Invested vs. Net Invested Amount
- **Gross Invested Amount**: $\sum \max(0, \text{investedAmount})$ across active holdings.
- **Net Invested Amount**:
  - Uses explicit `netInvestedAmount` if set; otherwise sums signed dated `cashFlows` ($\sum \text{contribution} - \sum \text{redemption}$); falls back to Gross Invested Amount when no cash flows are logged.

### Current AUM & Missing Valuation Handling (`N/A` vs `₹0`)
- A holding has a valid valuation only when `valuationStatus !== 'Missing'` and `currentValue` is a finite number $\ge 0$.
- **Zero-Investment Client**: `holdingCount === 0` $\implies$ `currentAum = 0` (`₹0`).
- **Missing Valuation Client**: `holdingCount > 0`, `validValuationCount === 0`, and `missingValuationCount > 0` $\implies$ `currentAum = null` (`hasMissingAum = true`), displayed as `N/A` and **excluded from `₹0` No-Investment buckets**.
- **Valued Portfolio**: `currentAum` equals sum of valid holding `currentValue` values.
- **Client Summary Cards (`ClientsPage.tsx`)**: Separates `Clients Without Investments`, `Total AUM` (sum of non-null `currentAum`), `Total Invested`, and `Total Gain/Loss`.

### Absolute Gain/Loss, ROI & XIRR
- **Absolute Gain/Loss**: `currentAum - netInvestmentAmount` (or `null` when `currentAum === null`).
- **Return Method**:
  - Computes **XIRR** (Newton-Raphson solver on dated cash flows + terminal `currentAum` on `todayISO`) when dated `cashFlows` span $\ge 30$ days and converge cleanly.
  - Falls back to **Absolute ROI**: $\frac{\text{currentAum} - \text{netInvestmentAmount}}{\text{netInvestmentAmount}} \times 100$ when `netInvestmentAmount > 0`.
  - Returns `null` (`N/A`) when `currentAum === null` or `netInvestmentAmount <= 0`.

## 2. Client Classification & Auto-Segmentation (`src/lib/clientRules.ts`)

- Evaluated against configurable `OrganizationSettings.classificationThresholds` (`evaluateAutoSegmentFromAum`):
  - **Ultra HNI**: Portfolio AUM $\ge$ `ultraHniMinAum` (default ₹2,00,00,000 / ₹2 Cr) OR Annual Income $\ge$ `ultraHniMinIncome`.
  - **HNI**: Portfolio AUM $\ge$ `hniMinAum` (default ₹25,00,000 / ₹25 L) OR Annual Income $\ge$ `hniMinIncome`.
  - **Retail**: Otherwise.
- **Manual Override**: If `client.classificationOverride?.isOverridden` is `true`, automatic AUM upgrades preserve the overridden segment (`changed: false`).

## 3. Family AUM Consolidation (`computeFamilyAumMetrics`)

- Links active clients sharing `familyGroupId` or `familyHeadClientId`.
- Deduplicates **Joint** holdings (`holdingMode === 'Joint'`) using `folioOrPolicyNo + productName + currentValue` so family totals are never double-counted.
- Non-client `FamilyMember` and `NomineeRecord` entries do not contribute standalone portfolio records.

## 4. Insurance Sum Assured vs. Client AUM vs. Company Revenue Separation

- **Insurance Sum Assured / Proposed Cover**: Stored on `InsuranceProposal.proposalDetails.sumProposed` and `InsurancePolicyRecord.sumAssured`; **never** added to Client Investment AUM.
- **Client Investment AUM**: Derived strictly from `Investment` holdings (e.g., active LIC policy surrender/fund value recorded in `investments`).
- **Company Revenue**: Stored on `RevenueRecord` (`recognizedRevenue`, `amountReceived`); **never** derived from `Lead.expectedInvestment` or `Investment.currentValue`.

## 5. Monthly Revenue, Employee Investment Split & Zero-Target Guards (`src/lib/analytics.ts`)

- **Monthly Company Revenue (`computeMonthlyRevenueMetrics`)**:
  - Excludes records with `revenueStatus === 'Cancelled'`.
  - Matches active `BusinessGoal` (`kpiType === 'Revenue'`, `unit === 'INR'`) for the selected `YYYY-MM`, falling back to `settings.monthlyCompanyRevenueTarget`.
  - **Zero-Target Guard**: When `target <= 0`, `isZeroTarget = true`, `pct = 0`, and UI displays `N/A` (never divides by `0` or coerces target to `1`).
- **Advisor Investment Brought In (`computeEmployeeInvestmentSplit`)**:
  - Aggregates active `Investment.investedAmount` (excluding `Cancelled`/`Rejected` investments and archived clients) attributed to `broughtByEmployeeId` (or client `primaryRmId`).
  - Uses largest-remainder rounding (`roundPercentagesTo100`) so non-zero slice percentages sum to exactly `100%`.

## 6. Consolidated Overdue Activities & Leap-Year Date Resolution

- **Consolidated Overdue (`buildConsolidatedOverdueActivities`)**:
  - Merges overdue Tasks (`status !== 'Completed' && status !== 'Cancelled'`), overdue Scheduled Reviews, overdue KYC reverifications, and overdue Client `nextClientReview` dates (`< todayISO` in IST).
  - Deduplicates per client by review/KYC key and sorts strictly by `Priority (High -> Medium -> Low)` then `overdueDays` descending.
- **Feb 29 Leap-Year Handling (`resolveAnnualDateInYear`, `getEighteenthBirthdayISO`, `DashboardPage.tsx`, `CalendarPage.tsx`)**:
  - Birthdays, marriage anniversaries, and 18th-birthday minor thresholds born on **Feb 29** automatically clamp to **Feb 28** in non-leap years (`!isLeapYear(year)`), and remain **Feb 29** in leap years.
