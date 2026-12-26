# Business Rules & Automation Engine

Defined in `src/lib/clientRules.ts` and editable via **Masters & Settings** (`/settings`). Rules evaluate declaratively using `IF` / `ELSE IF` / `ELSE` branches (`EQUALS`, `NOT_EQUALS`, `IN`, `LT`, `LTE`, `GT`, `GTE`, `IS_EMPTY`) against a client runtime context.

## Default Active Rules

1. **`RULE-MARITAL-SPOUSE`**: `IF maritalStatus == 'Married'` -> show spouse fields, optional anniversary, spouse nominee/client linking; `ELSE` -> hide spouse UI group without deleting stored family records.
2. **`RULE-MINOR-NOMINEE-GUARDIAN`**: `IF nomineeStatus == 'Available'` AND minor nominee (<18) lacks guardian Name/Relationship/Contact -> flag compliance error and create High-priority Operations task.
3. **`RULE-NOMINEE-PENDING-TASK`**: `IF nomineeStatus IN ['Pending', 'Not Available']` -> create `Nominee Verification` follow-up task for Primary RM.
4. **`RULE-KYC-DOCS-PENDING`**: `IF kycStatus IN ['Not Started', 'Documents Requested', 'Additional Information Required', 'Pending']` -> create High-priority KYC collection task for Operations Employee.
5. **`RULE-KYC-REJECTED-CORRECTION`**: `IF kycStatus == 'Rejected'` -> create High-priority urgent correction task for KYC Reviewer (`dueOffsetDays: 1`).
6. **`RULE-ACCOUNT-OPENING-INCOMPLETE`**: `IF accountOpeningStatus IN ['Application Started', 'Documents Pending', 'Additional Information Required', 'Rejected', 'Pending', 'In Progress']` AND `clientStatus != 'Inactive'` -> create Account Opening Operations task.
7. **`RULE-REVIEW-APPROACHING`**: `IF daysToNextReview <= 7` AND `clientStatus != 'Inactive'` -> create `Client Review` task for Primary RM.
8. **`RULE-INSURANCE-RENEWAL`**: `IF hasUpcomingInsuranceRenewal` (policy `renewalDate` within 30 days) -> create High-priority `Insurance Renewal` task.
9. **`RULE-OVERDUE-ESCALATION`**: `IF hasCriticalOverdueTask` (non-escalation High-priority task overdue > 2 days) -> escalate to `reportingManagerId`.
10. **`RULE-INACTIVE-EMPLOYEE-FLAG`**: `IF hasInactiveAssignedEmployee` -> flag `reportingManagerId` to reassign client ownership.

## Idempotency & Milestone Triggers

- Every auto-generated task stores a deterministic `automationKey` (e.g., `RULE-NOMINEE-PENDING-TASK:missing_nominee_task:CL-2004`). Re-running automation skips any existing key, preventing duplicate tasks and infinite loops.
- Minor nominees attaining age 18 within 90 days trigger `MINOR-ADULT-REVIEW:{clientId}:{nomineeId}` to re-verify major KYC.
- **Fair Risk Profiling**: Risk Profile defaults to `'Not Assessed'` (`advisorConfirmed: false`) and is never derived from age, gender, marital status, or income.
- **Configurable Classification Thresholds**: `suggestClientClassification()` provides non-binding `Retail` / `HNI` / `Ultra HNI` recommendations in the Client form based on Settings thresholds.
