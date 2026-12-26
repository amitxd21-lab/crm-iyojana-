# iYojana CRM — Master Build Prompt

Paste this entire document into your coding agent and attach `iYojana_Zoho_Demo_Data.xlsx`. If an iYojana CRM repository or dashboard preview already exists, provide it with the prompt.

## 1. Assignment and completion criteria

Act as the full-stack engineer, CRM implementer and QA engineer for iYojana, an Indian financial-services firm. Build a working internal CRM that tracks enquiries, follow-ups, onboarding, deals, revenue and company and employee targets. First ship a runnable demo with fictional data. Then implement and verify the Zoho CRM connection where authorized access is available. Leave a first-day operating guide Amit can follow and a demo he can show to a manager.

Inspect the existing repository, workbook, preview and project instructions before editing. Extend existing working features and reuse its stack and visual identity. For a new project, use React, TypeScript and Vite for the frontend, a TypeScript server and SQLite with migrations for the local demo. Choose a supported production database for a deployed, multi-user application if required. Commit a dependency lockfile and document the supported runtime. Work through implementation, build, test and preview in this pass. Record assumptions and continue wherever they are reversible. Ask only for decisions or authorization that block the affected work.

Use **Client** throughout all user-facing screens, labels, sample data, reports and documentation. Zoho's machine identifiers can retain names such as `Contacts`. Use INR with Indian grouping, Asia/Kolkata for reporting and due dates, ISO dates in imports, and local display dates such as 25 Nov 2026.

## 2. Run modes and data ownership

- **Demo mode** is the default and runs without Zoho credentials. Persist records across refreshes, seed the workbook data on demand without duplication, and display a clear Demo label and selected reporting period. A public preview uses isolated fictional data and no production credentials. Reset only the demo dataset.
- **Zoho mode** uses a server-side adapter and real staff authorization. Zoho is authoritative for modules mapped to it. If a Zoho edition lacks custom modules, document whether Revenue Master, Targets or Product Categories are kept in the app's database and how their Zoho references are maintained. Document ownership of each module and field before enabling writes.
- Display the actual connection state and last successful fetch. Keep datasets isolated. Surface expired credentials, unsupported features and empty results explicitly. Keep external notifications and live writes off by default. Enable authorized writes only after sandbox validation, with per-action permissions and an audit trail.
- Data in the CRM supports internal tracking. Keep KYC as status metadata and store no Aadhaar/PAN scans, payment details, or sensitive identity documents in the demo. Keep the workflow separate from transaction execution and individualized investment recommendations.

## 3. Workbook mapping and data model

Read the workbook's actual headers, ignore the generated index column, preserve reference IDs and build a mapping manifest with source headers, destination labels, API names, types, required fields, lookup rules and defaults. Use the following mapping as the starting contract. Extra application fields such as timestamps belong in the app and should be mapped into Zoho only where supported and approved.

| Workbook tab | App and Zoho destination | Workbook fields and rules |
|---|---|---|
| Leads | Leads → Zoho Leads | Lead ID, First Name, Last Name, Company, Lead Status, Client Segment, Financial Goal, Product Interest, KYC Status, Account Status, Expected Business INR, Owner. Keep the supplied Company value and validate Zoho layout requirements. |
| Clients | Clients → Zoho Contacts | Client ID, First Name, Last Name, Segment, Primary Goal, KYC Status, Account Status, Assigned Employee. Maintain conversion/source Lead ID where applicable. |
| Deals | Deals → Zoho Deals | Deal ID, Deal Name, Client ID, Product Category, Stage, Business Value INR, Expected Revenue INR, Owner. Resolve Client ID to the actual CRM lookup. Discover required layout fields such as closing date before import. |
| Revenue Master | Revenue Master → approved custom module or app database | Revenue ID, Deal ID, Client ID, Revenue Type, Expected INR, Actual INR, Status, Month. Resolve both lookups and enforce that the deal belongs to the same Client. |
| Company Targets | Company Targets → approved custom module or app database | Month, New Leads Target, Converted Clients Target, Business INR Target, Revenue INR Target, Existing Client Growth INR Target. Unique per month. |
| Employee Targets | Employee Targets → approved custom module or app database | Month, Employee, Leads Target, Conversions Target, Business INR Target, Revenue INR Target. Unique per month and employee. |
| Activities | Activities → Zoho Tasks where supported | Task ID, Related Record, Task, Stage, Due Date, Owner. Resolve the related record type and ID. Keep activity Stage distinct from completion status. |
| Product Categories | Product catalogue → picklists or catalogue storage | Segment, Product Category, Subcategory. Preserve SIF, NIF, PMS and Insurance (Life, Health). Preserve source labels and confirm business meanings and eligibility rules separately. |
| Import Guide | Runbook | Setup, field mapping, relationship checks and fictional-data handling. |

Use editable reference data for Retail, HNI and UHNI. The category tab and lead examples allow combinations that differ, so treat catalogue segment values as defaults until iYojana confirms enforceable eligibility rules. Support actual workbook stage values including Meeting Scheduled, Follow-up, KYC In Progress, Qualified, Review Meeting and Proposal Sent. Keep lead status, deal stage, KYC status and account status independent. Support workbook KYC values Not Started, Pending, In Progress and Verified. Maintain outcome states and timestamps for converted leads, won/lost deals and completed activities. Define permissible transitions in one place. Treat missing timestamps on historical records as unknown and preserve imported records.

Use database constraints for foreign keys and uniqueness. Store INR amounts using precise decimal values or integer paise. Validate types, date ranges and amounts on the server. Use stable external keys for imports, owner mappings by user ID in live mode, and explicit handling for duplicate names, unassigned records and inactive users. Add created/updated timestamps, actor IDs and archive state where applicable.

## 4. User-facing workflows

Build a responsive staff dashboard and navigation for Dashboard, Leads, Clients, Deals, Activities, Revenue Master, Targets, Reports and Settings. Use the existing iYojana dashboard reference if supplied, with readable tables, clear status labels and responsive layouts. Every visible control must work or show why it is unavailable. Include keyboard navigation, accessible form errors, loading and empty states, pagination, search and filters.

- **Leads:** Create or edit enquiries, assign an advisor, record source, interest and goal, log follow-ups, monitor KYC/account progress, and view a timeline. The workbook's five leads should be visible after import.
- **Lead conversion:** Show a review step, detect potential existing Clients and let authorized staff link the existing Client or create a new one. Preserve lineage, keep the original Lead identifiable as converted, and permit an optional linked Deal. Prevent duplicate conversion on retry or concurrent requests. Use a transaction in demo mode and reconcile ambiguous live outcomes before retry.
- **Clients:** Show contact fields where supplied, advisor, segment, primary goal, verified KYC/account status, open activities, linked deals, revenue and timeline. Restrict access by role and assignment.
- **Deals:** Create and link to a Client. Track owner, product, business value, expected revenue, stage, close date and optional loss reason. Closing a deal and recording actual revenue are independent actions. Keep amount edits and outcome changes auditable.
- **Activities:** Create and assign tasks, track upcoming/overdue/completed status, filter by owner and due date, and link to a Lead, Client or Deal where supported. Completed tasks do not appear as overdue. Use in-app reminders in demo mode.
- **Revenue:** Show expected and actual amounts with status and period. Authorized staff can record or correct actual revenue with a date, reference and audit history. Keep demo fees and commissions illustrative. Use the booked/revenue recognition month for actuals and document any workbook month fallback.
- **Targets and reports:** Provide month, owner, segment and product filters where meaningful. Show company and employee progress and a drill-down into the records behind each metric. CSV export must respect role and filter scope and escape spreadsheet formulas.
- **Settings and import:** Show connection environment, mapping validation, import preview, rejected rows, seed controls in demo, and role-permitted audit events.

## 5. Dashboard metrics

Set the initial demo reporting period to November 2026, aligned with the workbook. Implement consistent date windows and formulas with matching drill-down lists. Put metric definitions in the operating guide.

| Metric | Rule |
|---|---|
| New leads | Count leads created in the period. |
| Conversions | Count distinct leads converted in the period. For a conversion rate use leads created in the selected cohort as the denominator and converted leads from that same cohort as the numerator. Show unavailable for a zero denominator. |
| Open pipeline | Sum business value for open deals in the selected scope. Label date semantics explicitly. |
| Won business | Sum business value for deals won in the period by won date. |
| Expected revenue | Sum the revenue forecast once using Revenue Master rows for covered deals. Keep deal estimates visible in the pipeline and avoid combining them with the same deal's ledger forecast. |
| Actual revenue | Sum actual recognized amounts in the reporting month using the ledger only. |
| Existing Client growth | For the demo, use won business in the period from Clients onboarded before the period began. Label this as a demo assumption for review. |
| Target attainment | Actual divided by the applicable company or employee target. Show unavailable when a target is missing or zero. |

Imported leads and Clients lack historical creation and conversion dates. If dates are needed to illustrate the dashboard, add clearly marked synthetic demo dates in the demo fixture layer, keep the original workbook values intact, and exclude synthetic dates from live import. The original workbook gives 5 leads, 2 Clients, 2 deals, 2 revenue rows, 1 company target, 2 employee targets, 3 activities and 5 product rows. The workbook's combined deal value is ₹12,30,000, expected ledger revenue is ₹17,400 and actual ledger revenue is ₹0. The November company business target is ₹1,00,00,000 and revenue target is ₹1,50,000.

## 6. Zoho setup, OAuth and diagnostics

Use official Zoho documentation and inspect the organization, data centre, CRM edition, layout, permissions, API metadata and supported operations before choosing routes, OAuth scopes and API names. The previous Zoho flow used an India URL, so verify India first. Derive the accounts host from the validated data centre and use the API domain returned by Zoho for the connected organization, validating it against approved Zoho hosts. Browser sign-in alone does not verify that an API grant or tool connection works.

Choose one authorized flow. Use the approved managed connector where it meets the project's needs. For a custom website integration, register its own OAuth client and exact redirect URI and exchange authorization codes server-side. Keep connector-managed ChatGPT callbacks with their connector. Generate a fresh authorization request, verify state, keep tokens encrypted server-side, refresh securely and use least-privilege scopes for each chosen operation. Keep secrets, tokens and Client information out of browser bundles, repositories, screenshots and logs. Provide a redacted `.env.example` for settings actually used.

When a previous authorization URL errors, record the sanitized error and check the registered callback (scheme, host, path and trailing slash), data centre, scope spelling and permissions, grant expiry, single-use code and authorized organization. Confirm connection with a minimal read and module metadata inspection. For missing scopes, show the affected feature and approved fix. Handle token expiry, rate limits, pagination, partial failures and retries. Retry transient operations with backoff, honor server retry guidance, and reconcile uncertain writes by stable external key before replay. Never imply an integration is verified until a successful operation has been observed.

Implement staff sign-in, server-side session and record permissions. Suggested roles are Admin, Manager and Advisor. Admin handles configuration and imports, Manager sees approved team records and team targets, and Advisors work their assigned records plus explicitly shared items. Restrict revenue entry, exports and audit visibility separately. Audit writes, imports, conversions, assignments and settings changes, and keep demo role switching limited to isolated demo mode.

## 7. Import and deployment procedure

1. Inspect the workbook, generate a mapping preview, and show counts for new, updated, skipped and rejected rows. Identify required Zoho fields, unmapped stages, owner IDs and unresolved lookups before writing.
2. Configure or validate approved layouts, picklists and external ID fields in the sandbox. Prepare a supported CSV per module if direct workbook import is unavailable. Validate INRs, dates, case/whitespace and reference IDs. Resolve workbook advisors to sandbox user IDs.
3. Import reference data and Leads, then Clients, then Deals. Apply Revenue Master and Targets using the chosen storage. Import Activities after their parent records exist. Resolve actual Zoho IDs from the import results, and avoid relying on names when they are ambiguous.
4. Use an upsert or equivalent reconciliation supported for each destination. Preserve per-row status and remote IDs in an import manifest. Support rerunning corrected rejected rows only. In demo mode a reset may restore the seed. In live mode document reversible changes and reconcile before any rollback affecting shared records.
5. Verify workbook totals, spot-check lookup associations, and rerun the import to check that counts are stable. Use November 2026 in the first walkthrough. Do not import demo records into a production organization without explicit authorization.
6. Deploy a working synthetic preview if publishing tools are available and authorized. Otherwise provide a verified local preview and exact commands. For production document backups, migrations, secrets management, role setup, health checks and separate environment configuration.

## 8. Acceptance checks and handover

Run the project's build, lint, type checks and applicable tests. Use the normal UI entry points and cover these paths with reproducible evidence:

- Fresh install to demo sign-in and workbook data display, followed by refresh and duplicate-safe reseed.
- Create a lead, assign a follow-up, edit onboarding status, convert or link to a Client and create a Deal. Repeat conversion to verify it cannot duplicate.
- Complete a task, close a deal, record actual revenue, and verify distinct pipeline, won business and expected/actual revenue totals.
- Import an invalid owner or unknown reference and verify actionable rejected-row feedback and a safe retry.
- Check role access with a direct server request as well as through the UI. Verify filtered exports and dashboard totals against the records behind them.
- Run a Zoho read when access exists. Run a small CRUD/reconciliation test only in an approved sandbox. Report unavailable operations by name and identify the exact access or configuration needed.

Deliver the full runnable source, migrations and seeds, documented environment variables, API and field mapping, import guide, and test results. Include a short operating guide written for Amit's first day. Explain how to enter an enquiry, assign a follow-up, mark KYC progress, convert the lead, open the Client's history, track a deal and read the November targets. Provide a three-minute presentation script with one complete workflow and the starting workbook totals. End with a table covering each implementation stage, what was verified, and the evidence or remaining blocker. State exactly which environment was tested and what remains unverified.
