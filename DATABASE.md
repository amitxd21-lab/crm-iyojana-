# Database Architecture & Schema Migrations

Implemented in `src/server/db.ts` using Node.js built-in `node:sqlite` (`DatabaseSync`) persisted at `data/iyojana_crm.db` (or `:memory:` for ephemeral test runs), with `PRAGMA foreign_keys = ON;` and `PRAGMA journal_mode = WAL;`.

## Relational Tables

- `schema_migrations`: Tracks applied migration versions (`version`, `name`, `applied_at`).
- `crm_settings`: Singleton organization configuration JSON (NIF naming, classification thresholds, saved client views, review cycle defaults).
- `employees`: Team members with `role`, `access_role` (`Admin` | `Manager` | `Advisor` | `Reviewer`), `reporting_manager_id`, and `is_active`.
- `leads`: Prospect records (`lead_status`, `lead_owner_id`, `converted_client_id`, `payload_json`).
- `clients`: Core client master columns (`id`, `full_name`, `mobile`, `email`, `pan_masked`, `segment`, `client_type`, `client_status`, `kyc_status`, `account_opening_status`, `nominee_status`, `primary_rm_id`, `reporting_manager_id`, `source_lead_id`, `is_archived`, `archived_at`, `payload_json`).
- `client_family_members`: Normalized family rows referencing `clients(id) ON DELETE CASCADE`.
- `client_nominees`: Normalized nominee rows referencing `clients(id) ON DELETE CASCADE` and optional `linked_family_member_id`.
- `client_documents`: Document Vault rows referencing `clients(id) ON DELETE CASCADE` with `sensitive` flag and `verification_status`.
- `client_history`: Immutable audit entries referencing `clients(id) ON DELETE CASCADE`.
- `products`, `investments`, `financial_goals`, `revenue_records`, `business_goals`, `tasks`, `client_reviews`, `business_rules`: Supporting CRM tables.

## Schema Migrations (`v1` -> `v2`)

1. **Migration v1 (`initial_normalized_schema_v1`)**: Creates all core relational tables and indexes.
2. **Migration v2 (`client_master_v2_columns`)**: Adds `archived_at` column cleanly if upgrading from v1 and normalizes legacy values via `src/lib/migrations.ts`:
   - `segment`: `'HHNI'` -> `'HNI'`
   - `clientStatus`: `'Onboarding'` -> `'New'`
   - `kycStatus`: `'Completed'` -> `'Verified'`, `'Pending'` -> `'Documents Requested'`, `'In Progress'` -> `'Under Review'`
   - `accountOpeningStatus`: `'Pending'` -> `'Documents Pending'`, `'In Progress'` -> `'Under Processing'`
