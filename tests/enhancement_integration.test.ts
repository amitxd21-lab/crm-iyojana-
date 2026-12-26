import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServerApp } from '../src/server/app.ts';
import { calculateRiskAssessment } from '../src/lib/riskAssessment.ts';
import { buildSipProposalScenarios } from '../src/lib/sipProposalEngine.ts';
import { buildWhatsAppClickToChatUrl, renderWhatsAppTemplate, WHATSAPP_TEMPLATES } from '../src/lib/whatsappTemplates.ts';

function startTestServer(options: { seedDemo?: boolean } = {}) {
  const { app, db } = createServerApp({ dbPath: ':memory:', seedDemo: options.seedDemo ?? false });
  const server = http.createServer(app);
  return new Promise<{ baseUrl: string; db: typeof db; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        db,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => {
              db.close();
              done();
            });
          }),
      });
    });
  });
}

async function getToken(baseUrl: string, employeeId: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ employeeId }),
  });
  const data = (await res.json()) as { token?: string };
  assert.ok(data.token, `Expected session token for ${employeeId}`);
  return data.token;
}

async function reqJson(baseUrl: string, path: string, init: RequestInit = {}, actorId = 'EMP-08') {
  const token = await getToken(baseUrl, actorId);
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

test('6-factor Risk Appetite Assessment scores accurately and enforces liquidity safety cap', () => {
  const conservative = calculateRiskAssessment({
    experience: 'exp_none',
    objective: 'obj_preserve',
    horizon: 'hor_short',
    fluctuation: 'flu_exit',
    liquidity: 'liq_high',
    commitments: 'com_heavy',
  });
  assert.equal(conservative.totalScore, 6);
  assert.equal(conservative.category, 'Conservative');

  const aggressive = calculateRiskAssessment({
    experience: 'exp_high',
    objective: 'obj_growth',
    horizon: 'hor_vlong',
    fluctuation: 'flu_add',
    liquidity: 'liq_minimal',
    commitments: 'com_minimal',
  });
  assert.equal(aggressive.totalScore, 24);
  assert.equal(aggressive.category, 'Aggressive');

  // High total score but short horizon + high liquidity => capped at Conservative
  const capped = calculateRiskAssessment({
    experience: 'exp_high',
    objective: 'obj_growth',
    horizon: 'hor_short',
    fluctuation: 'flu_add',
    liquidity: 'liq_high',
    commitments: 'com_minimal',
  });
  assert.equal(capped.category, 'Conservative');
  assert.match(capped.rationale, /capped at Conservative/i);
});

test('SIP scenario engine generates 3 risk-anchored illustrative non-guaranteed scenarios', () => {
  const cons = buildSipProposalScenarios(
    { lumpsum: 100000, monthlyBudget: 10000, stepUpPct: 0, durationYears: 10, targetCorpus: 2000000 },
    'Conservative'
  );
  const agg = buildSipProposalScenarios(
    { lumpsum: 100000, monthlyBudget: 10000, stepUpPct: 0, durationYears: 10, targetCorpus: 2000000 },
    'Aggressive'
  );
  assert.equal(cons.length, 3);
  assert.ok(cons[0].finalValue < cons[1].finalValue && cons[1].finalValue < cons[2].finalValue);
  assert.ok(agg[1].finalValue > cons[1].finalValue);
});

test('WhatsApp Click-to-Chat URL normalizes Indian phone numbers safely', () => {
  const msg = renderWhatsAppTemplate(WHATSAPP_TEMPLATES[0].body, {
    client: { fullName: 'Rohan Joshi' },
    advisorName: 'Devashree Naik',
  });
  assert.match(msg, /Rohan Joshi/);
  assert.match(msg, /Devashree Naik/);

  const url = buildWhatsAppClickToChatUrl('9876543210', msg);
  assert.ok(url?.startsWith('https://wa.me/919876543210?text='));
  assert.equal(buildWhatsAppClickToChatUrl('12345', msg), null);
});

test('Google Accounts preconfigures all 4 employee accounts with strict ownership & privacy', async () => {
  const srv = await startTestServer({ seedDemo: false });
  try {
    const adminView = await reqJson(srv.baseUrl, '/api/google-accounts', {}, 'EMP-08');
    assert.equal(adminView.status, 200);
    const emails = (adminView.body.accounts as Array<{ registeredEmail: string }>).map((a) => a.registeredEmail);
    assert.ok(emails.includes('amitadkhar123@gmail.com'));
    assert.ok(emails.includes('supriyaa@iyojana.com'));
    assert.ok(emails.includes('adityahirve95@gmail.com'));
    assert.ok(emails.includes('naikdevashree22@gmail.com'));

    // Advisor can see ONLY their own Google account metadata
    const advisorView = await reqJson(srv.baseUrl, '/api/google-accounts', {}, 'EMP-04');
    assert.equal(advisorView.status, 200);
    assert.equal(advisorView.body.accounts.length, 1);
    assert.equal(advisorView.body.accounts[0].registeredEmail, 'naikdevashree22@gmail.com');

    // Cross-employee update blocked
    const crossUpdate = await reqJson(
      srv.baseUrl,
      '/api/google-accounts/EMP-04/status',
      { method: 'POST', body: JSON.stringify({ gmailStatus: 'Connected', verifiedGoogleEmail: 'naikdevashree22@gmail.com' }) },
      'EMP-07'
    );
    assert.equal(crossUpdate.status, 403);

    // Email mismatch blocked even for owner
    const mismatch = await reqJson(
      srv.baseUrl,
      '/api/google-accounts/EMP-04/status',
      { method: 'POST', body: JSON.stringify({ gmailStatus: 'Connected', verifiedGoogleEmail: 'wrong@gmail.com' }) },
      'EMP-04'
    );
    assert.equal(mismatch.status, 403);

    // Admin cannot arbitrarily mark another employee Connected without OAuth verification
    const adminForge = await reqJson(
      srv.baseUrl,
      '/api/google-accounts/EMP-04/status',
      { method: 'POST', body: JSON.stringify({ gmailStatus: 'Connected', verifiedGoogleEmail: 'naikdevashree22@gmail.com' }) },
      'EMP-08'
    );
    assert.equal(adminForge.status, 403);

    // Create a client owned by EMP-04 so calendar link ownership checks pass
    const createdClient = await reqJson(
      srv.baseUrl,
      '/api/clients',
      {
        method: 'POST',
        body: JSON.stringify({
          fullName: 'Test Calendar Client',
          mobile: '9820012345',
          email: 'calclient@example.test',
          dob: '1990-05-15',
          segment: 'Retail',
          relationshipManagerId: 'EMP-04',
        }),
      },
      'EMP-04'
    );
    assert.equal(createdClient.status, 201);
    const clientId = createdClient.body.client.id as string;

    // Duplicate calendar birthday reminder prevented
    const link1 = await reqJson(
      srv.baseUrl,
      '/api/google-event-links',
      {
        method: 'POST',
        body: JSON.stringify({
          dedupeKey: `gcal-bday-EMP-04-${clientId}-2026`,
          googleEventId: 'evt-1',
          clientId,
          eventKind: 'birthday',
          summary: 'Birthday Reminder',
        }),
      },
      'EMP-04'
    );
    assert.equal(link1.status, 201);

    const dup = await reqJson(
      srv.baseUrl,
      '/api/google-event-links',
      {
        method: 'POST',
        body: JSON.stringify({
          dedupeKey: `gcal-bday-EMP-04-${clientId}-2026`,
          googleEventId: 'evt-2',
          clientId,
          eventKind: 'birthday',
          summary: 'Birthday Reminder Duplicate',
        }),
      },
      'EMP-04'
    );
    assert.equal(dup.status, 409);

    // Cross-advisor cannot link a calendar event to EMP-04's client
    const crossLink = await reqJson(
      srv.baseUrl,
      '/api/google-event-links',
      {
        method: 'POST',
        body: JSON.stringify({
          dedupeKey: `gcal-bday-EMP-07-${clientId}-2026`,
          googleEventId: 'evt-3',
          clientId,
          eventKind: 'birthday',
          summary: 'Unauthorized Cross Link',
        }),
      },
      'EMP-07'
    );
    assert.equal(crossLink.status, 403);

    // Privacy: Admin CANNOT read Devashree's private calendar event links
    const adminLinks = await reqJson(srv.baseUrl, '/api/google-event-links', {}, 'EMP-08');
    assert.equal(adminLinks.status, 200);
    assert.equal(adminLinks.body.links.length, 0);
  } finally {
    await srv.close();
  }
});

test('Risk Assessment and versioned SIP Proposal APIs persist and link to client profile', async () => {
  const srv = await startTestServer({ seedDemo: true });
  try {
    const stateRes = await reqJson(srv.baseUrl, '/api/state', {}, 'EMP-03');
    const firstClientId = stateRes.body.state.clients[0].id as string;

    const rskRes = await reqJson(
      srv.baseUrl,
      '/api/risk-assessments',
      {
        method: 'POST',
        body: JSON.stringify({
          clientId: firstClientId,
          selectedOptionByFactor: {
            experience: 'exp_moderate',
            objective: 'obj_balanced',
            horizon: 'hor_long',
            fluctuation: 'flu_hold',
            liquidity: 'liq_low',
            commitments: 'com_light',
          },
        }),
      },
      'EMP-03'
    );
    assert.equal(rskRes.status, 201);
    assert.equal(rskRes.body.assessment.category, 'Aggressive');
    assert.equal(rskRes.body.updatedClient.financial.riskProfile, 'Aggressive');

    const sipRes = await reqJson(
      srv.baseUrl,
      '/api/sip-proposals',
      {
        method: 'POST',
        body: JSON.stringify({
          clientId: firstClientId,
          title: 'Long Term Wealth Plan',
          objective: 'Wealth Creation',
          monthlyBudget: 25000,
          lumpsum: 200000,
          stepUpPct: 10,
          durationYears: 12,
          targetCorpus: 10000000,
        }),
      },
      'EMP-03'
    );
    assert.equal(sipRes.status, 201);
    assert.equal(sipRes.body.proposal.version, 1);
    assert.equal(sipRes.body.proposal.scenarios.length, 3);
    assert.equal(sipRes.body.proposal.riskAssessmentId, rskRes.body.assessment.id);

    const updRes = await reqJson(
      srv.baseUrl,
      `/api/sip-proposals/${sipRes.body.proposal.id}`,
      {
        method: 'PUT',
        body: JSON.stringify({ monthlyBudget: 35000, status: 'Shared' }),
      },
      'EMP-03'
    );
    assert.equal(updRes.status, 200);
    assert.equal(updRes.body.proposal.version, 2);
    assert.equal(updRes.body.proposal.status, 'Shared');
  } finally {
    await srv.close();
  }
});

test('Integrations status reports Click-to-Chat active without requiring optional external keys', async () => {
  const srv = await startTestServer({ seedDemo: false });
  try {
    const res = await reqJson(srv.baseUrl, '/api/integrations/status', {}, 'EMP-08');
    assert.equal(res.status, 200);
    assert.equal(res.body.whatsappClickToChatReady, true);
    assert.equal(typeof res.body.whatsappConfigured, 'boolean');
    assert.equal(typeof res.body.googleCalendarConfigured, 'boolean');
    assert.equal(typeof res.body.googleGmailConfigured, 'boolean');
  } finally {
    await srv.close();
  }
});
