import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServerApp } from '@/src/server/app';
import {
  calculateInflationAdjustedTarget,
  calculateLumpsumFutureValue,
  calculateRequiredMonthlySip,
  calculateRetirementCorpus,
  calculateSipFutureValue,
  classifyGoalByDuration,
  computeAIGoalPlan,
} from '@/src/lib/aiGoalPlanner';
import {
  buildUpcomingCelebrations,
  getNextAnnualOccurrence,
  renderCelebrationGreeting,
} from '@/src/lib/familyCelebrations';
import {
  detectMeetingRisks,
  generateAvailableMeetingSlots,
} from '@/src/lib/meetingRescheduling';
import {
  buildFortnightWindow,
  classifyTargetStatus,
  computeEmployeePeriodMetrics,
  generateFortnightlyReport,
} from '@/src/lib/employeePerformance';
import { getTodayISO_IST } from '@/src/lib/formatters';
import type { Client, CRMState, MeetingRescheduleRequest } from '@/src/types/crm';

async function startTestServer() {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOllama = process.env.OLLAMA_BASE_URL;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OLLAMA_BASE_URL;

  const { app, db } = createServerApp({ dbPath: ':memory:', seedDemo: true });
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

  async function getTokenFor(employeeId: string): Promise<string> {
    const res = await requestJson<{ token: string }>('/api/session', {
      method: 'POST',
      body: { employeeId },
    });
    assert.equal(res.status, 200);
    return res.data.token;
  }

  async function close() {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    db.close();
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevOllama !== undefined) process.env.OLLAMA_BASE_URL = prevOllama;
  }

  return { baseUrl, db, requestJson, getTokenFor, close };
}

test('Advanced 1: AI Goal Planner deterministic math, edge cases, 5 tiers & suitability warnings', () => {
  // Duration tiers
  assert.equal(classifyGoalByDuration(0.8, 'Wealth Creation').tier, 'Extra Short Term');
  assert.equal(classifyGoalByDuration(2.5, 'House Purchase').tier, 'Short Term');
  assert.equal(classifyGoalByDuration(5, "Children's Education").tier, 'Medium Term');
  assert.equal(classifyGoalByDuration(10, 'Wealth Creation').tier, 'Long Term');
  assert.equal(classifyGoalByDuration(6, 'Retirement Planning').tier, 'Retirement');
  assert.equal(classifyGoalByDuration(18, 'Wealth Creation').tier, 'Retirement');

  // 0% return safety & negative clamping
  assert.equal(calculateSipFutureValue(10000, 0, 2), 240000);
  assert.equal(calculateRequiredMonthlySip(120000, 0, 1), 10000);
  assert.equal(calculateLumpsumFutureValue(-5000, 12, 5), 0);
  assert.equal(calculateInflationAdjustedTarget(100000, 6, 0), 100000);

  // Retirement corpus check
  const ret = calculateRetirementCorpus({
    currentMonthlyExpenses: 100000,
    yearsToRetirement: 15,
    preRetirementInflationPct: 6,
    postRetirementYears: 25,
    postRetirementReturnPct: 8,
    postRetirementInflationPct: 5.5,
  });
  assert.ok(ret.monthlyExpenseAtRetirement > 200000);
  assert.ok(ret.requiredCorpus > ret.annualExpenseAtRetirement * 10);

  // Scenarios monotonic & suitability warnings
  const plan = computeAIGoalPlan({
    clientId: 'CL-2001',
    goalName: 'Child Higher Education',
    goalType: "Children's Education",
    currentAge: 38,
    targetAge: 48,
    presentCost: 2500000,
    inflationPct: 3, // triggers low inflation warning (>=5y)
    expectedReturnPct: 16, // triggers aggressive non-guaranteed return warning
    existingSavings: 200000,
    monthlyCapacity: 5000, // shortfall warning vs required SIP
    lumpsumAvailable: 0,
    liquidityRequirement: 'High (Within 1 yr)',
    dependentsCount: 2,
    riskProfile: 'Conservative', // conflicts with 10y Long Term
  });

  assert.equal(plan.goalTier, 'Long Term');
  assert.equal(plan.scenarios.length, 3);
  const [cons, mod, opt] = plan.scenarios;
  assert.ok(cons.projectedCorpus <= mod.projectedCorpus);
  assert.ok(mod.projectedCorpus <= opt.projectedCorpus);
  assert.ok(plan.suitabilityWarnings.length >= 3);
});

test('Advanced 2: AI Goal Planner persistence, goal linking, approval & delete API', async () => {
  const srv = await startTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const stateRes = await srv.requestJson<{ actor: unknown; state: CRMState }>('/api/state', {
      token: adminToken,
    });
    const clientId = stateRes.data.state.clients[0].id;

    const createRes = await srv.requestJson<{
      plan: { id: string; advisorApproved: boolean; goalTier: string };
      linkedGoalId?: string;
    }>('/api/ai-goal-plans', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId,
        goalName: 'Daughter MBA Fund',
        goalType: "Children's Education",
        currentAge: 40,
        targetAge: 46,
        presentCost: 3000000,
        inflationPct: 7,
        expectedReturnPct: 11,
        existingSavings: 500000,
        monthlyCapacity: 25000,
        lumpsumAvailable: 200000,
        liquidityRequirement: 'Low (3+ yrs)',
        dependentsCount: 2,
        riskProfile: 'Moderate',
        linkToFinancialGoals: true,
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.plan.goalTier, 'Medium Term');
    assert.equal(createRes.data.plan.advisorApproved, false);
    assert.ok(createRes.data.linkedGoalId);

    const approveRes = await srv.requestJson<{
      plan: { id: string; advisorApproved: boolean; advisorApprovedById: string };
    }>(`/api/ai-goal-plans/${createRes.data.plan.id}/approve`, {
      method: 'POST',
      token: adminToken,
      body: { advisorNotes: 'Approved after suitability review.' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.plan.advisorApproved, true);
    assert.equal(approveRes.data.plan.advisorApprovedById, 'EMP-03');

    const delRes = await srv.requestJson<{ deleted: boolean }>(
      `/api/ai-goal-plans/${createRes.data.plan.id}`,
      { method: 'DELETE', token: adminToken }
    );
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.deleted, true);
  } finally {
    await srv.close();
  }
});

test('Advanced 3: Family celebrations (Feb 29 leap year, missing anniversary) & honest comms dedupe/retry', async () => {
  // Leap year Feb 29 handling
  const nonLeap = getNextAnnualOccurrence('1992-02-29', '2026-02-20');
  assert.equal(nonLeap?.occurrenceDate, '2026-02-28');
  assert.equal(nonLeap?.daysUntil, 8);

  const leapYr = getNextAnnualOccurrence('1992-02-29', '2028-02-20');
  assert.equal(leapYr?.occurrenceDate, '2028-02-29');
  assert.equal(leapYr?.daysUntil, 9);

  const greeting = renderCelebrationGreeting({
    personName: 'Meera Kapoor',
    advisorName: 'Supriya Rajan Kubal',
    occasion: 'Birthday',
    occurrenceDate: '2026-02-28',
  });
  assert.ok(greeting.includes('Meera Kapoor'));
  assert.ok(greeting.includes('Supriya Rajan Kubal'));

  const srv = await startTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const stateRes = await srv.requestJson<{
      actor: unknown;
      state: CRMState;
    }>('/api/state', { token: adminToken });

    const client = stateRes.data.state.clients[0];
    const today = getTodayISO_IST();

    // Update client with extended Spouse family member (birthday today) and missing marriageAnniversary
    const updatedFamily = [
      {
        id: 'FAM-TEST-1',
        relationship: 'Spouse',
        fullName: 'Ananya Spouse',
        dob: `1990-${today.slice(5)}`,
        anniversaryDate: `2016-${today.slice(5)}`,
        occupation: 'Architect',
        gender: 'Female',
        email: 'ananya.spouse@example.in',
        financiallyDependent: false,
        linkedInsurancePolicyIds: ['POL-101'],
      },
    ];
    const putRes = await srv.requestJson<{
      client: Client;
    }>(`/api/clients/${client.id}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        ...client,
        marriageAnniversary: undefined, // missing primary anniversary handled safely
        familyMembers: updatedFamily,
      },
    });
    assert.equal(putRes.status, 200);
    assert.equal(putRes.data.client.familyMembers.length, 1);
    assert.equal(putRes.data.client.familyMembers[0].occupation, 'Architect');

    const celebrations = buildUpcomingCelebrations({
      clients: [putRes.data.client],
      employees: stateRes.data.state.employees,
      communicationLogs: [],
      todayISO: today,
      windowDays: 30,
    });
    assert.ok(celebrations.some((c) => c.personName === 'Ananya Spouse' && c.occasion === 'Birthday'));
    assert.ok(celebrations.some((c) => c.personName === 'Ananya Spouse' && c.occasion === 'Marriage Anniversary'));

    // Honest provider communication logging + duplicate dedupeKey guard + retry
    const dedupeKey = `bday:${client.id}:FAM-TEST-1:${today.slice(0, 4)}`;
    const com1 = await srv.requestJson<{
      communicationLog: { id: string; deliveryStatus: string; providerConfigured: boolean; retryCount: number };
    }>('/api/communications', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId: client.id,
        familyMemberId: 'FAM-TEST-1',
        category: 'Birthday Greeting',
        channel: 'WhatsApp',
        recipientName: 'Ananya Spouse',
        recipientContact: '9820012345',
        messageBody: 'Happy Birthday!',
        dedupeKey,
      },
    });
    assert.equal(com1.status, 201);
    assert.equal(com1.data.communicationLog.deliveryStatus, 'Demo Logged');
    assert.equal(com1.data.communicationLog.providerConfigured, false);

    // Duplicate blocked with 409
    const comDup = await srv.requestJson('/api/communications', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId: client.id,
        category: 'Birthday Greeting',
        channel: 'WhatsApp',
        recipientName: 'Ananya Spouse',
        recipientContact: '9820012345',
        messageBody: 'Happy Birthday!',
        dedupeKey,
      },
    });
    assert.equal(comDup.status, 409);

    // Retry increments retryCount honestly
    const retryRes = await srv.requestJson<{
      communicationLog: { retryCount: number; deliveryStatus: string };
    }>(`/api/communications/${com1.data.communicationLog.id}/retry`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.data.communicationLog.retryCount, 1);
    assert.equal(retryRes.data.communicationLog.deliveryStatus, 'Demo Logged');
  } finally {
    await srv.close();
  }
});

test('Advanced 4: Intelligent meeting risk detection, >=3 slots, public portal PII check, single-use, expiry & double-booking', async () => {
  // Risk detection: past end + grace -> At Risk (NEVER Missed), plus overlap
  const evaluated = detectMeetingRisks({
    meetings: [
      {
        id: 'M1',
        title: 'Review 1',
        clientId: 'CL-2001',
        advisorId: 'EMP-03',
        meetingDate: '2026-01-10',
        startTime: '10:00',
        endTime: '10:45',
        durationMinutes: 45,
        mode: 'Video Call',
        purpose: 'Review',
        status: 'Scheduled',
        clientConfirmed: false,
        gracePeriodMinutes: 15,
        riskFlagged: false,
        riskReasons: [],
        googleCalendarSyncStatus: 'Not Configured',
        createdById: 'EMP-03',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'M2',
        title: 'Review 2',
        clientId: 'CL-2002',
        advisorId: 'EMP-03',
        meetingDate: '2026-01-10',
        startTime: '10:30',
        endTime: '11:15',
        durationMinutes: 45,
        mode: 'Phone Call',
        purpose: 'Review',
        status: 'Scheduled',
        clientConfirmed: true,
        gracePeriodMinutes: 15,
        riskFlagged: false,
        riskReasons: [],
        googleCalendarSyncStatus: 'Not Configured',
        createdById: 'EMP-03',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    now: new Date('2026-01-10T06:00:00Z'), // 11:30 IST
  });
  assert.equal(evaluated[0].status, 'At Risk');
  assert.ok(evaluated[0].riskReasons.some((r) => r.includes('Overlaps with M2')));
  assert.notEqual(evaluated[0].status, 'Missed');

  const slots = generateAvailableMeetingSlots({
    advisorId: 'EMP-03',
    durationMinutes: 45,
    existingMeetings: evaluated,
    fromDateISO: '2026-01-10',
    desiredCount: 4,
  });
  assert.ok(slots.length >= 3);

  // Full backend public portal workflow
  const srv = await startTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const stateRes = await srv.requestJson<{ actor: unknown; state: CRMState }>('/api/state', {
      token: adminToken,
    });
    const clientId = stateRes.data.state.clients[0].id;
    const today = getTodayISO_IST();

    const mtgRes = await srv.requestJson<{ meeting: { id: string } }>('/api/meetings', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId,
        advisorId: 'EMP-03',
        title: 'Annual Financial Plan Review',
        meetingDate: today,
        startTime: '10:00',
        endTime: '10:45',
        durationMinutes: 45,
        mode: 'Video Call',
        status: 'At Risk',
      },
    });
    assert.equal(mtgRes.status, 201);
    const meetingId = mtgRes.data.meeting.id;

    const reqRes = await srv.requestJson<{
      rescheduleRequest: { id: string; token: string; proposedSlots: Array<{ slotId: string; date: string; startTime: string; endTime: string }> };
      meeting: { status: string };
      communicationLog: { deliveryStatus: string };
    }>(`/api/meetings/${meetingId}/request-reschedule`, {
      method: 'POST',
      token: adminToken,
      body: { channel: 'WhatsApp' },
    });
    assert.equal(reqRes.status, 201);
    assert.equal(reqRes.data.meeting.status, 'Rescheduling Requested');
    assert.equal(reqRes.data.communicationLog.deliveryStatus, 'Demo Logged');
    assert.ok(reqRes.data.rescheduleRequest.proposedSlots.length >= 3);

    const token = reqRes.data.rescheduleRequest.token;

    // Unauthenticated GET — must expose NO sensitive client PII/financials
    const pubGet = await srv.requestJson<Record<string, unknown>>(`/api/public/reschedule/${token}`);
    assert.equal(pubGet.status, 200);
    assert.ok(pubGet.data.clientName);
    assert.ok(pubGet.data.advisorName);
    assert.equal(pubGet.data.panMasked, undefined);
    assert.equal(pubGet.data.mobile, undefined);
    assert.equal(pubGet.data.email, undefined);
    assert.equal(pubGet.data.investments, undefined);

    // Double-booking test on slot[1]: book another meeting for EMP-03 at slot[1] first
    const conflictSlot = reqRes.data.rescheduleRequest.proposedSlots[1];
    await srv.requestJson('/api/meetings', {
      method: 'POST',
      token: adminToken,
      body: {
        clientId,
        advisorId: 'EMP-03',
        title: 'Sudden Urgent Call',
        meetingDate: conflictSlot.date,
        startTime: conflictSlot.startTime,
        endTime: conflictSlot.endTime,
        durationMinutes: 45,
        status: 'Confirmed',
        clientConfirmed: true,
      },
    });

    const conflictPost = await srv.requestJson(`/api/public/reschedule/${token}`, {
      method: 'POST',
      body: { slotId: conflictSlot.slotId },
    });
    assert.equal(conflictPost.status, 409);

    // Confirm valid non-conflicting slot[0]
    const goodSlot = reqRes.data.rescheduleRequest.proposedSlots[0];
    const pubPost = await srv.requestJson<{
      confirmed: boolean;
      status: string;
      selectedSlot: { slotId: string; date: string; startTime: string; endTime: string };
    }>(`/api/public/reschedule/${token}`, {
      method: 'POST',
      body: { slotId: goodSlot.slotId, clientRemarks: 'Confirmed via mobile' },
    });
    assert.equal(pubPost.status, 200);
    assert.equal(pubPost.data.confirmed, true);
    assert.equal(pubPost.data.status, 'Confirmed');
    assert.equal(pubPost.data.selectedSlot.slotId, goodSlot.slotId);

    const afterState = await srv.requestJson<{ actor: unknown; state: CRMState }>('/api/state', {
      token: adminToken,
    });
    const updatedMtg = afterState.data.state.meetings?.find((m) => m.id === meetingId);
    assert.ok(updatedMtg);
    assert.equal(updatedMtg.status, 'Rescheduled');
    assert.equal(updatedMtg.clientConfirmed, true);
    assert.equal(updatedMtg.meetingDate, goodSlot.date);
    assert.equal(updatedMtg.startTime, goodSlot.startTime);

    // Single-use token replay rejected with 410
    const replayPost = await srv.requestJson(`/api/public/reschedule/${token}`, {
      method: 'POST',
      body: { slotId: goodSlot.slotId },
    });
    assert.equal(replayPost.status, 410);

    // Expired token rejected with 410
    const expReqRes = await srv.requestJson<{
      rescheduleRequest: MeetingRescheduleRequest;
    }>(`/api/meetings/${meetingId}/request-reschedule`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(expReqRes.status, 201);
    srv.db.withTransaction(() => {
      srv.db.upsertRescheduleRequestTx({
        ...expReqRes.data.rescheduleRequest,
        status: 'Pending Client Selection',
        expiresAt: '2020-01-01T00:00:00.000Z',
      });
    });
    const expiredPost = await srv.requestJson(
      `/api/public/reschedule/${expReqRes.data.rescheduleRequest.token}`,
      {
        method: 'POST',
        body: { slotId: expReqRes.data.rescheduleRequest.proposedSlots[0].slotId },
      }
    );
    assert.equal(expiredPost.status, 410);
  } finally {
    await srv.close();
  }
});

test('Advanced 5: Separated Employee KPIs, Targets, Fortnightly Windows, RBAC & AI Assistant §8 queries', async () => {
  // Fortnight windows
  const w1 = buildFortnightWindow({ mode: 'first_half', monthYYYYMM: '2026-03', todayISO: '2026-03-10' });
  assert.equal(w1.periodStart, '2026-03-01');
  assert.equal(w1.periodEnd, '2026-03-15');
  assert.equal(w1.previousPeriodStart, '2026-02-16');
  assert.equal(w1.previousPeriodEnd, '2026-02-28');
  assert.ok(w1.normalizedNote);

  const w2 = buildFortnightWindow({ mode: 'second_half', monthYYYYMM: '2026-04', todayISO: '2026-04-20' });
  assert.equal(w2.periodStart, '2026-04-16');
  assert.equal(w2.periodEnd, '2026-04-30');
  assert.equal(w2.previousPeriodStart, '2026-04-01');
  assert.equal(w2.previousPeriodEnd, '2026-04-15');

  const w3 = buildFortnightWindow({ mode: 'custom_14_day', customStartISO: '2026-05-01', todayISO: '2026-05-15' });
  assert.equal(w3.periodStart, '2026-05-01');
  assert.equal(w3.periodEnd, '2026-05-14');

  // Target status classification thresholds
  assert.equal(classifyTargetStatus(0, 0), 'Not Started');
  assert.equal(classifyTargetStatus(30, 300), 'Needs Attention');
  assert.equal(classifyTargetStatus(65, 650), 'In Progress');
  assert.equal(classifyTargetStatus(90, 900), 'Near Target');
  assert.equal(classifyTargetStatus(100, 1000), 'Achieved');
  assert.equal(classifyTargetStatus(125, 1250), 'Exceeded');

  const srv = await startTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const adityaToken = await srv.getTokenFor('EMP-07');
    const stateRes = await srv.requestJson<{ actor: unknown; state: CRMState }>('/api/state', {
      token: adminToken,
    });
    const fullState = stateRes.data.state;
    const today = getTodayISO_IST();

    // Attribution % separation check
    const m100 = computeEmployeePeriodMetrics({
      state: fullState,
      employeeId: 'ALL',
      periodStart: '2020-01-01',
      periodEnd: '2030-12-31',
      todayISO: today,
      attributionPct: 100,
    });
    const m50 = computeEmployeePeriodMetrics({
      state: fullState,
      employeeId: 'EMP-03',
      periodStart: '2020-01-01',
      periodEnd: '2030-12-31',
      todayISO: today,
      attributionPct: 50,
    });
    assert.ok(m100.totalAumManaged > 0);
    assert.ok(m50.recognizedRevenue >= 0);

    // "New Activity" when prior fortnight has zero and current has > 0
    const fnFuture = generateFortnightlyReport({
      state: fullState,
      employeeId: 'ALL',
      mode: 'first_half',
      monthYYYYMM: today.slice(0, 7),
      todayISO: today,
      generatedById: 'EMP-03',
    });
    assert.ok(fnFuture.rows.some((r) => r.parameter === 'Recognized Company Revenue'));
    assert.ok(fnFuture.rows.some((r) => r.parameter === 'Insurance Premium Mobilized'));

    // RBAC: Advisor blocked from target creation (403) and peer/ALL fortnightly report (403)
    const advTargetDeny = await srv.requestJson('/api/targets', {
      method: 'POST',
      token: adityaToken,
      body: {
        employeeId: 'EMP-07',
        kpiCategory: 'Revenue',
        kpiName: 'Recognized Revenue',
        targetValue: 200000,
      },
    });
    assert.equal(advTargetDeny.status, 403);

    const advConsolidatedDeny = await srv.requestJson('/api/reports/fortnightly/generate', {
      method: 'POST',
      token: adityaToken,
      body: { employeeId: 'ALL', mode: 'first_half' },
    });
    assert.equal(advConsolidatedDeny.status, 403);

    const advSelfAllow = await srv.requestJson('/api/reports/fortnightly/generate', {
      method: 'POST',
      token: adityaToken,
      body: { employeeId: 'EMP-07', mode: 'first_half' },
    });
    assert.equal(advSelfAllow.status, 201);

    // Admin creates target + consolidated fortnightly report
    const adminTgt = await srv.requestJson<{ target: { id: string } }>('/api/targets', {
      method: 'POST',
      token: adminToken,
      body: {
        employeeId: 'EMP-07',
        periodType: 'Monthly',
        kpiCategory: 'Investment Business',
        kpiName: 'Fresh + Additional Investment Inflows',
        unit: 'INR',
        targetValue: 1500000,
        attributionPct: 100,
      },
    });
    assert.equal(adminTgt.status, 201);

    const adminAllReport = await srv.requestJson<{ report: { employeeId: string } }>(
      '/api/reports/fortnightly/generate',
      {
        method: 'POST',
        token: adminToken,
        body: { employeeId: 'ALL', mode: 'second_half' },
      }
    );
    assert.equal(adminAllReport.status, 201);
    assert.equal(adminAllReport.data.report.employeeId, 'ALL');

    // AI Assistant §8 queries & RBAC + confirmation gate
    const qPrompts = [
      'Show goals due within 3 years',
      'What is the projected SIP needed for client goal?',
      'Which family birthdays and anniversaries are coming up?',
      'Check available slots for client meeting',
      'Show pending account openings',
      'Show overdue follow-ups',
      "Show this month's investment business",
      'Show consolidated management report',
    ];
    for (const prompt of qPrompts) {
      const aiRes = await srv.requestJson<{ answer: string }>('/api/ai/agent', {
        method: 'POST',
        token: adminToken,
        body: { prompt },
      });
      assert.equal(aiRes.status, 200);
      assert.ok(aiRes.data.answer.length > 10);
    }

    // Advisor asking for consolidated management report is restricted honestly
    const advAiConsolidated = await srv.requestJson<{ answer: string; complianceNote?: string }>(
      '/api/ai/agent',
      {
        method: 'POST',
        token: adityaToken,
        body: { prompt: 'Generate consolidated management fortnightly report for all employees' },
      }
    );
    assert.equal(advAiConsolidated.status, 200);
    assert.ok(
      advAiConsolidated.data.answer.toLowerCase().includes('restricted') ||
        Boolean(advAiConsolidated.data.complianceNote)
    );

    // Confirmation-gated create_meeting_reschedule
    const state2 = await srv.requestJson<{ actor: unknown; state: CRMState }>('/api/state', {
      token: adminToken,
    });
    const mtgId = state2.data.state.meetings?.[0]?.id;
    assert.ok(mtgId);

    const unconfirmedExec = await srv.requestJson('/api/ai/execute', {
      method: 'POST',
      token: adminToken,
      body: {
        actionType: 'create_meeting_reschedule',
        payload: { meetingId: mtgId },
        confirmExecute: false,
      },
    });
    assert.equal(unconfirmedExec.status, 400);

    const confirmedExec = await srv.requestJson<{ executed: boolean; summary: string }>(
      '/api/ai/execute',
      {
        method: 'POST',
        token: adminToken,
        body: {
          actionType: 'create_meeting_reschedule',
          payload: { meetingId: mtgId },
          confirmExecute: true,
        },
      }
    );
    assert.equal(confirmedExec.status, 200);
    assert.equal(confirmedExec.data.executed, true);
    assert.ok(confirmedExec.data.summary.includes('/reschedule/'));
  } finally {
    await srv.close();
  }
});
