# iYojana CRM — Data Model & Relational Architecture

Persistence is backed by Node.js built-in SQLite (`node:sqlite` via `src/server/db.ts`, schema migrations `v1`–`v6`) with foreign-key enforcement (`PRAGMA foreign_keys = ON;`) and WAL journaling.

## 1. Core CRM Entity Relationships

| Entity / Table | Primary Key | Foreign / Relational Keys | Cascade & Relationship Semantics |
|---|---|---|---|
| `crm_settings` | `id` (`'default'`) | — | Stores thresholds (`aumRanges`, `classificationThresholds`, `monthlyCompanyRevenueTarget`, `defaultReviewCycleDays`). |
| `employees` | `id` (`EMP-*`) | `reporting_manager_id -> employees.id` | Drives RBAC (`Admin`, `Manager`, `Advisor`, `Reviewer`), team visibility, and revenue targets. |
| `leads` | `id` (`LD-*`) | `lead_owner_id -> employees.id`, `converted_client_id -> clients.id` | Holds pipeline state (`OPEN`/`WORKING`/`CLOSED`), `closureOutcome`, and conversion trace. |
| `clients` | `id` (`CL-*`) | `primary_rm_id -> employees.id`, `reporting_manager_id -> employees.id`, `source_lead_id -> leads.id`, `familyGroupId` | Central Client Master record; soft-archived via `is_archived` (`DELETE /api/clients/:id`). |
| `family_members` | `id` | `client_id -> clients.id` (`ON DELETE CASCADE`), `linked_client_id -> clients.id` | Preserved even if client marital status changes; links family AUM groups. |
| `nominees` | `id` | `client_id -> clients.id` (`ON DELETE CASCADE`), `linked_family_member_id` | Stores nomination share %, minor DOB, and mandatory guardian fields. |
| `client_documents` | `id` | `client_id -> clients.id` (`ON DELETE CASCADE`) | Metadata + sensitivity flag + verification status for client KYC/compliance vault. |
| `employee_assignments` | `client_id` | `client_id -> clients.id` (`ON DELETE CASCADE`) | Primary RM, Secondary Advisor, Operations Employee, KYC Reviewer, Reporting Manager. |
| `client_history` | `id` | `client_id -> clients.id` (`ON DELETE CASCADE`), `actor_id` | Immutable audit trail of status, classification, KYC, assignment, document, and profile edits. |
| `financial_goals` | `id` (`GL-*`) | `linked_type` (`'Client' | 'Lead'`), `linked_id` | Automatically migrated from `'Lead'` to `'Client'` during transactional lead conversion. |
| `products` | `id` (`PRD-*`) | — | Product Master catalog feeding Add Investment scheme dropdown and Mutual Fund catalog. |
| `investments` | `id` (`INV-*`) | `client_id -> clients.id` (`ON DELETE CASCADE`), optional `productId`, `linkedGoalId`, `broughtByEmployeeId` | Portfolio holdings with `valuationStatus` (`Current`/`Stale`/`Missing`), `cashFlows`, and `holdingMode`. |
| `revenues` | `id` (`REV-*`) | `client_id -> clients.id`, `employee_id -> employees.id`, optional `investmentId` | Tracks Expected / Partially Received / Received / Cancelled (with `reversalReason`) brokerage & advisory fees. |
| `business_goals` | `id` (`BG-*`) | — | Company KPI targets (`Revenue`, `New Clients`, `AUM Growth`, `SIP Book`). |
| `tasks` | `id` (`TSK-*`) | `related_type` (`'Client' | 'Lead'`), `related_id`, `assigned_to_id -> employees.id`, `automation_key` | Idempotently generated via `automation_key`; tracks `completionDate`, `cancelledReason`, and `activityHistory`. |
| `client_reviews` | `id` (`REVW-*`) | `client_id -> clients.id`, `advisorId -> employees.id` | Scheduled/Rescheduled/Completed portfolio review records. |
| `business_rules` | `id` | — | Configurable rule definitions driving `evaluateClientAutomation`. |
| `import_batches` | `id` (`IMP-*`) | `imported_by_id -> employees.id` | Tracks Excel/CSV imports (`insertedIds`, `updatedIds`, `rolled_back_at`) for atomic rollback. |

## 2. Insurance Master Tables (Migration `v5`)

- `insurance_proposals` (`client_id -> clients.id`, `assigned_advisor_id`, encrypted `aadhaar_encrypted`, `pan_encrypted`)
- Child tables with `ON DELETE CASCADE` on `proposal_id`: `insurance_nominees`, `insurance_appointees`, `insurance_family_history`, `insurance_medical_details`, `insurance_bank_details` (`account_encrypted`), `insurance_documents`, `insurance_document_files`, `insurance_payments`, `insurance_status_history`
- `insurance_policies` (`proposal_id`, `client_id`, `policy_number`, `status`, `renewal_date`)
- `insurance_follow_ups`, `insurance_audit_logs`, `insurance_config`

## 3. Mutual Fund Selection Tables (Migration `v6`)

- `mf_schemes` (`id`, `amc_name`, `scheme_name`, `category`, `subcategory`, `riskometer`, `plan_type`, `option_type`, optional `linkedProductId`)
- `mf_assessments` (`client_id -> clients.id` `ON DELETE CASCADE`, `assigned_advisor_id`, `selected_scheme_id`, `approval_status`)
