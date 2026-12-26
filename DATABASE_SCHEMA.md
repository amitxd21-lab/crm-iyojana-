# DATABASE_SCHEMA — iYojana CRM SQLite & Client State (Schema v3)

Database Engine: **Node.js built-in SQLite (`node:sqlite` `DatabaseSync`)** managed in `/src/server/db.ts`.
WAL mode (`PRAGMA journal_mode = WAL`) and foreign key enforcement (`PRAGMA foreign_keys = ON`) are enabled on disk-backed databases.

## Schema Migrations (`schema_migrations`)
| Version | Migration | Key Additions |
|---|---|---|
| `1` | `initial_crm_relational_schema` | Core tables (`crm_settings`, `employees`, `leads`, `clients`, `financial_goals`, `products`, `investments`, `revenues`, `business_goals`, `tasks`, `client_reviews`, `business_rules`, `audit_logs`) |
| `2` | `client_master_v2_columns` | `clients.client_type`, `clients.nominee_status`, `tasks.automation_key` |
| `3` | `import_batches_and_excel_v3` | `import_batches` table for transactional Excel/CSV imports & rollbacks, plus one-time legacy team seed migration |

## Core Tables

- **`crm_settings`**: Firm settings (`monthlyCompanyRevenueTarget`, `defaultReviewCycleDays`, NIF taxonomy config, HNI/Ultra HNI thresholds, `savedClientViews`).
- **`employees`**: Team profiles with RBAC role (`Admin`, `Manager`, `Advisor`, `Operations`, `Reviewer`), reporting manager hierarchy, active flag, and monthly revenue/SIP targets.
- **`clients`**: 13-section Client Master stored across indexed columns (`id`, `full_name`, `mobile`, `email`, `pan_masked`, `segment`, `client_type`, `client_status`, `kyc_status`, `account_opening_status`, `nominee_status`, `primary_rm_id`, `reporting_manager_id`, `source_lead_id`, `is_archived`) plus full JSON payload (`payload_json`). Unattributed imports store `primary_rm_id = ''`.
- **`leads`**: Prospect records with `lead_status` (`OPEN`, `WORKING`, `CLOSED`), `lead_owner_id`, `converted_client_id`, and nested `activities`.
- **`investments`**: Client holdings (`id`, `client_id` FK → `clients(id) ON DELETE CASCADE`, `product_category`, `invested_amount`, `current_value`, `payload_json`) including `transactionStatus` (`Active`, `Matured`, `Surrendered`, `Cancelled`, `Rejected`), `broughtByEmployeeId`, `payMode`, `sumAssured`, `maturityDate`, and `dataSource`.
- **`financial_goals`**: Client/Lead goals linked by `linked_type` & `linked_id`.
- **`revenues`**: Recognized advisory revenues (`client_id`, `employee_id`, `revenueDate`, `recognizedRevenue`, `amountReceived`, `revenueType`).
- **`business_goals`**: Monthly & quarterly KPI targets (`kpi_type`, `period`, `targetValue`, `achievedValue`, `unit`).
- **`tasks`**: Open, pending, overdue, and completed tasks with `priority` (`High`, `Medium`, `Low`), `dueDate`, `status`, and deterministic `automation_key` to prevent duplicates.
- **`client_reviews`**: Scheduled, rescheduled, and completed client portfolio reviews.
- **`business_rules`**: Declarative IF/ELSE Client Master workflow automation toggles.
- **`import_batches`**: Transactional import ledger:
  - `id` (`TEXT PRIMARY KEY`, e.g., `IMP-17325...`)
  - `target_module` (`Clients` | `Investments` | `Leads`)
  - `file_name`, `sheet_name`, `duplicate_policy` (`skip` | `update` | `create`)
  - `imported_at`, `imported_by_id`
  - `rolled_back_at`, `rolled_back_by_id`
  - `payload_json` (validation issue summary, `insertedIds`, `updatedIds`)
  - `snapshot_json` (pre-import serialized records for exact rollback restoration)
- **`audit_logs`**: Chronological RBAC action audit trail (`entity_type`, `entity_id`, `action`, `actor_id`, `actor_role`, `summary`, `timestamp`).
