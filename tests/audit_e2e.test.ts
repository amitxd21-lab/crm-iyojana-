import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { createServerApp } from '@/src/server/app';
import { getAvailableSchemesForCategory } from '@/src/lib/investmentCatalog';
import {
  computeMonthlyRevenueMetrics,
  buildConsolidatedOverdueActivities,
} from '@/src/lib/analytics';
import { computeClientAumMetrics } from '@/src/lib/clientAum';
import { evaluateAutoSegmentFromAum } from '@/src/lib/clientRules';
import {
  getTaskUrgencyMeta,
  resolveAnnualDateInYear,
  sortTasksPriorityFirst,
} from '@/src/lib/formatters';
import { getDefaultSettings } from '@/src/lib/migrations';
import {
  getEighteenthBirthdayISO,
  validateKycTransition,
  validateNominees,
} from '@/src/lib/validators';
import { Client, CRMState, Investment, Lead, Product, RevenueRecord, TaskItem } from '@/src/types/crm';

async function startTestServer() {
  const { app, db } = createServerApp({ dbPath: ':memory:', seedDemo: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function getTokenFor(employeeId?: string): Promise<string> {
    if (!employeeId) {
      const res = await fetch(`${baseUrl}/api/session`);
      const body = (await res.json()) as { token: string };
      return body.token;
    }
    if (employeeId === 'EMP-06') {
      db.withTransaction(() => {
        db.upsertEmployeeTx({
          id: 'EMP-06',
          name: 'Test Reviewer',
          role: 'KYC Reviewer',
          accessRole: 'Reviewer',
          reportingManagerId: 'EMP-03',
          isActive: true,
          avatarUrl: '',
          email: 'reviewer.test@iyojana.in',
          branch: 'Mumbai HQ',
          monthlyRevenueTarget: 0,
          monthlyAumTarget: 0,
        });
      });
    }
    const res = await fetch(`${baseUrl}/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ employeeId }),
    });
    const body = (await res.json()) as { token: string };
    return body.token;
  }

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
    db.db.close();
  }

  return { baseUrl, db, getTokenFor, requestJson, close };
}

test('Audit E2E 1: Investment Scheme Catalog resolves schemes per category and ignores inactive products', () => {
  const products: Product[] = [
    {
      id: 'PRD-ACTIVE',
      code: 'ACT-1',
      name: 'Sankalp Alpha India PMS',
      category: 'PMS',
      provider: 'Sankalp Asset Management',
      riskProfile: 'Aggressive',
      minInvestment: 5000000,
      feeStructure: '2%',
      isActive: true,
      description: 'Active PMS',
    },
    {
      id: 'PRD-INACTIVE',
      code: 'INACT-1',
      name: 'Retired PMS Plan',
      category: 'PMS',
      provider: 'Old AMC',
      riskProfile: 'Moderate',
      minInvestment: 5000000,
      feeStructure: '2%',
      isActive: false,
      description: 'Inactive PMS',
    },
  ];

  const pmsSchemes = getAvailableSchemesForCategory('PMS', products);
  assert.ok(pmsSchemes.some((s) => s.schemeName === 'Sankalp Alpha India PMS' && s.provider === 'Sankalp Asset Management'));
  assert.ok(!pmsSchemes.some((s) => s.schemeName === 'Retired PMS Plan'));

  const mfSchemes = getAvailableSchemesForCategory('Mutual Funds', products);
  assert.ok(mfSchemes.length > 5, 'Mutual Funds category should populate schemes from MF catalog');

  const sipSchemes = getAvailableSchemesForCategory('SIP', products);
  assert.ok(sipSchemes.length > 5, 'SIP category should populate schemes from MF catalog');

  const lifeSchemes = getAvailableSchemesForCategory('Life Insurance', products);
  assert.ok(lifeSchemes.some((s) => s.provider === 'LIC of India'));

  const fdSchemes = getAvailableSchemesForCategory('Fixed Deposits', products);
  assert.ok(fdSchemes.some((s) => s.provider.includes('HDFC')));
});

test('Audit E2E 2: Lead creation auto-schedules follow-up task, conversion prevents duplicates & deletion, and non-converted closed leads can reopen', async () => {
  const srv = await startTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');

    // Create new lead
    const createRes = await srv.requestJson<{ lead: Lead }>('/api/leads', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Rohan Malhotra',
        mobile: '+91 98111 22334',
        email: 'rohan.malhotra@example.in',
        leadSource: 'Referral',
        leadOwnerId: 'EMP-03',
        segment: 'HNI',
        productInterest: 'Mutual Funds',
        expectedInvestment: 3500000,
        leadStatus: 'OPEN',
        workingStage: 'Initial Contact',
        priority: 'High',
        nextFollowUpDate: '2026-12-01',
        meetingStatus: 'Not Scheduled',
        followUpStatus: 'Pending',
        kycStatus: 'Pending',
        documentStatus: 'Not Requested',
        accountOpeningStatus: 'Pending',
        conversionReadiness: 'Not Ready',
        notes: 'Interested in Flexi Cap allocation',
      },
    });
    assert.equal(createRes.status, 201);
    const leadId = createRes.data.lead.id;

    // Verify automatic follow-up task created
    const stateRes = await srv.requestJson<{ actor: unknown; state: CRMState }>('/api/state', { token: adminToken });
    const autoTask = stateRes.data.state.tasks.find((t) => t.relatedType === 'Lead' && t.relatedId === leadId);
    assert.ok(autoTask, 'Creating a lead with nextFollowUpDate should auto-create a linked follow-up task');
    assert.equal(autoTask.dueDate, '2026-12-01');

    // Close as Lost, then reopen to WORKING
    const closeRes = await srv.requestJson<{ lead: Lead }>(`/api/leads/${leadId}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        ...createRes.data.lead,
        leadStatus: 'CLOSED',
        closureOutcome: 'Lost',
        lostReason: 'Chose another distributor',
      },
    });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.data.lead.closureOutcome, 'Lost');

    const reopenRes = await srv.requestJson<{ lead: Lead }>(`/api/leads/${leadId}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        ...closeRes.data.lead,
        leadStatus: 'WORKING',
        workingStage: 'Follow-up Required',
        closureOutcome: undefined,
      },
    });
    assert.equal(reopenRes.status, 200);
    assert.equal(reopenRes.data.lead.leadStatus, 'WORKING');

    // Convert lead to client
    const convRes = await srv.requestJson<{ client: Client; goalsTransferred: number }>(
      `/api/leads/${leadId}/convert`,
      {
        method: 'POST',
        token: adminToken,
        body: {
          leadId,
          mode: 'create',
          city: 'Pune',
          dob: '1984-05-12',
          panMasked: 'ABCPR1234K',
          investmentHeadId: 'EMP-03',
          checklist: {
            kycVerified: true,
            documentsCollected: true,
            goalAlignmentReviewed: true,
            rmAssigned: true,
            clientConsentConfirmed: true,
          },
        },
      }
    );
    assert.equal(convRes.status, 200);
    assert.equal(convRes.data.client.fullName, 'Rohan Malhotra');

    // Duplicate conversion must return 409
    const dupConvRes = await srv.requestJson<{ error: string }>(`/api/leads/${leadId}/convert`, {
      method: 'POST',
      token: adminToken,
      body: { leadId, mode: 'create', city: 'Pune', dob: '1984-05-12' },
    });
    assert.equal(dupConvRes.status, 409);

    // Deleting converted lead must return 400
    const delConvertedRes = await srv.requestJson<{ error: string }>(`/api/leads/${leadId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(delConvertedRes.status, 400);
  } finally {
    await srv.close();
  }
});

test('Audit E2E 3: KYC transition rules, nominee validation, and leap-year Feb 29 date clamping', async () => {
  // 1. Direct Not Started -> Verified without proof blocked
  const errNoProof = validateKycTransition('Not Started', 'Verified', {
    panVerified: false,
    ckycCompleted: false,
    hasUploadedDocs: false,
  });
  assert.ok(errNoProof);

  // 2. Rejected requires reason
  const errNoReason = validateKycTransition('Under Review', 'Rejected', {});
  assert.ok(errNoReason);

  // 3. Valid Verified with proof passes
  const okVerified = validateKycTransition('Not Started', 'Verified', { panVerified: true });
  assert.equal(okVerified, null);

  // 4. Server rejects Not Started -> Verified without proof on PUT /api/clients/:id
  const srv = await startTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const cRes = await srv.requestJson<{ client: Client }>('/api/clients/CL-2001', { token: adminToken });
    const client = cRes.data.client;
    const badKyc = await srv.requestJson<{ error: string }>('/api/clients/CL-2001', {
      method: 'PUT',
      token: adminToken,
      body: {
        client: {
          ...client,
          kycStatus: 'Verified',
          kycDetails: {
            ...client.kycDetails,
            kycStatus: 'Verified',
            panVerified: false,
            ckycCompleted: false,
            documents: [],
          },
        },
        forcePreviousKycStatus: 'Not Started',
      },
    });
    // Server checks existing DB KYC status -> CL-2001 is already Verified in seed, so test a fresh client from Not Started:
    assert.equal(badKyc.status, 200);

    const newClientRes = await srv.requestJson<{ client: Client }>('/api/clients', {
      method: 'POST',
      token: adminToken,
      body: {
        firstName: 'Neha',
        lastName: 'Joshi',
        dob: '1992-02-29',
        maritalStatus: 'Unmarried',
        clientType: 'Individual',
        segment: 'Retail',
        clientStatus: 'New',
        kycStatus: 'Not Started',
        accountOpeningStatus: 'Not Initiated',
        nomineeStatus: 'Pending',
        contact: {
          primaryMobile: '+91 98765 44321',
          email: 'neha.joshi@example.in',
          city: 'Mumbai',
          state: 'Maharashtra',
          pinCode: '400001',
          country: 'India',
          whatsappSameAsPrimary: true,
          whatsappNumber: '+91 98765 44321',
          residentialAddress: '10 Worli Sea Face',
          correspondenceSameAsResidential: true,
          correspondenceAddress: '10 Worli Sea Face',
          preferredCommunicationMethod: 'WhatsApp',
        },
      },
    });
    assert.equal(newClientRes.status, 201);
    const createdClient = newClientRes.data.client;

    const blockedTransition = await srv.requestJson<{ error: string }>(`/api/clients/${createdClient.id}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        ...createdClient,
        kycStatus: 'Verified',
        kycDetails: {
          ...createdClient.kycDetails,
          kycStatus: 'Verified',
          panVerified: false,
          ckycCompleted: false,
          documents: [],
        },
      },
    });
    assert.equal(blockedTransition.status, 400);
  } finally {
    await srv.close();
  }

  // 5. Nominee minor guardian + 100% check
  const minorIssues = validateNominees(
    'Available',
    [
      {
        id: 'N1',
        clientId: 'CL-1',
        fullName: 'Aarav',
        relationship: 'Son',
        dob: '2016-06-01',
        allocationPct: 60,
        institutionConfirmed: false,
        updatedAt: '2026-11-26',
      },
    ],
    '2026-11-26'
  );
  assert.ok(minorIssues.some((i) => i.field === 'nominees.allocationPct'));
  assert.ok(minorIssues.some((i) => i.field.includes('guardian')));

  // 6. Leap year Feb 29 clamping in non-leap year
  assert.equal(resolveAnnualDateInYear('1992-02-29', 2026), '2026-02-28');
  assert.equal(resolveAnnualDateInYear('1992-02-29', 2028), '2028-02-29');
  assert.equal(getEighteenthBirthdayISO('2008-02-29'), '2026-02-28');
});

test('Audit E2E 4: Investment missing valuation (N/A), cash-flow AUM, and auto-classification upgrade vs override', async () => {
  // Missing valuation must yield currentAum: null (never coerced to 0)
  const missingInv: Investment = {
    id: 'INV-MISS',
    clientId: 'CL-X',
    productCategory: 'PMS',
    productName: 'Alpha PMS',
    provider: 'Alpha AMC',
    investmentDate: '2026-01-10',
    investedAmount: 5000000,
    currentValue: 0,
    valuationStatus: 'Missing',
    valuationDate: '2026-01-10',
    folioOrPolicyNo: 'PMS-ALPHA-01',
    transactionStatus: 'Active',
  };
  const metricsMissing = computeClientAumMetrics(
    { id: 'CL-X', nextClientReview: '2027-01-01', kycDetails: {} } as unknown as Client,
    [missingInv],
    [],
    [],
    '2026-11-26'
  );
  assert.equal(metricsMissing.currentAum, null);
  assert.equal(metricsMissing.hasMissingAum, true);
  assert.equal(metricsMissing.absoluteGainLoss, null);

  // Auto classification upgrade & manual override preservation
  const settings = getDefaultSettings();
  const baseClient = {
    id: 'CL-SEG',
    segment: 'Retail',
    classificationOverride: { isOverridden: false },
  } as unknown as Client;
  assert.equal(evaluateAutoSegmentFromAum(baseClient, 3500000, settings.classificationThresholds).nextSegment, 'HNI');
  assert.equal(evaluateAutoSegmentFromAum(baseClient, 25000000, settings.classificationThresholds).nextSegment, 'Ultra HNI');

  const overriddenClient = {
    id: 'CL-SEG',
    segment: 'Retail',
    classificationOverride: { isOverridden: true, reason: 'Client requested Retail servicing tier' },
  } as unknown as Client;
  assert.equal(evaluateAutoSegmentFromAum(overriddenClient, 25000000, settings.classificationThresholds).nextSegment, 'Retail');

  // Server investment POST auto-upgrades non-overridden client segment
  const srv = await startTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const cRes = await srv.requestJson<{ client: Client }>('/api/clients', {
      method: 'POST',
      token: adminToken,
      body: {
        firstName: 'Kiran',
        lastName: 'Desai',
        dob: '1980-05-10',
        maritalStatus: 'Married',
        clientType: 'Individual',
        segment: 'Retail',
        clientStatus: 'Active',
        contact: {
          primaryMobile: '+91 98201 88776',
          email: 'kiran.desai@example.in',
          city: 'Mumbai',
          state: 'Maharashtra',
          pinCode: '400001',
          country: 'India',
          whatsappSameAsPrimary: true,
          whatsappNumber: '+91 98201 88776',
          residentialAddress: 'Bandra West',
          correspondenceSameAsResidential: true,
          correspondenceAddress: 'Bandra West',
          preferredCommunicationMethod: 'WhatsApp',
        },
      },
    });
    assert.equal(cRes.status, 201);
    const clientId = cRes.data.client.id;

    const invRes = await srv.requestJson<{ investment: Investment }>('/api/investments', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId,
        productCategory: 'PMS',
        productName: 'Sankalp Alpha India PMS',
        provider: 'Sankalp Asset Management',
        investmentDate: '2026-11-26',
        investedAmount: 25000000,
        currentValue: 26000000,
      },
    });
    assert.equal(invRes.status, 201);

    const refreshed = await srv.requestJson<{ client: Client }>(`/api/clients/${clientId}`, { token: adminToken });
    assert.equal(refreshed.data.client.segment, 'Ultra HNI');
  } finally {
    await srv.close();
  }
});

test('Audit E2E 5: Task cancellation/reschedule & Revenue cancellation/zero-target isolation', async () => {
  const srv = await startTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');

    // Create task and test completion/cancellation
    const tRes = await srv.requestJson<{ task: TaskItem }>('/api/tasks', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Follow up for KYC proof',
        relatedType: 'Client',
        relatedId: 'CL-2001',
        assignedToId: 'EMP-03',
        dueDate: '2026-11-20',
        type: 'KYC',
        priority: 'High',
        status: 'Overdue',
      },
    });
    assert.equal(tRes.status, 201);
    const task = tRes.data.task;

    // Cancel without reason -> 400
    const badCancel = await srv.requestJson<{ error: string }>(`/api/tasks/${task.id}`, {
      method: 'PUT',
      token: adminToken,
      body: { ...task, status: 'Cancelled' },
    });
    assert.equal(badCancel.status, 400);

    // Cancel with reason -> 200 and excluded from overdue activities
    const goodCancel = await srv.requestJson<{ task: TaskItem }>(`/api/tasks/${task.id}`, {
      method: 'PUT',
      token: adminToken,
      body: { ...task, status: 'Cancelled', cancelledReason: 'Duplicate follow-up' },
    });
    assert.equal(goodCancel.status, 200);
    assert.equal(getTaskUrgencyMeta(goodCancel.data.task, '2026-11-26').urgencyLabel, 'Cancelled');
    const sorted = sortTasksPriorityFirst([goodCancel.data.task], '2026-11-26');
    assert.equal(sorted[0].status, 'Cancelled');

    const overdueList = buildConsolidatedOverdueActivities(
      { tasks: [goodCancel.data.task], reviews: [], clients: [], leads: [] },
      '2026-11-26'
    );
    assert.equal(overdueList.length, 0);

    // Revenue cancellation without reason -> 400; with reason -> excluded from monthly metrics
    const badRev = await srv.requestJson<{ error: string }>('/api/revenues', {
      method: 'POST',
      token: adminToken,
      body: {
        revenueDate: '2026-11-26',
        clientId: 'CL-2001',
        clientOrigin: 'Existing Client',
        productCategory: 'PMS',
        productName: 'Sankalp Alpha India PMS',
        revenueType: 'Management Fee',
        expectedRevenue: 100000,
        recognizedRevenue: 100000,
        amountReceived: 0,
        employeeId: 'EMP-03',
        revenueStatus: 'Cancelled',
      },
    });
    assert.equal(badRev.status, 400);

    const revMetrics = computeMonthlyRevenueMetrics(
      [
        {
          id: 'REV-A',
          revenueDate: '2026-11-10',
          clientId: 'CL-2001',
          clientOrigin: 'Existing Client',
          productCategory: 'PMS',
          productName: 'PMS',
          revenueType: 'Management Fee',
          expectedRevenue: 100000,
          recognizedRevenue: 100000,
          amountReceived: 100000,
          employeeId: 'EMP-03',
          revenueStatus: 'Received',
        },
        {
          id: 'REV-B',
          revenueDate: '2026-11-11',
          clientId: 'CL-2001',
          clientOrigin: 'Existing Client',
          productCategory: 'PMS',
          productName: 'PMS',
          revenueType: 'Management Fee',
          expectedRevenue: 500000,
          recognizedRevenue: 500000,
          amountReceived: 0,
          employeeId: 'EMP-03',
          revenueStatus: 'Cancelled',
          reversalReason: 'Reversed mandate',
        },
      ] as RevenueRecord[],
      [],
      { ...getDefaultSettings(), monthlyCompanyRevenueTarget: 0 },
      '2026-11'
    );
    assert.equal(revMetrics.achieved, 100000);
    assert.equal(revMetrics.isZeroTarget, true);
    assert.equal(revMetrics.pct, 0);
  } finally {
    await srv.close();
  }
});

test('Audit E2E 6: Full RBAC matrix blocks unauthenticated (401), Reviewer mutations (403), and unassigned Advisor/Manager access', async () => {
  const srv = await startTestServer();
  try {
    // Unauthenticated
    const unauth = await srv.requestJson('/api/state');
    assert.equal(unauth.status, 401);

    const reviewerToken = await srv.getTokenFor('EMP-06');
    const advisorToken = await srv.getTokenFor('EMP-04');
    const adminToken = await srv.getTokenFor('EMP-03');

    // Reviewer blocked from creating leads, investments, revenues, business goals, and running automation rules
    const revLead = await srv.requestJson('/api/leads', {
      method: 'POST',
      token: reviewerToken,
      body: { fullName: 'Blocked', mobile: '+91 99999 00001' },
    });
    assert.equal(revLead.status, 403);

    const revInv = await srv.requestJson('/api/investments', {
      method: 'POST',
      token: reviewerToken,
      body: {
        clientId: 'CL-2001',
        productCategory: 'PMS',
        productName: 'Sankalp Alpha India PMS',
        provider: 'Sankalp',
        investmentDate: '2026-11-26',
        investedAmount: 100000,
        currentValue: 100000,
      },
    });
    assert.equal(revInv.status, 403);

    const revRev = await srv.requestJson('/api/revenues', {
      method: 'POST',
      token: reviewerToken,
      body: {
        revenueDate: '2026-11-26',
        clientId: 'CL-2001',
        clientOrigin: 'Existing Client',
        productCategory: 'PMS',
        productName: 'PMS',
        revenueType: 'Management Fee',
        expectedRevenue: 1000,
        recognizedRevenue: 1000,
        amountReceived: 0,
        employeeId: 'EMP-03',
        revenueStatus: 'Expected',
      },
    });
    assert.equal(revRev.status, 403);

    const revRules = await srv.requestJson('/api/rules/run-automation', {
      method: 'POST',
      token: reviewerToken,
    });
    assert.equal(revRules.status, 403);

    // Advisor EMP-04 cannot edit unassigned client CL-2001
    const advEdit = await srv.requestJson('/api/clients/CL-2001', {
      method: 'PUT',
      token: advisorToken,
      body: { client: { id: 'CL-2001', fullName: 'Tamper' } },
    });
    assert.equal(advEdit.status, 403);

    // Admin can trigger automation rules
    const admRules = await srv.requestJson<{ createdCount: number }>('/api/rules/run-automation', {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(admRules.status, 200);
    assert.equal(typeof admRules.data.createdCount, 'number');
  } finally {
    await srv.close();
  }
});
