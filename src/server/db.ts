import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AIAuditLogEntry,
  AIGoalPlanRecord,
  ApprovedBasketRecord,
  BusinessGoal,
  BusinessRule,
  Client,
  ClientReview,
  CommunicationLogEntry,
  CRMState,
  DocumentationChecklistTemplate,
  Employee,
  EmployeeTargetRecord,
  FinancialGoal,
  FortnightlyReportSnapshot,
  GoogleAccountConfig,
  GoogleEventLink,
  ImportBatchRecord,
  Investment,
  Lead,
  MeetingRecord,
  MeetingRescheduleRequest,
  OrganizationSettings,
  PartnerOnboardingRecord,
  PartnerRecord,
  Product,
  RevenueRecord,
  RiskAssessmentRecord,
  SIPProposalRecord,
  SmartContact,
  TaskItem,
} from '../types/crm.ts';
import type {
  InsuranceAuditLogEntry,
  InsuranceFollowUp,
  InsuranceMasterConfig,
  InsurancePolicyRecord,
  InsuranceProposal,
} from '../types/insurance.ts';
import type { MFCriteriaAssessment, MFScheme } from '../types/mutualFund.ts';
import { createSeedData } from '../data/seedData.ts';
import {
  createCleanProductionState,
  getDefaultDocTemplates,
  getDefaultPartners,
} from '../data/cleanState.ts';
import { createInsuranceSeedData } from '../data/insuranceSeedData.ts';
import { createMfSchemesSeed, createSeedMfAssessments } from '../data/mfSchemesSeed.ts';
import { getDefaultInsuranceConfig } from '../lib/insuranceFieldMapping.ts';
import { maskAadhaarDisplay, maskBankAccountDisplay } from '../lib/insuranceValidators.ts';
import { maskPanDisplay } from '../lib/validators.ts';
import { getTodayISO_IST, addDaysIST } from '../lib/formatters.ts';
import { decryptSensitiveField, encryptSensitiveField } from './cryptoVault.ts';
import { CURRENT_SCHEMA_VERSION, migrateCRMState, normalizeClientRecord } from '../lib/migrations.ts';

export interface MigrationRecord {
  version: number;
  name: string;
  appliedAt: string;
}

export class CRMDatabase {
  public db: DatabaseSync;
  private readonly seedDemo: boolean;

  constructor(dbPath?: string, options?: { seedDemo?: boolean }) {
    this.seedDemo = options?.seedDemo ?? false;
    let resolved = dbPath || path.resolve(process.cwd(), 'data', 'iyojana_crm.db');
    if (resolved !== ':memory:') {
      try {
        const dir = path.dirname(resolved);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
      } catch {
        resolved = path.join(os.tmpdir(), 'iyojana_crm.db');
      }
    }
    try {
      this.db = new DatabaseSync(resolved);
    } catch {
      resolved = resolved === ':memory:' ? ':memory:' : path.join(os.tmpdir(), 'iyojana_crm.db');
      this.db = new DatabaseSync(resolved);
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (resolved !== ':memory:') {
      try {
        this.db.exec('PRAGMA journal_mode = WAL;');
      } catch {
        this.db.exec('PRAGMA journal_mode = DELETE;');
      }
    }
    this.runMigrations();
    this.ensureSeeded();
  }

  public withTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const res = fn();
      this.db.exec('COMMIT;');
      return res;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  private runMigrations(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const applied = new Set<number>(
      (this.db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map(
        (r) => r.version
      )
    );

    if (!applied.has(1)) {
      this.withTransaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS crm_settings (
            id TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS employees (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            role TEXT NOT NULL,
            access_role TEXT NOT NULL,
            reporting_manager_id TEXT,
            is_active INTEGER NOT NULL DEFAULT 1,
            email TEXT NOT NULL,
            branch TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS leads (
            id TEXT PRIMARY KEY,
            full_name TEXT NOT NULL,
            mobile TEXT NOT NULL,
            email TEXT NOT NULL,
            lead_status TEXT NOT NULL,
            lead_owner_id TEXT NOT NULL,
            converted_client_id TEXT,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS clients (
            id TEXT PRIMARY KEY,
            full_name TEXT NOT NULL,
            mobile TEXT NOT NULL,
            email TEXT NOT NULL,
            pan_masked TEXT NOT NULL,
            segment TEXT NOT NULL,
            client_type TEXT NOT NULL DEFAULT 'Individual',
            client_status TEXT NOT NULL,
            kyc_status TEXT NOT NULL,
            account_opening_status TEXT NOT NULL,
            nominee_status TEXT NOT NULL DEFAULT 'Pending',
            primary_rm_id TEXT NOT NULL,
            reporting_manager_id TEXT NOT NULL,
            source_lead_id TEXT,
            is_archived INTEGER NOT NULL DEFAULT 0,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS financial_goals (
            id TEXT PRIMARY KEY,
            linked_type TEXT NOT NULL,
            linked_id TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS products (
            id TEXT PRIMARY KEY,
            code TEXT NOT NULL,
            category TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS investments (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            product_category TEXT NOT NULL,
            invested_amount REAL NOT NULL,
            current_value REAL NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
          );
          CREATE TABLE IF NOT EXISTS revenues (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            employee_id TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS business_goals (
            id TEXT PRIMARY KEY,
            kpi_type TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            related_type TEXT NOT NULL,
            related_id TEXT NOT NULL,
            assigned_to_id TEXT NOT NULL,
            status TEXT NOT NULL,
            automation_key TEXT,
            payload_json TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS client_reviews (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            status TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
        `);
        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(1, 'v1_initial_crm_relational_schema', new Date().toISOString());
      });
    }

    if (!applied.has(2)) {
      this.withTransaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS family_members (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            full_name TEXT NOT NULL,
            relationship TEXT NOT NULL,
            financially_dependent INTEGER NOT NULL DEFAULT 0,
            is_existing_client INTEGER NOT NULL DEFAULT 0,
            linked_client_id TEXT,
            is_nominee INTEGER NOT NULL DEFAULT 0,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_family_client ON family_members(client_id);

          CREATE TABLE IF NOT EXISTS nominees (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            linked_family_member_id TEXT,
            full_name TEXT NOT NULL,
            relationship TEXT NOT NULL,
            dob TEXT NOT NULL,
            allocation_pct REAL NOT NULL,
            guardian_name TEXT,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_nominees_client ON nominees(client_id);

          CREATE TABLE IF NOT EXISTS client_documents (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            category TEXT NOT NULL,
            title TEXT NOT NULL,
            verification_status TEXT NOT NULL,
            sensitive INTEGER NOT NULL DEFAULT 0,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_docs_client ON client_documents(client_id);

          CREATE TABLE IF NOT EXISTS employee_assignments (
            client_id TEXT PRIMARY KEY,
            primary_rm_id TEXT NOT NULL,
            secondary_advisor_id TEXT,
            operations_employee_id TEXT,
            kyc_reviewer_id TEXT,
            reporting_manager_id TEXT,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS client_history (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            category TEXT NOT NULL,
            summary TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_history_client ON client_history(client_id);

          CREATE TABLE IF NOT EXISTS business_rules (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1,
            payload_json TEXT NOT NULL
          );
        `);

        // Migrate any pre-existing v1 client rows into normalized v2 tables
        const existingClients = this.db.prepare('SELECT payload_json FROM clients').all() as {
          payload_json: string;
        }[];
        for (const row of existingClients) {
          const parsed = JSON.parse(row.payload_json) as Client;
          const normalized = normalizeClientRecord(parsed);
          this.upsertClientNormalizedTx(normalized);
        }

        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(2, 'v2_client_master_family_nominees_rules_audit', new Date().toISOString());
      });
    }

    if (!applied.has(3)) {
      this.withTransaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS import_batches (
            id TEXT PRIMARY KEY,
            target_module TEXT NOT NULL,
            file_name TEXT NOT NULL,
            sheet_name TEXT NOT NULL,
            duplicate_policy TEXT NOT NULL,
            imported_at TEXT NOT NULL,
            imported_by_id TEXT NOT NULL,
            rolled_back_at TEXT,
            payload_json TEXT NOT NULL
          );
        `);

        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(3, 'v3_excel_dataset_and_import_batches', new Date().toISOString());
      });

      const legacyEmp3 = this.db
        .prepare('SELECT name FROM employees WHERE id = ?')
        .get('EMP-03') as { name: string } | undefined;
      const hasEmp7 = this.db
        .prepare('SELECT id FROM employees WHERE id = ?')
        .get('EMP-07') as { id: string } | undefined;
      if (this.seedDemo && legacyEmp3?.name === 'Rohan Kulkarni' && !hasEmp7) {
        this.resetToSeed();
      }
    }

    let shouldResetV4Seed = false;
    if (!applied.has(4)) {
      this.db
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(4, 'v4_full_pdf_client_and_policy_records', new Date().toISOString());

      const cntRow = this.db.prepare('SELECT COUNT(*) as cnt FROM clients').get() as { cnt: number };
      if (this.seedDemo && cntRow.cnt < 100) {
        shouldResetV4Seed = true;
      }
    }

    if (!applied.has(5)) {
      this.withTransaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS insurance_proposals (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            provider TEXT NOT NULL,
            insurance_type TEXT NOT NULL,
            proposal_status TEXT NOT NULL,
            assigned_advisor_id TEXT NOT NULL,
            sum_proposed REAL NOT NULL DEFAULT 0,
            premium REAL NOT NULL DEFAULT 0,
            aadhaar_encrypted TEXT,
            pan_encrypted TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_ins_prop_client ON insurance_proposals(client_id);
          CREATE INDEX IF NOT EXISTS idx_ins_prop_status ON insurance_proposals(proposal_status);

          CREATE TABLE IF NOT EXISTS insurance_policies (
            id TEXT PRIMARY KEY,
            proposal_id TEXT,
            client_id TEXT NOT NULL,
            provider TEXT NOT NULL,
            insurance_type TEXT NOT NULL,
            policy_number TEXT NOT NULL,
            status TEXT NOT NULL,
            renewal_date TEXT,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_ins_pol_client ON insurance_policies(client_id);

          CREATE TABLE IF NOT EXISTS insurance_nominees (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL,
            full_name TEXT NOT NULL,
            relationship TEXT NOT NULL,
            dob TEXT NOT NULL,
            nomination_pct REAL NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (proposal_id) REFERENCES insurance_proposals(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS insurance_appointees (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL,
            appointee_name TEXT NOT NULL,
            relationship TEXT NOT NULL,
            dob TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (proposal_id) REFERENCES insurance_proposals(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS insurance_family_history (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL,
            relationship TEXT NOT NULL,
            living_or_deceased TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (proposal_id) REFERENCES insurance_proposals(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS insurance_medical_details (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL UNIQUE,
            authorized_person TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (proposal_id) REFERENCES insurance_proposals(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS insurance_bank_details (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL UNIQUE,
            bank_name TEXT NOT NULL,
            ifsc_code TEXT NOT NULL,
            account_encrypted TEXT,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (proposal_id) REFERENCES insurance_proposals(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS insurance_documents (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL,
            category TEXT NOT NULL,
            status TEXT NOT NULL,
            sensitive INTEGER NOT NULL DEFAULT 0,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (proposal_id) REFERENCES insurance_proposals(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS insurance_document_files (
            doc_id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL,
            file_name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            file_size_bytes INTEGER NOT NULL,
            file_base64 TEXT NOT NULL,
            uploaded_at TEXT NOT NULL,
            FOREIGN KEY (proposal_id) REFERENCES insurance_proposals(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS insurance_payments (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL,
            amount REAL NOT NULL,
            payment_date TEXT NOT NULL,
            status TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (proposal_id) REFERENCES insurance_proposals(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS insurance_follow_ups (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL,
            client_id TEXT NOT NULL,
            follow_up_type TEXT NOT NULL,
            due_date TEXT NOT NULL,
            assigned_to_id TEXT NOT NULL,
            status TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS insurance_status_history (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL,
            changed_at TEXT NOT NULL,
            to_status TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (proposal_id) REFERENCES insurance_proposals(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS insurance_audit_logs (
            id TEXT PRIMARY KEY,
            proposal_id TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            action TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS insurance_config (
            id TEXT PRIMARY KEY,
            payload_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
        `);

        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(5, 'v5_insurance_master_relational_schema', new Date().toISOString());
      });
    }

    if (!applied.has(6)) {
      this.withTransaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS mf_schemes (
            id TEXT PRIMARY KEY,
            amc_name TEXT NOT NULL,
            scheme_name TEXT NOT NULL,
            category TEXT NOT NULL,
            subcategory TEXT NOT NULL,
            riskometer TEXT NOT NULL,
            plan_type TEXT NOT NULL,
            option_type TEXT NOT NULL,
            last_updated_date TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS mf_assessments (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            investment_objective TEXT NOT NULL,
            risk_profile TEXT NOT NULL,
            investment_type TEXT NOT NULL,
            approval_status TEXT NOT NULL,
            assigned_advisor_id TEXT NOT NULL,
            selected_scheme_id TEXT,
            selection_date TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_mf_assess_client ON mf_assessments(client_id);
          CREATE INDEX IF NOT EXISTS idx_mf_assess_status ON mf_assessments(approval_status);
        `);

        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(6, 'v6_mutual_fund_selection_schema', new Date().toISOString());
      });
    }

    if (!applied.has(7)) {
      this.withTransaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS employee_credentials (
            employee_id TEXT PRIMARY KEY,
            password_hash TEXT NOT NULL,
            must_change_password INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            updated_by_id TEXT NOT NULL,
            FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS smart_contacts (
            id TEXT PRIMARY KEY,
            full_name TEXT NOT NULL,
            mobile TEXT NOT NULL,
            email TEXT NOT NULL,
            company TEXT NOT NULL,
            conversion_status TEXT NOT NULL,
            converted_lead_id TEXT,
            owner_id TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_contacts_mobile ON smart_contacts(mobile);

          CREATE TABLE IF NOT EXISTS partners (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            verification_status TEXT NOT NULL,
            integration_mode TEXT NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 1,
            payload_json TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS partner_onboardings (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            partner_id TEXT NOT NULL,
            current_stage TEXT NOT NULL,
            overall_status TEXT NOT NULL,
            assigned_to_id TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_po_client ON partner_onboardings(client_id);

          CREATE TABLE IF NOT EXISTS approved_baskets (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            partner_id TEXT NOT NULL,
            basket_name TEXT NOT NULL,
            status TEXT NOT NULL,
            assigned_to_id TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_baskets_client ON approved_baskets(client_id);

          CREATE TABLE IF NOT EXISTS doc_checklist_templates (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            product_category TEXT NOT NULL,
            partner_name TEXT,
            is_active INTEGER NOT NULL DEFAULT 1,
            payload_json TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS ai_audit_logs (
            id TEXT PRIMARY KEY,
            timestamp TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            action_level TEXT NOT NULL,
            provider TEXT NOT NULL,
            execution_status TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_ai_audit_ts ON ai_audit_logs(timestamp);
        `);

        // Strictly enforce 3 active employees: Supriya (EMP-03), Aditya (EMP-07), Devashree (EMP-04)
        const removedEmpIds = new Set(['EMP-01', 'EMP-02', 'EMP-05', 'EMP-06']);
        const fallbackId = 'EMP-03';
        const remapId = (id?: string): string | undefined =>
          id && removedEmpIds.has(id) ? fallbackId : id;

        // Upgrade EMP-03 to Principal Advisor (Admin) if present
        const emp3Row = this.db
          .prepare('SELECT payload_json FROM employees WHERE id = ?')
          .get('EMP-03') as { payload_json: string } | undefined;
        if (emp3Row) {
          const parsedEmp3 = JSON.parse(emp3Row.payload_json) as Employee;
          const updatedEmp3: Employee = {
            ...parsedEmp3,
            name: 'Supriya Rajan Kubal',
            role: 'Principal Advisor',
            accessRole: 'Admin',
            reportingManagerId: undefined,
            isActive: true,
          };
          this.upsertEmployeeTx(updatedEmp3);
        }

        // Remove legacy unused employee rows
        this.db.exec(`DELETE FROM employees WHERE id IN ('EMP-01', 'EMP-02', 'EMP-05', 'EMP-06');`);

        // Remap references in existing tables cleanly
        const clientRows = this.db.prepare('SELECT payload_json FROM clients').all() as { payload_json: string }[];
        for (const r of clientRows) {
          const c = normalizeClientRecord(JSON.parse(r.payload_json) as Client);
          const nextPrimary = remapId(c.assignments.primaryRmId) || fallbackId;
          const nextSecondary = remapId(c.assignments.secondaryAdvisorId);
          const nextOps = remapId(c.assignments.operationsEmployeeId) || fallbackId;
          const nextKyc = remapId(c.assignments.kycReviewerId) || fallbackId;
          const nextMgr = remapId(c.assignments.reportingManagerId) || fallbackId;
          const nextHead = remapId(c.investmentHeadId) || fallbackId;
          if (
            nextPrimary !== c.assignments.primaryRmId ||
            nextSecondary !== c.assignments.secondaryAdvisorId ||
            nextOps !== c.assignments.operationsEmployeeId ||
            nextKyc !== c.assignments.kycReviewerId ||
            nextMgr !== c.assignments.reportingManagerId ||
            nextHead !== c.investmentHeadId
          ) {
            this.upsertClientNormalizedTx({
              ...c,
              relationshipManagerId: nextPrimary,
              investmentHeadId: nextHead,
              assignments: {
                primaryRmId: nextPrimary,
                secondaryAdvisorId: nextSecondary,
                operationsEmployeeId: nextOps,
                kycReviewerId: nextKyc,
                reportingManagerId: nextMgr,
              },
            });
          }
        }

        const leadRows = this.db.prepare('SELECT payload_json FROM leads').all() as { payload_json: string }[];
        for (const r of leadRows) {
          const l = JSON.parse(r.payload_json) as Lead;
          const nextOwner = remapId(l.leadOwnerId) || fallbackId;
          if (nextOwner !== l.leadOwnerId) {
            this.upsertLeadTx({ ...l, leadOwnerId: nextOwner });
          }
        }

        const taskRows = this.db.prepare('SELECT payload_json FROM tasks').all() as { payload_json: string }[];
        for (const r of taskRows) {
          const t = JSON.parse(r.payload_json) as TaskItem;
          const nextAssigned = remapId(t.assignedToId) || fallbackId;
          if (nextAssigned !== t.assignedToId) {
            this.upsertTaskTx({ ...t, assignedToId: nextAssigned });
          }
        }

        const revRows = this.db.prepare('SELECT payload_json FROM revenues').all() as { payload_json: string }[];
        for (const r of revRows) {
          const rv = JSON.parse(r.payload_json) as RevenueRecord;
          const nextEmp = remapId(rv.employeeId) || fallbackId;
          if (nextEmp !== rv.employeeId) {
            this.upsertRevenueTx({ ...rv, employeeId: nextEmp });
          }
        }

        const bgRows = this.db.prepare('SELECT payload_json FROM business_goals').all() as { payload_json: string }[];
        for (const r of bgRows) {
          const bg = JSON.parse(r.payload_json) as BusinessGoal;
          const nextOwner = remapId(bg.ownerId) || fallbackId;
          if (nextOwner !== bg.ownerId) {
            this.upsertBusinessGoalTx({ ...bg, ownerId: nextOwner });
          }
        }

        const reviewRows = this.db.prepare('SELECT payload_json FROM client_reviews').all() as { payload_json: string }[];
        for (const r of reviewRows) {
          const rv = JSON.parse(r.payload_json) as ClientReview;
          const nextAdv = remapId(rv.advisorId) || fallbackId;
          if (nextAdv !== rv.advisorId) {
            this.upsertReviewTx({ ...rv, advisorId: nextAdv });
          }
        }

        const propRows = this.db.prepare('SELECT payload_json FROM insurance_proposals').all() as { payload_json: string }[];
        for (const r of propRows) {
          const p = JSON.parse(r.payload_json) as InsuranceProposal;
          const nextAdv = remapId(p.proposalDetails.assignedAdvisorId) || fallbackId;
          const nextCreated = remapId(p.createdById) || fallbackId;
          if (nextAdv !== p.proposalDetails.assignedAdvisorId || nextCreated !== p.createdById) {
            this.upsertInsuranceProposalNormalizedTx({
              ...p,
              createdById: nextCreated,
              proposalDetails: {
                ...p.proposalDetails,
                assignedAdvisorId: nextAdv,
              },
            });
          }
        }

        const fuRows = this.db.prepare('SELECT payload_json FROM insurance_follow_ups').all() as { payload_json: string }[];
        for (const r of fuRows) {
          const f = JSON.parse(r.payload_json) as InsuranceFollowUp;
          const nextAssigned = remapId(f.assignedToId) || fallbackId;
          if (nextAssigned !== f.assignedToId) {
            this.upsertInsuranceFollowUpTx({ ...f, assignedToId: nextAssigned });
          }
        }

        const mfRows = this.db.prepare('SELECT payload_json FROM mf_assessments').all() as { payload_json: string }[];
        for (const r of mfRows) {
          const a = JSON.parse(r.payload_json) as MFCriteriaAssessment;
          const nextAdv = remapId(a.assignedAdvisorId) || fallbackId;
          const nextCreated = remapId(a.createdById) || fallbackId;
          if (nextAdv !== a.assignedAdvisorId || nextCreated !== a.createdById) {
            this.upsertMfAssessmentTx({
              ...a,
              assignedAdvisorId: nextAdv,
              createdById: nextCreated,
            });
          }
        }

        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(7, 'v7_three_member_auth_ai_partners_contacts', new Date().toISOString());
      });
    }

    if (!applied.has(8)) {
      this.withTransaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS ai_goal_plans (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            goal_tier TEXT NOT NULL,
            advisor_approved INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_ai_goal_plans_client ON ai_goal_plans(client_id);

          CREATE TABLE IF NOT EXISTS meetings (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            advisor_id TEXT NOT NULL,
            meeting_date TEXT NOT NULL,
            status TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_meetings_advisor_date ON meetings(advisor_id, meeting_date);
          CREATE INDEX IF NOT EXISTS idx_meetings_client ON meetings(client_id);

          CREATE TABLE IF NOT EXISTS meeting_reschedule_requests (
            id TEXT PRIMARY KEY,
            meeting_id TEXT NOT NULL,
            token TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_reschedule_token ON meeting_reschedule_requests(token);

          CREATE TABLE IF NOT EXISTS communication_logs (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            category TEXT NOT NULL,
            channel TEXT NOT NULL,
            delivery_status TEXT NOT NULL,
            dedupe_key TEXT,
            created_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_comms_client ON communication_logs(client_id);
          CREATE INDEX IF NOT EXISTS idx_comms_dedupe ON communication_logs(dedupe_key);

          CREATE TABLE IF NOT EXISTS employee_targets (
            id TEXT PRIMARY KEY,
            employee_id TEXT NOT NULL,
            period_type TEXT NOT NULL,
            period_key TEXT NOT NULL,
            kpi_category TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_emp_targets ON employee_targets(employee_id, period_key);

          CREATE TABLE IF NOT EXISTS fortnightly_reports (
            id TEXT PRIMARY KEY,
            employee_id TEXT NOT NULL,
            period_start TEXT NOT NULL,
            period_end TEXT NOT NULL,
            created_at TEXT NOT NULL,
            payload_json TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_fortnightly_reports ON fortnightly_reports(employee_id, period_start);
        `);

        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(8, 'v8_ai_goal_planner_meetings_comms_targets_reports', new Date().toISOString());
      });
    }

    if (!applied.has(9)) {
      this.withTransaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS google_account_configs (
            employee_id TEXT PRIMARY KEY,
            employee_name TEXT NOT NULL,
            registered_email TEXT NOT NULL,
            verified_google_email TEXT,
            gmail_status TEXT NOT NULL DEFAULT 'Not Connected',
            calendar_status TEXT NOT NULL DEFAULT 'Not Connected',
            gmail_granted INTEGER NOT NULL DEFAULT 0,
            calendar_granted INTEGER NOT NULL DEFAULT 0,
            last_gmail_sync_at TEXT,
            last_calendar_sync_at TEXT,
            last_error TEXT,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS google_event_links (
            id TEXT PRIMARY KEY,
            employee_id TEXT NOT NULL,
            client_id TEXT NOT NULL,
            event_kind TEXT NOT NULL,
            dedupe_key TEXT NOT NULL UNIQUE,
            google_event_id TEXT NOT NULL,
            occurrence_date TEXT,
            summary TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'active',
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_gevent_emp ON google_event_links(employee_id);
          CREATE INDEX IF NOT EXISTS idx_gevent_client ON google_event_links(client_id);

          CREATE TABLE IF NOT EXISTS risk_assessments (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            total_score INTEGER NOT NULL,
            max_score INTEGER NOT NULL,
            category TEXT NOT NULL,
            assessed_by_id TEXT NOT NULL,
            assessed_at TEXT NOT NULL,
            is_current INTEGER NOT NULL DEFAULT 1,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_risk_client ON risk_assessments(client_id);

          CREATE TABLE IF NOT EXISTS sip_proposals (
            id TEXT PRIMARY KEY,
            client_id TEXT NOT NULL,
            risk_assessment_id TEXT,
            status TEXT NOT NULL,
            version INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_sip_prop_client ON sip_proposals(client_id);
        `);

        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(9, 'v9_google_workspace_risk_assessments_sip_proposals', new Date().toISOString());
      });
    }

    if (shouldResetV4Seed) {
      this.resetToSeed();
    }
  }

  public getMigrations(): MigrationRecord[] {
    return (
      this.db
        .prepare('SELECT version, name, applied_at as appliedAt FROM schema_migrations ORDER BY version ASC')
        .all() as unknown as MigrationRecord[]
    );
  }

  private ensureSeeded(): void {
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM clients').get() as { cnt: number };
    const empRow = this.db.prepare('SELECT COUNT(*) as cnt FROM employees').get() as { cnt: number };
    if (this.seedDemo) {
      if (row.cnt === 0 && empRow.cnt === 0) {
        this.resetToSeed();
      } else {
        this.ensureInsuranceSeeded();
        this.ensureMfSelectionSeeded();
        this.ensurePartnersAndDocsSeeded();
        this.ensureAdvancedModulesSeeded();
      }
      return;
    }
    this.ensureProductionBasics();
  }

  public ensureProductionBasics(): void {
    const empRow = this.db.prepare('SELECT COUNT(*) as cnt FROM employees').get() as { cnt: number };
    const settingsRow = this.db.prepare('SELECT COUNT(*) as cnt FROM crm_settings').get() as { cnt: number };
    const rulesRow = this.db.prepare('SELECT COUNT(*) as cnt FROM business_rules').get() as { cnt: number };
    const partnerRow = this.db.prepare('SELECT COUNT(*) as cnt FROM partners').get() as { cnt: number };
    const docTplRow = this.db.prepare('SELECT COUNT(*) as cnt FROM doc_checklist_templates').get() as { cnt: number };
    const schemeRow = this.db.prepare('SELECT COUNT(*) as cnt FROM mf_schemes').get() as { cnt: number };
    const cfgRow = this.db
      .prepare('SELECT id FROM insurance_config WHERE id = ?')
      .get('default_insurance_config') as { id: string } | undefined;

    const clean = createCleanProductionState();
    const today = getTodayISO_IST();

    this.withTransaction(() => {
      if (settingsRow.cnt === 0) {
        this.upsertSettingsTx(clean.settings);
      }
      if (empRow.cnt === 0) {
        for (const emp of clean.employees) this.upsertEmployeeTx(emp);
      }
      if (rulesRow.cnt === 0) {
        for (const rule of clean.businessRules) this.upsertRuleTx(rule);
      }
      if (partnerRow.cnt === 0) {
        for (const p of getDefaultPartners()) this.upsertPartnerTx(p);
      }
      if (docTplRow.cnt === 0) {
        for (const dt of getDefaultDocTemplates()) this.upsertDocTemplateTx(dt);
      }
      if (!cfgRow) {
        this.upsertInsuranceConfigTx(getDefaultInsuranceConfig());
      }
      if (schemeRow.cnt === 0) {
        for (const s of createMfSchemesSeed(today)) {
          this.upsertMfSchemeTx(s);
        }
      }

      // Ensure 4 preconfigured Google accounts exist without overwriting admin-edited mappings
      this.ensureGoogleAccountsSeededTx();
    });
  }

  public ensureGoogleAccountsSeededTx(): void {
    const defaultMappings: Array<{
      id: string;
      name: string;
      role: Employee['role'];
      accessRole: Employee['accessRole'];
      email: string;
      branch: string;
      avatarUrl: string;
      reportingManagerId?: string;
    }> = [
      {
        id: 'EMP-08',
        name: 'Amit Adkar',
        role: 'Admin',
        accessRole: 'Admin',
        email: 'amitadkhar123@gmail.com',
        branch: 'Mumbai — Dadar',
        avatarUrl: '/src/assets/images/avatar_advisor_male_1795241218722.jpg',
      },
      {
        id: 'EMP-03',
        name: 'Supriya Rajan Kubal',
        role: 'Principal Advisor',
        accessRole: 'Admin',
        email: 'supriyaa@iyojana.com',
        branch: 'Mumbai — Dadar',
        avatarUrl: '/src/assets/images/avatar_advisor_female_1795241218292.jpg',
      },
      {
        id: 'EMP-07',
        name: 'Aditya Hirve',
        role: 'Senior Relationship Manager',
        accessRole: 'Advisor',
        email: 'adityahirve95@gmail.com',
        branch: 'Mumbai — Dadar',
        avatarUrl: '/src/assets/images/avatar_advisor_male_1795241218722.jpg',
        reportingManagerId: 'EMP-03',
      },
      {
        id: 'EMP-04',
        name: 'Devashree Naik',
        role: 'Relationship Manager',
        accessRole: 'Advisor',
        email: 'naikdevashree22@gmail.com',
        branch: 'Mumbai — Fort',
        avatarUrl: '/src/assets/images/avatar_advisor_female_1795241218292.jpg',
        reportingManagerId: 'EMP-03',
      },
    ];

    const nowIso = new Date().toISOString();
    for (const m of defaultMappings) {
      const existingEmp = this.db
        .prepare('SELECT payload_json FROM employees WHERE id = ?')
        .get(m.id) as { payload_json: string } | undefined;

      if (!existingEmp) {
        this.upsertEmployeeTx({
          id: m.id,
          name: m.name,
          role: m.role,
          accessRole: m.accessRole,
          reportingManagerId: m.reportingManagerId,
          isActive: true,
          avatarUrl: m.avatarUrl,
          email: m.email,
          branch: m.branch,
          monthlyRevenueTarget: 0,
          monthlyAumTarget: 0,
        });
      } else {
        const parsed = JSON.parse(existingEmp.payload_json) as Employee;
        if (parsed.email.endsWith('@iyojana.demo')) {
          this.upsertEmployeeTx({
            ...parsed,
            name: m.id === 'EMP-07' ? m.name : parsed.name,
            email: m.email,
          });
        }
      }

      const existingGa = this.db
        .prepare('SELECT employee_id FROM google_account_configs WHERE employee_id = ?')
        .get(m.id) as { employee_id: string } | undefined;
      if (!existingGa) {
        this.upsertGoogleAccountConfigTx({
          employeeId: m.id,
          employeeName: m.name,
          registeredEmail: m.email,
          gmailStatus: 'Not Connected',
          calendarStatus: 'Not Connected',
          gmailGranted: false,
          calendarGranted: false,
          updatedAt: nowIso,
        });
      }
    }
  }

  public clearAllOperationalData(): CRMState {
    const clean = createCleanProductionState();
    const currentEmployees = this.loadState().employees;
    const preservedEmployees =
      currentEmployees.length > 0
        ? currentEmployees.map((emp) => ({
            ...emp,
            monthlyRevenueTarget: 0,
            monthlyAumTarget: 0,
          }))
        : clean.employees;

    const currentSettings = this.loadState().settings;
    const cleanedSettings = {
      ...currentSettings,
      monthlyCompanyRevenueTarget: 0,
    };

    const currentPartners = this.loadState().partners || [];
    const preservedPartners = currentPartners.length > 0 ? currentPartners : getDefaultPartners();

    const currentDocTemplates = this.loadState().docTemplates || [];
    const preservedTemplates =
      currentDocTemplates.length > 0 ? currentDocTemplates : getDefaultDocTemplates();

    const nextState: CRMState = migrateCRMState({
      ...clean,
      settings: cleanedSettings,
      employees: preservedEmployees,
      partners: preservedPartners,
      docTemplates: preservedTemplates,
    });

    this.replaceAllState(nextState);
    this.withTransaction(() => {
      this.db.exec(`
        DELETE FROM mf_assessments;
        DELETE FROM insurance_audit_logs;
        DELETE FROM insurance_status_history;
        DELETE FROM insurance_follow_ups;
        DELETE FROM insurance_payments;
        DELETE FROM insurance_document_files;
        DELETE FROM insurance_documents;
        DELETE FROM insurance_bank_details;
        DELETE FROM insurance_medical_details;
        DELETE FROM insurance_family_history;
        DELETE FROM insurance_appointees;
        DELETE FROM insurance_nominees;
        DELETE FROM insurance_policies;
        DELETE FROM insurance_proposals;
        DELETE FROM google_event_links;
        DELETE FROM risk_assessments;
        DELETE FROM sip_proposals;
      `);
    });
    this.ensureProductionBasics();
    return this.loadState(true);
  }

  public ensureAdvancedModulesSeeded(): void {
    const meetingCnt = (this.db.prepare('SELECT COUNT(*) as cnt FROM meetings').get() as { cnt: number }).cnt;
    const targetCnt = (this.db.prepare('SELECT COUNT(*) as cnt FROM employee_targets').get() as { cnt: number }).cnt;
    const today = getTodayISO_IST();
    const clients = this.db.prepare('SELECT id, payload_json FROM clients WHERE is_archived = 0 LIMIT 6').all() as {
      id: string;
      payload_json: string;
    }[];
    if (clients.length === 0) return;

    this.withTransaction(() => {
      if (meetingCnt === 0) {
        const c1 = JSON.parse(clients[0].payload_json) as Client;
        const c2 = JSON.parse((clients[1] || clients[0]).payload_json) as Client;
        const c3 = JSON.parse((clients[2] || clients[0]).payload_json) as Client;
        const yesterday = addDaysIST(today, -1);
        const tomorrow = addDaysIST(today, 1);

        const seedMeetings: MeetingRecord[] = [
          {
            id: 'MTG-101',
            title: `Quarterly Portfolio Review — ${c1.fullName}`,
            clientId: c1.id,
            advisorId: c1.assignments?.primaryRmId || 'EMP-03',
            meetingDate: yesterday,
            startTime: '11:00',
            endTime: '11:45',
            durationMinutes: 45,
            mode: 'Video Call',
            locationOrLink: 'Office Video Room',
            purpose: 'Quarterly asset allocation & goal funding check',
            status: 'At Risk',
            clientConfirmed: false,
            gracePeriodMinutes: 20,
            riskFlagged: true,
            riskReasons: ['Past scheduled end time without completion', 'Client confirmation pending'],
            googleCalendarSyncStatus: 'Not Configured',
            notes: 'Client requested evening confirmation earlier; ready for rescheduling workflow.',
            createdById: 'EMP-03',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'MTG-102',
            title: `SIP & Goal Step-Up Discussion — ${c2.fullName}`,
            clientId: c2.id,
            advisorId: c2.assignments?.primaryRmId || 'EMP-07',
            meetingDate: tomorrow,
            startTime: '11:30',
            endTime: '12:15',
            durationMinutes: 45,
            mode: 'In-Person',
            locationOrLink: 'BKC Advisory Desk',
            purpose: 'Annual SIP step-up & tax-saving review',
            status: 'Confirmed',
            clientConfirmed: true,
            gracePeriodMinutes: 15,
            riskFlagged: false,
            riskReasons: [],
            googleCalendarSyncStatus: 'Not Configured',
            createdById: 'EMP-07',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'MTG-103',
            title: `Family Protection & Nominee Audit — ${c3.fullName}`,
            clientId: c3.id,
            advisorId: c3.assignments?.primaryRmId || 'EMP-04',
            meetingDate: addDaysIST(today, 2),
            startTime: '15:00',
            endTime: '15:45',
            durationMinutes: 45,
            mode: 'Phone Call',
            purpose: 'Verify spouse & child nominee allocations',
            status: 'Scheduled',
            clientConfirmed: false,
            gracePeriodMinutes: 15,
            riskFlagged: true,
            riskReasons: ['Upcoming meeting unconfirmed (<48h window)'],
            googleCalendarSyncStatus: 'Not Configured',
            createdById: 'EMP-04',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ];
        for (const m of seedMeetings) this.upsertMeetingTx(m);
      }

      if (targetCnt === 0) {
        const month = today.slice(0, 7);
        const day = Number(today.slice(8, 10));
        const isFirstHalf = day <= 15;
        const pStart = isFirstHalf ? `${month}-01` : `${month}-16`;
        const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
        const pEnd = isFirstHalf ? `${month}-15` : `${month}-${String(lastDay).padStart(2, '0')}`;
        const pKey = `${month}-${isFirstHalf ? 'F1' : 'F2'}`;

        const defaultEmployeeTargets: EmployeeTargetRecord[] = [
          {
            id: 'TGT-03-INV',
            employeeId: 'EMP-03',
            periodType: 'Fortnightly',
            periodKey: pKey,
            periodStart: pStart,
            periodEnd: pEnd,
            kpiCategory: 'Investment Business',
            kpiName: 'Fresh Investment Business (INR)',
            unit: 'INR',
            targetValue: 2500000,
            attributionPct: 100,
            managementRemarks: 'Principal Advisor target for fortnightly inflows',
            updatedById: 'EMP-03',
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'TGT-07-INV',
            employeeId: 'EMP-07',
            periodType: 'Fortnightly',
            periodKey: pKey,
            periodStart: pStart,
            periodEnd: pEnd,
            kpiCategory: 'Investment Business',
            kpiName: 'Fresh Investment Business (INR)',
            unit: 'INR',
            targetValue: 1500000,
            attributionPct: 100,
            managementRemarks: 'Aditya — MF & SIP mobilization focus',
            updatedById: 'EMP-03',
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'TGT-07-LEADS',
            employeeId: 'EMP-07',
            periodType: 'Fortnightly',
            periodKey: pKey,
            periodStart: pStart,
            periodEnd: pEnd,
            kpiCategory: 'Lead Management',
            kpiName: 'Leads Qualified / Contacted',
            unit: 'Count',
            targetValue: 10,
            attributionPct: 100,
            updatedById: 'EMP-03',
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'TGT-04-INV',
            employeeId: 'EMP-04',
            periodType: 'Fortnightly',
            periodKey: pKey,
            periodStart: pStart,
            periodEnd: pEnd,
            kpiCategory: 'Investment Business',
            kpiName: 'Fresh Investment Business (INR)',
            unit: 'INR',
            targetValue: 1500000,
            attributionPct: 100,
            managementRemarks: 'Devashree — HNI client onboarding & reviews',
            updatedById: 'EMP-03',
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'TGT-04-REV',
            employeeId: 'EMP-04',
            periodType: 'Fortnightly',
            periodKey: pKey,
            periodStart: pStart,
            periodEnd: pEnd,
            kpiCategory: 'Revenue',
            kpiName: 'Recognized Advisory Revenue (INR)',
            unit: 'INR',
            targetValue: 250000,
            attributionPct: 100,
            updatedById: 'EMP-03',
            updatedAt: new Date().toISOString(),
          },
        ];
        for (const t of defaultEmployeeTargets) this.upsertEmployeeTargetTx(t);
      }
    });
  }

  public ensurePartnersAndDocsSeeded(): void {
    const partnerRow = this.db.prepare('SELECT COUNT(*) as cnt FROM partners').get() as { cnt: number };
    const docTplRow = this.db.prepare('SELECT COUNT(*) as cnt FROM doc_checklist_templates').get() as { cnt: number };
    const contactRow = this.db.prepare('SELECT COUNT(*) as cnt FROM smart_contacts').get() as { cnt: number };
    if (partnerRow.cnt > 0 && docTplRow.cnt > 0 && contactRow.cnt > 0) {
      return;
    }
    const seed = createSeedData();
    this.withTransaction(() => {
      if (partnerRow.cnt === 0) {
        for (const p of seed.partners || []) this.upsertPartnerTx(p);
        for (const po of seed.partnerOnboardings || []) this.upsertPartnerOnboardingTx(po);
        for (const bk of seed.approvedBaskets || []) this.upsertApprovedBasketTx(bk);
      }
      if (docTplRow.cnt === 0) {
        for (const dt of seed.docTemplates || []) this.upsertDocTemplateTx(dt);
      }
      if (contactRow.cnt === 0) {
        for (const c of seed.contacts || []) this.upsertContactTx(c);
      }
    });
  }

  public ensureMfSelectionSeeded(): void {
    const schemeRow = this.db.prepare('SELECT COUNT(*) as cnt FROM mf_schemes').get() as { cnt: number };
    const today = getTodayISO_IST();
    if (schemeRow.cnt === 0) {
      const schemes = createMfSchemesSeed(today);
      this.withTransaction(() => {
        for (const s of schemes) {
          this.upsertMfSchemeTx(s);
        }
      });
    }
    const assessRow = this.db.prepare('SELECT COUNT(*) as cnt FROM mf_assessments').get() as { cnt: number };
    if (assessRow.cnt === 0) {
      const seedAssessments = createSeedMfAssessments(today);
      this.withTransaction(() => {
        for (const a of seedAssessments) {
          const clientExists = this.db.prepare('SELECT id FROM clients WHERE id = ?').get(a.clientId) as
            | { id: string }
            | undefined;
          if (clientExists) {
            this.upsertMfAssessmentTx(a);
          }
        }
      });
    }
  }

  public ensureInsuranceSeeded(): void {
    const propRow = this.db.prepare('SELECT COUNT(*) as cnt FROM insurance_proposals').get() as {
      cnt: number;
    };
    const cfgRow = this.db
      .prepare('SELECT id FROM insurance_config WHERE id = ?')
      .get('default_insurance_config') as { id: string } | undefined;

    if (!cfgRow) {
      this.upsertInsuranceConfigTx(getDefaultInsuranceConfig());
    }
    if (propRow.cnt === 0) {
      const insSeed = createInsuranceSeedData(getTodayISO_IST());
      this.withTransaction(() => {
        for (const p of insSeed.proposals) {
          this.upsertInsuranceProposalNormalizedTx(p);
        }
        for (const pol of insSeed.policies) {
          this.upsertInsurancePolicyTx(pol);
        }
        for (const fu of insSeed.followUps) {
          this.upsertInsuranceFollowUpTx(fu);
        }
      });
    }
  }

  public resetToSeed(): CRMState {
    const seed = migrateCRMState(createSeedData());
    this.replaceAllState(seed);
    this.withTransaction(() => {
      this.db.exec(`
        DELETE FROM mf_assessments;
        DELETE FROM mf_schemes;
        DELETE FROM insurance_audit_logs;
        DELETE FROM insurance_status_history;
        DELETE FROM insurance_follow_ups;
        DELETE FROM insurance_payments;
        DELETE FROM insurance_document_files;
        DELETE FROM insurance_documents;
        DELETE FROM insurance_bank_details;
        DELETE FROM insurance_medical_details;
        DELETE FROM insurance_family_history;
        DELETE FROM insurance_appointees;
        DELETE FROM insurance_nominees;
        DELETE FROM insurance_policies;
        DELETE FROM insurance_proposals;
        DELETE FROM insurance_config;
      `);
    });
    this.ensureInsuranceSeeded();
    this.ensureMfSelectionSeeded();
    this.ensurePartnersAndDocsSeeded();
    this.ensureAdvancedModulesSeeded();
    return seed;
  }

  public replaceAllState(raw: CRMState): CRMState {
    const state = migrateCRMState(raw);
    this.withTransaction(() => {
      this.db.exec(`
        DELETE FROM fortnightly_reports;
        DELETE FROM employee_targets;
        DELETE FROM communication_logs;
        DELETE FROM meeting_reschedule_requests;
        DELETE FROM meetings;
        DELETE FROM ai_goal_plans;
        DELETE FROM ai_audit_logs;
        DELETE FROM doc_checklist_templates;
        DELETE FROM approved_baskets;
        DELETE FROM partner_onboardings;
        DELETE FROM partners;
        DELETE FROM smart_contacts;
        DELETE FROM import_batches;
        DELETE FROM client_history;
        DELETE FROM employee_assignments;
        DELETE FROM client_documents;
        DELETE FROM nominees;
        DELETE FROM family_members;
        DELETE FROM investments;
        DELETE FROM clients;
        DELETE FROM leads;
        DELETE FROM financial_goals;
        DELETE FROM products;
        DELETE FROM revenues;
        DELETE FROM business_goals;
        DELETE FROM tasks;
        DELETE FROM client_reviews;
        DELETE FROM employees;
        DELETE FROM business_rules;
        DELETE FROM crm_settings;
      `);

      this.upsertSettingsTx(state.settings);
      for (const emp of state.employees) this.upsertEmployeeTx(emp);
      for (const lead of state.leads) this.upsertLeadTx(lead);
      for (const client of state.clients) this.upsertClientNormalizedTx(client);
      for (const goal of state.goals) this.upsertGoalTx(goal);
      for (const prod of state.products) this.upsertProductTx(prod);
      for (const inv of state.investments) this.upsertInvestmentTx(inv);
      for (const rev of state.revenues) this.upsertRevenueTx(rev);
      for (const bg of state.businessGoals) this.upsertBusinessGoalTx(bg);
      for (const task of state.tasks) this.upsertTaskTx(task);
      for (const revw of state.reviews) this.upsertReviewTx(revw);
      for (const rule of state.businessRules) this.upsertRuleTx(rule);
      for (const batch of state.importBatches || []) this.upsertImportBatchTx(batch);
      for (const contact of state.contacts || []) this.upsertContactTx(contact);
      for (const partner of state.partners || []) this.upsertPartnerTx(partner);
      for (const po of state.partnerOnboardings || []) this.upsertPartnerOnboardingTx(po);
      for (const bk of state.approvedBaskets || []) this.upsertApprovedBasketTx(bk);
      for (const dt of state.docTemplates || []) this.upsertDocTemplateTx(dt);
      for (const aiLog of state.aiAuditLogs || []) this.insertAiAuditLogTx(aiLog);
      for (const gp of state.aiGoalPlans || []) this.upsertAiGoalPlanTx(gp);
      for (const mtg of state.meetings || []) this.upsertMeetingTx(mtg);
      for (const rr of state.rescheduleRequests || []) this.upsertRescheduleRequestTx(rr);
      for (const cl of state.communicationLogs || []) this.upsertCommunicationLogTx(cl);
      for (const tgt of state.employeeTargets || []) this.upsertEmployeeTargetTx(tgt);
      for (const fr of state.fortnightlyReports || []) this.upsertFortnightlyReportTx(fr);
    });
    return state;
  }

  public loadState(includeArchived = false): CRMState {
    const settingsRow = this.db
      .prepare('SELECT payload_json FROM crm_settings WHERE id = ?')
      .get('org_settings') as { payload_json: string } | undefined;

    const employees = (
      this.db.prepare('SELECT payload_json FROM employees ORDER BY id ASC').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as Employee);

    const leads = (
      this.db.prepare('SELECT payload_json FROM leads').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as Lead);

    const clientRows = (
      includeArchived
        ? this.db.prepare('SELECT payload_json FROM clients').all()
        : this.db.prepare('SELECT payload_json FROM clients WHERE is_archived = 0').all()
    ) as { payload_json: string }[];
    const clients = clientRows.map((r) => normalizeClientRecord(JSON.parse(r.payload_json) as Client));

    const goals = (
      this.db.prepare('SELECT payload_json FROM financial_goals').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as FinancialGoal);

    const products = (
      this.db.prepare('SELECT payload_json FROM products').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as Product);

    const investments = (
      this.db.prepare('SELECT payload_json FROM investments').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as Investment);

    const revenues = (
      this.db.prepare('SELECT payload_json FROM revenues').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as RevenueRecord);

    const businessGoals = (
      this.db.prepare('SELECT payload_json FROM business_goals').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as BusinessGoal);

    const tasks = (
      this.db.prepare('SELECT payload_json FROM tasks').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as TaskItem);

    const reviews = (
      this.db.prepare('SELECT payload_json FROM client_reviews').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as ClientReview);

    const businessRules = (
      this.db.prepare('SELECT payload_json FROM business_rules').all() as { payload_json: string }[]
    ).map((r) => JSON.parse(r.payload_json) as BusinessRule);

    const importBatches = (
      this.db.prepare('SELECT payload_json FROM import_batches ORDER BY imported_at DESC').all() as {
        payload_json: string;
      }[]
    ).map((r) => {
      const parsed = JSON.parse(r.payload_json) as ImportBatchRecord & { rollbackSnapshot?: unknown };
      const { rollbackSnapshot: _snap, ...clean } = parsed;
      return clean;
    });

    const contacts = (
      this.db.prepare('SELECT payload_json FROM smart_contacts ORDER BY updated_at DESC').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as SmartContact);

    const partners = (
      this.db.prepare('SELECT payload_json FROM partners ORDER BY id ASC').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as PartnerRecord);

    const partnerOnboardings = (
      this.db.prepare('SELECT payload_json FROM partner_onboardings ORDER BY updated_at DESC').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as PartnerOnboardingRecord);

    const approvedBaskets = (
      this.db.prepare('SELECT payload_json FROM approved_baskets ORDER BY updated_at DESC').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as ApprovedBasketRecord);

    const docTemplates = (
      this.db.prepare('SELECT payload_json FROM doc_checklist_templates ORDER BY id ASC').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as DocumentationChecklistTemplate);

    const aiAuditLogs = (
      this.db.prepare('SELECT payload_json FROM ai_audit_logs ORDER BY timestamp DESC LIMIT 200').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as AIAuditLogEntry);

    const aiGoalPlans = (
      this.db.prepare('SELECT payload_json FROM ai_goal_plans ORDER BY updated_at DESC').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as AIGoalPlanRecord);

    const meetings = (
      this.db.prepare('SELECT payload_json FROM meetings ORDER BY meeting_date ASC').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as MeetingRecord);

    const rescheduleRequests = (
      this.db.prepare('SELECT payload_json FROM meeting_reschedule_requests ORDER BY created_at DESC').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as MeetingRescheduleRequest);

    const communicationLogs = (
      this.db.prepare('SELECT payload_json FROM communication_logs ORDER BY created_at DESC LIMIT 300').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as CommunicationLogEntry);

    const employeeTargets = (
      this.db.prepare('SELECT payload_json FROM employee_targets ORDER BY updated_at DESC').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as EmployeeTargetRecord);

    const fortnightlyReports = (
      this.db.prepare('SELECT payload_json FROM fortnightly_reports ORDER BY created_at DESC LIMIT 60').all() as {
        payload_json: string;
      }[]
    ).map((r) => JSON.parse(r.payload_json) as FortnightlyReportSnapshot);

    const googleAccounts = this.loadGoogleAccountConfigs();
    const googleEventLinks = this.loadGoogleEventLinks();
    const riskAssessments = this.loadRiskAssessments();
    const sipProposals = this.loadSipProposals();

    return migrateCRMState({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      settings: settingsRow ? (JSON.parse(settingsRow.payload_json) as OrganizationSettings) : undefined,
      employees,
      leads,
      clients,
      goals,
      products,
      investments,
      revenues,
      businessGoals,
      tasks,
      reviews,
      businessRules,
      importBatches,
      contacts,
      partners,
      partnerOnboardings,
      approvedBaskets,
      docTemplates,
      aiAuditLogs,
      aiGoalPlans,
      meetings,
      rescheduleRequests,
      communicationLogs,
      employeeTargets,
      fortnightlyReports,
      googleAccounts,
      googleEventLinks,
      riskAssessments,
      sipProposals,
    });
  }

  public upsertSettingsTx(settings: OrganizationSettings): void {
    this.db
      .prepare(
        `INSERT INTO crm_settings (id, payload_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
      )
      .run('org_settings', JSON.stringify(settings), new Date().toISOString());
  }

  public upsertEmployeeTx(emp: Employee): void {
    this.db
      .prepare(
        `INSERT INTO employees (id, name, role, access_role, reporting_manager_id, is_active, email, branch, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           role = excluded.role,
           access_role = excluded.access_role,
           reporting_manager_id = excluded.reporting_manager_id,
           is_active = excluded.is_active,
           email = excluded.email,
           branch = excluded.branch,
           payload_json = excluded.payload_json`
      )
      .run(
        emp.id,
        emp.name,
        emp.role,
        emp.accessRole,
        emp.reportingManagerId || null,
        emp.isActive ? 1 : 0,
        emp.email,
        emp.branch,
        JSON.stringify(emp)
      );
  }

  public upsertLeadTx(lead: Lead): void {
    this.db
      .prepare(
        `INSERT INTO leads (id, full_name, mobile, email, lead_status, lead_owner_id, converted_client_id, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           full_name = excluded.full_name,
           mobile = excluded.mobile,
           email = excluded.email,
           lead_status = excluded.lead_status,
           lead_owner_id = excluded.lead_owner_id,
           converted_client_id = excluded.converted_client_id,
           payload_json = excluded.payload_json`
      )
      .run(
        lead.id,
        lead.fullName,
        lead.mobile,
        lead.email,
        lead.leadStatus,
        lead.leadOwnerId,
        lead.convertedClientId || null,
        JSON.stringify(lead)
      );
  }

  public deleteLeadTx(leadId: string): void {
    this.db.prepare('DELETE FROM leads WHERE id = ?').run(leadId);
    this.db.prepare('DELETE FROM tasks WHERE related_type = ? AND related_id = ?').run('Lead', leadId);
  }

  public upsertClientNormalizedTx(rawClient: Client): void {
    const client = normalizeClientRecord(rawClient);
    this.db
      .prepare(
        `INSERT INTO clients (
          id, full_name, mobile, email, pan_masked, segment, client_type, client_status,
          kyc_status, account_opening_status, nominee_status, primary_rm_id, reporting_manager_id,
          source_lead_id, is_archived, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          full_name = excluded.full_name,
          mobile = excluded.mobile,
          email = excluded.email,
          pan_masked = excluded.pan_masked,
          segment = excluded.segment,
          client_type = excluded.client_type,
          client_status = excluded.client_status,
          kyc_status = excluded.kyc_status,
          account_opening_status = excluded.account_opening_status,
          nominee_status = excluded.nominee_status,
          primary_rm_id = excluded.primary_rm_id,
          reporting_manager_id = excluded.reporting_manager_id,
          source_lead_id = excluded.source_lead_id,
          is_archived = excluded.is_archived,
          payload_json = excluded.payload_json`
      )
      .run(
        client.id,
        client.fullName,
        client.contact.primaryMobile,
        client.contact.email,
        client.panMasked,
        client.segment,
        client.clientType,
        client.clientStatus,
        client.kycDetails.kycStatus,
        client.kycDetails.accountOpeningStatus,
        client.nomineeStatus,
        client.assignments.primaryRmId,
        client.assignments.reportingManagerId || client.investmentHeadId,
        client.sourceLeadId || null,
        client.isArchived ? 1 : 0,
        JSON.stringify(client)
      );

    // Sync normalized relational tables cleanly inside transaction
    this.db.prepare('DELETE FROM family_members WHERE client_id = ?').run(client.id);
    for (const fm of client.familyMembers) {
      this.db
        .prepare(
          `INSERT INTO family_members (
            id, client_id, full_name, relationship, financially_dependent, is_existing_client, linked_client_id, is_nominee, payload_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          fm.id,
          client.id,
          fm.fullName,
          fm.relationship,
          fm.financiallyDependent ? 1 : 0,
          fm.isExistingClient ? 1 : 0,
          fm.linkedClientId || null,
          fm.isNominee ? 1 : 0,
          JSON.stringify(fm)
        );
    }

    this.db.prepare('DELETE FROM nominees WHERE client_id = ?').run(client.id);
    for (const nom of client.nominees) {
      this.db
        .prepare(
          `INSERT INTO nominees (
            id, client_id, linked_family_member_id, full_name, relationship, dob, allocation_pct, guardian_name, payload_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          nom.id,
          client.id,
          nom.linkedFamilyMemberId || null,
          nom.fullName,
          nom.relationship,
          nom.dob,
          nom.allocationPct,
          nom.guardianName || null,
          JSON.stringify(nom)
        );
    }

    this.db.prepare('DELETE FROM client_documents WHERE client_id = ?').run(client.id);
    for (const doc of client.documentRecords) {
      this.db
        .prepare(
          `INSERT INTO client_documents (
            id, client_id, category, title, verification_status, sensitive, payload_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          doc.id,
          client.id,
          doc.category,
          doc.title,
          doc.verificationStatus,
          doc.sensitive ? 1 : 0,
          JSON.stringify(doc)
        );
    }

    this.db
      .prepare(
        `INSERT INTO employee_assignments (
          client_id, primary_rm_id, secondary_advisor_id, operations_employee_id, kyc_reviewer_id, reporting_manager_id
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(client_id) DO UPDATE SET
          primary_rm_id = excluded.primary_rm_id,
          secondary_advisor_id = excluded.secondary_advisor_id,
          operations_employee_id = excluded.operations_employee_id,
          kyc_reviewer_id = excluded.kyc_reviewer_id,
          reporting_manager_id = excluded.reporting_manager_id`
      )
      .run(
        client.id,
        client.assignments.primaryRmId,
        client.assignments.secondaryAdvisorId || null,
        client.assignments.operationsEmployeeId || null,
        client.assignments.kycReviewerId || null,
        client.assignments.reportingManagerId || null
      );

    this.db.prepare('DELETE FROM client_history WHERE client_id = ?').run(client.id);
    for (const h of client.history) {
      this.db
        .prepare(
          `INSERT INTO client_history (
            id, client_id, timestamp, actor_id, category, summary, payload_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(h.id, client.id, h.timestamp, h.actorId, h.category, h.summary, JSON.stringify(h));
    }
  }

  public archiveClientTx(clientId: string, archivedAt: string): void {
    const row = this.db.prepare('SELECT payload_json FROM clients WHERE id = ?').get(clientId) as
      | { payload_json: string }
      | undefined;
    if (!row) return;
    const client = normalizeClientRecord(JSON.parse(row.payload_json) as Client);
    client.isArchived = true;
    client.archivedAt = archivedAt;
    client.clientStatus = 'Inactive';
    this.upsertClientNormalizedTx(client);
  }

  public deleteClientTx(clientId: string): void {
    // Clean up child tables that reference client_id without ON DELETE CASCADE
    const tablesWithClientId = [
      'investments',
      'revenues',
      'client_reviews',
      'partner_onboardings',
      'approved_baskets',
      'ai_goal_plans',
      'meetings',
      'communication_logs',
      'google_event_links',
      'insurance_policies',
    ];
    for (const table of tablesWithClientId) {
      this.db.prepare(`DELETE FROM ${table} WHERE client_id = ?`).run(clientId);
    }
    this.db
      .prepare('DELETE FROM insurance_payments WHERE proposal_id IN (SELECT id FROM insurance_proposals WHERE client_id = ?)')
      .run(clientId);
    this.db.prepare('DELETE FROM insurance_proposals WHERE client_id = ?').run(clientId);
    this.db.prepare('DELETE FROM tasks WHERE related_type = ? AND related_id = ?').run('Client', clientId);
    this.db.prepare('DELETE FROM financial_goals WHERE linked_type = ? AND linked_id = ?').run('Client', clientId);
    // Cascading child tables (family_members, nominees, client_documents, client_history, mf_assessments, risk_assessments, sip_proposals) remove automatically
    this.db.prepare('DELETE FROM clients WHERE id = ?').run(clientId);
  }

  public upsertGoalTx(goal: FinancialGoal): void {
    this.db
      .prepare(
        `INSERT INTO financial_goals (id, linked_type, linked_id, payload_json) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET linked_type = excluded.linked_type, linked_id = excluded.linked_id, payload_json = excluded.payload_json`
      )
      .run(goal.id, goal.linkedType, goal.linkedId, JSON.stringify(goal));
  }

  public deleteGoalTx(goalId: string): void {
    this.db.prepare('DELETE FROM financial_goals WHERE id = ?').run(goalId);
  }

  public upsertProductTx(prod: Product): void {
    this.db
      .prepare(
        `INSERT INTO products (id, code, category, payload_json) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET code = excluded.code, category = excluded.category, payload_json = excluded.payload_json`
      )
      .run(prod.id, prod.code, prod.category, JSON.stringify(prod));
  }

  public deleteProductTx(productId: string): void {
    this.db.prepare('DELETE FROM products WHERE id = ?').run(productId);
  }

  public upsertInvestmentTx(inv: Investment): void {
    this.db
      .prepare(
        `INSERT INTO investments (id, client_id, product_category, invested_amount, current_value, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           client_id = excluded.client_id,
           product_category = excluded.product_category,
           invested_amount = excluded.invested_amount,
           current_value = excluded.current_value,
           payload_json = excluded.payload_json`
      )
      .run(
        inv.id,
        inv.clientId,
        inv.productCategory,
        inv.investedAmount,
        inv.currentValue,
        JSON.stringify(inv)
      );
  }

  public deleteInvestmentTx(invId: string): void {
    this.db.prepare('DELETE FROM investments WHERE id = ?').run(invId);
  }

  public upsertRevenueTx(rev: RevenueRecord): void {
    this.db
      .prepare(
        `INSERT INTO revenues (id, client_id, employee_id, payload_json) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET client_id = excluded.client_id, employee_id = excluded.employee_id, payload_json = excluded.payload_json`
      )
      .run(rev.id, rev.clientId, rev.employeeId, JSON.stringify(rev));
  }

  public upsertBusinessGoalTx(bg: BusinessGoal): void {
    this.db
      .prepare(
        `INSERT INTO business_goals (id, kpi_type, payload_json) VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET kpi_type = excluded.kpi_type, payload_json = excluded.payload_json`
      )
      .run(bg.id, bg.kpiType, JSON.stringify(bg));
  }

  public upsertTaskTx(task: TaskItem): void {
    this.db
      .prepare(
        `INSERT INTO tasks (id, related_type, related_id, assigned_to_id, status, automation_key, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           related_type = excluded.related_type,
           related_id = excluded.related_id,
           assigned_to_id = excluded.assigned_to_id,
           status = excluded.status,
           automation_key = excluded.automation_key,
           payload_json = excluded.payload_json`
      )
      .run(
        task.id,
        task.relatedType,
        task.relatedId,
        task.assignedToId,
        task.status,
        task.automationKey || null,
        JSON.stringify(task)
      );
  }

  public upsertReviewTx(review: ClientReview): void {
    this.db
      .prepare(
        `INSERT INTO client_reviews (id, client_id, status, payload_json) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET client_id = excluded.client_id, status = excluded.status, payload_json = excluded.payload_json`
      )
      .run(review.id, review.clientId, review.status, JSON.stringify(review));
  }

  public upsertRuleTx(rule: BusinessRule): void {
    this.db
      .prepare(
        `INSERT INTO business_rules (id, name, category, enabled, payload_json) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           category = excluded.category,
           enabled = excluded.enabled,
           payload_json = excluded.payload_json`
      )
      .run(rule.id, rule.name, rule.category, rule.enabled ? 1 : 0, JSON.stringify(rule));
  }

  public upsertImportBatchTx(batch: ImportBatchRecord & { rollbackSnapshot?: unknown }): void {
    this.db
      .prepare(
        `INSERT INTO import_batches (
          id, target_module, file_name, sheet_name, duplicate_policy, imported_at, imported_by_id, rolled_back_at, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          rolled_back_at = excluded.rolled_back_at,
          payload_json = excluded.payload_json`
      )
      .run(
        batch.id,
        batch.targetModule,
        batch.fileName,
        batch.sheetName,
        batch.duplicatePolicy,
        batch.importedAt,
        batch.importedById,
        batch.rolledBackAt || null,
        JSON.stringify(batch)
      );
  }

  public executeImportBatchTx(
    batch: ImportBatchRecord,
    clients: Client[],
    investments: Investment[],
    leads: Lead[],
    contacts: SmartContact[] = []
  ): ImportBatchRecord {
    return this.withTransaction(() => {
      const previousClients: Client[] = [];
      const previousInvestments: Investment[] = [];
      const previousLeads: Lead[] = [];
      const previousContacts: SmartContact[] = [];

      const updatedSet = new Set(batch.updatedIds);

      for (const c of clients) {
        if (updatedSet.has(c.id)) {
          const prev = this.db.prepare('SELECT payload_json FROM clients WHERE id = ?').get(c.id) as
            | { payload_json: string }
            | undefined;
          if (prev) previousClients.push(normalizeClientRecord(JSON.parse(prev.payload_json) as Client));
        }
        this.upsertClientNormalizedTx(c);
      }

      for (const inv of investments) {
        if (updatedSet.has(inv.id)) {
          const prev = this.db.prepare('SELECT payload_json FROM investments WHERE id = ?').get(inv.id) as
            | { payload_json: string }
            | undefined;
          if (prev) previousInvestments.push(JSON.parse(prev.payload_json) as Investment);
        }
        this.upsertInvestmentTx(inv);
      }

      for (const lead of leads) {
        if (updatedSet.has(lead.id)) {
          const prev = this.db.prepare('SELECT payload_json FROM leads WHERE id = ?').get(lead.id) as
            | { payload_json: string }
            | undefined;
          if (prev) previousLeads.push(JSON.parse(prev.payload_json) as Lead);
        }
        this.upsertLeadTx(lead);
      }

      for (const ct of contacts) {
        if (updatedSet.has(ct.id)) {
          const prev = this.db.prepare('SELECT payload_json FROM smart_contacts WHERE id = ?').get(ct.id) as
            | { payload_json: string }
            | undefined;
          if (prev) previousContacts.push(JSON.parse(prev.payload_json) as SmartContact);
        }
        this.upsertContactTx(ct);
      }

      this.upsertImportBatchTx({
        ...batch,
        rollbackSnapshot: { previousClients, previousInvestments, previousLeads, previousContacts },
      });

      return batch;
    });
  }

  public rollbackImportBatchTx(batchId: string, rolledBackById: string): ImportBatchRecord | null {
    const row = this.db.prepare('SELECT payload_json FROM import_batches WHERE id = ?').get(batchId) as
      | { payload_json: string }
      | undefined;
    if (!row) return null;

    const stored = JSON.parse(row.payload_json) as ImportBatchRecord & {
      rollbackSnapshot?: {
        previousClients?: Client[];
        previousInvestments?: Investment[];
        previousLeads?: Lead[];
        previousContacts?: SmartContact[];
      };
    };

    if (stored.rolledBackAt) return stored;

    return this.withTransaction(() => {
      const snap = stored.rollbackSnapshot || {};
      if (stored.targetModule === 'Investments') {
        for (const id of stored.insertedIds) {
          this.deleteInvestmentTx(id);
        }
        for (const inv of snap.previousInvestments || []) {
          this.upsertInvestmentTx(inv);
        }
      } else if (stored.targetModule === 'Clients') {
        for (const id of stored.insertedIds) {
          this.db.prepare('DELETE FROM clients WHERE id = ?').run(id);
        }
        for (const client of snap.previousClients || []) {
          this.upsertClientNormalizedTx(client);
        }
      } else if (stored.targetModule === 'Leads') {
        for (const id of stored.insertedIds) {
          this.deleteLeadTx(id);
        }
        for (const lead of snap.previousLeads || []) {
          this.upsertLeadTx(lead);
        }
      } else if (stored.targetModule === 'Contacts') {
        for (const id of stored.insertedIds) {
          this.deleteContactTx(id);
        }
        for (const ct of snap.previousContacts || []) {
          this.upsertContactTx(ct);
        }
      }

      const updated: ImportBatchRecord = {
        id: stored.id,
        targetModule: stored.targetModule,
        fileName: stored.fileName,
        sheetName: stored.sheetName,
        duplicatePolicy: stored.duplicatePolicy,
        importedAt: stored.importedAt,
        importedById: stored.importedById,
        totalRows: stored.totalRows,
        validRows: stored.validRows,
        warningRows: stored.warningRows,
        errorRows: stored.errorRows,
        skippedRows: stored.skippedRows,
        insertedIds: stored.insertedIds,
        updatedIds: stored.updatedIds,
        validationIssues: stored.validationIssues,
        rolledBackAt: new Date().toISOString(),
        rolledBackById,
      };

      this.upsertImportBatchTx(updated);
      return updated;
    });
  }

  // ---------- Insurance Master Relational Persistence ----------

  public getInsuranceConfig(): InsuranceMasterConfig {
    const row = this.db
      .prepare('SELECT payload_json FROM insurance_config WHERE id = ?')
      .get('default_insurance_config') as { payload_json: string } | undefined;
    if (!row) return getDefaultInsuranceConfig();
    return JSON.parse(row.payload_json) as InsuranceMasterConfig;
  }

  public upsertInsuranceConfigTx(config: InsuranceMasterConfig): void {
    this.db
      .prepare(
        `INSERT INTO insurance_config (id, payload_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
      )
      .run('default_insurance_config', JSON.stringify(config), new Date().toISOString());
  }

  public loadInsuranceProposals(decryptForAuthorized = false): InsuranceProposal[] {
    const rows = this.db
      .prepare(
        'SELECT payload_json, aadhaar_encrypted, pan_encrypted FROM insurance_proposals ORDER BY updated_at DESC, id DESC'
      )
      .all() as { payload_json: string; aadhaar_encrypted: string | null; pan_encrypted: string | null }[];

    const bankRows = this.db
      .prepare('SELECT proposal_id, account_encrypted FROM insurance_bank_details')
      .all() as { proposal_id: string; account_encrypted: string | null }[];
    const bankEncMap = new Map(bankRows.map((b) => [b.proposal_id, b.account_encrypted]));

    return rows.map((row) => {
      const parsed = JSON.parse(row.payload_json) as InsuranceProposal;
      if (decryptForAuthorized) {
        const aadhaar = row.aadhaar_encrypted
          ? decryptSensitiveField(row.aadhaar_encrypted, parsed.personalDetails.aadhaarNumber)
          : parsed.personalDetails.aadhaarNumber;
        const pan = row.pan_encrypted
          ? decryptSensitiveField(row.pan_encrypted, parsed.personalDetails.panNumber)
          : parsed.personalDetails.panNumber;
        const acctEnc = bankEncMap.get(parsed.id);
        const accountNumber = acctEnc
          ? decryptSensitiveField(acctEnc, parsed.bankDetails.accountNumber)
          : parsed.bankDetails.accountNumber;
        return {
          ...parsed,
          personalDetails: {
            ...parsed.personalDetails,
            aadhaarNumber: aadhaar,
            panNumber: pan,
          },
          bankDetails: {
            ...parsed.bankDetails,
            accountNumber,
          },
        };
      }
      return parsed;
    });
  }

  public upsertInsuranceProposalNormalizedTx(proposal: InsuranceProposal): void {
    const rawAadhaar = proposal.personalDetails.aadhaarNumber || '';
    const rawPan = proposal.personalDetails.panNumber || '';
    const rawAccount = proposal.bankDetails.accountNumber || '';

    const existingEnc = this.db
      .prepare('SELECT aadhaar_encrypted, pan_encrypted FROM insurance_proposals WHERE id = ?')
      .get(proposal.id) as { aadhaar_encrypted: string | null; pan_encrypted: string | null } | undefined;
    const existingBank = this.db
      .prepare('SELECT account_encrypted FROM insurance_bank_details WHERE proposal_id = ?')
      .get(proposal.id) as { account_encrypted: string | null } | undefined;

    const aadhaarEnc =
      rawAadhaar && !rawAadhaar.startsWith('X')
        ? encryptSensitiveField(rawAadhaar)
        : existingEnc?.aadhaar_encrypted || null;
    const panEnc =
      rawPan && !rawPan.includes('*')
        ? encryptSensitiveField(rawPan.toUpperCase())
        : existingEnc?.pan_encrypted || null;
    const acctEnc =
      rawAccount && !rawAccount.startsWith('X')
        ? encryptSensitiveField(rawAccount)
        : existingBank?.account_encrypted || null;

    // Store strictly masked identifiers inside JSON column; raw secrets stay AES-256-GCM encrypted
    const sanitizedForJson: InsuranceProposal = {
      ...proposal,
      personalDetails: {
        ...proposal.personalDetails,
        aadhaarNumber: rawAadhaar ? maskAadhaarDisplay(rawAadhaar) : '',
        panNumber: rawPan ? maskPanDisplay(rawPan) : '',
      },
      bankDetails: {
        ...proposal.bankDetails,
        accountNumber: rawAccount ? maskBankAccountDisplay(rawAccount) : '',
      },
    };

    this.db
      .prepare(
        `INSERT INTO insurance_proposals (
          id, client_id, provider, insurance_type, proposal_status, assigned_advisor_id,
          sum_proposed, premium, aadhaar_encrypted, pan_encrypted, created_at, updated_at, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          client_id = excluded.client_id,
          provider = excluded.provider,
          insurance_type = excluded.insurance_type,
          proposal_status = excluded.proposal_status,
          assigned_advisor_id = excluded.assigned_advisor_id,
          sum_proposed = excluded.sum_proposed,
          premium = excluded.premium,
          aadhaar_encrypted = excluded.aadhaar_encrypted,
          pan_encrypted = excluded.pan_encrypted,
          updated_at = excluded.updated_at,
          payload_json = excluded.payload_json`
      )
      .run(
        sanitizedForJson.id,
        sanitizedForJson.clientId,
        sanitizedForJson.proposalDetails.insuranceProvider,
        sanitizedForJson.proposalDetails.insuranceType,
        sanitizedForJson.proposalDetails.proposalStatus,
        sanitizedForJson.proposalDetails.assignedAdvisorId || '',
        Number(sanitizedForJson.proposalDetails.sumProposed) || 0,
        Number(sanitizedForJson.proposalDetails.premium) || 0,
        aadhaarEnc,
        panEnc,
        sanitizedForJson.createdAt,
        sanitizedForJson.updatedAt,
        JSON.stringify(sanitizedForJson)
      );

    // Sync relational child tables
    this.db.prepare('DELETE FROM insurance_nominees WHERE proposal_id = ?').run(proposal.id);
    for (const nom of sanitizedForJson.nominees) {
      this.db
        .prepare(
          `INSERT INTO insurance_nominees (id, proposal_id, full_name, relationship, dob, nomination_pct, payload_json)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          nom.id,
          proposal.id,
          nom.fullName,
          nom.relationship,
          nom.dob,
          Number(nom.nominationPct) || 0,
          JSON.stringify(nom)
        );
    }

    this.db.prepare('DELETE FROM insurance_appointees WHERE proposal_id = ?').run(proposal.id);
    if (sanitizedForJson.appointee) {
      this.db
        .prepare(
          `INSERT INTO insurance_appointees (id, proposal_id, appointee_name, relationship, dob, payload_json)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          sanitizedForJson.appointee.id,
          proposal.id,
          sanitizedForJson.appointee.appointeeName,
          sanitizedForJson.appointee.relationship,
          sanitizedForJson.appointee.dob,
          JSON.stringify(sanitizedForJson.appointee)
        );
    }

    this.db.prepare('DELETE FROM insurance_family_history WHERE proposal_id = ?').run(proposal.id);
    for (const fh of sanitizedForJson.familyHistory) {
      this.db
        .prepare(
          `INSERT INTO insurance_family_history (id, proposal_id, relationship, living_or_deceased, payload_json)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(fh.id, proposal.id, fh.relationship, fh.livingOrDeceased || '', JSON.stringify(fh));
    }

    this.db
      .prepare(
        `INSERT INTO insurance_medical_details (id, proposal_id, authorized_person, payload_json)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(proposal_id) DO UPDATE SET
           authorized_person = excluded.authorized_person,
           payload_json = excluded.payload_json`
      )
      .run(
        sanitizedForJson.medicalDetails.id || `INSMED-${proposal.id}`,
        proposal.id,
        sanitizedForJson.medicalDetails.enteredByAuthorizedPersonName || '',
        JSON.stringify(sanitizedForJson.medicalDetails)
      );

    this.db
      .prepare(
        `INSERT INTO insurance_bank_details (id, proposal_id, bank_name, ifsc_code, account_encrypted, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(proposal_id) DO UPDATE SET
           bank_name = excluded.bank_name,
           ifsc_code = excluded.ifsc_code,
           account_encrypted = excluded.account_encrypted,
           payload_json = excluded.payload_json`
      )
      .run(
        sanitizedForJson.bankDetails.id || `INSBNK-${proposal.id}`,
        proposal.id,
        sanitizedForJson.bankDetails.bankName || '',
        sanitizedForJson.bankDetails.ifscCode || '',
        acctEnc,
        JSON.stringify(sanitizedForJson.bankDetails)
      );

    this.db.prepare('DELETE FROM insurance_documents WHERE proposal_id = ?').run(proposal.id);
    for (const doc of sanitizedForJson.documents) {
      this.db
        .prepare(
          `INSERT INTO insurance_documents (id, proposal_id, category, status, sensitive, payload_json)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(doc.id, proposal.id, doc.category, doc.status, doc.sensitive ? 1 : 0, JSON.stringify(doc));
    }

    this.db.prepare('DELETE FROM insurance_payments WHERE proposal_id = ?').run(proposal.id);
    for (const pay of sanitizedForJson.payments) {
      this.db
        .prepare(
          `INSERT INTO insurance_payments (id, proposal_id, amount, payment_date, status, payload_json)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(pay.id, proposal.id, pay.amount, pay.paymentDate, pay.status, JSON.stringify(pay));
    }

    this.db.prepare('DELETE FROM insurance_status_history WHERE proposal_id = ?').run(proposal.id);
    for (const sh of sanitizedForJson.statusHistory) {
      this.db
        .prepare(
          `INSERT INTO insurance_status_history (id, proposal_id, changed_at, to_status, payload_json)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(sh.id, proposal.id, sh.changedAt, sh.toStatus, JSON.stringify(sh));
    }
  }

  public upsertInsuranceDocumentFileTx(params: {
    docId: string;
    proposalId: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    fileBase64: string;
    uploadedAt: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO insurance_document_files (doc_id, proposal_id, file_name, mime_type, file_size_bytes, file_base64, uploaded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(doc_id) DO UPDATE SET
           file_name = excluded.file_name,
           mime_type = excluded.mime_type,
           file_size_bytes = excluded.file_size_bytes,
           file_base64 = excluded.file_base64,
           uploaded_at = excluded.uploaded_at`
      )
      .run(
        params.docId,
        params.proposalId,
        params.fileName,
        params.mimeType,
        params.fileSizeBytes,
        params.fileBase64,
        params.uploadedAt
      );
  }

  public getInsuranceDocumentFile(docId: string): {
    docId: string;
    proposalId: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    fileBase64: string;
  } | null {
    const row = this.db
      .prepare(
        'SELECT doc_id as docId, proposal_id as proposalId, file_name as fileName, mime_type as mimeType, file_size_bytes as fileSizeBytes, file_base64 as fileBase64 FROM insurance_document_files WHERE doc_id = ?'
      )
      .get(docId) as
      | {
          docId: string;
          proposalId: string;
          fileName: string;
          mimeType: string;
          fileSizeBytes: number;
          fileBase64: string;
        }
      | undefined;
    return row || null;
  }

  public loadInsurancePolicies(): InsurancePolicyRecord[] {
    const rows = this.db.prepare('SELECT payload_json FROM insurance_policies ORDER BY id DESC').all() as {
      payload_json: string;
    }[];
    return rows.map((r) => JSON.parse(r.payload_json) as InsurancePolicyRecord);
  }

  public upsertInsurancePolicyTx(policy: InsurancePolicyRecord): void {
    this.db
      .prepare(
        `INSERT INTO insurance_policies (id, proposal_id, client_id, provider, insurance_type, policy_number, status, renewal_date, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           proposal_id = excluded.proposal_id,
           client_id = excluded.client_id,
           provider = excluded.provider,
           insurance_type = excluded.insurance_type,
           policy_number = excluded.policy_number,
           status = excluded.status,
           renewal_date = excluded.renewal_date,
           payload_json = excluded.payload_json`
      )
      .run(
        policy.id,
        policy.proposalId || null,
        policy.clientId,
        policy.provider,
        policy.insuranceType,
        policy.policyNumber,
        policy.status,
        policy.renewalDate || null,
        JSON.stringify(policy)
      );
  }

  public loadInsuranceFollowUps(): InsuranceFollowUp[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM insurance_follow_ups ORDER BY due_date ASC')
      .all() as { payload_json: string }[];
    return rows.map((r) => JSON.parse(r.payload_json) as InsuranceFollowUp);
  }

  public upsertInsuranceFollowUpTx(fu: InsuranceFollowUp): void {
    this.db
      .prepare(
        `INSERT INTO insurance_follow_ups (id, proposal_id, client_id, follow_up_type, due_date, assigned_to_id, status, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           follow_up_type = excluded.follow_up_type,
           due_date = excluded.due_date,
           assigned_to_id = excluded.assigned_to_id,
           status = excluded.status,
           payload_json = excluded.payload_json`
      )
      .run(
        fu.id,
        fu.proposalId,
        fu.clientId,
        fu.followUpType,
        fu.dueDate,
        fu.assignedToId,
        fu.status,
        JSON.stringify(fu)
      );
  }

  public insertInsuranceAuditLogTx(entry: InsuranceAuditLogEntry): void {
    this.db
      .prepare(
        `INSERT INTO insurance_audit_logs (id, proposal_id, timestamp, actor_id, action, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(entry.id, entry.proposalId, entry.timestamp, entry.actorId, entry.action, JSON.stringify(entry));
  }

  public loadInsuranceAuditLogs(proposalId?: string): InsuranceAuditLogEntry[] {
    const rows = (
      proposalId
        ? this.db
            .prepare(
              'SELECT payload_json FROM insurance_audit_logs WHERE proposal_id = ? ORDER BY timestamp DESC LIMIT 100'
            )
            .all(proposalId)
        : this.db
            .prepare('SELECT payload_json FROM insurance_audit_logs ORDER BY timestamp DESC LIMIT 200')
            .all()
    ) as { payload_json: string }[];
    return rows.map((r) => JSON.parse(r.payload_json) as InsuranceAuditLogEntry);
  }

  // ---------- Mutual Fund Selection Persistence ----------

  public loadMfSchemes(): MFScheme[] {
    const rows = this.db
      .prepare('SELECT payload_json FROM mf_schemes ORDER BY amc_name ASC, scheme_name ASC')
      .all() as { payload_json: string }[];
    return rows.map((r) => JSON.parse(r.payload_json) as MFScheme);
  }

  public upsertMfSchemeTx(scheme: MFScheme): void {
    this.db
      .prepare(
        `INSERT INTO mf_schemes (
          id, amc_name, scheme_name, category, subcategory, riskometer, plan_type, option_type, last_updated_date, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          amc_name = excluded.amc_name,
          scheme_name = excluded.scheme_name,
          category = excluded.category,
          subcategory = excluded.subcategory,
          riskometer = excluded.riskometer,
          plan_type = excluded.plan_type,
          option_type = excluded.option_type,
          last_updated_date = excluded.last_updated_date,
          payload_json = excluded.payload_json`
      )
      .run(
        scheme.id,
        scheme.amcName,
        scheme.schemeName,
        scheme.category,
        scheme.subcategory,
        scheme.riskometer,
        scheme.planType,
        scheme.optionType,
        scheme.lastUpdatedDate,
        JSON.stringify(scheme)
      );
  }

  public loadMfAssessments(clientId?: string): MFCriteriaAssessment[] {
    const rows = (
      clientId
        ? this.db
            .prepare('SELECT payload_json FROM mf_assessments WHERE client_id = ? ORDER BY updated_at DESC, id DESC')
            .all(clientId)
        : this.db.prepare('SELECT payload_json FROM mf_assessments ORDER BY updated_at DESC, id DESC').all()
    ) as { payload_json: string }[];
    return rows.map((r) => JSON.parse(r.payload_json) as MFCriteriaAssessment);
  }

  public getMfAssessmentById(id: string): MFCriteriaAssessment | null {
    const row = this.db.prepare('SELECT payload_json FROM mf_assessments WHERE id = ?').get(id) as
      | { payload_json: string }
      | undefined;
    return row ? (JSON.parse(row.payload_json) as MFCriteriaAssessment) : null;
  }

  public upsertMfAssessmentTx(assessment: MFCriteriaAssessment): void {
    this.db
      .prepare(
        `INSERT INTO mf_assessments (
          id, client_id, investment_objective, risk_profile, investment_type, approval_status,
          assigned_advisor_id, selected_scheme_id, selection_date, updated_at, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          investment_objective = excluded.investment_objective,
          risk_profile = excluded.risk_profile,
          investment_type = excluded.investment_type,
          approval_status = excluded.approval_status,
          assigned_advisor_id = excluded.assigned_advisor_id,
          selected_scheme_id = excluded.selected_scheme_id,
          selection_date = excluded.selection_date,
          updated_at = excluded.updated_at,
          payload_json = excluded.payload_json`
      )
      .run(
        assessment.id,
        assessment.clientId,
        assessment.investmentObjective,
        assessment.riskProfile,
        assessment.investmentType,
        assessment.approvalStatus,
        assessment.assignedAdvisorId || '',
        assessment.selectedSchemeId || null,
        assessment.selectionDate,
        assessment.updatedAt,
        JSON.stringify(assessment)
      );
  }

  // ---------- Auth Credentials, Smart Contacts, Partners, Baskets, Docs & AI Logs ----------

  public hasAnyCredentials(): boolean {
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM employee_credentials').get() as { cnt: number };
    return row.cnt > 0;
  }

  public getCredentialEmployeeIds(): string[] {
    const rows = this.db.prepare('SELECT employee_id FROM employee_credentials').all() as { employee_id: string }[];
    return rows.map((r) => r.employee_id);
  }

  public getEmployeeCredential(employeeId: string): {
    employeeId: string;
    passwordHash: string;
    mustChangePassword: boolean;
    updatedAt: string;
    updatedById: string;
  } | null {
    const row = this.db
      .prepare(
        'SELECT employee_id as employeeId, password_hash as passwordHash, must_change_password as mustChangePassword, updated_at as updatedAt, updated_by_id as updatedById FROM employee_credentials WHERE employee_id = ?'
      )
      .get(employeeId) as
      | {
          employeeId: string;
          passwordHash: string;
          mustChangePassword: number;
          updatedAt: string;
          updatedById: string;
        }
      | undefined;
    if (!row) return null;
    return {
      employeeId: row.employeeId,
      passwordHash: row.passwordHash,
      mustChangePassword: Boolean(row.mustChangePassword),
      updatedAt: row.updatedAt,
      updatedById: row.updatedById,
    };
  }

  public upsertEmployeeCredentialTx(params: {
    employeeId: string;
    passwordHash: string;
    mustChangePassword?: boolean;
    updatedById: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO employee_credentials (employee_id, password_hash, must_change_password, updated_at, updated_by_id)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(employee_id) DO UPDATE SET
           password_hash = excluded.password_hash,
           must_change_password = excluded.must_change_password,
           updated_at = excluded.updated_at,
           updated_by_id = excluded.updated_by_id`
      )
      .run(
        params.employeeId,
        params.passwordHash,
        params.mustChangePassword ? 1 : 0,
        new Date().toISOString(),
        params.updatedById
      );
  }

  public upsertContactTx(contact: SmartContact): void {
    this.db
      .prepare(
        `INSERT INTO smart_contacts (id, full_name, mobile, email, company, conversion_status, converted_lead_id, owner_id, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           full_name = excluded.full_name,
           mobile = excluded.mobile,
           email = excluded.email,
           company = excluded.company,
           conversion_status = excluded.conversion_status,
           converted_lead_id = excluded.converted_lead_id,
           owner_id = excluded.owner_id,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        contact.id,
        contact.fullName,
        contact.mobile,
        contact.email || '',
        contact.company || '',
        contact.conversionStatus,
        contact.convertedLeadId || null,
        contact.ownerId || 'EMP-03',
        contact.updatedAt || contact.createdAt,
        JSON.stringify(contact)
      );
  }

  public deleteContactTx(contactId: string): void {
    this.db.prepare('DELETE FROM smart_contacts WHERE id = ?').run(contactId);
  }

  public upsertPartnerTx(partner: PartnerRecord): void {
    this.db
      .prepare(
        `INSERT INTO partners (id, name, category, verification_status, integration_mode, is_active, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           category = excluded.category,
           verification_status = excluded.verification_status,
           integration_mode = excluded.integration_mode,
           is_active = excluded.is_active,
           payload_json = excluded.payload_json`
      )
      .run(
        partner.id,
        partner.name,
        partner.category,
        partner.verificationStatus,
        partner.integrationMode,
        partner.isActive ? 1 : 0,
        JSON.stringify(partner)
      );
  }

  public upsertPartnerOnboardingTx(po: PartnerOnboardingRecord): void {
    this.db
      .prepare(
        `INSERT INTO partner_onboardings (id, client_id, partner_id, current_stage, overall_status, assigned_to_id, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           client_id = excluded.client_id,
           partner_id = excluded.partner_id,
           current_stage = excluded.current_stage,
           overall_status = excluded.overall_status,
           assigned_to_id = excluded.assigned_to_id,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        po.id,
        po.clientId,
        po.partnerId,
        po.currentStage,
        po.overallStatus,
        po.assignedToId,
        po.updatedAt,
        JSON.stringify(po)
      );
  }

  public upsertApprovedBasketTx(bk: ApprovedBasketRecord): void {
    this.db
      .prepare(
        `INSERT INTO approved_baskets (id, client_id, partner_id, basket_name, status, assigned_to_id, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           client_id = excluded.client_id,
           partner_id = excluded.partner_id,
           basket_name = excluded.basket_name,
           status = excluded.status,
           assigned_to_id = excluded.assigned_to_id,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        bk.id,
        bk.clientId,
        bk.partnerId,
        bk.basketName,
        bk.status,
        bk.assignedToId,
        bk.updatedAt,
        JSON.stringify(bk)
      );
  }

  public upsertDocTemplateTx(tpl: DocumentationChecklistTemplate): void {
    this.db
      .prepare(
        `INSERT INTO doc_checklist_templates (id, name, product_category, partner_name, is_active, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           product_category = excluded.product_category,
           partner_name = excluded.partner_name,
           is_active = excluded.is_active,
           payload_json = excluded.payload_json`
      )
      .run(
        tpl.id,
        tpl.name,
        tpl.productCategory,
        tpl.partnerName || null,
        tpl.isActive ? 1 : 0,
        JSON.stringify(tpl)
      );
  }

  public deletePartnerTx(partnerId: string): void {
    this.db.prepare('DELETE FROM partners WHERE id = ?').run(partnerId);
  }

  public deleteApprovedBasketTx(basketId: string): void {
    this.db.prepare('DELETE FROM approved_baskets WHERE id = ?').run(basketId);
  }

  public deleteDocTemplateTx(templateId: string): void {
    this.db.prepare('DELETE FROM doc_checklist_templates WHERE id = ?').run(templateId);
  }

  public insertAiAuditLogTx(entry: AIAuditLogEntry): void {
    this.db
      .prepare(
        `INSERT INTO ai_audit_logs (id, timestamp, actor_id, action_level, provider, execution_status, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           execution_status = excluded.execution_status,
           payload_json = excluded.payload_json`
      )
      .run(
        entry.id,
        entry.timestamp,
        entry.actorId,
        entry.actionLevel,
        entry.provider,
        entry.executionStatus,
        JSON.stringify(entry)
      );
  }

  public loadAiAuditLogs(actorId?: string): AIAuditLogEntry[] {
    const rows = (
      actorId
        ? this.db
            .prepare('SELECT payload_json FROM ai_audit_logs WHERE actor_id = ? ORDER BY timestamp DESC LIMIT 100')
            .all(actorId)
        : this.db.prepare('SELECT payload_json FROM ai_audit_logs ORDER BY timestamp DESC LIMIT 200').all()
    ) as { payload_json: string }[];
    return rows.map((r) => JSON.parse(r.payload_json) as AIAuditLogEntry);
  }

  // ---------- AI Goal Plans, Meetings, Rescheduling, Communications, Targets & Reports ----------

  public upsertAiGoalPlanTx(plan: AIGoalPlanRecord): void {
    this.db
      .prepare(
        `INSERT INTO ai_goal_plans (id, client_id, goal_tier, advisor_approved, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           client_id = excluded.client_id,
           goal_tier = excluded.goal_tier,
           advisor_approved = excluded.advisor_approved,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        plan.id,
        plan.clientId,
        plan.goalTier,
        plan.advisorApproved ? 1 : 0,
        plan.updatedAt,
        JSON.stringify(plan)
      );
  }

  public deleteAiGoalPlanTx(planId: string): void {
    this.db.prepare('DELETE FROM ai_goal_plans WHERE id = ?').run(planId);
  }

  public upsertMeetingTx(meeting: MeetingRecord): void {
    this.db
      .prepare(
        `INSERT INTO meetings (id, client_id, advisor_id, meeting_date, status, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           client_id = excluded.client_id,
           advisor_id = excluded.advisor_id,
           meeting_date = excluded.meeting_date,
           status = excluded.status,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        meeting.id,
        meeting.clientId,
        meeting.advisorId,
        meeting.meetingDate,
        meeting.status,
        meeting.updatedAt,
        JSON.stringify(meeting)
      );
  }

  public upsertRescheduleRequestTx(reqRec: MeetingRescheduleRequest): void {
    this.db
      .prepare(
        `INSERT INTO meeting_reschedule_requests (id, meeting_id, token, status, expires_at, created_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           expires_at = excluded.expires_at,
           payload_json = excluded.payload_json`
      )
      .run(
        reqRec.id,
        reqRec.meetingId,
        reqRec.token,
        reqRec.status,
        reqRec.expiresAt,
        reqRec.createdAt,
        JSON.stringify(reqRec)
      );
  }

  public getRescheduleRequestByToken(token: string): MeetingRescheduleRequest | null {
    const row = this.db
      .prepare('SELECT payload_json FROM meeting_reschedule_requests WHERE token = ?')
      .get(token) as { payload_json: string } | undefined;
    return row ? (JSON.parse(row.payload_json) as MeetingRescheduleRequest) : null;
  }

  public upsertCommunicationLogTx(log: CommunicationLogEntry): void {
    this.db
      .prepare(
        `INSERT INTO communication_logs (id, client_id, category, channel, delivery_status, dedupe_key, created_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           delivery_status = excluded.delivery_status,
           payload_json = excluded.payload_json`
      )
      .run(
        log.id,
        log.clientId,
        log.category,
        log.channel,
        log.deliveryStatus,
        log.dedupeKey || null,
        log.createdAt,
        JSON.stringify(log)
      );
  }

  public hasCommunicationWithDedupeKey(dedupeKey: string): boolean {
    const row = this.db
      .prepare('SELECT id FROM communication_logs WHERE dedupe_key = ? LIMIT 1')
      .get(dedupeKey) as { id: string } | undefined;
    return Boolean(row);
  }

  public upsertEmployeeTargetTx(tgt: EmployeeTargetRecord): void {
    this.db
      .prepare(
        `INSERT INTO employee_targets (id, employee_id, period_type, period_key, kpi_category, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           employee_id = excluded.employee_id,
           period_type = excluded.period_type,
           period_key = excluded.period_key,
           kpi_category = excluded.kpi_category,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        tgt.id,
        tgt.employeeId,
        tgt.periodType,
        tgt.periodKey,
        tgt.kpiCategory,
        tgt.updatedAt,
        JSON.stringify(tgt)
      );
  }

  public deleteEmployeeTargetTx(targetId: string): void {
    this.db.prepare('DELETE FROM employee_targets WHERE id = ?').run(targetId);
  }

  public upsertFortnightlyReportTx(rep: FortnightlyReportSnapshot): void {
    this.db
      .prepare(
        `INSERT INTO fortnightly_reports (id, employee_id, period_start, period_end, created_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           payload_json = excluded.payload_json`
      )
      .run(
        rep.id,
        rep.employeeId,
        rep.periodStart,
        rep.periodEnd,
        rep.createdAt,
        JSON.stringify(rep)
      );
  }

  // ---------- Google Workspace Account Configs & Event Links ----------

  public loadGoogleAccountConfigs(): GoogleAccountConfig[] {
    const rows = this.db
      .prepare(
        `SELECT employee_id as employeeId,
                employee_name as employeeName,
                registered_email as registeredEmail,
                verified_google_email as verifiedGoogleEmail,
                gmail_status as gmailStatus,
                calendar_status as calendarStatus,
                gmail_granted as gmailGranted,
                calendar_granted as calendarGranted,
                last_gmail_sync_at as lastGmailSyncAt,
                last_calendar_sync_at as lastCalendarSyncAt,
                last_error as lastError,
                updated_at as updatedAt
         FROM google_account_configs
         ORDER BY CASE employee_id
           WHEN 'EMP-08' THEN 1
           WHEN 'EMP-03' THEN 2
           WHEN 'EMP-07' THEN 3
           WHEN 'EMP-04' THEN 4
           ELSE 9
         END, employee_name ASC`
      )
      .all() as Array<{
      employeeId: string;
      employeeName: string;
      registeredEmail: string;
      verifiedGoogleEmail: string | null;
      gmailStatus: GoogleAccountConfig['gmailStatus'];
      calendarStatus: GoogleAccountConfig['calendarStatus'];
      gmailGranted: number;
      calendarGranted: number;
      lastGmailSyncAt: string | null;
      lastCalendarSyncAt: string | null;
      lastError: string | null;
      updatedAt: string;
    }>;
    return rows.map((r) => ({
      employeeId: r.employeeId,
      employeeName: r.employeeName,
      registeredEmail: r.registeredEmail,
      verifiedGoogleEmail: r.verifiedGoogleEmail || undefined,
      gmailStatus: r.gmailStatus,
      calendarStatus: r.calendarStatus,
      gmailGranted: Boolean(r.gmailGranted),
      calendarGranted: Boolean(r.calendarGranted),
      lastGmailSyncAt: r.lastGmailSyncAt || undefined,
      lastCalendarSyncAt: r.lastCalendarSyncAt || undefined,
      lastError: r.lastError || undefined,
      updatedAt: r.updatedAt,
    }));
  }

  public getGoogleAccountConfig(employeeId: string): GoogleAccountConfig | null {
    return this.loadGoogleAccountConfigs().find((c) => c.employeeId === employeeId) || null;
  }

  public upsertGoogleAccountConfigTx(cfg: GoogleAccountConfig): void {
    this.db
      .prepare(
        `INSERT INTO google_account_configs (
          employee_id, employee_name, registered_email, verified_google_email,
          gmail_status, calendar_status, gmail_granted, calendar_granted,
          last_gmail_sync_at, last_calendar_sync_at, last_error, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(employee_id) DO UPDATE SET
          employee_name = excluded.employee_name,
          registered_email = excluded.registered_email,
          verified_google_email = excluded.verified_google_email,
          gmail_status = excluded.gmail_status,
          calendar_status = excluded.calendar_status,
          gmail_granted = excluded.gmail_granted,
          calendar_granted = excluded.calendar_granted,
          last_gmail_sync_at = excluded.last_gmail_sync_at,
          last_calendar_sync_at = excluded.last_calendar_sync_at,
          last_error = excluded.last_error,
          updated_at = excluded.updated_at`
      )
      .run(
        cfg.employeeId,
        cfg.employeeName,
        cfg.registeredEmail.trim().toLowerCase(),
        cfg.verifiedGoogleEmail ? cfg.verifiedGoogleEmail.trim().toLowerCase() : null,
        cfg.gmailStatus,
        cfg.calendarStatus,
        cfg.gmailGranted ? 1 : 0,
        cfg.calendarGranted ? 1 : 0,
        cfg.lastGmailSyncAt || null,
        cfg.lastCalendarSyncAt || null,
        cfg.lastError || null,
        cfg.updatedAt
      );
  }

  public loadGoogleEventLinks(employeeId?: string): GoogleEventLink[] {
    const sql = employeeId
      ? `SELECT id, employee_id as employeeId, client_id as clientId, event_kind as eventKind,
                dedupe_key as dedupeKey, google_event_id as googleEventId,
                occurrence_date as occurrenceDate, summary, status, updated_at as updatedAt
         FROM google_event_links WHERE employee_id = ? ORDER BY updated_at DESC`
      : `SELECT id, employee_id as employeeId, client_id as clientId, event_kind as eventKind,
                dedupe_key as dedupeKey, google_event_id as googleEventId,
                occurrence_date as occurrenceDate, summary, status, updated_at as updatedAt
         FROM google_event_links ORDER BY updated_at DESC`;
    const rows = (employeeId ? this.db.prepare(sql).all(employeeId) : this.db.prepare(sql).all()) as Array<{
      id: string;
      employeeId: string;
      clientId: string;
      eventKind: GoogleEventLink['eventKind'];
      dedupeKey: string;
      googleEventId: string;
      occurrenceDate: string | null;
      summary: string;
      status: GoogleEventLink['status'];
      updatedAt: string;
    }>;
    return rows.map((r) => ({
      ...r,
      occurrenceDate: r.occurrenceDate || undefined,
    }));
  }

  public getGoogleEventLinkByDedupe(dedupeKey: string): GoogleEventLink | null {
    const row = this.db
      .prepare(
        `SELECT id, employee_id as employeeId, client_id as clientId, event_kind as eventKind,
                dedupe_key as dedupeKey, google_event_id as googleEventId,
                occurrence_date as occurrenceDate, summary, status, updated_at as updatedAt
         FROM google_event_links WHERE dedupe_key = ? LIMIT 1`
      )
      .get(dedupeKey) as
      | {
          id: string;
          employeeId: string;
          clientId: string;
          eventKind: GoogleEventLink['eventKind'];
          dedupeKey: string;
          googleEventId: string;
          occurrenceDate: string | null;
          summary: string;
          status: GoogleEventLink['status'];
          updatedAt: string;
        }
      | undefined;
    return row ? { ...row, occurrenceDate: row.occurrenceDate || undefined } : null;
  }

  public upsertGoogleEventLinkTx(link: GoogleEventLink): void {
    this.db
      .prepare(
        `INSERT INTO google_event_links (
          id, employee_id, client_id, event_kind, dedupe_key, google_event_id,
          occurrence_date, summary, status, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(dedupe_key) DO UPDATE SET
          google_event_id = excluded.google_event_id,
          summary = excluded.summary,
          status = excluded.status,
          updated_at = excluded.updated_at`
      )
      .run(
        link.id,
        link.employeeId,
        link.clientId,
        link.eventKind,
        link.dedupeKey,
        link.googleEventId,
        link.occurrenceDate || null,
        link.summary,
        link.status,
        link.updatedAt
      );
  }

  // ---------- Risk Appetite Assessments ----------

  public loadRiskAssessments(clientId?: string): RiskAssessmentRecord[] {
    const rows = (
      clientId
        ? this.db
            .prepare('SELECT payload_json FROM risk_assessments WHERE client_id = ? ORDER BY assessed_at DESC, id DESC')
            .all(clientId)
        : this.db.prepare('SELECT payload_json FROM risk_assessments ORDER BY assessed_at DESC, id DESC').all()
    ) as { payload_json: string }[];
    return rows.map((r) => JSON.parse(r.payload_json) as RiskAssessmentRecord);
  }

  public saveRiskAssessmentTx(record: RiskAssessmentRecord): void {
    this.db
      .prepare('UPDATE risk_assessments SET is_current = 0 WHERE client_id = ?')
      .run(record.clientId);
    const existingRows = this.db
      .prepare('SELECT id, payload_json FROM risk_assessments WHERE client_id = ?')
      .all(record.clientId) as { id: string; payload_json: string }[];
    for (const r of existingRows) {
      const parsed = JSON.parse(r.payload_json) as RiskAssessmentRecord;
      if (parsed.isCurrent) {
        this.db
          .prepare('UPDATE risk_assessments SET payload_json = ? WHERE id = ?')
          .run(JSON.stringify({ ...parsed, isCurrent: false }), r.id);
      }
    }
    this.db
      .prepare(
        `INSERT INTO risk_assessments (id, client_id, total_score, max_score, category, assessed_by_id, assessed_at, is_current, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           total_score = excluded.total_score,
           max_score = excluded.max_score,
           category = excluded.category,
           assessed_at = excluded.assessed_at,
           is_current = excluded.is_current,
           payload_json = excluded.payload_json`
      )
      .run(
        record.id,
        record.clientId,
        record.totalScore,
        record.maxScore,
        record.category,
        record.assessedById,
        record.assessedAt,
        record.isCurrent ? 1 : 0,
        JSON.stringify(record)
      );
  }

  // ---------- Intelligent SIP Proposals ----------

  public loadSipProposals(clientId?: string): SIPProposalRecord[] {
    const rows = (
      clientId
        ? this.db
            .prepare('SELECT payload_json FROM sip_proposals WHERE client_id = ? ORDER BY updated_at DESC, id DESC')
            .all(clientId)
        : this.db.prepare('SELECT payload_json FROM sip_proposals ORDER BY updated_at DESC, id DESC').all()
    ) as { payload_json: string }[];
    return rows.map((r) => JSON.parse(r.payload_json) as SIPProposalRecord);
  }

  public upsertSipProposalTx(proposal: SIPProposalRecord): void {
    this.db
      .prepare(
        `INSERT INTO sip_proposals (id, client_id, risk_assessment_id, status, version, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           risk_assessment_id = excluded.risk_assessment_id,
           status = excluded.status,
           version = excluded.version,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        proposal.id,
        proposal.clientId,
        proposal.riskAssessmentId || null,
        proposal.status,
        proposal.version,
        proposal.updatedAt,
        JSON.stringify(proposal)
      );
  }

  public deleteSipProposalTx(proposalId: string): void {
    this.db.prepare('DELETE FROM sip_proposals WHERE id = ?').run(proposalId);
  }

  public close(): void {
    this.db.close();
  }
}
