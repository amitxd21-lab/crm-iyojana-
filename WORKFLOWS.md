# End-to-End Workflows

## 1. Lead-to-Client Conversion Workflow

1. Advisor works a prospect in **Lead Master** (`/leads`) with optional city, DOB, marital status, goals, and activity timeline.
2. On conversion (`POST /api/leads/:id/convert`), user selects **Create New Client** or **Link to Existing Client** and completes the conversion readiness checklist.
3. Backend atomically marks the Lead `CLOSED` (`Converted`), transfers all `FinancialGoal` items and `TaskItem` links to the resulting Client ID, appends conversion activity logs + Client History entry, and **does not** fabricate investments or revenue.

## 2. Client Onboarding, KYC & Account Opening Workflow

1. **Create Client Wizard** (`src/components/clients/ClientFormModal.tsx`): Live duplicate detection (`Mobile`, `Email`, `PAN`, `Name+DOB`), conditional `Married`/`Unmarried` fields, WhatsApp/Correspondence auto-sync, family & nominee linking, 5-role assignments, and advisor-confirmed risk profile.
2. **KYC (8 States)**: `Not Started` -> `Documents Requested` -> `Submitted` -> `Under Review` -> `Verified` (or `Additional Information Required` / `Rejected` / `Re-verification Required`).
3. **Account Opening (9 States)**: `Not Initiated` -> `Application Started` -> `Documents Pending` -> `Submitted` -> `Under Processing` -> `Opened` (or `Additional Information Required` / `Rejected` / `Cancelled`).
4. **Automated Task Generation**: Server transaction runs `evaluateClientAutomation` to assign Operations/KYC tasks for incomplete KYC/Account/Nominee records without duplicating tasks.

## 3. Priority-First Task Sorting & Calendar Integration

- `sortTasksPriorityFirst()` orders pending tasks ahead of completed ones by urgency (`Overdue` -> `Due Today` -> `Upcoming`), priority (`High` -> `Medium` -> `Low`), earliest due date, and IST time.
- **Calendar & Reminders** (`/calendar`) consolidates Tasks, Client Reviews, Client Birthdays, Marriage Anniversaries (Married clients), Insurance Policy Renewals / FD Maturities, and Minor Nominee Turning-18 milestones.
