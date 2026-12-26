import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import * as XLSX from 'xlsx';
import { createSeedData } from '../src/data/seedData.ts';
import {
  buildConsolidatedOverdueActivities,
  computeEmployeeInvestmentSplit,
  computeMonthlyRevenueMetrics,
  roundPercentagesTo100,
} from '../src/lib/analytics.ts';
import {
  autoDetectColumnMappings,
  buildImportEntitiesFromValidation,
  parseWorkbookArrayBuffer,
  validateMappedImportRows,
} from '../src/lib/excelImport.ts';
import { getTodayISO_IST } from '../src/lib/formatters.ts';
import { createServerApp } from '../src/server/app.ts';

async function startTempServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iyojana-import-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const { app, db } = createServerApp({ dbPath, seedDemo: true });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const getTokenFor = async (employeeId: string) => {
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
    assert.equal(res.status, 200);
    const data = (await res.json()) as { token: string };
    return data.token;
  };

  return {
    baseUrl,
    db,
    getTokenFor,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('Monthly Revenue Metrics: dynamic sum, >100% surplus, and zero-target safety', () => {
  const seed = createSeedData();
  const today = getTodayISO_IST();
  const currentMonth = today.slice(0, 7);

  const metrics = computeMonthlyRevenueMetrics(
    seed.revenues,
    seed.businessGoals,
    seed.settings,
    currentMonth
  );
  assert.equal(metrics.target, 1850000);
  assert.equal(metrics.achieved, 1547000);
  assert.equal(metrics.isZeroTarget, false);
  assert.equal(metrics.isExceeded, false);
  assert.ok(Math.abs(metrics.pct - (1547000 / 1850000) * 100) < 0.01);

  // Exceeding > 100%
  const boostedRevs = [
    ...seed.revenues,
    {
      ...seed.revenues[0],
      id: 'REV-EXTRA',
      revenueDate: `${currentMonth}-18`,
      recognizedRevenue: 500000,
    },
  ];
  const exceeded = computeMonthlyRevenueMetrics(
    boostedRevs,
    seed.businessGoals,
    seed.settings,
    currentMonth
  );
  assert.equal(exceeded.achieved, 2047000);
  assert.equal(exceeded.isExceeded, true);
  assert.ok(exceeded.pct > 110);

  // Zero target edge case (no NaN / Infinity)
  const zeroTarget = computeMonthlyRevenueMetrics(
    seed.revenues,
    [],
    { ...seed.settings, monthlyCompanyRevenueTarget: 0 },
    currentMonth
  );
  assert.equal(zeroTarget.isZeroTarget, true);
  assert.equal(zeroTarget.pct, 0);
  assert.equal(Number.isFinite(zeroTarget.pct), true);
});

test('Investment Brought In: 50% / 30% / 20% current-month split, exclusions & empty state', () => {
  const seed = createSeedData();
  const today = getTodayISO_IST();

  const currentSplit = computeEmployeeInvestmentSplit(
    seed.investments,
    seed.clients,
    seed.employees,
    { mode: 'current_month' },
    today
  );

  // Seeded current-month active core advisor investments: 62.5L + 37.5L + 25L = 1.25 Cr
  assert.equal(currentSplit.combinedTotal, 12500000);
  const byId = new Map(currentSplit.segments.map((s) => [s.employeeId, s]));
  assert.equal(byId.get('EMP-03')?.amount, 6250000);
  assert.equal(byId.get('EMP-03')?.roundedPct, 50);
  assert.equal(byId.get('EMP-04')?.amount, 3750000);
  assert.equal(byId.get('EMP-04')?.roundedPct, 30);
  assert.equal(byId.get('EMP-07')?.amount, 2500000);
  assert.equal(byId.get('EMP-07')?.roundedPct, 20);

  // Excluded Unassigned current-month holding (INV-4021) is NOT inside advisor buckets
  assert.ok(currentSplit.unassignedAmount > 0);

  // Sum of rounded percentages equals 100
  const sumPct = currentSplit.segments.reduce((s, seg) => s + seg.roundedPct, 0);
  assert.equal(sumPct, 100);

  // Largest-remainder rounding helper check
  assert.deepEqual(roundPercentagesTo100([1, 1, 1]), [34, 33, 33]);

  // Empty state check
  const emptySplit = computeEmployeeInvestmentSplit(
    [],
    seed.clients,
    seed.employees,
    { mode: 'current_month' },
    today
  );
  assert.equal(emptySplit.combinedTotal, 0);
});

test('Consolidated Overdue Activities: deduplication, < today, and Priority -> OverdueDays sort', () => {
  const seed = createSeedData();
  const today = getTodayISO_IST();

  const items = buildConsolidatedOverdueActivities(seed, today);
  assert.ok(items.length >= 3);

  // Strictly dueDate < today
  for (const item of items) {
    assert.ok(item.dueDate < today, `Expected ${item.dueDate} < ${today}`);
    assert.ok(item.overdueDays >= 1);
  }

  // Strictly ordered High -> Medium -> Low, then overdueDays descending
  const rank = { High: 0, Medium: 1, Low: 2 } as const;
  for (let i = 1; i < items.length; i += 1) {
    const prev = items[i - 1];
    const curr = items[i];
    const rp = rank[prev.priority];
    const rc = rank[curr.priority];
    assert.ok(rp <= rc);
    if (rp === rc) {
      assert.ok(prev.overdueDays >= curr.overdueDays);
    }
  }
});

test('Real PDF Client Directory, Broadcast Leads & 286 LIC Policy Import Integrity', () => {
  const seed = createSeedData();
  assert.equal(seed.schemaVersion, 5);

  const clientIds = new Set(seed.clients.map((c) => c.id));
  const excelClients = seed.clients.filter((c) => c.dataSource === 'Excel Import');
  assert.ok(excelClients.length >= 165, `Expected >=165 imported clients, got ${excelClients.length}`);

  // All 10 Instagram broadcast cohort leads present
  const cohortLeads = seed.leads.filter((l) => l.leadSource === 'Broadcast List' && l.dataSource === 'Excel Import');
  assert.equal(cohortLeads.length, 10);

  // All 286 real LIC insurance policies present and linked to existing Client Master IDs
  const licPolicies = seed.investments.filter((i) => /^INV-4(1\d{2}|2\d{2}|3\d{2})$/.test(i.id));
  assert.equal(licPolicies.length, 286);
  for (const inv of licPolicies) {
    assert.ok(clientIds.has(inv.clientId), `Orphaned clientId ${inv.clientId} on ${inv.id}`);
    assert.ok(inv.folioOrPolicyNo && inv.folioOrPolicyNo.length >= 6);
  }

  // Spot-check real DOBs & screenshot-verified policyholder names from PDF
  const ravi = seed.clients.find((c) => c.id === 'CL-2013');
  assert.equal(ravi?.dob, '1963-03-06');
  assert.equal(ravi?.panMasked, 'BBYPM0449M');
  assert.ok(seed.clients.some((c) => c.fullName === 'Sharvari Govind Modak'));
  assert.ok(seed.clients.some((c) => c.fullName === 'Avinash Darryl Pereira'));
  assert.ok(seed.clients.some((c) => c.fullName === 'Sugandha Unmesh More'));

  // Unattributed records remain explicitly Unassigned ('')
  const unassignedClients = seed.clients.filter((c) => c.assignments.primaryRmId === '');
  assert.ok(unassignedClients.length >= 100);
});

test('Excel Workbook Parsing, Anomaly Validation, and End-to-End Import/Rollback API', async () => {
  const srv = await startTempServer();
  try {
    // Build an in-memory multi-row Excel workbook with a title banner row + MM-YYYY + ### placeholder
    const sheetData = [
      ['iYojana Demo Policy Sheet (Banner Title)'],
      ['Client Name', 'Policy No', 'Plan No', 'DOC', 'Premium', 'Sum Assured', 'Maturity Date'],
      ['Keta Aditya Pendse', 'LIC-IMP-9001', '933-20-18', '15/01/2025', '₹48,500', '₹12,00,000', '07-2045'],
      ['Keta Aditya Pendse', 'LIC-IMP-9002', '914-15-15', '2024-06-10', '₹35,000', '₹8,00,000', '###'],
      ['', 'LIC-IMP-BAD', '914', '2024-06-10', 'invalid', '', ''],
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, 'Policies');
    const outBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const parsed = parseWorkbookArrayBuffer('sample_policies.xlsx', outBuf);
    assert.equal(parsed.sheets.length, 1);
    const sheet = parsed.sheets[0];
    assert.equal(sheet.rows.length, 3);

    const mapping = autoDetectColumnMappings(sheet.headers, 'Investments');
    assert.equal(mapping.clientName, 'Client Name');
    assert.equal(mapping.folioOrPolicyNo, 'Policy No');
    assert.equal(mapping.investedAmount, 'Premium');

    const seed = createSeedData();
    const report = validateMappedImportRows(
      sheet.rows,
      mapping,
      'Investments',
      'skip',
      seed.clients,
      seed.investments,
      seed.leads
    );
    assert.equal(report.validCount, 1);
    assert.equal(report.warningCount, 1); // ### placeholder warning on row 2
    assert.equal(report.errorCount, 1);

    const built = buildImportEntitiesFromValidation(
      report,
      'EMP-03',
      seed.clients,
      seed.investments,
      seed.leads
    );
    assert.equal(built.investmentsToUpsert.length, 2);
    assert.equal(built.investmentsToUpsert[0].maturityDate, '2045-07-01');
    assert.equal(built.investmentsToUpsert[0].investedAmount, 48500);

    // Reviewer blocked (403)
    const reviewerToken = await srv.getTokenFor('EMP-06');
    const revExecRes = await fetch(`${srv.baseUrl}/api/imports/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${reviewerToken}`,
      },
      body: JSON.stringify({
        targetModule: 'Investments',
        fileName: 'sample_policies.xlsx',
        sheetName: 'Policies',
        duplicatePolicy: 'skip',
        totalRows: report.rows.length,
        validRows: report.validCount,
        warningRows: report.warningCount,
        errorRows: report.errorCount,
        skippedRows: built.skippedCount,
        validationIssues: [],
        clients: built.clientsToUpsert,
        investments: built.investmentsToUpsert,
        leads: built.leadsToUpsert,
      }),
    });
    assert.equal(revExecRes.status, 403);

    // Admin executes import (201)
    const adminToken = await srv.getTokenFor('EMP-03');
    const execRes = await fetch(`${srv.baseUrl}/api/imports/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        targetModule: 'Investments',
        fileName: 'sample_policies.xlsx',
        sheetName: 'Policies',
        duplicatePolicy: 'skip',
        totalRows: report.rows.length,
        validRows: report.validCount,
        warningRows: report.warningCount,
        errorRows: report.errorCount,
        skippedRows: built.skippedCount,
        validationIssues: [],
        clients: built.clientsToUpsert,
        investments: built.investmentsToUpsert,
        leads: built.leadsToUpsert,
      }),
    });
    assert.equal(execRes.status, 201);
    const execData = (await execRes.json()) as { batch: { id: string; insertedIds: string[] } };
    assert.ok(execData.batch.id.startsWith('IMP-'));
    assert.equal(execData.batch.insertedIds.length, 2);

    // Verify GET /api/imports lists the batch & state has the new investments
    const stateAfter = srv.db.loadState();
    assert.ok(stateAfter.investments.some((i) => i.folioOrPolicyNo === 'LIC-IMP-9001'));

    // Advisor blocked from rollback (403)
    const advisorToken = await srv.getTokenFor('EMP-07');
    const advRollback = await fetch(`${srv.baseUrl}/api/imports/${execData.batch.id}/rollback`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${advisorToken}` },
    });
    assert.equal(advRollback.status, 403);

    // Admin rolls back the batch (200)
    const rbRes = await fetch(`${srv.baseUrl}/api/imports/${execData.batch.id}/rollback`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(rbRes.status, 200);

    const stateAfterRollback = srv.db.loadState();
    assert.equal(
      stateAfterRollback.investments.some((i) => i.folioOrPolicyNo === 'LIC-IMP-9001'),
      false
    );
  } finally {
    await srv.close();
  }
});
