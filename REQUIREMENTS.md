# iYojana CRM — Requirements & Scope Specification

**Tagline:** Smarter Leads. Stronger Client Relationships.  
**Terminology Policy:** Uses **Client** throughout; never uses Customer.  
**Locale Defaults:** Currency `INR (₹)`, Timezone `Asia/Kolkata (IST)`, Date Format `DD/MM/YYYY`.

## 1. Functional Scope

1. **Preserved CRM Modules**:
   - Executive Dashboard, Lead Master (with transactional Lead-to-Client conversion), Product Master, Investment Master, Financial Goals & SIP/SWP Planner, Revenue Master, Business Goals & KPI, Employee Performance, Priority-Sorted Tasks & Follow-ups, Client Reviews, Calendar & Reminders, Reports & Analytics, and Masters & Settings.
2. **Upgraded Client Master (Single Unified Module)**:
   - Integrated 13-section Client creation wizard and 360° Client Detail profile without creating separate Family Master or Nominee Master sidebar modules.
   - Supports client types: `Individual`, `Joint`, `HUF`, `Corporate`, and `Trust`.
   - Supports classifications: `Retail`, `HNI`, and `Ultra HNI` (legacy `HHNI` automatically migrated to `HNI`).
   - Supports client statuses: `New`, `Active`, `Existing`, `Inactive`, `High Priority`, `Review Due` (legacy `Onboarding` migrated to `New`).
3. **Family & Nominee Integration**:
   - Inline family member management (spouse, children, parents, siblings, HUF members, dependants, and links to existing CRM Client records).
   - Conditional `Married` / `Unmarried` UI logic that hides spouse inputs for unmarried clients while retaining existing family and dependant records.
   - Nominee management supporting reuse of family members (`linkedFamilyMemberId`), 100% total allocation enforcement, minor nominee (<18) mandatory guardian compliance, and turning-18 review automation.
4. **KYC, Account Opening & Document Vault**:
   - 8-state KYC workflow (`Not Started` through `Re-verification Required`) and 9-state Account Opening workflow (`Not Initiated` through `Cancelled`).
   - Client-type adaptive checklists (`Individual`, `Joint`, `HUF`, `Corporate`, `Trust`) and role-restricted Document Vault records.
5. **Employee Assignments & RBAC**:
   - Five role assignments per client: Primary RM, Secondary Advisor, Operations Employee, KYC Reviewer, Reporting Manager.
   - Role-based access control (`Admin`, `Manager`, `Advisor`, `Reviewer`) enforced server-side with HMAC-SHA256 Bearer session tokens and privacy masking.
6. **Backend Persistence & Business Automation**:
   - Express + built-in Node SQLite (`node:sqlite` `DatabaseSync`) with WAL mode, versioned schema migrations, declarative IF/ELSE business rules engine, idempotent task automation, CSV/SpreadsheetML (`.xls`) exports, and JSON backup/restore.
