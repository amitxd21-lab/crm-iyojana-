import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { createServerApp } from '@/src/server/app';
import {
  buildProposalDraftFromClient,
  createBlankInsuranceProposal,
  hasMinorNominee,
  validateInsuranceProposalStep,
} from '@/src/lib/insuranceValidators';
import { generateInsuranceProposalPdfBytes } from '@/src/lib/insurancePdf';
import { encryptSensitiveField, decryptSensitiveField } from '@/src/server/cryptoVault';
import type { InsuranceProposal } from '@/src/types/insurance';

async function startInsuranceTestServer() {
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

test('AES-256-GCM cryptoVault encrypts and decrypts Aadhaar/PAN/Bank accounts cleanly', () => {
  const secret = '987654321012';
  const cipher = encryptSensitiveField(secret);
  assert.ok(cipher.startsWith('v1:'));
  assert.ok(!cipher.includes(secret));
  assert.equal(decryptSensitiveField(cipher), secret);
});

test('Seeded 5 fictional proposals load via API with Client Portfolio policies and masked sensitive fields', async () => {
  const srv = await startInsuranceTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const overview = await srv.requestJson<{
      proposals: InsuranceProposal[];
      policies: { id: string; sourceOrigin: string }[];
      config: { providers: unknown[]; legacyLabels: unknown[] };
    }>('/api/insurance/overview', { token: adminToken });

    assert.equal(overview.status, 200);
    assert.equal(overview.data.proposals.length, 5);
    assert.ok(overview.data.policies.length >= 2);
    assert.ok(overview.data.config.providers.length >= 6);
    assert.ok(overview.data.config.legacyLabels.length >= 5);

    // Ensure sensitive IDs are masked in list responses
    const p1 = overview.data.proposals.find((p) => p.id === 'INS-PROP-1001')!;
    assert.ok(p1);
    assert.match(p1.personalDetails.aadhaarNumber, /^XXXX-XXXX-\d{4}$/);
    assert.match(p1.personalDetails.panNumber, /^[A-Z]{2}\*{3}\d{4}[A-Z]$/);
    assert.match(p1.bankDetails.accountNumber, /^X+\d{4}$/);

    // Verify database JSON payload also stores masked identifiers while encrypted columns store ciphertext
    const rawRow = srv.db.db
      .prepare('SELECT aadhaar_encrypted, pan_encrypted, payload_json FROM insurance_proposals WHERE id = ?')
      .get('INS-PROP-1001') as {
      aadhaar_encrypted: string;
      pan_encrypted: string;
      payload_json: string;
    };
    assert.ok(rawRow.aadhaar_encrypted.startsWith('v1:'));
    assert.ok(rawRow.pan_encrypted.startsWith('v1:'));
    assert.ok(!rawRow.payload_json.includes('548219034412'));
  } finally {
    await srv.close();
  }
});

test('Conditional business logic: Minor nominee Appointee, 100% split, Married spouse, Medical authorized guard', () => {
  const draft = createBlankInsuranceProposal('INS-PROP-TEST', 'EMP-03', 'Life Insurance');
  draft.personalDetails.fullName = 'Aarav Demo';
  draft.personalDetails.gender = 'Female';
  draft.personalDetails.dob = '1990-05-10';
  draft.personalDetails.maritalStatus = 'Married';
  draft.personalDetails.spouseFullName = '';

  const step2Issues = validateInsuranceProposalStep(draft, 2, { refDateISO: '2026-11-25' });
  assert.ok(step2Issues.some((i) => i.field === 'spouseFullName'));

  // Minor nominee requires Appointee + 100% split
  draft.nominees = [
    {
      id: 'N1',
      proposalId: draft.id,
      fullName: 'Minor Child',
      relationship: 'Son',
      gender: 'Male',
      dob: '2016-06-01',
      nominationPct: 80,
      contactDetails: '',
    },
  ];
  assert.equal(hasMinorNominee(draft, '2026-11-25'), true);
  const step4Issues = validateInsuranceProposalStep(draft, 4, { refDateISO: '2026-11-25' });
  assert.ok(step4Issues.some((i) => i.field === 'nominationPct'));
  assert.ok(step4Issues.some((i) => i.field === 'appointee'));

  // Medical entry without authorized person name fails Step 6
  draft.medicalDetails.heightCm = 165;
  const step6Issues = validateInsuranceProposalStep(draft, 6, { refDateISO: '2026-11-25' });
  assert.ok(step6Issues.some((i) => i.field === 'enteredByAuthorizedPersonName'));
});

test('Client Master relational auto-fill preserves existing fields and sync requires explicit confirmation', async () => {
  const srv = await startInsuranceTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const state = srv.db.loadState(true);
    const client = state.clients[0];
    const clientInvs = state.investments.filter((i) => i.clientId === client.id);

    const draft = buildProposalDraftFromClient(client, clientInvs);
    assert.equal(draft.clientId, client.id);
    assert.equal(draft.personalDetails.fullName, client.fullName);
    assert.equal(draft.personalDetails.maritalStatus, client.maritalStatus);

    // Calling sync-client without confirm=true fails 400
    const unconfirmed = await srv.requestJson('/api/insurance/proposals/INS-PROP-1001/sync-client', {
      method: 'POST',
      token: adminToken,
      body: { confirm: false },
    });
    assert.equal(unconfirmed.status, 400);

    const confirmed = await srv.requestJson<{ synced: boolean }>('/api/insurance/proposals/INS-PROP-1001/sync-client', {
      method: 'POST',
      token: adminToken,
      body: { confirm: true },
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.data.synced, true);
  } finally {
    await srv.close();
  }
});

test('Document upload magic-byte & size validation + Reviewer RBAC restrictions on Medical & PDF', async () => {
  const srv = await startInsuranceTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    srv.db.withTransaction(() => {
      srv.db.upsertEmployeeTx({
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
    const state = srv.db.loadState();
    const reviewer = state.employees.find((e) => e.accessRole === 'Reviewer')!;
    assert.ok(reviewer, 'Expected a Reviewer employee in test DB');
    const reviewerToken = await srv.getTokenFor(reviewer.id);

    // 1. Spoofed PDF bytes rejected (400)
    const spoofedRes = await srv.requestJson('/api/insurance/proposals/INS-PROP-1001/documents', {
      method: 'POST',
      token: adminToken,
      body: {
        category: 'PAN proof',
        fileName: 'fake.pdf',
        mimeType: 'application/pdf',
        fileBase64: Buffer.from('NOT-A-PDF-HEADER').toString('base64'),
      },
    });
    assert.equal(spoofedRes.status, 400);

    // 2. Valid PDF upload succeeds (201)
    const validPdfBytes = Buffer.from('%PDF-1.4\n%Mock valid PDF header\n%%EOF');
    const okUpload = await srv.requestJson<{ proposal: InsuranceProposal }>(
      '/api/insurance/proposals/INS-PROP-1001/documents',
      {
        method: 'POST',
        token: adminToken,
        body: {
          category: 'PAN proof',
          fileName: 'client_pan.pdf',
          mimeType: 'application/pdf',
          fileBase64: `data:application/pdf;base64,${validPdfBytes.toString('base64')}`,
        },
      }
    );
    assert.equal(okUpload.status, 201);
    const panDoc = okUpload.data.proposal.documents.find((d) => d.category === 'PAN proof')!;
    assert.equal(panDoc.status, 'Uploaded');
    assert.equal(panDoc.hasFileData, true);

    // 3. Reviewer cannot view medical details, cannot download Medical report, and cannot export full PDF
    const revDetail = await srv.requestJson<{ proposal: InsuranceProposal }>(
      '/api/insurance/proposals/INS-PROP-1001',
      { token: reviewerToken }
    );
    assert.equal(revDetail.status, 200);
    assert.equal(revDetail.data.proposal.medicalDetails.restrictedAccess, true);
    assert.equal(revDetail.data.proposal.medicalDetails.heightCm, '');

    const revPdfAudit = await srv.requestJson('/api/insurance/proposals/INS-PROP-1001/audit-pdf', {
      method: 'POST',
      token: reviewerToken,
      body: { eventType: 'PDF Downloaded', format: 'original', blankMode: false },
    });
    assert.equal(revPdfAudit.status, 403);

    const medDoc = okUpload.data.proposal.documents.find((d) => d.category === 'Medical report')!;
    const revMedDoc = await srv.requestJson(
      `/api/insurance/proposals/INS-PROP-1001/documents/${medDoc.id}/file`,
      { token: reviewerToken }
    );
    assert.equal(revMedDoc.status, 403);
  } finally {
    await srv.close();
  }
});

test('Policy issuance creates InsurancePolicyRecord & Investment, and Follow-up creates Task Master item', async () => {
  const srv = await startInsuranceTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');

    // Follow-up syncs to Task Master
    const fuRes = await srv.requestJson<{ followUp: { id: string; linkedTaskId: string }; syncedTask: { id: string } }>(
      '/api/insurance/proposals/INS-PROP-1001/follow-ups',
      {
        method: 'POST',
        token: adminToken,
        body: {
          followUpType: 'Underwriting Follow-up',
          title: 'Verify medical underwriter query',
          dueDate: '2026-12-01',
          priority: 'High',
        },
      }
    );
    assert.equal(fuRes.status, 201);
    assert.ok(fuRes.data.syncedTask.id.startsWith('TSK-'));

    // Transition proposal INS-PROP-1001 to Policy Issued
    const issueRes = await srv.requestJson<{
      proposal: InsuranceProposal;
      issuedPolicy: { policyNumber: string; linkedInvestmentId: string };
    }>('/api/insurance/proposals/INS-PROP-1001/status', {
      method: 'POST',
      token: adminToken,
      body: {
        toStatus: 'Policy Issued',
        policyNumber: 'LIC-933-889911',
        remarks: 'Policy issued by branch office',
      },
    });
    assert.equal(issueRes.status, 200);
    assert.equal(issueRes.data.proposal.proposalDetails.proposalStatus, 'Policy Issued');
    assert.equal(issueRes.data.issuedPolicy.policyNumber, 'LIC-933-889911');

    const stateAfter = srv.db.loadState();
    assert.ok(
      stateAfter.investments.some((inv) => inv.folioOrPolicyNo === 'LIC-933-889911'),
      'Issued policy must appear in Investment Master'
    );
    assert.ok(
      stateAfter.tasks.some((t) => t.id === fuRes.data.syncedTask.id),
      'Follow-up task must appear in Task Master'
    );
  } finally {
    await srv.close();
  }
});

test('Dual PDF export engine produces valid PDF binaries for Original Style, Professional Proposal, and Blank Form', async () => {
  const srv = await startInsuranceTestServer();
  try {
    const proposals = srv.db.loadInsuranceProposals(true);
    const sample = proposals.find((p) => p.id === 'INS-PROP-1004') || proposals[0];

    for (const [format, blankMode] of [
      ['original', false],
      ['professional', false],
      ['original', true],
    ] as const) {
      const ab = generateInsuranceProposalPdfBytes(sample, {
        format,
        blankMode,
        maskSensitive: true,
        advisorName: 'Vikramaditya Mehta',
      });
      const bytes = new Uint8Array(ab);
      const header = Buffer.from(bytes.slice(0, 5)).toString('ascii');
      assert.equal(header, '%PDF-', `Expected valid PDF header for ${format} blank=${blankMode}`);
      assert.ok(bytes.length > 2000, 'Expected non-trivial PDF content');
    }
  } finally {
    await srv.close();
  }
});
