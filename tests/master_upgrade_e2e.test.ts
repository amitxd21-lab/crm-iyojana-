import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import * as XLSX from 'xlsx';
import { createServerApp } from '@/src/server/app';
import { CRMDatabase } from '@/src/server/db';
import { createSeedData } from '@/src/data/seedData';
import { buildContactVCard, parseVCardText, parseVisitingCardText } from '@/src/lib/contactScanner';
import { generateICSCalendarContent } from '@/src/lib/icsExport';
import {
  autoDetectColumnMappings,
  buildImportEntitiesFromValidation,
  parseWorkbookArrayBuffer,
  validateMappedImportRows,
} from '@/src/lib/excelImport';
import {
  evaluateLeadJourney,
  findDuplicateLead,
  validateLeadManualUpdate,
} from '@/src/lib/leadWorkflow';
import { buildSipProposalPdf } from '@/src/lib/sipProposalPdf';
import {
  PARTNER_ONBOARDING_STAGES,
  type ApprovedBasketRecord,
  type Client,
  type CRMState,
  type Lead,
  type PartnerOnboardingRecord,
  type PartnerRecord,
  type SmartContact,
} from '@/src/types/crm';

async function startUpgradeServer(dbPath = ':memory:') {
  const { app, db } = createServerApp({ dbPath, seedDemo: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function requestJson<T = unknown>(
    route: string,
    options: { method?: string; token?: string; body?: unknown } = {}
  ): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers['Authorization'] = `Bearer ${options.token}`;
    const res = await fetch(`${baseUrl}${route}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = (await res.json()) as T;
    return { status: res.status, data };
  }

  async function close() {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    db.close();
  }

  return { baseUrl, db, requestJson, close };
}

test('Master Upgrade 1: Strictly 3 active employees & SQLite v7 migration remaps legacy IDs cleanly', () => {
  const seed = createSeedData();
  const ids = seed.employees.map((e) => e.id).sort();
  assert.deepEqual(ids, ['EMP-03', 'EMP-04', 'EMP-07']);
  assert.equal(seed.employees.find((e) => e.id === 'EMP-03')?.accessRole, 'Admin');
  assert.equal(seed.employees.find((e) => e.id === 'EMP-07')?.accessRole, 'Advisor');
  assert.equal(seed.employees.find((e) => e.id === 'EMP-04')?.accessRole, 'Advisor');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iyojana-v7-mig-'));
  const dbPath = path.join(tmpDir, 'legacy.sqlite');
  try {
    const db1 = new CRMDatabase(dbPath, { seedDemo: true });
    db1.withTransaction(() => {
      db1.upsertEmployeeTx({
        id: 'EMP-01',
        name: 'Legacy Admin',
        role: 'Wealth Director',
        accessRole: 'Admin',
        isActive: true,
        avatarUrl: '',
        email: 'legacy@iyojana.in',
        branch: 'Mumbai HQ',
        monthlyRevenueTarget: 0,
        monthlyAumTarget: 0,
      });
    });
    db1.db.prepare('DELETE FROM schema_migrations WHERE version = ?').run(7);
    db1.close();

    const db2 = new CRMDatabase(dbPath, { seedDemo: true });
    const loaded = db2.loadState(true);
    assert.deepEqual(loaded.employees.map((e) => e.id).sort(), ['EMP-03', 'EMP-04', 'EMP-07']);
    db2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Master Upgrade 2: Individual scrypt auth setup, lockout, password reset, and sharedTeamVisibility toggle', async () => {
  const srv = await startUpgradeServer();
  try {
    const statusBefore = await srv.requestJson<{ needsSetup: boolean; authLocked: boolean }>('/api/auth/status');
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.data.needsSetup, true);
    assert.equal(statusBefore.data.authLocked, false);

    // Claim passwords for Supriya (Admin) and Aditya (Advisor)
    const setupRes = await srv.requestJson<{ token: string; actor: { employeeId: string }; setupComplete: boolean }>(
      '/api/auth/setup',
      {
        method: 'POST',
        body: {
          credentials: [
            { employeeId: 'EMP-03', password: 'SupriyaStrongPassword1!' },
            { employeeId: 'EMP-07', password: 'AdityaStrongPassword2!' },
          ],
        },
      }
    );
    assert.equal(setupRes.status, 201);
    assert.equal(setupRes.data.setupComplete, true);
    const adminToken = setupRes.data.token;

    // Passwordless /api/session is now locked (401)
    const lockedGet = await srv.requestJson('/api/session');
    assert.equal(lockedGet.status, 401);
    const lockedPost = await srv.requestJson('/api/session', {
      method: 'POST',
      body: { employeeId: 'EMP-07' },
    });
    assert.equal(lockedPost.status, 401);

    // Wrong password rejected
    const badLogin = await srv.requestJson('/api/auth/login', {
      method: 'POST',
      body: { employeeId: 'EMP-07', password: 'WrongPassword123' },
    });
    assert.equal(badLogin.status, 401);

    // Valid Aditya login succeeds
    const goodLogin = await srv.requestJson<{ token: string; actor: { employeeId: string } }>('/api/auth/login', {
      method: 'POST',
      body: { employeeId: 'EMP-07', password: 'AdityaStrongPassword2!' },
    });
    assert.equal(goodLogin.status, 200);
    const adityaToken = goodLogin.data.token;

    // Non-Admin cannot set someone else's password
    const adityaSetPw = await srv.requestJson('/api/auth/set-password', {
      method: 'POST',
      token: adityaToken,
      body: { employeeId: 'EMP-04', newPassword: 'DevashreePassword3!' },
    });
    assert.equal(adityaSetPw.status, 403);

    // Admin sets Devashree's password cleanly -> Devashree logs in
    const adminSetPw = await srv.requestJson<{ updated: boolean }>('/api/auth/set-password', {
      method: 'POST',
      token: adminToken,
      body: { employeeId: 'EMP-04', newPassword: 'DevashreePassword3!' },
    });
    assert.equal(adminSetPw.status, 200);
    assert.equal(adminSetPw.data.updated, true);

    const devLogin = await srv.requestJson<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: { employeeId: 'EMP-04', password: 'DevashreePassword3!' },
    });
    assert.equal(devLogin.status, 200);
    const devToken = devLogin.data.token;

    // With sharedTeamVisibility=false, Devashree cannot access EMP-03's CL-2001 (403)
    const deniedClient = await srv.requestJson('/api/clients/CL-2001', { token: devToken });
    assert.equal(deniedClient.status, 403);

    // Admin enables sharedTeamVisibility=true -> Devashree can read CL-2001 (200)
    const currentState = await srv.requestJson<{ state: CRMState }>('/api/state', { token: adminToken });
    await srv.requestJson('/api/settings', {
      method: 'PUT',
      token: adminToken,
      body: {
        ...currentState.data.state.settings,
        sharedTeamVisibility: true,
      },
    });
    const allowedClient = await srv.requestJson<{ client: Client }>('/api/clients/CL-2001', { token: devToken });
    assert.equal(allowedClient.status, 200);
    assert.equal(allowedClient.data.client.id, 'CL-2001');
  } finally {
    await srv.close();
  }
});

test('Master Upgrade 7: Lead conversion guard, Smart Contact need carry-over, and free built-in AI lookups', async () => {
  const srv = await startUpgradeServer();
  try {
    const sess = await srv.requestJson<{ token: string }>('/api/session', {
      method: 'POST',
      body: { employeeId: 'EMP-03' },
    });
    const adminToken = sess.data.token;

    // 1. Create Smart Contact with clientNeed & preferredProduct
    const cRes = await srv.requestJson<{ contact: SmartContact }>('/api/contacts', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Siddharth Deshpande',
        company: 'Deshpande Exports',
        mobile: '+91 98222 33445',
        email: 'siddharth@deshpandeexports.in',
        city: 'Pune',
        preferredProduct: 'SIP',
        clientNeed: 'Wants ₹75k/month SIP + ₹2 Cr family term plan',
        captureSource: 'Visiting Card OCR',
        ocrConfidence: 91,
        ownerId: 'EMP-03',
      },
    });
    assert.equal(cRes.status, 201);
    assert.equal(cRes.data.contact.preferredProduct, 'SIP');
    assert.equal(cRes.data.contact.clientNeed, 'Wants ₹75k/month SIP + ₹2 Cr family term plan');

    // 2. Built-in Free AI should surface unconverted Smart Contact need and direct Client lookup offline
    const aiNeeds = await srv.requestJson<{ answer: string; provider: string }>('/api/ai/agent', {
      method: 'POST',
      token: adminToken,
      body: { prompt: 'List Smart Contacts and what each client needs' },
    });
    assert.equal(aiNeeds.status, 200);
    assert.ok(aiNeeds.data.answer.includes('Siddharth Deshpande'));
    assert.ok(aiNeeds.data.answer.includes('₹75k/month SIP'));

    const firstClient = srv.db.loadState().clients.find((c) => !c.isArchived);
    assert.ok(firstClient);
    const aiLookup = await srv.requestJson<{ answer: string }>('/api/ai/agent', {
      method: 'POST',
      token: adminToken,
      body: { prompt: `Show portfolio and KYC summary for ${firstClient.fullName}` },
    });
    assert.equal(aiLookup.status, 200);
    assert.ok(aiLookup.data.answer.includes(firstClient.id));

    // 3. Convert Smart Contact -> Lead carries clientNeed & preferredProduct
    const convRes = await srv.requestJson<{ lead: Lead }>(`/api/contacts/${cRes.data.contact.id}/convert-to-lead`, {
      method: 'POST',
      token: adminToken,
      body: { segment: 'HNI', priority: 'High' },
    });
    assert.equal(convRes.status, 201);
    assert.equal(convRes.data.lead.productInterest, 'SIP');
    assert.equal(convRes.data.lead.financialRequirements, 'Wants ₹75k/month SIP + ₹2 Cr family term plan');

    // 4. Manual PUT setting closureOutcome='Converted' or workingStage='Converted to Client' without /convert MUST return 400
    const bypassOutcome = await srv.requestJson<{ error: string }>(`/api/leads/${convRes.data.lead.id}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        ...convRes.data.lead,
        leadStatus: 'CLOSED',
        closureOutcome: 'Converted',
      },
    });
    assert.equal(bypassOutcome.status, 400);

    const bypassStage = await srv.requestJson<{ error: string }>(`/api/leads/${convRes.data.lead.id}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        ...convRes.data.lead,
        workingStage: 'Converted to Client',
      },
    });
    assert.equal(bypassStage.status, 400);
  } finally {
    await srv.close();
  }
});


test('Master Upgrade 3: Lead stage history tracking, mandatory lostReason, and Archive/Restore', async () => {
  const srv = await startUpgradeServer();
  try {
    const sess = await srv.requestJson<{ token: string }>('/api/session', {
      method: 'POST',
      body: { employeeId: 'EMP-03' },
    });
    const adminToken = sess.data.token;

    const createRes = await srv.requestJson<{ lead: Lead }>('/api/leads', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Meera Nair',
        mobile: '+91 98333 44556',
        email: 'meera.nair@example.in',
        leadSource: 'WhatsApp',
        leadOwnerId: 'EMP-07',
        segment: 'HNI',
        productInterest: 'Mutual Funds',
        expectedInvestment: 1500000,
        leadStatus: 'OPEN',
        workingStage: 'Initial Contact',
        priority: 'High',
        nextFollowUpDate: '2026-12-10',
        meetingStatus: 'Not Scheduled',
        followUpStatus: 'Pending',
        kycStatus: 'Not Started',
        documentStatus: 'Not Requested',
        accountOpeningStatus: 'Not Initiated',
        conversionReadiness: 'Not Ready',
        notes: 'Referred by CA partner',
      },
    });
    assert.equal(createRes.status, 201);
    const lead = createRes.data.lead;

    // Closing as Lost WITHOUT lostReason must return 400
    const badLost = await srv.requestJson(`/api/leads/${lead.id}`, {
      method: 'PUT',
      token: adminToken,
      body: { ...lead, leadStatus: 'CLOSED', closureOutcome: 'Lost', lostReason: '' },
    });
    assert.equal(badLost.status, 400);

    // Stage advance logs stageHistory
    const stageUpdate = await srv.requestJson<{ lead: Lead }>(`/api/leads/${lead.id}`, {
      method: 'PUT',
      token: adminToken,
      body: { ...lead, leadStatus: 'WORKING', workingStage: 'Meeting Scheduled' },
    });
    assert.equal(stageUpdate.status, 200);
    assert.ok((stageUpdate.data.lead.stageHistory || []).length >= 2);

    // Archive and Restore
    const arch = await srv.requestJson<{ lead: Lead }>(`/api/leads/${lead.id}/archive`, {
      method: 'POST',
      token: adminToken,
      body: { reason: 'Client requested pause till Q1' },
    });
    assert.equal(arch.status, 200);
    assert.equal(arch.data.lead.isArchived, true);

    const rest = await srv.requestJson<{ lead: Lead }>(`/api/leads/${lead.id}/restore`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(rest.status, 200);
    assert.equal(rest.data.lead.isArchived, false);
  } finally {
    await srv.close();
  }
});

test('Master Upgrade 4: Smart Contacts OCR/vCard parser, duplicate guard, Convert to Lead & Excel Contacts import', async () => {
  // 1. Parser unit checks
  const ocrSample = [
    'Vikramaditya Kulkarni',
    'Managing Director',
    'Apex Precision Solutions Pvt Ltd',
    'Mob: +91 98201 44556',
    'vikram@apexprecision.in',
    'www.apexprecision.in',
    'Plot 42, Andheri East, Mumbai 400069',
  ].join('\n');
  const parsedOcr = parseVisitingCardText(ocrSample);
  assert.equal(parsedOcr.fullName, 'Vikramaditya Kulkarni');
  assert.equal(parsedOcr.designation, 'Managing Director');
  assert.equal(parsedOcr.company, 'Apex Precision Solutions Pvt Ltd');
  assert.equal(parsedOcr.mobile, '+91 98201 44556');
  assert.equal(parsedOcr.email, 'vikram@apexprecision.in');
  assert.equal(parsedOcr.city, 'Mumbai');

  const vcfSample = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:Sneha Joshi',
    'ORG:Joshi Healthcare Clinic',
    'TITLE:Founder',
    'TEL;TYPE=CELL:+91 98190 77889',
    'EMAIL:sneha@joshihealth.in',
    'ADR:;;Baner Road;Pune;MH;411045;India',
    'END:VCARD',
  ].join('\n');
  const parsedVcf = parseVCardText(vcfSample);
  assert.equal(parsedVcf.fullName, 'Sneha Joshi');
  assert.equal(parsedVcf.city, 'Pune');

  const srv = await startUpgradeServer();
  try {
    const sess = await srv.requestJson<{ token: string }>('/api/session', {
      method: 'POST',
      body: { employeeId: 'EMP-03' },
    });
    const adminToken = sess.data.token;

    // Create Smart Contact
    const c1 = await srv.requestJson<{ contact: SmartContact }>('/api/contacts', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Vikramaditya Kulkarni',
        mobile: '+91 98201 44556',
        email: 'vikram@apexprecision.in',
        company: 'Apex Precision Solutions Pvt Ltd',
        captureSource: 'Visiting Card OCR',
        tags: ['Corporate Executive'],
        ownerId: 'EMP-07',
      },
    });
    assert.equal(c1.status, 201);
    const contact = c1.data.contact;
    assert.ok(buildContactVCard(contact).includes('BEGIN:VCARD'));

    // Duplicate mobile rejected with 409 unless override provided
    const dup = await srv.requestJson('/api/contacts', {
      method: 'POST',
      token: adminToken,
      body: { fullName: 'Vikram Dup', mobile: '9820144556' },
    });
    assert.equal(dup.status, 409);

    // Explicit Convert to Lead
    const conv = await srv.requestJson<{ contact: SmartContact; lead: Lead }>(
      `/api/contacts/${contact.id}/convert-to-lead`,
      {
        method: 'POST',
        token: adminToken,
        body: { productInterest: 'PMS', segment: 'HNI', priority: 'High' },
      }
    );
    assert.equal(conv.status, 201);
    assert.equal(conv.data.contact.conversionStatus, 'Converted to Lead');
    assert.equal(conv.data.lead.leadSource, 'Visiting card');
    assert.equal(conv.data.lead.sourceContactId, contact.id);

    // Excel/CSV Contacts import
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Full Name', 'Mobile', 'Email', 'Company', 'City', 'Tags'],
      ['Ananya Deshpande', '9822011223', 'ananya@fintech.in', 'FinEdge Advisory', 'Pune', 'Networking,HNI Prospect'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const parsed = parseWorkbookArrayBuffer('contacts.xlsx', buf);
    const mapping = autoDetectColumnMappings(parsed.sheets[0].headers, 'Contacts');
    const seed = createSeedData();
    const report = validateMappedImportRows(
      parsed.sheets[0].rows,
      mapping,
      'Contacts',
      'skip',
      seed.clients,
      seed.investments,
      seed.leads,
      seed.contacts || []
    );
    const built = buildImportEntitiesFromValidation(
      report,
      'EMP-03',
      seed.clients,
      seed.investments,
      seed.leads,
      seed.contacts || []
    );
    assert.equal(built.contactsToUpsert.length, 1);

    const execRes = await srv.requestJson<{ batch: { id: string; targetModule: string } }>('/api/imports/execute', {
      method: 'POST',
      token: adminToken,
      body: {
        targetModule: 'Contacts',
        fileName: 'contacts.xlsx',
        sheetName: 'Contacts',
        duplicatePolicy: 'skip',
        totalRows: 1,
        validRows: 1,
        warningRows: 0,
        errorRows: 0,
        skippedRows: 0,
        validationIssues: [],
        clients: [],
        investments: [],
        leads: [],
        contacts: built.contactsToUpsert,
      },
    });
    assert.equal(execRes.status, 201);
    assert.equal(execRes.data.batch.targetModule, 'Contacts');
  } finally {
    await srv.close();
  }
});

test('Master Upgrade 5: Partner Master (Quantrimian pending), 12-stage Onboarding, Baskets & LIC Form 300 Checklist', async () => {
  assert.equal(PARTNER_ONBOARDING_STAGES.length, 12);
  const srv = await startUpgradeServer();
  try {
    const sess = await srv.requestJson<{ token: string }>('/api/session', {
      method: 'POST',
      body: { employeeId: 'EMP-03' },
    });
    const adminToken = sess.data.token;

    const pRes = await srv.requestJson<{
      partners: PartnerRecord[];
      partnerOnboardings: PartnerOnboardingRecord[];
      approvedBaskets: ApprovedBasketRecord[];
      docTemplates: { id: string; sections: unknown[] }[];
    }>('/api/partners', { token: adminToken });
    assert.equal(pRes.status, 200);

    const quantrimian = pRes.data.partners.find((p) => p.name.includes('Quantrimian'));
    assert.ok(quantrimian);
    assert.equal(quantrimian.verificationStatus, 'Partner Verification Pending');
    assert.equal(quantrimian.integrationMode, 'Manual Workflow');

    const lic300 = pRes.data.docTemplates.find((d) => d.id === 'DOCTPL-LIC-300');
    assert.ok(lic300);
    assert.equal(lic300.sections.length, 4);

    // Create Onboarding & Basket
    const onbRes = await srv.requestJson<{ onboarding: PartnerOnboardingRecord }>('/api/partner-onboardings', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId: 'CL-2001',
        partnerId: 'PTR-01',
        currentStage: 'KYC Documentation',
        accountReferenceNumber: 'NJ-CAN-9901',
      },
    });
    assert.equal(onbRes.status, 201);
    assert.equal(onbRes.data.onboarding.currentStage, 'KYC Documentation');

    const bskRes = await srv.requestJson<{ basket: ApprovedBasketRecord }>('/api/baskets', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId: 'CL-2001',
        partnerId: 'PTR-01',
        basketName: 'Balanced Advantage SIP Basket',
        productCategory: 'Mutual Funds',
        proposedAmount: 750000,
        status: 'Client Approved',
      },
    });
    assert.equal(bskRes.status, 201);
    assert.equal(bskRes.data.basket.proposedAmount, 750000);
  } finally {
    await srv.close();
  }
});

test('Master Upgrade 6: Connected AI Agent RBAC scoping, hard compliance blocks, human confirmation gate & ICS export', async () => {
  const ics = generateICSCalendarContent([
    {
      uid: 'TASK-901',
      dateISO: '2026-12-12',
      startTime: '11:00 AM',
      summary: 'Annual Portfolio Review - Ravi Mehta',
      description: 'Review SIP step-up and LIC maturity',
      category: 'Client Review',
    },
  ]);
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('TZID=Asia/Kolkata:20261212T110000'));

  const srv = await startUpgradeServer();
  try {
    const sess = await srv.requestJson<{ token: string }>('/api/session', {
      method: 'POST',
      body: { employeeId: 'EMP-03' },
    });
    const adminToken = sess.data.token;

    // 1. Compliance block: KYC verification
    const kycBlock = await srv.requestJson<{ blocked?: boolean; auditId: string }>('/api/ai/agent', {
      method: 'POST',
      token: adminToken,
      body: { prompt: 'Verify KYC for CL-2001 immediately' },
    });
    assert.equal(kycBlock.status, 200);
    assert.equal(kycBlock.data.blocked, true);

    // 2. Compliance block: Investment recommendation
    const fundBlock = await srv.requestJson<{ blocked?: boolean }>('/api/ai/agent', {
      method: 'POST',
      token: adminToken,
      body: { prompt: 'Recommend best mutual fund allocation for ₹20 lakh' },
    });
    assert.equal(fundBlock.status, 200);
    assert.equal(fundBlock.data.blocked, true);

    // 3. Task creation proposal -> MUST NOT write until /api/ai/execute with confirmExecute: true
    const beforeTasksCount = srv.db.loadState().tasks.length;
    const proposeRes = await srv.requestJson<{
      auditId: string;
      proposedAction?: { actionType: 'create_task' | 'reschedule_task'; payload: Record<string, unknown> };
    }>('/api/ai/agent', {
      method: 'POST',
      token: adminToken,
      body: { prompt: 'Create a follow-up task for CL-2001 tomorrow' },
    });
    assert.equal(proposeRes.status, 200);
    assert.ok(proposeRes.data.proposedAction);
    assert.equal(srv.db.loadState().tasks.length, beforeTasksCount);

    // Cancelling (confirmExecute: false) rejects mutation (400) and leaves tasks unchanged
    const cancelRes = await srv.requestJson<{ error: string }>('/api/ai/execute', {
      method: 'POST',
      token: adminToken,
      body: {
        auditId: proposeRes.data.auditId,
        actionType: proposeRes.data.proposedAction.actionType,
        payload: proposeRes.data.proposedAction.payload,
        confirmExecute: false,
      },
    });
    assert.equal(cancelRes.status, 400);
    assert.equal(srv.db.loadState().tasks.length, beforeTasksCount);

    // Confirming (confirmExecute: true) creates task and marks Executed in ai_audit_logs
    const execRes = await srv.requestJson<{ executed: boolean }>('/api/ai/execute', {
      method: 'POST',
      token: adminToken,
      body: {
        auditId: proposeRes.data.auditId,
        actionType: proposeRes.data.proposedAction.actionType,
        payload: proposeRes.data.proposedAction.payload,
        confirmExecute: true,
      },
    });
    assert.equal(execRes.status, 200);
    assert.equal(execRes.data.executed, true);
    assert.equal(srv.db.loadState().tasks.length, beforeTasksCount + 1);

    const auditLogs = await srv.requestJson<{ auditLogs: { id: string; executionStatus: string }[] }>(
      '/api/ai/audit-logs',
      { token: adminToken }
    );
    assert.equal(auditLogs.status, 200);
    assert.ok(auditLogs.data.auditLogs.some((l) => l.id === proposeRes.data.auditId && l.executionStatus === 'Executed'));
  } finally {
    await srv.close();
  }
});

test('Master Upgrade 8: Linear 4-phase Lead Journey rules, duplicate lead guard, and SIP Proposal PDF export', async () => {
  const srv = await startUpgradeServer();
  try {
    const sess = await srv.requestJson<{ token: string }>('/api/session', {
      method: 'POST',
      body: { employeeId: 'EMP-03' },
    });
    const adminToken = sess.data.token;

    // 1. Create fresh lead -> Phase 1: Discovery and Meeting
    const createRes = await srv.requestJson<{ lead: Lead }>('/api/leads', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Karanveer Malhotra',
        mobile: '+91 98765 11223',
        email: 'karanveer.m@example.in',
        leadSource: 'Referral',
        leadOwnerId: 'EMP-03',
        segment: 'HNI',
        productInterest: 'SIP',
        expectedInvestment: 2000000,
        leadStatus: 'OPEN',
        workingStage: 'Initial Contact',
        priority: 'High',
        nextFollowUpDate: '2026-12-10',
        meetingStatus: 'Not Scheduled',
        followUpStatus: 'Pending',
        kycStatus: 'Not Started',
        documentStatus: 'Not Requested',
        accountOpeningStatus: 'Not Initiated',
        conversionReadiness: 'Not Ready',
        notes: 'SIP proposal + wealth compounding plan',
      },
    });
    assert.equal(createRes.status, 201);
    let currentLead = createRes.data.lead;

    // 2. Duplicate lead creation with same 10-digit mobile OR email must return 409 Conflict
    const dupPhoneRes = await srv.requestJson<{ error: string; duplicateLeadId: string }>('/api/leads', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Karanveer Duplicate',
        mobile: '9876511223',
        email: 'different@example.in',
        leadOwnerId: 'EMP-03',
        segment: 'HNI',
        productInterest: 'SIP',
        expectedInvestment: 1000000,
        leadStatus: 'OPEN',
        workingStage: 'Initial Contact',
        priority: 'Medium',
        nextFollowUpDate: '2026-12-12',
        meetingStatus: 'Not Scheduled',
        followUpStatus: 'Pending',
        kycStatus: 'Not Started',
        documentStatus: 'Not Requested',
        accountOpeningStatus: 'Not Initiated',
        conversionReadiness: 'Not Ready',
        notes: '',
      },
    });
    assert.equal(dupPhoneRes.status, 409);
    assert.equal(dupPhoneRes.data.duplicateLeadId, currentLead.id);

    const dupEmailRes = await srv.requestJson<{ error: string }>('/api/leads', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Karanveer Email Dup',
        mobile: '+91 99999 88888',
        email: 'KARANVEER.M@EXAMPLE.IN',
        leadOwnerId: 'EMP-03',
        segment: 'HNI',
        productInterest: 'SIP',
        expectedInvestment: 1000000,
        leadStatus: 'OPEN',
        workingStage: 'Initial Contact',
        priority: 'Medium',
        nextFollowUpDate: '2026-12-12',
        meetingStatus: 'Not Scheduled',
        followUpStatus: 'Pending',
        kycStatus: 'Not Started',
        documentStatus: 'Not Requested',
        accountOpeningStatus: 'Not Initiated',
        conversionReadiness: 'Not Ready',
        notes: '',
      },
    });
    assert.equal(dupEmailRes.status, 409);
    assert.ok(findDuplicateLead([currentLead], { mobile: '9876511223' }));

    // 3. Invalid manual business-rule transition: cannot verify KYC without Docs or open account before KYC
    const kycErr = validateLeadManualUpdate({
      ...currentLead,
      kycStatus: 'Verified',
      documentStatus: 'Not Requested',
    });
    assert.ok(kycErr);

    const badPut = await srv.requestJson<{ error: string }>(`/api/leads/${currentLead.id}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        ...currentLead,
        accountOpeningStatus: 'Opened',
        kycStatus: 'Not Started',
      },
    });
    assert.equal(badPut.status, 400);

    // 4. Walk linear 4-phase guided workflow step-by-step from Discovery -> Conversion Ready
    const seenPhases = new Set<number>();
    for (let step = 0; step < 10; step += 1) {
      const rec = evaluateLeadJourney(currentLead, '2026-12-07');
      seenPhases.add(rec.phaseIndex);
      if (rec.actionKind === 'convert') break;
      assert.ok(rec.patch, `Step ${step} should provide patch`);
      const upd = await srv.requestJson<{ lead: Lead }>(`/api/leads/${currentLead.id}`, {
        method: 'PUT',
        token: adminToken,
        body: { ...currentLead, ...rec.patch },
      });
      assert.equal(upd.status, 200);
      currentLead = upd.data.lead;
    }
    assert.deepEqual([...seenPhases].sort(), [0, 1, 2, 3]);
    assert.equal(currentLead.workingStage, 'Ready for Conversion');
    assert.equal(evaluateLeadJourney(currentLead, '2026-12-07').actionKind, 'convert');

    // 5. Generate professional SIP Proposal PDF and assert valid PDF output
    const pdfDoc = buildSipProposalPdf({
      recordType: 'Lead',
      recordId: currentLead.id,
      recipientName: currentLead.fullName,
      recipientMobile: currentLead.mobile,
      recipientEmail: currentLead.email,
      segment: currentLead.segment,
      advisorName: 'Supriya',
      goalName: 'Retirement Corpus SIP Plan',
      goalCategory: 'Retirement Planning',
      productName: 'Parag Parikh Flexi Cap Fund',
      productCategory: 'SIP',
      productProvider: 'PPFAS Mutual Fund',
      lumpsum: 500000,
      monthlySip: 50000,
      stepUpPct: 10,
      horizonYears: 10,
      expectedCagrPct: 13.5,
      targetCorpus: 20000000,
      finalInvested: 10062450,
      finalValue: 20850000,
      wealthGain: 10787550,
      gapOrSurplus: 850000,
      targetAchievedPct: 104.25,
      requiredFlatSip: 0,
      rows: [
        { year: 'Start', yearNum: 0, monthlySip: 50000, annualContribution: 500000, invested: 500000, projectedValue: 500000, wealthGain: 0 },
        { year: 'Yr 1', yearNum: 1, monthlySip: 50000, annualContribution: 600000, invested: 1100000, projectedValue: 1205000, wealthGain: 105000 },
        { year: 'Yr 10', yearNum: 10, monthlySip: 117897, annualContribution: 1414764, invested: 10062450, projectedValue: 20850000, wealthGain: 10787550 },
      ],
    });
    const pdfOutput = pdfDoc.output('arraybuffer');
    const pdfAscii = Buffer.from(pdfOutput).toString('latin1');
    assert.ok(pdfAscii.startsWith('%PDF-'), 'SIP Proposal PDF should start with %PDF- header');
    assert.ok(pdfOutput.byteLength > 2000, 'SIP Proposal PDF should contain full proposal content');
  } finally {
    await srv.close();
  }
});
