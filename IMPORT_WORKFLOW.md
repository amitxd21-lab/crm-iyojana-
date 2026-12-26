# IMPORT_WORKFLOW — Multi-Sheet Excel & CSV Importer Guide

Accessible from:
- **Client Master** → `Import Excel/CSV`
- **Investment Master** → `Import Excel/CSV`
- **Masters & Settings** → **Data Import Center** → `Open Excel / CSV Importer`

## 4-Step Import Wizard (`/src/components/import/ExcelImportModal.tsx`)

### Step 1: Upload Workbook & Choose Target Module
- Supports `.xlsx`, `.xls`, and `.csv` via SheetJS (`xlsx`).
- Automatically inspects every worksheet, skipping title banner rows (e.g., merged title rows above the actual header row) so real column headers (`User Name`, `Policy No`, `DOC`, `Premium`, etc.) are detected accurately.
- Users select:
  - **Target Module**: `Clients`, `Investments`, or `Leads`
  - **Worksheet Tab** (when multiple sheets exist)
  - **Duplicate Policy**:
    - `Skip duplicates` (default — preserves existing records)
    - `Update existing` (overwrites matching records while saving rollback snapshot)
    - `Create duplicate` (appends with a new CRM ID)

### Step 2: Column Mapping
- Auto-matches spreadsheet column headers against known field aliases (`autoDetectColumnMappings`).
- Users can override or clear (`-- Ignore Column --`) any column mapping before proceeding.
- Required mappings are verified cleanly before execution:
  - **Clients**: `fullName`
  - **Investments**: `clientName`, `folioOrPolicyNo`, `investedAmount`
  - **Leads**: `fullName`

### Step 3: Preview, Anomaly Summary & Validation CSV
- Displays live counts: `Total Rows`, `Valid Rows`, `Warnings`, `Errors / Rejected`, and `Skipped Duplicates`.
- Lists per-row validation issues (`Row #`, `Severity`, `Field`, `Message`).
- Provides `Download Validation Report CSV` for offline spreadsheet cleanup.

### Step 4: Transactional Commit & History Rollback
- Executing an import calls `POST /api/imports/execute` (blocked with `403` for `Reviewer` role).
- SQLite `executeImportBatchTx` inserts/updates records inside an atomic `BEGIN IMMEDIATE ... COMMIT` transaction and saves pre-update snapshots inside `import_batches`.
- **Import History & Rollback Tab** (also visible in **Settings → Data Import Center**):
  - Shows batch timestamp, actor, inserted/updated counts, and status (`Applied` / `Rolled Back`).
  - `Admin` and `Manager` roles can click **Rollback** (`POST /api/imports/:id/rollback`) to atomically delete inserted records and restore prior values of updated records.
