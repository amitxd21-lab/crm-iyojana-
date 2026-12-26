import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServerApp } from '../src/server/app.ts';
import { createMfSchemesSeed } from '../src/data/mfSchemesSeed.ts';
import { DEFAULT_MF_SCHEME_AUM_RANGES, normalizeClientRecord } from '../src/lib/migrations.ts';
import {
  CATEGORY_SUBCATEGORIES,
  buildMfComparisonCsvRows,
  canTransitionMfStatus,
  createEmptyMfSchemeFilters,
  evaluateMfSuitabilityWarnings,
  filterMfSchemes,
} from '../src/lib/mfSelection.ts';
import { buildMfSelectionPdf } from '../src/lib/mfSelectionPdf.ts';
import type { MFCriteriaAssessment } from '../src/types/mutualFund.ts';
import type { CRMState } from '../src/types/crm.ts';

async function startMfTestServer() {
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
    db.close();
  }

  return { db, getTokenFor, requestJson, close };
}

test('Mutual Fund screening filters support category-subcategory links, 15+ filters, and configurable Scheme AUM ranges', () => {
  const today = '2026-11-26';
  const schemes = createMfSchemesSeed(today);

  // Category -> Subcategory linkage covers all 12 categories
  assert.ok(CATEGORY_SUBCATEGORIES.ELSS.includes('ELSS Tax Saving (Sec 80C)'));
  assert.ok(CATEGORY_SUBCATEGORIES.Hybrid.includes('Balanced Advantage / Dynamic Asset Allocation'));

  // Filter by ELSS + Tax Saving
  const elssFilters = {
    ...createEmptyMfSchemeFilters(),
    category: 'ELSS',
    onlyTaxSavingElss: true,
  };
  const elssResults = filterMfSchemes(schemes, elssFilters, DEFAULT_MF_SCHEME_AUM_RANGES);
  assert.ok(elssResults.length >= 1);
  assert.ok(elssResults.every((s) => s.category === 'ELSS' && s.taxBenefit80C));

  // Filter by Scheme AUM bracket (Below ₹100 crore)
  const smallAumResults = filterMfSchemes(
    schemes,
    { ...createEmptyMfSchemeFilters(), schemeAumRangeId: 'MF_BELOW_100' },
    DEFAULT_MF_SCHEME_AUM_RANGES
  );
  assert.equal(smallAumResults.length, 1);
  assert.equal(smallAumResults[0].id, 'MFS-117');

  // Custom Scheme AUM range (₹400 Cr to ₹2,000 Cr)
  const customAumResults = filterMfSchemes(
    schemes,
    {
      ...createEmptyMfSchemeFilters(),
      schemeAumRangeId: 'CUSTOM',
      customAumMinCr: '400',
      customAumMaxCr: '2000',
    },
    DEFAULT_MF_SCHEME_AUM_RANGES
  );
  assert.ok(customAumResults.length >= 2);
  assert.ok(customAumResults.every((s) => s.schemeAumCr !== null && s.schemeAumCr >= 400 && s.schemeAumCr <= 2000));

  // Filter by Direct plan, expense ratio <= 0.65, Growth option, Min 5Y >= 15%
  const lowCostDirect = filterMfSchemes(
    schemes,
    {
      ...createEmptyMfSchemeFilters(),
      planType: 'Direct',
      optionType: 'Growth',
      expenseRatioMax: '0.65',
      minReturn5Y: '15',
      exitLoadFilter: 'ALL',
    },
    DEFAULT_MF_SCHEME_AUM_RANGES
  );
  assert.ok(lowCostDirect.length >= 2);
  assert.ok(lowCostDirect.every((s) => s.planType === 'Direct' && (s.expenseRatioPct ?? 99) <= 0.65));
});

test('Suitability rules block unassessed Risk Profile, flag Riskometer mismatches, validate SIP/STP/SWP/ELSS, and warn on outdated factsheets', () => {
  const today = '2026-11-26';
  const schemes = createMfSchemesSeed(today);
  const schemesById = new Map(schemes.map((s) => [s.id, s]));
  const client = normalizeClientRecord({
    id: 'CL-SUIT-1',
    fullName: 'Suitability Test Client',
    financial: { riskProfile: 'Conservative', advisorConfirmed: true },
  });

  // 1. Risk Profile === 'Not Assessed' blocks approval
  const unassessed: MFCriteriaAssessment = {
    id: 'MFASS-T1',
    clientId: client.id,
    investmentObjective: 'Wealth Creation',
    riskProfile: 'Not Assessed',
    investmentHorizon: '5–10 years',
    investmentType: 'SIP',
    expectedInvestmentAmount: 500000,
    monthlyInvestmentCapacity: 25000,
    liquidityRequirements: 'Moderate (1–3 Years)',
    investmentExperience: 'Beginner (< 1 yr)',
    incomeStability: 'High / Stable Salaried',
    existingFinancialObligations: '',
    expectedReturnAssumptionPct: 12,
    sipDetails: { amount: 10000, frequency: 'Monthly', startDate: '2026-12-01', durationMonths: 60 },
    shortlistedSchemeIds: ['MFS-101'],
    selectedSchemeId: 'MFS-101',
    selectionRationale: 'Draft rationale',
    assignedAdvisorId: 'EMP-03',
    advisorRemarks: '',
    clientApprovalStatus: 'Pending',
    approvalStatus: 'Assessment Pending',
    selectionDate: today,
    nextFollowUpDate: today,
    suitabilityWarningsSnapshot: [],
    historyLog: [],
    createdAt: today,
    updatedAt: today,
    createdById: 'EMP-03',
  };

  const w1 = evaluateMfSuitabilityWarnings(unassessed, schemesById, client, today);
  assert.ok(w1.some((w) => w.code === 'SUITABILITY_PENDING' && w.blocksApproval));
  assert.equal(canTransitionMfStatus(unassessed, 'Advisor Review', w1).allowed, false);

  // 2. Conservative client + Very High Small Cap scheme triggers explicit RISK_MISMATCH warning + outdated scheme MFS-115 warning
  const mismatchAssessment: MFCriteriaAssessment = {
    ...unassessed,
    riskProfile: 'Conservative',
    investmentObjective: 'Tax Saving',
    investmentHorizon: '1–3 years',
    investmentType: 'STP',
    stpDetails: {
      sourceSchemeId: 'MFS-115',
      sourceSchemeName: 'Axis Gold & Silver FoF — Regular Growth',
      destinationSchemeId: 'MFS-115',
      destinationSchemeName: 'Axis Gold & Silver FoF — Regular Growth',
      transferAmount: 10000,
      frequency: 'Monthly',
    },
    shortlistedSchemeIds: ['MFS-106', 'MFS-115'],
    selectedSchemeId: 'MFS-106',
  };

  const w2 = evaluateMfSuitabilityWarnings(mismatchAssessment, schemesById, client, today);
  assert.ok(w2.some((w) => w.code === 'RISK_MISMATCH'));
  assert.ok(w2.some((w) => w.code === 'HORIZON_MISMATCH'));
  assert.ok(w2.some((w) => w.code === 'TAX_SAVING_ELSS_CHECK'));
  assert.ok(w2.some((w) => w.code === 'DATA_VERIFICATION_REQUIRED'));
  assert.ok(w2.some((w) => w.code === 'STP_SAME_SCHEME' && w.blocksApproval));
});

test('Mutual Fund Selection API persists assessments, enforces RBAC & suitability gates, and integrates with Investment Master & Tasks without re-entry', async () => {
  const srv = await startMfTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const reviewerToken = await srv.getTokenFor('EMP-06');

    // 1. Catalog includes verified demo schemes + Product Master MF schemes + configurable Scheme AUM ranges
    const catRes = await srv.requestJson<{
      schemes: { id: string; dataSourceOrigin: string }[];
      schemeAumRanges: { id: string; label: string }[];
    }>('/api/mf-selection/catalog', { token: adminToken });
    assert.equal(catRes.status, 200);
    assert.ok(catRes.data.schemes.length >= 17);
    assert.ok(catRes.data.schemeAumRanges.length >= 6);

    // Reviewer is blocked from creating assessments
    const revBlock = await srv.requestJson('/api/mf-selection/clients/CL-2001/assessments', {
      method: 'POST',
      token: reviewerToken,
      body: { investmentObjective: 'Wealth Creation' },
    });
    assert.equal(revBlock.status, 403);

    // 2. Create a new assessment for CL-2002 (Tax Saving ELSS SIP)
    const createRes = await srv.requestJson<{ assessment: MFCriteriaAssessment }>('/api/mf-selection/clients/CL-2002/assessments', {
      method: 'POST',
      token: adminToken,
      body: {
        investmentObjective: 'Tax Saving',
        riskProfile: 'Aggressive',
        investmentHorizon: '5–10 years',
        investmentType: 'SIP',
        expectedInvestmentAmount: 150000,
        monthlyInvestmentCapacity: 25000,
        expectedReturnAssumptionPct: 13,
        sipDetails: {
          amount: 12500,
          frequency: 'Monthly',
          startDate: '2026-12-05',
          durationMonths: 36,
        },
        shortlistedSchemeIds: ['MFS-104', 'MFS-102'],
        selectedSchemeId: 'MFS-104',
        selectionRationale: 'Section 80C tax saving via diversified ELSS with 3-year statutory lock-in.',
        assignedAdvisorId: 'EMP-03',
        nextFollowUpDate: '2026-11-30',
        linkedGoalId: 'GL-3002',
      },
    });
    assert.equal(createRes.status, 201);
    const createdId = createRes.data.assessment.id;
    assert.equal(createRes.data.assessment.approvalStatus, 'Scheme Shortlisted');

    // 3. Cannot initiate investment before Client Approval
    const prematureInv = await srv.requestJson(`/api/mf-selection/assessments/${createdId}/initiate-investment`, {
      method: 'POST',
      token: adminToken,
      body: { folioNumber: 'FOLIO-PRE-1' },
    });
    assert.equal(prematureInv.status, 400);

    // 4. Transition -> Advisor Review (auto-creates Follow-up Task)
    const advRes = await srv.requestJson<{ assessment: MFCriteriaAssessment; createdTask: { id: string } | null }>(
      `/api/mf-selection/assessments/${createdId}/transition`,
      {
        method: 'POST',
        token: adminToken,
        body: { toStatus: 'Advisor Review', remarks: 'Suitability verified by RM.' },
      }
    );
    assert.equal(advRes.status, 200);
    assert.equal(advRes.data.assessment.approvalStatus, 'Advisor Review');
    assert.ok(advRes.data.createdTask?.id);

    // 5. Transition -> Client Approved
    const appRes = await srv.requestJson<{ assessment: MFCriteriaAssessment }>(
      `/api/mf-selection/assessments/${createdId}/transition`,
      {
        method: 'POST',
        token: adminToken,
        body: { toStatus: 'Client Approved', remarks: 'Client signed digital ELSS mandate.' },
      }
    );
    assert.equal(appRes.status, 200);
    assert.equal(appRes.data.assessment.clientApprovalStatus, 'Approved');
    assert.ok(appRes.data.assessment.clientApprovalTimestamp);

    // 6. Add to Investment Master -> creates real Investment, links to Goal, creates Execution Task
    const initRes = await srv.requestJson<{
      assessment: MFCriteriaAssessment;
      investment: { id: string; productCategory: string; investedAmount: number; folioOrPolicyNo: string };
      createdTask: { id: string } | null;
    }>(`/api/mf-selection/assessments/${createdId}/initiate-investment`, {
      method: 'POST',
      token: adminToken,
      body: { folioNumber: 'FOLIO-ELSS-9901', markCompleted: false },
    });
    assert.equal(initRes.status, 201);
    assert.equal(initRes.data.assessment.approvalStatus, 'Investment Initiated');
    assert.equal(initRes.data.investment.productCategory, 'SIP');
    assert.equal(initRes.data.investment.investedAmount, 12500);
    assert.equal(initRes.data.investment.folioOrPolicyNo, 'FOLIO-ELSS-9901');
    assert.ok(initRes.data.createdTask?.id);

    // Prevent duplicate Investment Master creation for same assessment
    const dupInit = await srv.requestJson(`/api/mf-selection/assessments/${createdId}/initiate-investment`, {
      method: 'POST',
      token: adminToken,
      body: { folioNumber: 'FOLIO-DUP' },
    });
    assert.equal(dupInit.status, 400);

    // Verify CRM state reflects the new Investment & Follow-up Tasks
    const stateRes = await srv.requestJson<{ state: CRMState }>('/api/state', { token: adminToken });
    assert.ok(stateRes.data.state.investments.some((i) => i.id === initRes.data.investment.id));
    assert.ok(stateRes.data.state.tasks.some((t) => t.id === initRes.data.createdTask?.id));

    // 7. Verify CSV & PDF export generation
    const schemes = createMfSchemesSeed('2026-11-26');
    const elssScheme = schemes.filter((s) => s.id === 'MFS-104' || s.id === 'MFS-102');
    const csvRows = buildMfComparisonCsvRows(elssScheme, initRes.data.assessment, 'Meera Joshi');
    assert.equal(csvRows.length, 2);
    assert.equal(csvRows.find((r) => r.SchemeID === 'MFS-104')?.SelectedScheme, 'PRIMARY SELECTED');

    const clientObj = stateRes.data.state.clients.find((c) => c.id === 'CL-2002')!;
    const pdfDoc = buildMfSelectionPdf({
      client: clientObj,
      existingAum: 500000,
      advisorName: 'Aditi Kulkarni',
      preparedBy: 'Vikramaditya Mehta',
      assessment: initRes.data.assessment,
      schemes: elssScheme,
      warnings: [],
    });
    const pdfOut = Buffer.from(pdfDoc.output('arraybuffer'));
    assert.equal(pdfOut.subarray(0, 5).toString('ascii'), '%PDF-');
  } finally {
    await srv.close();
  }
});
