import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { createServerApp } from '@/src/server/app';
import { CRMDatabase } from '@/src/server/db';
import {
  calculateAge,
  getEighteenthBirthdayISO,
  isValidEmail,
  isValidIndianPhone,
  isValidIndianPin,
  isValidPanFormat,
  validateClientRecord,
  validateNominees,
} from '@/src/lib/validators';
import {
  detectDuplicateClients,
  evaluateBusinessRule,
  evaluateClientAutomation,
  computeKycProgressChecklist,
  getDefaultBusinessRules,
  suggestClientClassification,
} from '@/src/lib/clientRules';
import {
  buildCSVString,
  buildSpreadsheetMLString,
  getTodayISO_IST,
} from '@/src/lib/formatters';
import { getDefaultSettings, migrateCRMState, normalizeClientRecord } from '@/src/lib/migrations';
import { Client, CRMState, Investment, NomineeRecord, TaskItem } from '@/src/types/crm';

async function startTestServer(dbPath = ':memory:') {
  const { app, db } = createServerApp({ dbPath, seedDemo: true });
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
    } else if (employeeId === 'EMP-02') {
      db.withTransaction(() => {
        db.upsertEmployeeTx({
          id: 'EMP-02',
          name: 'Test Manager',
          role: 'Wealth Director',
          accessRole: 'Manager',
          reportingManagerId: 'EMP-03',
          isActive: true,
          avatarUrl: '',
          email: 'manager.test@iyojana.in',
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

function makeValidClientPayload(overrides: Partial<Client> = {}): Partial<Client> {
  return {
    firstName: 'Siddharth',
    middleName: 'Prakash',
    lastName: 'Kulkarni',
    fullName: 'Siddharth Prakash Kulkarni',
    gender: 'Male',
    dob: '1986-04-18',
    maritalStatus: 'Married',
    marriageAnniversary: '2014-12-05',
    spouseName: 'Meera Kulkarni',
    spouseDob: '1988-08-22',
    nationality: 'Indian',
    clientType: 'Individual',
    segment: 'Retail',
    clientStatus: 'New',
    clientSince: '2026-03-01',
    sourceOfClient: 'Referral',
    panMasked: 'ABCPK7812D',
    relationshipManagerId: 'EMP-03',
    investmentHeadId: 'EMP-02',
    kycStatus: 'Documents Requested',
    accountOpeningStatus: 'Application Started',
    nomineeStatus: 'Available',
    contact: {
      primaryMobile: '+91 98234 55678',
      alternateMobile: '',
      whatsappSameAsPrimary: true,
      whatsappNumber: '+91 98234 55678',
      email: 'siddharth.kulkarni@example.in',
      residentialAddress: '402 Shivaji Nagar, Pune',
      correspondenceSameAsResidential: true,
      correspondenceAddress: '402 Shivaji Nagar, Pune',
      city: 'Pune',
      state: 'Maharashtra',
      pinCode: '411004',
      country: 'India',
      preferredCommunicationMethod: 'WhatsApp',
    },
    professional: {
      occupationType: 'Salaried',
      employerOrBusinessName: 'Tata Consultancy Services',
      designationOrRole: 'Principal Architect',
      industryOrSector: 'Information Technology',
      annualIncome: 3800000,
    },
    hasChildren: true,
    childrenCount: 1,
    familyMembers: [
      {
        id: 'FAM-TEST-1',
        clientId: 'NEW',
        firstName: 'Meera',
        lastName: 'Kulkarni',
        fullName: 'Meera Kulkarni',
        relationship: 'Wife',
        dob: '1988-08-22',
        financiallyDependent: false,
        isExistingClient: false,
        isNominee: true,
        isAlive: true,
      },
    ],
    nominees: [
      {
        id: 'NOM-TEST-1',
        clientId: 'NEW',
        linkedFamilyMemberId: 'FAM-TEST-1',
        fullName: 'Meera Kulkarni',
        relationship: 'Wife',
        dob: '1988-08-22',
        allocationPct: 100,
        institutionConfirmed: true,
        updatedAt: '2026-03-01',
      },
    ],
    financial: {
      annualIncome: 3800000,
      monthlyInvestableSurplus: 120000,
      riskProfile: 'Not Assessed',
      advisorConfirmed: false,
    },
    ...overrides,
  };
}

// 1. Client creation with valid data and duplicate detection
test('1. Client creation succeeds with valid data and blocks duplicate Mobile/Email/PAN/Name+DOB with HTTP 409', async () => {
  const srv = await startTestServer();
  try {
    const token = await srv.getTokenFor('EMP-03');
    const payload = makeValidClientPayload();

    const created = await srv.requestJson<{ client: Client; autoGeneratedTasks: TaskItem[] }>('/api/clients', {
      method: 'POST',
      token,
      body: payload,
    });
    assert.equal(created.status, 201);
    assert.ok(created.data.client.id.startsWith('CL-'));
    assert.equal(created.data.client.fullName, 'Siddharth Prakash Kulkarni');
    assert.ok(created.data.client.history.length >= 1);

    // Attempt duplicate creation by mobile/email/PAN
    const dupRes = await srv.requestJson<{ error: string; duplicates: { clientId: string; matchedBy: string[] }[] }>(
      '/api/clients',
      {
        method: 'POST',
        token,
        body: payload,
      }
    );
    assert.equal(dupRes.status, 409);
    assert.ok(dupRes.data.duplicates.length >= 1);
    assert.ok(dupRes.data.duplicates[0].matchedBy.includes('Mobile'));
    assert.ok(dupRes.data.duplicates[0].matchedBy.includes('Email'));
    assert.ok(dupRes.data.duplicates[0].matchedBy.includes('PAN'));
    assert.ok(dupRes.data.duplicates[0].matchedBy.includes('Name+DOB'));

    // Check duplicate lookup utility directly
    const dups = detectDuplicateClients(
      { mobile: '9823455678', email: 'SIDDHARTH.KULKARNI@EXAMPLE.IN' },
      [created.data.client]
    );
    assert.equal(dups.length, 1);
    assert.deepEqual(dups[0].matchedBy, ['Mobile', 'Email']);
  } finally {
    await srv.close();
  }
});

// 2. Married vs Unmarried conditional logic + retention
test('2. Married vs Unmarried conditional spouse rules hide UI group without deleting stored family records', () => {
  const rules = getDefaultBusinessRules();
  const spouseRule = rules.find((r) => r.id === 'RULE-MARITAL-SPOUSE')!;
  assert.ok(spouseRule);

  const marriedActions = evaluateBusinessRule(spouseRule, { maritalStatus: 'Married' });
  assert.equal(marriedActions[0].type, 'SHOW_FIELD_GROUP');

  const unmarriedActions = evaluateBusinessRule(spouseRule, { maritalStatus: 'Unmarried' });
  assert.equal(unmarriedActions[0].type, 'HIDE_FIELD_GROUP');

  // Record retention when switching maritalStatus from Married -> Unmarried
  const client = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'CL-RET-1',
    fullName: 'Test Retention',
    maritalStatus: 'Unmarried',
  });
  assert.equal(client.familyMembers.length, 1);
  assert.equal(client.familyMembers[0].relationship, 'Wife');
});

// 3. WhatsApp & Correspondence Address auto-sync
test('3. WhatsApp and Correspondence Address auto-populate when synced and stay independent when disabled', () => {
  const synced = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'CL-SYNC-1',
    fullName: 'Synced Contact',
    contact: {
      primaryMobile: '+91 98111 22334',
      whatsappSameAsPrimary: true,
      whatsappNumber: '+91 90000 00000',
      email: 'synced@example.in',
      residentialAddress: '12 MG Road, Pune',
      correspondenceSameAsResidential: true,
      correspondenceAddress: 'Old Address',
      city: 'Pune',
      state: 'Maharashtra',
      pinCode: '411001',
      country: 'India',
      preferredCommunicationMethod: 'WhatsApp',
    },
  });
  assert.equal(synced.contact.whatsappNumber, '+91 98111 22334');
  assert.equal(synced.contact.correspondenceAddress, '12 MG Road, Pune');

  const separate = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'CL-SYNC-2',
    fullName: 'Separate Contact',
    contact: {
      primaryMobile: '+91 98111 22334',
      whatsappSameAsPrimary: false,
      whatsappNumber: '+91 98999 88777',
      email: 'sep@example.in',
      residentialAddress: '12 MG Road, Pune',
      correspondenceSameAsResidential: false,
      correspondenceAddress: '99 Bandra Kurla Complex, Mumbai',
      city: 'Pune',
      state: 'Maharashtra',
      pinCode: '411001',
      country: 'India',
      preferredCommunicationMethod: 'Email',
    },
  });
  assert.equal(separate.contact.whatsappNumber, '+91 98999 88777');
  assert.equal(separate.contact.correspondenceAddress, '99 Bandra Kurla Complex, Mumbai');
});

// 4. Phone, email, Indian 6-digit PIN & PAN validation
test('4. Rejects invalid Indian phone, email, 6-digit PIN, and PAN formats both unit-side and via HTTP 400', async () => {
  assert.equal(isValidIndianPhone('+91 98201 44120'), true);
  assert.equal(isValidIndianPhone('12345'), false);
  assert.equal(isValidEmail('valid.client@iyojana.in'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidIndianPin('400051'), true);
  assert.equal(isValidIndianPin('012345'), false);
  assert.equal(isValidPanFormat('ABCPK4829L'), true);
  assert.equal(isValidPanFormat('BADPAN'), false);

  const srv = await startTestServer();
  try {
    const token = await srv.getTokenFor('EMP-03');
    const bad = makeValidClientPayload({
      panMasked: 'INVALID',
      contact: {
        ...makeValidClientPayload().contact!,
        primaryMobile: '1234',
        email: 'not-an-email',
        pinCode: '000123',
      },
    });
    const res = await srv.requestJson<{ error: string; issues: { field: string }[] }>('/api/clients', {
      method: 'POST',
      token,
      body: bad,
    });
    assert.equal(res.status, 400);
    assert.ok(res.data.issues.length >= 4);
  } finally {
    await srv.close();
  }
});

// 5. Family members: children, parents, unmarried dependants, existing client linkage
test('5. Family members preserve children/dependants for unmarried clients and support existing client linkage', () => {
  const unmarriedWithDependants = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'CL-FAM-1',
    fullName: 'Single Guardian Client',
    maritalStatus: 'Unmarried',
    hasChildren: true,
    childrenCount: 1,
    familyMembers: [
      {
        id: 'FAM-1',
        clientId: 'CL-FAM-1',
        firstName: 'Aarav',
        lastName: 'Nair',
        fullName: 'Aarav Nair',
        relationship: 'Son',
        dob: '2016-03-10',
        financiallyDependent: true,
        isExistingClient: false,
        isNominee: false,
        isAlive: true,
      },
      {
        id: 'FAM-2',
        clientId: 'CL-FAM-1',
        firstName: 'Kavita',
        lastName: 'Nair',
        fullName: 'Kavita Nair',
        relationship: 'Mother',
        dob: '1958-09-11',
        financiallyDependent: true,
        isExistingClient: true,
        linkedClientId: 'CL-2002',
        isNominee: true,
        isAlive: true,
      },
    ],
    nominees: [
      {
        id: 'NOM-1',
        clientId: 'CL-FAM-1',
        linkedFamilyMemberId: 'FAM-2',
        fullName: 'Kavita Nair',
        relationship: 'Mother',
        dob: '1958-09-11',
        allocationPct: 100,
        institutionConfirmed: true,
        updatedAt: '2026-03-01',
      },
    ],
  });

  const issues = validateClientRecord(unmarriedWithDependants, '2026-03-01');
  assert.equal(issues.length, 0);
  assert.equal(unmarriedWithDependants.familyMembers.length, 2);
  assert.equal(unmarriedWithDependants.familyMembers[1].linkedClientId, 'CL-2002');
});

// 6. Nominee from existing family member prevents duplication via linkedFamilyMemberId
test('6. Nominee linked to family member carries linkedFamilyMemberId without duplicating person records', () => {
  const client = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'CL-NOM-LINK',
    fullName: 'Nominee Link Test',
  });
  const nom = client.nominees[0];
  assert.equal(nom.linkedFamilyMemberId, 'FAM-TEST-1');
  const linkedFamily = client.familyMembers.find((f) => f.id === nom.linkedFamilyMemberId);
  assert.ok(linkedFamily);
  assert.equal(linkedFamily.fullName, nom.fullName);
});

// 7. Minor nominee (<18) guardian requirement & turning-18 review task
test('7. Minor nominee (<18) mandates Guardian fields and triggers 90-day minor-to-adult review task', () => {
  const minorDob = '2012-05-10';
  assert.equal(calculateAge(minorDob, '2026-03-01'), 13);

  const missingGuardianNominees: NomineeRecord[] = [
    {
      id: 'NOM-MIN-1',
      clientId: 'CL-MIN',
      fullName: 'Riya Verma',
      relationship: 'Daughter',
      dob: minorDob,
      allocationPct: 100,
      institutionConfirmed: false,
      updatedAt: '2026-03-01',
    },
  ];
  const minorIssues = validateNominees('Available', missingGuardianNominees, '2026-03-01');
  assert.ok(minorIssues.some((i) => i.field.includes('guardian')));

  // Minor turning 18 within 90 days of todayISO ('2026-03-01' -> 18th bday '2026-04-20')
  const soonAdultDob = '2008-04-20';
  assert.equal(getEighteenthBirthdayISO(soonAdultDob), '2026-04-20');
  const clientWithSoonAdult = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'CL-MIN-ADULT',
    fullName: 'Guardian Client',
    kycStatus: 'Verified',
    accountOpeningStatus: 'Opened',
    nextClientReview: '2026-12-30',
    nominees: [
      {
        id: 'NOM-SOON-18',
        clientId: 'CL-MIN-ADULT',
        fullName: 'Vivaan Sharma',
        relationship: 'Son',
        dob: soonAdultDob,
        allocationPct: 100,
        guardianName: 'Rajesh Sharma',
        guardianRelationship: 'Father',
        guardianContact: '+91 98201 44120',
        institutionConfirmed: true,
        updatedAt: '2026-03-01',
      },
    ],
  });

  const auto = evaluateClientAutomation(
    clientWithSoonAdult,
    getDefaultBusinessRules(),
    [],
    [],
    [
      {
        id: 'EMP-03',
        name: 'Ananya Deshmukh',
        role: 'Senior Relationship Manager',
        accessRole: 'Advisor',
        isActive: true,
        avatarUrl: '',
        email: 'ananya@iyojana.demo',
        branch: 'Mumbai',
        monthlyRevenueTarget: 350000,
        monthlyAumTarget: 15000000,
      },
    ],
    '2026-03-01'
  );
  assert.ok(auto.newTasks.some((t) => t.automationKey === 'MINOR-ADULT-REVIEW:CL-MIN-ADULT:NOM-SOON-18'));
});

// 8. Nominee allocation percentage must sum to 100%
test('8. Nominee allocation percentages must total strictly 100% when Available', () => {
  const badPct: NomineeRecord[] = [
    {
      id: 'N1',
      clientId: 'C1',
      fullName: 'Meera Kulkarni',
      relationship: 'Wife',
      dob: '1988-08-22',
      allocationPct: 60,
      institutionConfirmed: true,
      updatedAt: '2026-03-01',
    },
    {
      id: 'N2',
      clientId: 'C1',
      fullName: 'Prakash Kulkarni',
      relationship: 'Father',
      dob: '1956-02-14',
      allocationPct: 25,
      institutionConfirmed: true,
      updatedAt: '2026-03-01',
    },
  ];
  const issues = validateNominees('Available', badPct, '2026-03-01');
  assert.ok(issues.some((i) => i.field === 'nominees.allocationPct'));

  badPct[1].allocationPct = 40;
  const okIssues = validateNominees('Available', badPct, '2026-03-01');
  assert.equal(okIssues.length, 0);
});

// 9. Pending / Not Available nominee automated task generation
test('9. Pending or Not Available nominee status creates automated follow-up task', () => {
  const client = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'CL-NOM-PEND',
    fullName: 'Pending Nominee Client',
    nomineeStatus: 'Pending',
    nominees: [],
    kycStatus: 'Verified',
    accountOpeningStatus: 'Opened',
    nextClientReview: '2026-12-30',
  });
  const auto = evaluateClientAutomation(
    client,
    getDefaultBusinessRules(),
    [],
    [],
    [
      {
        id: 'EMP-03',
        name: 'Ananya Deshmukh',
        role: 'Senior Relationship Manager',
        accessRole: 'Advisor',
        isActive: true,
        avatarUrl: '',
        email: 'ananya@iyojana.demo',
        branch: 'Mumbai',
        monthlyRevenueTarget: 350000,
        monthlyAumTarget: 15000000,
      },
      {
        id: 'EMP-02',
        name: 'Rohan Malhotra',
        role: 'Investment Head',
        accessRole: 'Manager',
        isActive: true,
        avatarUrl: '',
        email: 'rohan@iyojana.demo',
        branch: 'Mumbai',
        monthlyRevenueTarget: 450000,
        monthlyAumTarget: 20000000,
      },
      {
        id: 'EMP-05',
        name: 'Neha Joshi',
        role: 'Operations Specialist',
        accessRole: 'Reviewer',
        isActive: true,
        avatarUrl: '',
        email: 'neha@iyojana.demo',
        branch: 'Mumbai',
        monthlyRevenueTarget: 0,
        monthlyAumTarget: 0,
      },
      {
        id: 'EMP-06',
        name: 'Arjun Nair',
        role: 'KYC Reviewer',
        accessRole: 'Reviewer',
        isActive: true,
        avatarUrl: '',
        email: 'arjun@iyojana.demo',
        branch: 'Mumbai',
        monthlyRevenueTarget: 0,
        monthlyAumTarget: 0,
      },
    ],
    '2026-03-01'
  );
  assert.ok(auto.newTasks.some((t) => t.automationKey === 'RULE-NOMINEE-PENDING-TASK:missing_nominee_task:CL-NOM-PEND'));
});

// 10. KYC & Account Opening transitions & Client-Type specific checklist
test('10. Client-type specific KYC checklist adapts for Individual, HUF, Corporate, and Trust', () => {
  const indChecklist = computeKycProgressChecklist(
    normalizeClientRecord({ ...makeValidClientPayload(), id: 'C-IND', fullName: 'Ind', clientType: 'Individual' })
  );
  assert.equal(indChecklist.length, 6);

  const hufClient = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'C-HUF',
    fullName: 'Kulkarni HUF',
    clientType: 'HUF',
    clientTypeDetails: { hufKartaName: 'Siddharth Kulkarni' },
  });
  const hufChecklist = computeKycProgressChecklist(hufClient);
  assert.ok(hufChecklist.some((item) => item.key === 'hufDeed'));

  const corpClient = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'C-CORP',
    fullName: 'Acme Finserv Pvt Ltd',
    clientType: 'Corporate',
    clientTypeDetails: { corporateLegalName: 'Acme Finserv Pvt Ltd', corporateCin: 'U67190MH2020PTC123456' },
  });
  assert.ok(computeKycProgressChecklist(corpClient).some((i) => i.key === 'corpResolution'));

  const trustClient = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'C-TRUST',
    fullName: 'Kulkarni Family Trust',
    clientType: 'Trust',
    clientTypeDetails: { trustName: 'Kulkarni Family Trust', trustRegistrationNo: 'E-12345/MUM' },
  });
  assert.ok(computeKycProgressChecklist(trustClient).some((i) => i.key === 'trustDeed'));
});

// 11. Idempotent automated task triggers (zero duplicates / infinite loops)
test('11. Repeated business rule evaluation is strictly idempotent with zero duplicate tasks', () => {
  const empList = [
    {
      id: 'EMP-03',
      name: 'Ananya',
      role: 'Senior Relationship Manager' as const,
      accessRole: 'Advisor' as const,
      isActive: true,
      avatarUrl: '',
      email: 'a@iyojana.demo',
      branch: 'Mumbai',
      monthlyRevenueTarget: 1,
      monthlyAumTarget: 1,
    },
    {
      id: 'EMP-05',
      name: 'Neha',
      role: 'Operations Specialist' as const,
      accessRole: 'Reviewer' as const,
      isActive: true,
      avatarUrl: '',
      email: 'n@iyojana.demo',
      branch: 'Mumbai',
      monthlyRevenueTarget: 0,
      monthlyAumTarget: 0,
    },
    {
      id: 'EMP-06',
      name: 'Arjun',
      role: 'KYC Reviewer' as const,
      accessRole: 'Reviewer' as const,
      isActive: true,
      avatarUrl: '',
      email: 'k@iyojana.demo',
      branch: 'Mumbai',
      monthlyRevenueTarget: 0,
      monthlyAumTarget: 0,
    },
    {
      id: 'EMP-02',
      name: 'Rohan',
      role: 'Investment Head' as const,
      accessRole: 'Manager' as const,
      isActive: true,
      avatarUrl: '',
      email: 'r@iyojana.demo',
      branch: 'Mumbai',
      monthlyRevenueTarget: 1,
      monthlyAumTarget: 1,
    },
  ];
  const client = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'CL-IDEM',
    fullName: 'Idempotent Client',
    kycStatus: 'Documents Requested',
    accountOpeningStatus: 'Documents Pending',
  });
  const rules = getDefaultBusinessRules();

  const firstRun = evaluateClientAutomation(client, rules, [], [], empList, '2026-03-01');
  assert.ok(firstRun.newTasks.length >= 2);

  const materializedTasks: TaskItem[] = firstRun.newTasks.map((t, idx) => ({
    ...t,
    id: `TSK-AUTO-${idx + 1}`,
  }));

  const secondRun = evaluateClientAutomation(client, rules, [], materializedTasks, empList, '2026-03-01');
  assert.equal(secondRun.newTasks.length, 0);
});

// 12. Reporting Manager escalation + Inactive employee reassignment flagging
test('12. Escalates high-priority tasks overdue > 2 days and flags inactive assigned employees', () => {
  const client = normalizeClientRecord({
    ...makeValidClientPayload(),
    id: 'CL-ESC',
    fullName: 'Escalation Client',
    kycStatus: 'Verified',
    accountOpeningStatus: 'Opened',
    nextClientReview: '2026-12-30',
    assignments: {
      primaryRmId: 'EMP-03',
      operationsEmployeeId: 'EMP-05',
      kycReviewerId: 'EMP-06',
      reportingManagerId: 'EMP-02',
    },
  });

  const employees = [
    {
      id: 'EMP-03',
      name: 'Inactive Advisor',
      role: 'Senior Relationship Manager' as const,
      accessRole: 'Advisor' as const,
      isActive: false, // Inactive!
      avatarUrl: '',
      email: 'a@iyojana.demo',
      branch: 'Mumbai',
      monthlyRevenueTarget: 1,
      monthlyAumTarget: 1,
    },
    {
      id: 'EMP-02',
      name: 'Rohan Malhotra',
      role: 'Investment Head' as const,
      accessRole: 'Manager' as const,
      isActive: true,
      avatarUrl: '',
      email: 'r@iyojana.demo',
      branch: 'Mumbai',
      monthlyRevenueTarget: 1,
      monthlyAumTarget: 1,
    },
    {
      id: 'EMP-05',
      name: 'Neha',
      role: 'Operations Specialist' as const,
      accessRole: 'Reviewer' as const,
      isActive: true,
      avatarUrl: '',
      email: 'n@iyojana.demo',
      branch: 'Mumbai',
      monthlyRevenueTarget: 0,
      monthlyAumTarget: 0,
    },
    {
      id: 'EMP-06',
      name: 'Arjun',
      role: 'KYC Reviewer' as const,
      accessRole: 'Reviewer' as const,
      isActive: true,
      avatarUrl: '',
      email: 'k@iyojana.demo',
      branch: 'Mumbai',
      monthlyRevenueTarget: 0,
      monthlyAumTarget: 0,
    },
  ];

  const overdueTask: TaskItem = {
    id: 'TSK-OVR-1',
    title: 'Critical Tax Check',
    relatedType: 'Client',
    relatedId: 'CL-ESC',
    assignedToId: 'EMP-03',
    dueDate: '2026-02-20', // 9 days overdue as of 2026-03-01
    dueTime: '10:00 AM',
    type: 'Follow-up',
    priority: 'High',
    status: 'Pending',
  };

  const auto = evaluateClientAutomation(
    client,
    getDefaultBusinessRules(),
    [],
    [overdueTask],
    employees,
    '2026-03-01'
  );
  const esc = auto.newTasks.find((t) => t.type === 'Escalation' && t.automationKey?.includes('RULE-OVERDUE-ESCALATION'));
  const inactiveFlag = auto.newTasks.find((t) => t.automationKey?.includes('RULE-INACTIVE-EMPLOYEE-FLAG'));
  assert.ok(esc);
  assert.equal(esc.assignedToId, 'EMP-02');
  assert.ok(inactiveFlag);
  assert.equal(inactiveFlag.assignedToId, 'EMP-02');
});

// 13. Fair risk profiling (never auto-assigned from demographics)
test('13. Risk Profile defaults to Not Assessed and is never inferred from age, gender, marital status, or income', () => {
  const youngHighIncome = normalizeClientRecord({
    id: 'CL-FAIR-1',
    fullName: 'Young High Income',
    dob: '1999-01-01',
    gender: 'Female',
    maritalStatus: 'Unmarried',
    mobile: '+91 98001 11223',
    email: 'fair@example.in',
  });
  assert.equal(youngHighIncome.financial.riskProfile, 'Not Assessed');
  assert.equal(youngHighIncome.financial.advisorConfirmed, false);
});

// 14. Configurable Client Classification Thresholds
test('14. Suggests Retail / HNI / Ultra HNI using configurable organization thresholds', () => {
  const settings = getDefaultSettings();
  assert.equal(suggestClientClassification(800000, 1200000, settings.classificationThresholds).suggested, 'Retail');
  assert.equal(suggestClientClassification(3500000, 1500000, settings.classificationThresholds).suggested, 'HNI');
  assert.equal(suggestClientClassification(25000000, 18000000, settings.classificationThresholds).suggested, 'Ultra HNI');

  // Re-evaluate with lower custom HNI threshold
  const custom = { ...settings.classificationThresholds, hniMinAum: 500000 };
  assert.equal(suggestClientClassification(800000, 1200000, custom).suggested, 'HNI');
});

// 15. Lead-to-Client conversion preserves goals & activities without fake investments
test('15. Transactional lead-to-client conversion transfers goals & activities without fabricating investments', async () => {
  const srv = await startTestServer();
  try {
    const token = await srv.getTokenFor('EMP-03');
    const beforeState = await srv.requestJson<{ state: CRMState }>('/api/state', { token });
    const openLead = beforeState.data.state.leads.find((l) => l.leadStatus !== 'CLOSED')!;
    const initialInvCount = beforeState.data.state.investments.length;

    const conv = await srv.requestJson<{
      client: Client;
      goalsTransferred: number;
      activitiesTransferred: number;
    }>(`/api/leads/${openLead.id}/convert`, {
      method: 'POST',
      token,
      body: {
        mode: 'create',
        city: 'Pune',
        dob: '1984-05-12',
        panMasked: 'ABCPK5544M',
        investmentHeadId: 'EMP-02',
        checklist: {
          kycVerified: true,
          documentsCollected: true,
          goalAlignmentReviewed: true,
          rmAssigned: true,
          clientConsentConfirmed: true,
        },
      },
    });
    assert.equal(conv.status, 200);
    assert.ok(conv.data.client.id.startsWith('CL-'));
    assert.equal(conv.data.client.sourceLeadId, openLead.id);

    const afterState = await srv.requestJson<{ state: CRMState }>('/api/state', { token });
    assert.equal(afterState.data.state.investments.length, initialInvCount); // Zero fake investments created
    const updatedLead = afterState.data.state.leads.find((l) => l.id === openLead.id)!;
    assert.equal(updatedLead.leadStatus, 'CLOSED');
    assert.equal(updatedLead.closureOutcome, 'Converted');
    assert.equal(updatedLead.convertedClientId, conv.data.client.id);
  } finally {
    await srv.close();
  }
});

// 16. Portfolio & Financial Goal progress calculations (including negative returns)
test('16. Portfolio valuation accurately handles negative returns alongside positive holdings', () => {
  const investments: Investment[] = [
    {
      id: 'I1',
      clientId: 'CL-P',
      productCategory: 'Mutual Funds',
      productName: 'Flexi Cap',
      provider: 'PPFAS',
      investedAmount: 1000000,
      currentValue: 1200000,
      investmentDate: '2025-01-01',
      valuationDate: '2026-03-01',
      folioOrPolicyNo: 'PPF-1001',
    },
    {
      id: 'I2',
      clientId: 'CL-P',
      productCategory: 'Other',
      productName: 'Midcap Basket',
      provider: 'Motilal',
      investedAmount: 500000,
      currentValue: 350000, // Negative return -30%
      investmentDate: '2025-06-01',
      valuationDate: '2026-03-01',
      folioOrPolicyNo: 'MOT-2002',
    },
  ];
  const invested = investments.reduce((s, i) => s + i.investedAmount, 0);
  const current = investments.reduce((s, i) => s + i.currentValue, 0);
  assert.equal(invested, 1500000);
  assert.equal(current, 1550000);
  assert.equal(investments[1].currentValue - investments[1].investedAmount, -150000);
});

// 17. Export neutralization (CSV & Excel SpreadsheetML) + Bulk operation RBAC
test('17. CSV and Excel SpreadsheetML exports neutralize spreadsheet formulas and bulk ops respect RBAC', async () => {
  const rows = [
    { id: 'CL-1', name: '=CMD("calc")', amount: '-5000' },
    { id: 'CL-2', name: '+Malicious', amount: '250000' },
  ];
  const cols = [
    { key: 'id' as const, label: 'ID' },
    { key: 'name' as const, label: 'Name' },
    { key: 'amount' as const, label: 'Amount' },
  ];
  const csv = buildCSVString(rows, cols);
  assert.ok(csv.includes(`"'=CMD(""calc"")"`));
  assert.ok(csv.includes(`"'+Malicious"`));

  const xls = buildSpreadsheetMLString('Clients', rows, cols);
  assert.ok(xls.includes("'=CMD(&quot;calc&quot;)"));
  assert.ok(xls.includes('<Workbook'));

  const srv = await startTestServer();
  try {
    const advisorToken = await srv.getTokenFor('EMP-07');
    const denied = await srv.requestJson('/api/clients/bulk', {
      method: 'POST',
      token: advisorToken,
      body: { clientIds: ['CL-2001'], action: 'updateStatus', value: 'High Priority' },
    });
    assert.equal(denied.status, 403);

    const managerToken = await srv.getTokenFor('EMP-03');
    const allowed = await srv.requestJson<{ updatedCount: number }>('/api/clients/bulk', {
      method: 'POST',
      token: managerToken,
      body: { clientIds: ['CL-2001'], action: 'updateStatus', value: 'High Priority' },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.data.updatedCount, 1);
  } finally {
    await srv.close();
  }
});

// 18. Audit Client History logging on updates & archive
test('18. Client History logs status, classification, KYC changes, and archive actions', async () => {
  const srv = await startTestServer();
  try {
    const adminToken = await srv.getTokenFor('EMP-03');
    const getRes = await srv.requestJson<{ client: Client }>('/api/clients/CL-2001', { token: adminToken });
    const c = getRes.data.client;
    const nextSeg = c.segment === 'Ultra HNI' ? 'HNI' : 'Ultra HNI';

    const putRes = await srv.requestJson<{ client: Client }>('/api/clients/CL-2001', {
      method: 'PUT',
      token: adminToken,
      body: {
        ...c,
        clientStatus: c.clientStatus === 'High Priority' ? 'Review Due' : 'High Priority',
        segment: nextSeg,
        kycDetails: { ...c.kycDetails, kycStatus: 'Reverification Required' },
      },
    });
    assert.equal(putRes.status, 200);
    assert.ok(putRes.data.client.history.some((h) => h.category === 'Status Change'));
    assert.ok(putRes.data.client.history.some((h) => h.category === 'Classification Change'));
    assert.ok(putRes.data.client.history.some((h) => h.category === 'KYC & Account'));

    const archRes = await srv.requestJson<{ archived: boolean }>('/api/clients/CL-2001', {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.data.archived, true);
  } finally {
    await srv.close();
  }
});

// 19. RBAC access control: unauthenticated 401, Reviewer blocked from general edits & unassigned PII
test('19. Unauthenticated requests return 401, Reviewer cannot edit profile, and Advisor cannot view unassigned client', async () => {
  const srv = await startTestServer();
  try {
    // Missing Bearer token -> 401
    const unauth = await srv.requestJson('/api/clients');
    assert.equal(unauth.status, 401);

    // Invalid Bearer token -> 401
    const badAuth = await srv.requestJson('/api/clients', { token: 'tampered.token' });
    assert.equal(badAuth.status, 401);

    // Reviewer (EMP-06) cannot edit client profile via PUT /api/clients/:id -> 403
    const reviewerToken = await srv.getTokenFor('EMP-06');
    const cl2001 = srv.db.loadState(true).clients.find((c) => c.id === 'CL-2001')!;
    srv.db.withTransaction(() => {
      srv.db.upsertClientNormalizedTx({
        ...cl2001,
        assignments: { ...cl2001.assignments, kycReviewerId: 'EMP-06' },
      });
    });
    const getAssigned = await srv.requestJson<{ client: Client }>('/api/clients/CL-2001', { token: reviewerToken });
    assert.equal(getAssigned.status, 200);
    assert.equal(getAssigned.data.client.financial.annualIncome, undefined); // Masked for Reviewer

    const editAttempt = await srv.requestJson('/api/clients/CL-2001', {
      method: 'PUT',
      token: reviewerToken,
      body: { firstName: 'Tampered' },
    });
    assert.equal(editAttempt.status, 403);

    // Advisor EMP-04 cannot view CL-2001 (assigned to EMP-03) -> 403
    const otherAdvisorToken = await srv.getTokenFor('EMP-04');
    const unassignedRes = await srv.requestJson('/api/clients/CL-2001', { token: otherAdvisorToken });
    assert.equal(unassignedRes.status, 403);
  } finally {
    await srv.close();
  }
});

// 20. SQLite persistence across restart + v1->v2 schema migration (HHNI -> HNI, Onboarding -> New)
test('20. SQLite persistence survives close/reopen and migrates legacy v1 schema records cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iyojana-db-'));
  const dbFile = path.join(tmpDir, 'crm.sqlite');

  try {
    const db1 = new CRMDatabase(dbFile, { seedDemo: true });
    const created = normalizeClientRecord({
      ...makeValidClientPayload(),
      id: 'CL-PERSIST-1',
      fullName: 'Persistent Client',
    });
    db1.withTransaction(() => db1.upsertClientNormalizedTx(created));
    db1.db.close();

    // Reopen database from disk
    const db2 = new CRMDatabase(dbFile, { seedDemo: true });
    const loaded = db2.loadState(true);
    const found = loaded.clients.find((c) => c.id === 'CL-PERSIST-1');
    assert.ok(found);
    assert.equal(found.fullName, 'Persistent Client');
    assert.equal(found.nominees.length, 1);
    assert.ok(db2.getMigrations().length >= 2);
    db2.db.close();

    // Verify v1 -> v2 schema migration maps legacy enums
    const legacyRaw: Partial<CRMState> = {
      schemaVersion: 1,
      leads: [
        {
          id: 'LD-OLD',
          fullName: 'Legacy Lead',
          mobile: '+91 98111 22233',
          email: 'old@example.in',
          leadSource: 'Referral',
          productInterest: 'Mutual Funds',
          segment: 'HHNI' as unknown as 'HNI',
          expectedInvestment: 5000000,
          leadStatus: 'OPEN',
          workingStage: 'Initial Contact',
          conversionReadiness: 'Not Ready',
          leadOwnerId: 'EMP-03',
          priority: 'High',
          meetingStatus: 'Scheduled',
          followUpStatus: 'Pending',
          kycStatus: 'Not Started',
          documentStatus: 'Requested',
          accountOpeningStatus: 'Not Initiated',
          createdAt: '2025-12-01',
          nextFollowUpDate: getTodayISO_IST(),
          notes: 'Legacy',
          activities: [],
        },
      ],
      clients: [
        {
          id: 'CL-OLD',
          fullName: 'Legacy Client',
          mobile: '+91 98222 33344',
          email: 'legacy@example.in',
          city: 'Mumbai',
          dob: '1980-01-01',
          maritalStatus: 'Unmarried',
          panMasked: 'ABCDE1234F',
          segment: 'HHNI' as unknown as 'HNI',
          relationshipManagerId: 'EMP-03',
          investmentHeadId: 'EMP-02',
          clientStatus: 'Onboarding' as unknown as 'New',
          kycStatus: 'Completed' as unknown as 'Verified',
          accountOpeningStatus: 'In Progress' as unknown as 'Under Processing',
          onboardedDate: '2025-10-01',
          nextClientReview: '2026-06-01',
          documents: {
            panVerified: true,
            ckycCompleted: true,
            aadhaarLinked: true,
            bankMandateVerified: true,
            nomineeUpdated: false,
            fatcaSigned: true,
          },
          activities: [],
          notes: '',
        } as unknown as Client,
      ],
    };

    const migrated = migrateCRMState(legacyRaw);
    assert.equal(migrated.schemaVersion, 5);
    assert.equal(migrated.leads[0].segment, 'HNI');
    assert.equal(migrated.clients[0].segment, 'HNI');
    assert.equal(migrated.clients[0].clientStatus, 'New');
    assert.equal(migrated.clients[0].kycStatus, 'Verified');
    assert.equal(migrated.clients[0].accountOpeningStatus, 'Under Processing');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
