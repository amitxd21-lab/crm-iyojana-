# iYojana CRM — Validation Rules & Data Integrity Guards

All critical business validations run on **both** the React UI (`src/lib/validators.ts`, `src/lib/insuranceValidators.ts`, `src/lib/mfSelection.ts`) and the Express API (`src/server/app.ts`) so direct API calls cannot bypass integrity checks.

## 1. Client Master Validation (`validateClientRecord`)

| Field / Area | Rule | Error Handling |
|---|---|---|
| Full / First Name | `firstName` or `fullName` must be non-empty. | `400` on server; inline field alert in UI |
| Date of Birth | Required valid `YYYY-MM-DD`; evaluated accurately including Feb 29 leap years. | `400` |
| Marital Status | Strictly `'Married'` or `'Unmarried'`. | `400` |
| Primary / Alternate / WhatsApp Mobile | Must normalize to a valid 10-digit Indian mobile (`^[6-9]\d{9}$`, stripping `+91`/`0`). | `400` |
| Email | Valid email pattern (`^[^\s@]+@[^\s@]+\.[^\s@]{2,}$`). | `400` |
| PIN Code | Optional; when provided must be 6-digit Indian PIN (`^[1-9]\d{5}$`). | `400` |
| PAN Reference | Must match `^[A-Z]{5}\d{4}[A-Z]$` or masked `AB***1234F` / `ABC**1234F`. Zero hardcoded fallback PANs exist in Lead Conversion or Client forms. | `400` |
| Entity Types | `HUF` requires `hufKartaName`; `Corporate` requires `corporateLegalName`; `Trust` requires `trustName`. | `400` |
| Duplicate Detection | Checks mobile, email, PAN, and name+DOB prior to creation. | `409 Conflict` unless `allowDuplicateOverride: true` |

## 2. Nominee Validation (`validateNominees`)

- When `nomineeStatus === 'Available'`:
  - At least **1** nominee is required.
  - Sum of `allocationPct` across all nominees must equal **100%** ($\pm 0.01$).
  - Each nominee requires `fullName`, `relationship`, and valid `dob`.
  - **Minor Nominee Check**: If `calculateAge(nom.dob, todayISO) < 18` (with Feb 29 18th-birthday clamping via `getEighteenthBirthdayISO`), `guardianName`, `guardianRelationship`, and a valid 10-digit Indian `guardianContact` are mandatory.

## 3. KYC Status Transition Rules (`validateKycTransition`)

- Transitioning `Not Started` $\rightarrow$ `Verified` directly is **blocked (`400`)** unless at least one verification proof exists (`panVerified`, `ckycCompleted`, or uploaded KYC document).
- Setting KYC Status to `'Rejected'` or `'Additional Information Required'` requires a non-empty `rejectionReason`.

## 4. Lead Lifecycle Rules

- Creating a lead requires a non-empty `fullName`.
- Creating or updating an open/working lead with `nextFollowUpDate` automatically generates a deduplicated linked follow-up `TaskItem` (`automationKey: lead-followup-${lead.id}-${nextFollowUpDate}`).
- Converting an already-converted lead returns `409 Conflict`.
- Deleting a converted lead (`convertedClientId` or `closureOutcome === 'Converted'`) returns `400 Bad Request`.
- Non-converted closed leads (`Unqualified`, `On Hold`, `Lost`, `Duplicate`) can be reopened to `WORKING`.

## 5. Investment, Revenue, Task & Business Goal Validation

- **Investments (`validateInvestmentPayload`)**: Requires `clientId` referencing an existing client, non-empty `productName`, non-negative `investedAmount`, and non-negative `currentValue` whenever `valuationStatus !== 'Missing'`.
- **Revenues (`validateRevenuePayload`)**: Requires `clientId` referencing an existing client, non-empty `productName`, non-negative amounts (`expectedRevenue`, `recognizedRevenue`, `amountReceived`), and mandatory `reversalReason` when `revenueStatus === 'Cancelled'`.
- **Tasks (`PUT /api/tasks/:id`)**: Requires `title` & `dueDate` on creation; cancelling (`status === 'Cancelled'`) requires a non-empty `cancelledReason`; completing stamps `completionDate`.
- **Business Goals (`POST/PUT /api/business-goals`)**: Rejects negative `targetValue` (`< 0` $\rightarrow$ `400`); zero targets (`0`) are permitted and surfaced safely as `N/A` in KPI progress calculations.

## 6. Mutual Fund & Insurance Rules

- **Mutual Fund Suitability**: Blocks `riskProfile === 'Not Assessed'`, validates positive SIP/lump-sum/STP/SWP thresholds and ELSS 3-year lock-in horizon, and flags outdated scheme factsheets (`> 90` days).
- **Insurance Proposal**: Validates magic bytes & size on document uploads, minor nominee appointee rules, 100% nominee split, and authorized person signature on Medical records.
