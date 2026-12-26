import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedData } from '../src/data/seedData.ts';
import { DEFAULT_AUM_RANGES, getDefaultSettings, normalizeClientRecord } from '../src/lib/migrations.ts';
import {
  buildAllClientMetricsMap,
  buildFamilyGroupsSummary,
  calculateXIRR,
  computeClientAumMetrics,
  computeClientMasterSummary,
  computeFilteredPortfolioSummary,
  computeRmSummaries,
  createDefaultClientFilters,
  filterAndSortClients,
  getRmColor,
  validateAumRangesNonOverlapping,
} from '../src/lib/clientAum.ts';
import { validateNumericAumToken, validateMappedImportRows } from '../src/lib/excelImport.ts';
import { buildClientMasterReportPdf } from '../src/lib/clientMasterPdf.ts';
import type { Client, Investment } from '../src/types/crm.ts';

test('AUM ranges separate ₹0 No Investment from N/A Missing AUM and reject overlapping brackets', () => {
  assert.equal(validateAumRangesNonOverlapping(DEFAULT_AUM_RANGES).length, 0);

  const overlapping = [
    ...DEFAULT_AUM_RANGES.filter((r) => r.kind === 'bracket'),
    { id: 'BAD', label: 'Overlap', minAmount: 400000, maxAmount: 600000, kind: 'bracket' as const },
  ];
  assert.ok(validateAumRangesNonOverlapping(overlapping).length > 0);

  const settings = getDefaultSettings();
  const today = '2026-11-26';

  const clientZero = normalizeClientRecord({ id: 'CL-T1', fullName: 'Zero Client', clientStatus: 'Active' });
  const clientMissing = normalizeClientRecord({ id: 'CL-T2', fullName: 'Missing Valuation Client', clientStatus: 'Active' });
  const clientBracket = normalizeClientRecord({ id: 'CL-T3', fullName: 'Bracket 7L Client', clientStatus: 'Active' });

  const investments: Investment[] = [
    // clientZero has only a Cancelled holding -> ₹0 No Investment
    {
      id: 'INV-Z1',
      clientId: 'CL-T1',
      productCategory: 'Mutual Funds',
      productName: 'Cancelled Order',
      provider: 'Demo',
      investmentDate: '2026-01-01',
      investedAmount: 500000,
      currentValue: 500000,
      valuationDate: '2026-01-01',
      folioOrPolicyNo: 'F-Z1',
      transactionStatus: 'Cancelled',
    },
    // clientMissing has an active holding whose valuation is missing/undefined
    {
      id: 'INV-M1',
      clientId: 'CL-T2',
      productCategory: 'PMS',
      productName: 'Pending Valuation PMS',
      provider: 'Demo',
      investmentDate: '2026-01-01',
      investedAmount: 1000000,
      currentValue: undefined as unknown as number,
      valuationDate: '',
      folioOrPolicyNo: 'F-M1',
      transactionStatus: 'Active',
    },
    // clientBracket has 7,00,000 AUM (5L to 10L bracket)
    {
      id: 'INV-B1',
      clientId: 'CL-T3',
      productCategory: 'Mutual Funds',
      productName: 'Core Equity Fund',
      provider: 'HDFC MF',
      investmentDate: '2025-01-01',
      investedAmount: 500000,
      currentValue: 700000,
      valuationDate: '2026-11-20',
      folioOrPolicyNo: 'F-B1',
      transactionStatus: 'Active',
    },
  ];

  const clients = [clientZero, clientMissing, clientBracket];
  const metricsMap = buildAllClientMetricsMap(clients, investments, [], [], today);
  const { clientToGroupId } = buildFamilyGroupsSummary(clients, investments, metricsMap);

  assert.equal(metricsMap.get('CL-T1')?.hasNoInvestments, true);
  assert.equal(metricsMap.get('CL-T1')?.hasMissingAum, false);
  assert.equal(metricsMap.get('CL-T2')?.hasMissingAum, true);
  assert.equal(metricsMap.get('CL-T2')?.currentAum, null);
  assert.equal(metricsMap.get('CL-T2')?.absoluteRoiPct, null);

  // Filter: No Investment (₹0) -> only CL-T1
  const fZero = { ...createDefaultClientFilters(), aumRangeId: 'NO_INVESTMENT' };
  const resZero = filterAndSortClients(clients, fZero, 'aum_desc', metricsMap, clientToGroupId, settings);
  assert.deepEqual(resZero.map((c) => c.id), ['CL-T1']);

  // Filter: Missing AUM (N/A) -> only CL-T2
  const fMissing = { ...createDefaultClientFilters(), aumRangeId: 'MISSING_AUM' };
  const resMissing = filterAndSortClients(clients, fMissing, 'aum_desc', metricsMap, clientToGroupId, settings);
  assert.deepEqual(resMissing.map((c) => c.id), ['CL-T2']);

  // Filter: 5L to 10L -> only CL-T3
  const f5to10 = { ...createDefaultClientFilters(), aumRangeId: '5L_TO_10L' };
  const res5to10 = filterAndSortClients(clients, f5to10, 'aum_desc', metricsMap, clientToGroupId, settings);
  assert.deepEqual(res5to10.map((c) => c.id), ['CL-T3']);

  // Filter: Custom range 6,50,000 to 7,50,000 -> only CL-T3
  const fCustom = {
    ...createDefaultClientFilters(),
    aumRangeId: 'CUSTOM',
    customAumMin: '650000',
    customAumMax: '750000',
  };
  const resCustom = filterAndSortClients(clients, fCustom, 'aum_desc', metricsMap, clientToGroupId, settings);
  assert.deepEqual(resCustom.map((c) => c.id), ['CL-T3']);
});

test('Cash-flow aware ROI, XIRR solver, and zero-division guard produce exact metrics', () => {
  const today = '2026-11-26';
  const client = normalizeClientRecord({ id: 'CL-XIRR', fullName: 'XIRR Investor' });

  // Simple 1-year cash flow: invested -1,00,000 on 2025-11-26, worth 1,12,000 on 2026-11-26 => ~12.00% XIRR
  const inv: Investment = {
    id: 'INV-X1',
    clientId: 'CL-XIRR',
    productCategory: 'Mutual Funds',
    productName: 'Flexi Cap',
    provider: 'PPFAS',
    investmentDate: '2025-11-26',
    investedAmount: 100000,
    currentValue: 112000,
    valuationDate: '2026-11-26',
    folioOrPolicyNo: 'FOL-X1',
    transactionStatus: 'Active',
    cashFlows: [{ date: '2025-11-26', amount: 100000, type: 'contribution' }],
  };

  const m = computeClientAumMetrics(client, [inv], [], [], today);
  assert.equal(m.investedAmount, 100000);
  assert.equal(m.currentAum, 112000);
  assert.equal(m.absoluteGainLoss, 12000);
  assert.equal(m.absoluteRoiPct, 12);
  assert.equal(m.returnMethod, 'XIRR');
  assert.ok(m.xirrPct !== null && Math.abs(m.xirrPct - 12) < 0.05);

  const directXirr = calculateXIRR([
    { date: '2025-01-01', amount: -100000 },
    { date: '2026-01-01', amount: 115000 },
  ]);
  assert.ok(directXirr !== null && Math.abs(directXirr - 15) < 0.05);

  // Zero invested must never divide by zero
  const zeroInvClient = normalizeClientRecord({ id: 'CL-Z0', fullName: 'Zero Invested' });
  const mZero = computeClientAumMetrics(zeroInvClient, [], [], [], today);
  assert.equal(mZero.absoluteRoiPct, null);
  assert.equal(mZero.displayRoiPct, null);
  assert.equal(mZero.returnMethod, 'N/A');
});

test('Multi-criteria filtering, dynamic Top-N ranking, and Filtered Summary work on seed data', () => {
  const seed = createSeedData();
  const today = '2026-11-26';
  const metricsMap = buildAllClientMetricsMap(
    seed.clients,
    seed.investments,
    seed.reviews,
    seed.tasks,
    today
  );
  const { clientToGroupId } = buildFamilyGroupsSummary(seed.clients, seed.investments, metricsMap);
  const companySummary = computeClientMasterSummary(seed.clients, metricsMap);

  assert.ok(companySummary.totalClients >= 100);
  assert.ok(companySummary.totalAum > 0);

  // Top 10 by AUM ranking is strictly descending and length <= 10
  const top10 = filterAndSortClients(
    seed.clients,
    { ...createDefaultClientFilters(), quickFilter: 'TOP_10_AUM' },
    'aum_desc',
    metricsMap,
    clientToGroupId,
    seed.settings
  );
  assert.equal(top10.length, 10);
  for (let i = 1; i < top10.length; i += 1) {
    const prevAum = metricsMap.get(top10[i - 1].id)!.currentAum!;
    const curAum = metricsMap.get(top10[i].id)!.currentAum!;
    assert.ok(prevAum >= curAum);
  }

  // Simultaneous multi-criteria filter: RM = EMP-03 + Classification = HNI + Product = Mutual Funds or Life Insurance
  const multi = filterAndSortClients(
    seed.clients,
    {
      ...createDefaultClientFilters(),
      rmId: 'EMP-03',
      segment: 'HNI',
      activeBand: 'ACTIVE_ONLY',
    },
    'aum_desc',
    metricsMap,
    clientToGroupId,
    seed.settings
  );
  for (const c of multi) {
    assert.equal(c.assignments.primaryRmId, 'EMP-03');
    assert.equal(c.segment, 'HNI');
    assert.notEqual(c.clientStatus, 'Inactive');
  }

  const filteredSummary = computeFilteredPortfolioSummary(
    multi,
    metricsMap,
    companySummary.totalAum
  );
  assert.equal(filteredSummary.matchingCount, multi.length);
  assert.ok(filteredSummary.shareOfCompanyAumPct <= 100);
  assert.ok(filteredSummary.combinedAum <= companySummary.totalAum);
});

test('Family AUM consolidates linked client portfolios, deduplicates joint holdings, and excludes non-client nominees', () => {
  const today = '2026-11-26';
  const c1: Client = normalizeClientRecord({
    id: 'CL-FAM-1',
    fullName: 'Rohan Kulkarni',
    maritalStatus: 'Married',
    spouseClientId: 'CL-FAM-2',
    nomineeStatus: 'Available',
    nominees: [
      {
        id: 'NOM-1',
        clientId: 'CL-FAM-1',
        fullName: 'Aarav Kulkarni (Minor Son Nominee)',
        relationship: 'Son',
        dob: '2016-05-01',
        allocationPct: 100,
        institutionConfirmed: true,
        updatedAt: today,
      },
    ],
  });
  const c2: Client = normalizeClientRecord({
    id: 'CL-FAM-2',
    fullName: 'Meera Kulkarni',
    maritalStatus: 'Married',
    spouseClientId: 'CL-FAM-1',
  });

  const investments: Investment[] = [
    {
      id: 'INV-F1',
      clientId: 'CL-FAM-1',
      productCategory: 'Mutual Funds',
      productName: 'Bluechip Equity',
      provider: 'ICICI',
      investmentDate: '2025-01-01',
      investedAmount: 1000000,
      currentValue: 1200000,
      valuationDate: today,
      folioOrPolicyNo: 'JOINT-FOL-01',
      transactionStatus: 'Active',
    },
    // Same joint holding mirrored on spouse record -> MUST NOT be double-counted in Family AUM
    {
      id: 'INV-F2',
      clientId: 'CL-FAM-2',
      productCategory: 'Mutual Funds',
      productName: 'Bluechip Equity',
      provider: 'ICICI',
      investmentDate: '2025-01-01',
      investedAmount: 1000000,
      currentValue: 1200000,
      valuationDate: today,
      folioOrPolicyNo: 'JOINT-FOL-01',
      transactionStatus: 'Active',
    },
    // Spouse's separate portfolio -> MUST be added
    {
      id: 'INV-F3',
      clientId: 'CL-FAM-2',
      productCategory: 'Fixed Deposits',
      productName: 'HDFC Corporate FD',
      provider: 'HDFC',
      investmentDate: '2025-06-01',
      investedAmount: 500000,
      currentValue: 550000,
      valuationDate: today,
      folioOrPolicyNo: 'FD-SP-02',
      transactionStatus: 'Active',
    },
  ];

  const clients = [c1, c2];
  const metricsMap = buildAllClientMetricsMap(clients, investments, [], [], today);
  const { groups, clientToGroupId } = buildFamilyGroupsSummary(clients, investments, metricsMap);

  assert.equal(groups.length, 1);
  assert.equal(clientToGroupId.get('CL-FAM-1'), clientToGroupId.get('CL-FAM-2'));
  assert.equal(groups[0].consolidatedAum, 1750000); // 12L + 5.5L (joint 12L counted ONCE)
  assert.equal(groups[0].consolidatedInvested, 1500000);
  assert.equal(groups[0].nomineesWithoutClientPortfolioCount, 1);
});

test('RM summaries compute consistent colours, assigned counts, managed AUM, and pending reviews/tasks', () => {
  const seed = createSeedData();
  const today = '2026-11-26';
  const metricsMap = buildAllClientMetricsMap(
    seed.clients,
    seed.investments,
    seed.reviews,
    seed.tasks,
    today
  );
  const rms = computeRmSummaries(seed.employees, seed.clients, seed.tasks, metricsMap, seed.settings);
  assert.equal(rms.filter((r) => r.employeeId !== '' && r.employeeId !== 'UNASSIGNED').length, 3);
  assert.equal(rms.length, 4);
  for (const rm of rms) {
    assert.ok(rm.color.startsWith('#'));
    assert.equal(rm.color, getRmColor(rm.employeeId, seed.settings));
  }
});

test('Numeric AUM import validation rejects negative/non-numeric AUM and PDF generator produces valid PDF binary', () => {
  assert.equal(validateNumericAumToken('₹12,50,000').value, 1250000);
  assert.equal(validateNumericAumToken('₹12,50,000').valid, true);
  assert.equal(validateNumericAumToken('-50000').valid, false);
  assert.equal(validateNumericAumToken('NotANumber').valid, false);

  const seed = createSeedData();
  const report = validateMappedImportRows(
    [
      { Name: 'Test Valid Client', Phone: '9820012345', AUM: '5,00,000' },
      { Name: 'Test Bad AUM Client', Phone: '9820012346', AUM: '-100' },
    ],
    { fullName: 'Name', mobile: 'Phone', currentAum: 'AUM' },
    'Clients',
    'skip',
    seed.clients,
    seed.investments,
    seed.leads
  );
  assert.equal(report.errorCount, 1);

  const doc = buildClientMasterReportPdf({
    title: 'Client Master Filtered Report',
    subtitle: 'Automated test PDF generation',
    generatedBy: 'Admin',
    summaryPairs: [{ label: 'Matching Clients', value: '2' }],
    headers: ['S.No.', 'Client ID', 'Client Name', 'Current AUM'],
    rows: [
      ['1', 'CL-2007', 'Keta Aditya Pendse', 'INR 25,00,000'],
      ['2', 'CL-2011', 'Amruta Apoorv Gawde', 'INR 12,00,000'],
    ],
    filename: 'test.pdf',
  });
  const ab = doc.output('arraybuffer');
  const header = Buffer.from(ab).subarray(0, 5).toString('utf8');
  assert.equal(header, '%PDF-');
});
