import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createServerApp } from '../src/server/app.ts';
import {
  createEmptyKycChecklist,
  createFullKycChecklist,
  summarizeLeadKycChecklist,
} from '../src/lib/leadWorkflow.ts';
import { calculateRiskAssessment } from '../src/lib/riskAssessment.ts';
import { buildSipProposalScenarios, simulateSipTrajectory } from '../src/lib/sipProposalEngine.ts';
import { buildSipProposalPdf } from '../src/lib/sipProposalPdf.ts';
import { buildTeamWorkflowGuidePdf } from '../src/lib/teamGuidePdf.ts';
import { buildBirthdayEventParams } from '../src/lib/googleWorkspace.ts';

async function startTempServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iyojana-flow-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const { app, db } = createServerApp({ dbPath, seedDemo: false });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const addr = server.address() as { port: number };
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function reqJson(baseUrl: string, urlPath: string, opts: RequestInit = {}, employeeId = 'EMP-08') {
  const tokRes = await fetch(`${baseUrl}/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ employeeId }),
  });
  const tokData = (await tokRes.json()) as { token?: string };
  assert.ok(tokData.token, `Expected session token for ${employeeId}`);
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokData.token}`,
      ...(opts.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

test('KYC Document Checklist tracks Partially Complete (2/6) and Select All (6/6)', () => {
  const empty = createEmptyKycChecklist();
  const s0 = summarizeLeadKycChecklist(empty, 'Requested');
  assert.equal(s0.collected, 0);
  assert.equal(s0.derivedStatus, 'Requested');

  const partial = { ...empty, panCard: true, bankStatement: true };
  const s2 = summarizeLeadKycChecklist(partial, 'Requested');
  assert.equal(s2.collected, 2);
  assert.equal(s2.missingCount, 4);
  assert.equal(s2.derivedStatus, 'Partially Complete');
  assert.equal(s2.label, 'Partially Complete (2/6)');
  assert.ok(s2.missingLabels.some((m) => m.includes('Aadhaar')));
  assert.ok(s2.missingLabels.some((m) => m.includes('FATCA')));

  const full = createFullKycChecklist();
  const s6 = summarizeLeadKycChecklist(full, 'Partially Complete');
  assert.equal(s6.collected, 6);
  assert.equal(s6.missingCount, 0);
  assert.equal(s6.derivedStatus, 'Received');
});

test('End-to-End Lead -> Discovery -> Partial KYC -> Risk & SIP Proposal -> Convert carries everything over', async () => {
  const srv = await startTempServer();
  try {
    // 1. Amit (EMP-08) creates a new Lead assigned to Devashree (EMP-04)
    const createRes = await reqJson(
      srv.baseUrl,
      '/api/leads',
      {
        method: 'POST',
        body: JSON.stringify({
          fullName: 'Rohan Test Prospect',
          mobile: '+91 98200 77777',
          email: 'rohan.test@example.com',
          leadOwnerId: 'EMP-04',
          segment: 'Retail',
          productInterest: 'Mutual Funds',
          expectedInvestment: 300000,
          dob: '1992-08-14',
        }),
      },
      'EMP-08'
    );
    assert.equal(createRes.status, 201);
    const lead = createRes.body.lead;

    // 2. Duplicate mobile lead blocked
    const dupRes = await reqJson(
      srv.baseUrl,
      '/api/leads',
      {
        method: 'POST',
        body: JSON.stringify({
          fullName: 'Rohan Duplicate',
          mobile: '9820077777',
          leadOwnerId: 'EMP-04',
        }),
      },
      'EMP-08'
    );
    assert.equal(dupRes.status, 409);

    // 3. Discovery checklist + Partial KYC (PAN + Bank Statement) + Risk Appetite + Saved SIP Proposal
    const risk = calculateRiskAssessment({
      experience: 'exp_basic',
      objective: 'obj_balanced',
      horizon: 'hor_long',
      fluctuation: 'flu_hold',
      liquidity: 'liq_low',
      commitments: 'com_light',
    });
    const scenarios = buildSipProposalScenarios(
      { lumpsum: 0, monthlyBudget: 15000, stepUpPct: 10, durationYears: 10, targetCorpus: 3000000 },
      risk.category
    );

    const updRes = await reqJson(
      srv.baseUrl,
      `/api/leads/${lead.id}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          ...lead,
          leadStatus: 'WORKING',
          workingStage: 'Documents Pending',
          meetingStatus: 'Completed',
          documentStatus: 'Partially Complete',
          discoveryChecklist: {
            scheduledDate: '2026-12-27',
            scheduledTime: '11:00',
            mode: 'Call',
            completed: true,
            notes: 'Wants Rs 15,000/month SIP for 10 years',
            sipProposalShared: true,
          },
          kycChecklist: {
            panCard: true,
            aadhaarCard: false,
            bankStatement: true,
            passportPhoto: false,
            nomineeDetails: false,
            fatcaCkyc: false,
          },
          riskAssessment: {
            category: risk.category,
            totalScore: risk.totalScore,
            maxScore: risk.maxScore,
            rationale: risk.rationale,
            answers: risk.answers,
            assessedAt: new Date().toISOString(),
            assessedById: 'EMP-04',
          },
          savedSipProposals: [
            {
              id: 'LSIP-001',
              title: '10Y Wealth Plan',
              objective: 'Wealth Creation',
              lumpsum: 0,
              monthlyBudget: 15000,
              stepUpPct: 10,
              durationYears: 10,
              expectedReturnPct: 10.5,
              targetCorpus: 3000000,
              riskCategory: risk.category,
              scenarios,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
        }),
      },
      'EMP-04'
    );
    assert.equal(updRes.status, 200);
    assert.equal(updRes.body.lead.documentStatus, 'Partially Complete');
    assert.equal(updRes.body.lead.discoveryChecklist.completed, true);
    assert.equal(updRes.body.lead.savedSipProposals.length, 1);

    // 4. Convert Lead to Client -> verify KYC docs, Risk Assessment & SIP Proposal all transferred!
    const convRes = await reqJson(
      srv.baseUrl,
      `/api/leads/${lead.id}/convert`,
      {
        method: 'POST',
        body: JSON.stringify({
          checklist: {
            documentsCollected: false,
            kycVerified: false,
            goalAlignmentReviewed: false,
            clientConsentConfirmed: false,
          },
        }),
      },
      'EMP-04'
    );
    assert.equal(convRes.status, 200);
    assert.equal(convRes.body.riskTransferred, true);
    assert.equal(convRes.body.proposalsTransferred, 1);

    const newClient = convRes.body.client;
    assert.equal(newClient.documents.panVerified, true);
    assert.equal(newClient.documents.bankMandateVerified, true);
    assert.equal(newClient.documents.aadhaarLinked, false);
    assert.equal(newClient.financial.riskProfile, risk.category);

    // Verify saved Risk Assessment and SIP Proposal exist on the converted Client via API
    const riskList = await reqJson(srv.baseUrl, `/api/risk-assessments?clientId=${newClient.id}`, {}, 'EMP-04');
    assert.equal(riskList.status, 200);
    assert.equal(riskList.body.assessments.length, 1);
    assert.equal(riskList.body.assessments[0].category, risk.category);

    const propList = await reqJson(srv.baseUrl, `/api/sip-proposals?clientId=${newClient.id}`, {}, 'EMP-04');
    assert.equal(propList.status, 200);
    assert.equal(propList.body.proposals.length, 1);
    assert.equal(propList.body.proposals[0].monthlyBudget, 15000);
  } finally {
    await srv.close();
  }
});

test('Clean SIP Proposal PDF omits RM name and bottom execution/signature clutter', () => {
  const sim = simulateSipTrajectory({
    lumpsum: 0,
    monthlyBudget: 25000,
    stepUpPct: 10,
    durationYears: 10,
    expectedReturnPct: 10.5,
    targetCorpus: 5000000,
  });
  const scenarios = buildSipProposalScenarios(
    { lumpsum: 0, monthlyBudget: 25000, stepUpPct: 10, durationYears: 10, targetCorpus: 5000000 },
    'Moderate'
  );
  const doc = buildSipProposalPdf({
    recordType: 'Lead',
    recordId: 'LD-1',
    recipientName: 'Priya Sharma',
    segment: 'Retail',
    advisorName: 'SHOULD_NOT_APPEAR_RM',
    goalName: 'Child Education Plan',
    goalCategory: 'Education',
    productName: 'Diversified Mutual Fund SIP',
    productCategory: 'SIP',
    riskProfile: 'Moderate',
    lumpsum: 0,
    monthlySip: 25000,
    stepUpPct: 10,
    horizonYears: 10,
    expectedCagrPct: 10.5,
    targetCorpus: 5000000,
    finalInvested: sim.finalInvested,
    finalValue: sim.finalValue,
    wealthGain: sim.wealthGain,
    gapOrSurplus: sim.gapOrSurplus,
    targetAchievedPct: sim.targetAchievedPct,
    requiredFlatSip: sim.requiredFlatSip,
    scenarios,
    rows: sim.chartData,
  });

  const pdfText = doc.output('datauristring');
  assert.ok(pdfText.startsWith('data:application/pdf'));

  // Inspect uncompressed internal page text streams directly
  const rawPages = JSON.stringify((doc.internal as unknown as { pages: unknown[] }).pages);
  assert.ok(rawPages.includes('Priya Sharma'));
  assert.ok(rawPages.includes('Moderate'));
  assert.ok(!rawPages.includes('SHOULD_NOT_APPEAR_RM'), 'RM name must not appear anywhere on the clean SIP PDF');
  assert.ok(!rawPages.includes('Client Signature'), 'Bottom signature block must be removed');
  assert.ok(!rawPages.includes('Execution Next Steps'), 'Bottom execution footer must be removed');
});

test('Birthday Google Calendar payload is yearly recurring with Email + Popup alerts', () => {
  const valid = buildBirthdayEventParams({
    clientId: 'CL-10',
    clientName: 'Amit Adkar',
    clientMobile: '+91 98200 00001',
    dob: '1990-05-12',
    year: '2026',
  });
  assert.ok(valid);
  assert.equal(valid.isAllDay, true);
  assert.equal(valid.startDate, '2026-05-12');
  assert.deepEqual(valid.recurrence, ['RRULE:FREQ=YEARLY']);
  assert.ok(valid.reminderOverrides.some((r) => r.method === 'email'));
  assert.ok(valid.reminderOverrides.some((r) => r.method === 'popup'));

  assert.equal(
    buildBirthdayEventParams({ clientId: 'CL-11', clientName: 'No DOB', dob: '' }),
    null
  );
});

test('Simple Team Guide PDF generates cleanly with plain language (no server/SQLite jargon)', () => {
  const doc = buildTeamWorkflowGuidePdf();
  assert.ok(doc.getNumberOfPages() >= 2);
  const rawPages = JSON.stringify((doc.internal as unknown as { pages: unknown[] }).pages);
  assert.ok(rawPages.includes('Supriya Rajan Kubal'));
  assert.ok(rawPages.includes('Aditya Hirve'));
  assert.ok(rawPages.includes('Devashree Naik'));
  assert.ok(rawPages.includes('Amit Adkar'));
  assert.ok(rawPages.includes('Sign in with Google'));
  assert.ok(rawPages.includes('Sync My Birthdays'));
  // Ensure technical jargon is NOT present in the team guide
  assert.ok(!/\bSQLite\b/i.test(rawPages));
  assert.ok(!/\bservers?\b/i.test(rawPages));
  assert.ok(!/\bRBAC\b/i.test(rawPages));
  assert.ok(!/\bAPI\b/i.test(rawPages));
});
