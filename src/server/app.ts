import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { CRMDatabase } from './db.ts';
import {
  applyClientPrivacyMask,
  applyInsuranceProposalPrivacyMask,
  canAccessClient,
  canAccessDocument,
  canAccessInsuranceDocument,
  canAccessInsuranceProposal,
  canDownloadInsurancePdf,
  canEditClient,
  canEditInsuranceProposal,
  canManageBusinessRules,
  canModifyCrmRecord,
  canPerformBulkOperation,
  canReviewClientKycOrDocs,
  canViewInsuranceMedicalDetails,
  hashPasswordScrypt,
  issueSessionToken,
  resolveActorFromRequest,
  verifyPasswordScrypt,
} from './rbac.ts';
import type { SessionActor } from './rbac.ts';
import { executeConfirmedAIAction, runAIAgentQuery } from './aiAgent.ts';
import type {
  InsuranceAuditLogEntry,
  InsuranceDocumentCategory,
  InsuranceDocumentStatus,
  InsuranceFollowUp,
  InsuranceMasterConfig,
  InsurancePolicyRecord,
  InsuranceProposal,
  InsuranceProposalStatus,
} from '../types/insurance.ts';
import {
  INSURANCE_DOCUMENT_CATEGORIES,
  INSURANCE_DOCUMENT_STATUSES,
  INSURANCE_PROPOSAL_STATUSES,
} from '../types/insurance.ts';
import { INSURANCE_FIELD_MAPPINGS } from '../lib/insuranceFieldMapping.ts';
import {
  maskAadhaarDisplay,
  maskBankAccountDisplay,
  validateFullInsuranceProposal,
} from '../lib/insuranceValidators.ts';
import {
  findDuplicateLead,
  validateLeadManualUpdate,
} from '../lib/leadWorkflow.ts';
import type {
  ActivityLog,
  AIGoalPlanRecord,
  ApprovedBasketRecord,
  BusinessGoal,
  BusinessRule,
  Client,
  ClientDocumentRecord,
  ClientHistoryEntry,
  ClientReview,
  ClientStatus,
  CommunicationChannel,
  CommunicationLogEntry,
  CRMState,
  DocumentationChecklistTemplate,
  EmployeeTargetRecord,
  FinancialGoal,
  GoogleAccountConfig,
  GoogleEventLink,
  GoogleServiceStatus,
  ImportBatchRecord,
  Investment,
  Lead,
  MeetingRecord,
  MeetingRescheduleRequest,
  OrganizationSettings,
  PartnerOnboardingRecord,
  PartnerRecord,
  Product,
  RevenueRecord,
  RiskAssessmentRecord,
  Segment,
  SIPProposalRecord,
  SmartContact,
  TaskItem,
} from '../types/crm.ts';
import { calculateRiskAssessment } from '../lib/riskAssessment.ts';
import { buildSipProposalScenarios, NON_GUARANTEED_DISCLAIMER } from '../lib/sipProposalEngine.ts';
import { MEETING_WORKFLOW_STATUSES } from '../types/crm.ts';
import { getTodayISO_IST, sortTasksPriorityFirst, formatDateIN } from '../lib/formatters.ts';
import { normalizeClientRecord } from '../lib/migrations.ts';
import { computeAIGoalPlan } from '../lib/aiGoalPlanner.ts';
import {
  buildRescheduleClientMessage,
  detectMeetingRisks,
  formatTime12h,
  generateAvailableMeetingSlots,
  hasAdvisorSlotConflict,
} from '../lib/meetingRescheduling.ts';
import {
  generateFortnightlyReport,
  type FortnightMode,
} from '../lib/employeePerformance.ts';
import {
  buildClientFullName,
  maskPanDisplay,
  maskPhoneDisplay,
  normalizeSegment,
  validateClientRecord,
  validateInvestmentPayload,
  validateKycTransition,
  validateRevenuePayload,
} from '../lib/validators.ts';
import {
  detectDuplicateClients,
  evaluateAutoSegmentFromAum,
  evaluateClientAutomation,
} from '../lib/clientRules.ts';
import { computeClientAumMetrics } from '../lib/clientAum.ts';
import type {
  MFAssessmentHistoryEntry,
  MFAssessmentStatus,
  MFCriteriaAssessment,
  MFSchemeAumRangeConfig,
} from '../types/mutualFund.ts';
import { MF_ASSESSMENT_STATUSES } from '../types/mutualFund.ts';
import {
  buildInvestmentPayloadFromAssessment,
  buildSchemesFromProductMaster,
  canTransitionMfStatus,
  evaluateMfSuitabilityWarnings,
} from '../lib/mfSelection.ts';
import { DEFAULT_MF_SCHEME_AUM_RANGES } from '../lib/migrations.ts';

export interface ServerAppOptions {
  dbPath?: string;
  seedDemo?: boolean;
  requireCommonLogin?: boolean;
}

const DEFAULT_COMMON_LOGIN_USERNAME = 'IYOJANA';
// Salted scrypt hash stored server-side only (overridden anytime by process.env.CRM_LOGIN_PASSWORD)
const DEFAULT_COMMON_LOGIN_SCRYPT_HASH =
  'scrypt:a07accb62358585439740c7d9374dbc1:b5c0b2cec9eb2bc82664184d9c926ad928c9b310770eb684e40553a399ea59d4f8f554efcc329a746973d92d7fac864e13dc6abb92c95b3300b62af633a9883c';

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function nowTimeIST(): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(new Date());
}

function makeHistoryEntry(
  actor: SessionActor,
  category: ClientHistoryEntry['category'],
  summary: string,
  previousValue?: string,
  newValue?: string
): ClientHistoryEntry {
  return {
    id: `HIS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    date: getTodayISO_IST(),
    actorId: actor.employeeId,
    actorName: actor.name,
    actorRole: actor.accessRole,
    category,
    summary,
    previousValue,
    newValue,
  };
}

function nextSequentialId(prefix: string, existingIds: string[], minStart: number): string {
  const maxNum = existingIds.reduce((max, id) => {
    const n = parseInt(id.replace(/\D/g, ''), 10);
    return Number.isNaN(n) ? max : Math.max(max, n);
  }, minStart);
  return `${prefix}-${maxNum + 1}`;
}

export function createApiRouter(
  db: CRMDatabase,
  options?: { seedDemo?: boolean; requireCommonLogin?: boolean }
) {
  const api = express.Router();
  api.use(express.json({ limit: '10mb' }));
  const requireCommonLogin = Boolean(options?.requireCommonLogin);

  const requireActor = (req: Request, res: Response): SessionActor | null => {
    const state = db.loadState();
    const actor = resolveActorFromRequest(req.header('authorization'), state.employees);
    if (!actor) {
      res.status(401).json({ error: 'Authentication required. Missing or invalid Bearer session token.' });
      return null;
    }
    return actor;
  };

  api.get('/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'iyojana-crm' });
  });

  api.get('/migrations', (req: Request, res: Response) => {
    const actor = requireActor(req, res);
    if (!actor) return;
    if (actor.accessRole !== 'Admin') {
      res.status(403).json({ error: 'Only Admin role can inspect database migrations.' });
      return;
    }
    res.json({ migrations: db.getMigrations() });
  });

  api.get('/auth/status', (_req: Request, res: Response) => {
    const state = db.loadState();
    const credentialIds = new Set(db.getCredentialEmployeeIds());
    const commonLoginEnabled = requireCommonLogin || Boolean(process.env.CRM_LOGIN_PASSWORD?.trim());
    const authLocked =
      commonLoginEnabled || credentialIds.size > 0 || Boolean(process.env.ADMIN_PASSCODE?.trim());
    res.json({
      authLocked,
      commonLoginEnabled,
      needsSetup: !authLocked,
      adminPasscodeConfigured: Boolean(process.env.ADMIN_PASSCODE?.trim()),
      employees: state.employees.map((e) => ({
        id: e.id,
        name: e.name,
        role: e.role,
        accessRole: e.accessRole,
        email: e.email,
        branch: e.branch,
        isActive: e.isActive,
        hasPassword: credentialIds.has(e.id),
      })),
    });
  });

  api.post('/auth/setup', (req: Request, res: Response) => {
    const state = db.loadState();
    const existingCredIds = db.getCredentialEmployeeIds();
    const adminPasscode = process.env.ADMIN_PASSCODE?.trim();

    if (existingCredIds.length > 0) {
      res.status(409).json({
        error: 'Initial workspace passwords are already configured. Sign in via /api/auth/login.',
      });
      return;
    }

    const body = req.body || {};
    const credentialsInput: Array<{ employeeId: string; password: string }> = Array.isArray(body.credentials)
      ? body.credentials
      : body.employeeId && body.password
      ? [{ employeeId: String(body.employeeId), password: String(body.password) }]
      : [];

    if (credentialsInput.length === 0) {
      res.status(400).json({ error: 'At least one employee password must be provided during initial setup.' });
      return;
    }

    if (adminPasscode && String(body.setupPasscode || '') !== adminPasscode) {
      res.status(403).json({ error: 'Invalid ADMIN_PASSCODE for initial credential setup.' });
      return;
    }

    for (const item of credentialsInput) {
      const emp = state.employees.find((e) => e.id === item.employeeId && e.isActive);
      if (!emp) {
        res.status(400).json({ error: `Unknown or inactive employee ID: ${item.employeeId}` });
        return;
      }
      if (typeof item.password !== 'string' || item.password.length < 8) {
        res.status(400).json({ error: `Password for ${emp.name} must be at least 8 characters long.` });
        return;
      }
    }

    db.withTransaction(() => {
      for (const item of credentialsInput) {
        db.upsertEmployeeCredentialTx({
          employeeId: item.employeeId,
          passwordHash: hashPasswordScrypt(item.password),
          mustChangePassword: false,
          updatedById: item.employeeId,
        });
      }
    });

    const primaryId =
      credentialsInput.find((c) => {
        const match = state.employees.find((e) => e.id === c.employeeId);
        return match?.accessRole === 'Admin';
      })?.employeeId ||
      credentialsInput.find((c) => c.employeeId === 'EMP-03')?.employeeId ||
      credentialsInput[0].employeeId;
    const primaryEmp = state.employees.find((e) => e.id === primaryId)!;
    const actor: SessionActor = {
      employeeId: primaryEmp.id,
      name: primaryEmp.name,
      accessRole: primaryEmp.accessRole,
      branch: primaryEmp.branch,
    };
    const token = issueSessionToken(actor);
    res.status(201).json({ actor, token, setupComplete: true });
  });

  const loginAttempts = new Map<string, { count: number; resetAt: number }>();
  const LOGIN_WINDOW_MS = 15 * 60 * 1000;
  const LOGIN_MAX_ATTEMPTS = 8;

  api.post('/auth/login', (req: Request, res: Response) => {
    const state = db.loadState();
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const rateKey = `${ip}|${username.toLowerCase() || email || employeeId || 'anon'}`;
    const now = Date.now();
    const attempt = loginAttempts.get(rateKey);
    if (attempt && now < attempt.resetAt && attempt.count >= LOGIN_MAX_ATTEMPTS) {
      res.status(429).json({
        error: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.',
      });
      return;
    }

    const expectedCommonUser = (process.env.CRM_LOGIN_USERNAME?.trim() || DEFAULT_COMMON_LOGIN_USERNAME).toUpperCase();
    const envCommonPassword = process.env.CRM_LOGIN_PASSWORD?.trim();
    const isCommonAttempt = username.length > 0;
    const commonUserMatches =
      username.length > 0 && timingSafeTextEqual(username.toUpperCase(), expectedCommonUser);
    const commonPassMatches = envCommonPassword
      ? timingSafeTextEqual(password, envCommonPassword)
      : verifyPasswordScrypt(password, DEFAULT_COMMON_LOGIN_SCRYPT_HASH);

    let emp = state.employees.find(
      (e) =>
        e.isActive &&
        ((employeeId && e.id === employeeId) || (email && e.email.toLowerCase() === email))
    );
    const cred = emp ? db.getEmployeeCredential(emp.id) : null;
    const adminPasscode = process.env.ADMIN_PASSCODE?.trim();

    let authenticated = false;
    if (commonUserMatches && commonPassMatches) {
      // Common workspace login: allow selected active team member, defaulting to Admin (EMP-08)
      if (!emp) {
        emp =
          state.employees.find((e) => e.isActive && e.id === 'EMP-08') ||
          state.employees.find((e) => e.isActive && e.accessRole === 'Admin') ||
          state.employees.find((e) => e.isActive);
      }
      authenticated = Boolean(emp);
    } else if (!isCommonAttempt && emp && cred && verifyPasswordScrypt(password, cred.passwordHash)) {
      authenticated = true;
    } else if (!isCommonAttempt && emp && !cred && emp.accessRole === 'Admin' && adminPasscode && timingSafeTextEqual(password, adminPasscode)) {
      authenticated = true;
    }

    if (!emp || !authenticated) {
      const nextCount = attempt && now < attempt.resetAt ? attempt.count + 1 : 1;
      loginAttempts.set(rateKey, {
        count: nextCount,
        resetAt: attempt && now < attempt.resetAt ? attempt.resetAt : now + LOGIN_WINDOW_MS,
      });
      res.status(401).json({
        error: 'Invalid username or password. Please try again.',
      });
      return;
    }

    loginAttempts.delete(rateKey);
    const actor: SessionActor = {
      employeeId: emp.id,
      name: emp.name,
      accessRole: emp.accessRole,
      branch: emp.branch,
    };
    const token = issueSessionToken(actor);
    res.json({ actor, token, mustChangePassword: Boolean(!commonUserMatches && cred?.mustChangePassword) });
  });

  api.post('/auth/logout', (_req: Request, res: Response) => {
    res.json({ loggedOut: true });
  });

  api.get('/session', (req: Request, res: Response) => {
    const state = db.loadState();
    const authHeader = req.header('authorization');
    if (authHeader) {
      const existingActor = resolveActorFromRequest(authHeader, state.employees);
      if (!existingActor) {
        res.status(401).json({ error: 'Invalid session token.' });
        return;
      }
      res.json({ actor: existingActor, token: issueSessionToken(existingActor) });
      return;
    }
    if (
      requireCommonLogin ||
      Boolean(process.env.CRM_LOGIN_PASSWORD?.trim()) ||
      db.hasAnyCredentials() ||
      Boolean(process.env.ADMIN_PASSCODE?.trim())
    ) {
      res.status(401).json({
        error: 'Password authentication is active. Please sign in via /api/auth/login.',
        requiresLogin: true,
      });
      return;
    }
    const primary = state.employees.find((e) => e.id === 'EMP-03') || state.employees[0] || {
      id: 'EMP-03',
      name: 'Supriya Rajan Kubal',
      accessRole: 'Admin' as const,
      branch: 'Mumbai — BKC',
    };
    const actor: SessionActor = {
      employeeId: primary.id,
      name: primary.name,
      accessRole: primary.accessRole,
      branch: primary.branch,
    };
    const token = issueSessionToken(actor);
    res.json({ actor, token });
  });

  api.post('/session', (req: Request, res: Response) => {
    if (
      requireCommonLogin ||
      Boolean(process.env.CRM_LOGIN_PASSWORD?.trim()) ||
      db.hasAnyCredentials() ||
      Boolean(process.env.ADMIN_PASSCODE?.trim())
    ) {
      res.status(401).json({
        error: 'Passwordless profile switching is disabled once credentials are configured. Use /api/auth/login.',
        requiresLogin: true,
      });
      return;
    }
    const state = db.loadState();
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId : '';
    const emp = state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      res.status(404).json({ error: 'Employee not found for session switch.' });
      return;
    }
    const actor: SessionActor = {
      employeeId: emp.id,
      name: emp.name,
      accessRole: emp.accessRole,
      branch: emp.branch,
    };
    const token = issueSessionToken(actor);
    res.json({ actor, token });
  });

  // ---------- Public Unauthenticated Client Rescheduling Portal ----------
  // Security rule: expose ONLY client name, advisor name, and proposed slots.
  // NEVER expose financial records, contact numbers, emails, or other employees' calendars.
  api.get('/public/reschedule/:token', (req: Request, res: Response) => {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 16) {
      res.status(400).json({ error: 'Invalid reschedule token.' });
      return;
    }
    const reqRec = db.getRescheduleRequestByToken(token);
    if (!reqRec) {
      res.status(404).json({ error: 'Reschedule link not found or invalid.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const isExpired = reqRec.expiresAt < nowIso && reqRec.status === 'Pending Client Selection';
    if (isExpired) {
      db.withTransaction(() => {
        db.upsertRescheduleRequestTx({ ...reqRec, status: 'Expired' });
      });
    }
    const state = db.loadState(true);
    const client = state.clients.find((c) => c.id === reqRec.clientId);
    const advisor = state.employees.find((e) => e.id === reqRec.advisorId);
    const meeting = (state.meetings || []).find((m) => m.id === reqRec.meetingId);

    res.json({
      requestId: reqRec.id,
      status: isExpired ? 'Expired' : reqRec.status,
      expiresAt: reqRec.expiresAt,
      usedAt: reqRec.usedAt,
      clientName: client?.fullName || 'Valued Client',
      advisorName: advisor?.name || 'iYojana Advisory Team',
      meetingTitle: meeting?.title || 'Advisory Review Meeting',
      meetingMode: meeting?.mode || 'Video Call',
      currentSlotLabel: meeting
        ? `${formatDateIN(meeting.meetingDate)} · ${formatTime12h(meeting.startTime)} – ${formatTime12h(meeting.endTime)} IST`
        : undefined,
      proposedSlots: reqRec.status === 'Pending Client Selection' && !isExpired ? reqRec.proposedSlots : [],
      selectedSlot: reqRec.selectedSlot,
    });
  });

  api.post('/public/reschedule/:token', (req: Request, res: Response) => {
    const token = String(req.params.token || '').trim();
    const slotId = String(req.body?.slotId || '').trim();
    const clientRemarks = typeof req.body?.clientRemarks === 'string' ? req.body.clientRemarks.trim().slice(0, 300) : '';

    if (!token || !slotId) {
      res.status(400).json({ error: 'Reschedule token and slotId are required.' });
      return;
    }

    try {
      const result = db.withTransaction(() => {
        const reqRec = db.getRescheduleRequestByToken(token);
        if (!reqRec) {
          throw new Error('NOT_FOUND:Reschedule link not found.');
        }
        if (reqRec.status !== 'Pending Client Selection' || reqRec.usedAt) {
          throw new Error('USED:This rescheduling link has already been used or cancelled.');
        }
        const nowIso = new Date().toISOString();
        if (reqRec.expiresAt < nowIso) {
          db.upsertRescheduleRequestTx({ ...reqRec, status: 'Expired' });
          throw new Error('EXPIRED:This rescheduling link has expired. Please request a fresh link from your advisor.');
        }

        const chosenSlot = reqRec.proposedSlots.find((s) => s.slotId === slotId);
        if (!chosenSlot) {
          throw new Error('BAD_SLOT:Selected time slot is not in the approved slot list.');
        }

        const state = db.loadState(true);
        const meetings = state.meetings || [];
        const meeting = meetings.find((m) => m.id === reqRec.meetingId);
        if (!meeting) {
          throw new Error('NOT_FOUND:Associated meeting record not found.');
        }

        if (
          hasAdvisorSlotConflict({
            advisorId: meeting.advisorId,
            dateISO: chosenSlot.date,
            startTime: chosenSlot.startTime,
            endTime: chosenSlot.endTime,
            existingMeetings: meetings,
            excludeMeetingId: meeting.id,
          })
        ) {
          throw new Error('CONFLICT:That time slot was just booked. Please select another available slot.');
        }

        const updatedReq: MeetingRescheduleRequest = {
          ...reqRec,
          status: 'Confirmed',
          selectedSlot: chosenSlot,
          usedAt: nowIso,
          clientRemarks: clientRemarks || undefined,
        };
        db.upsertRescheduleRequestTx(updatedReq);

        const updatedMeeting: MeetingRecord = {
          ...meeting,
          meetingDate: chosenSlot.date,
          startTime: chosenSlot.startTime,
          endTime: chosenSlot.endTime,
          status: 'Rescheduled',
          clientConfirmed: true,
          riskFlagged: false,
          riskReasons: [],
          googleCalendarSyncStatus: 'Not Configured',
          notes: clientRemarks ? `${meeting.notes ? `${meeting.notes} | ` : ''}Client note: ${clientRemarks}` : meeting.notes,
          updatedAt: nowIso,
        };
        db.upsertMeetingTx(updatedMeeting);

        const client = state.clients.find((c) => c.id === meeting.clientId);
        if (client) {
          const histEntry: ClientHistoryEntry = {
            id: `HIS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            timestamp: nowIso,
            date: getTodayISO_IST(),
            actorId: meeting.advisorId,
            actorName: 'Client Self-Reschedule Portal',
            actorRole: 'Client',
            category: 'Meeting',
            summary: `Client confirmed rescheduled slot (${chosenSlot.label}) for "${meeting.title}".`,
          };
          db.upsertClientNormalizedTx({
            ...client,
            history: [histEntry, ...client.history],
          });
        }

        const commLog: CommunicationLogEntry = {
          id: `COM-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          clientId: meeting.clientId,
          meetingId: meeting.id,
          category: 'Reschedule Link',
          channel: 'Manual',
          recipientName: client?.fullName || 'Client',
          recipientContact: 'Client Reschedule Portal',
          subject: `Meeting Rescheduled: ${chosenSlot.label}`,
          messageBody: `Client selected ${chosenSlot.label}.${clientRemarks ? ` Note: ${clientRemarks}` : ''}`,
          deliveryStatus: 'Demo Logged',
          providerConfigured: false,
          retryCount: 0,
          createdById: meeting.advisorId,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.upsertCommunicationLogTx(commLog);

        return { updatedReq, chosenSlot };
      });

      res.json({
        confirmed: true,
        selectedSlot: result.chosenSlot,
        status: result.updatedReq.status,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to confirm slot.';
      if (msg.startsWith('NOT_FOUND:')) {
        res.status(404).json({ error: msg.replace('NOT_FOUND:', '') });
      } else if (msg.startsWith('USED:') || msg.startsWith('EXPIRED:')) {
        res.status(410).json({ error: msg.replace(/^(USED|EXPIRED):/, '') });
      } else if (msg.startsWith('CONFLICT:')) {
        res.status(409).json({ error: msg.replace('CONFLICT:', '') });
      } else {
        res.status(400).json({ error: msg.replace('BAD_SLOT:', '') });
      }
    }
  });

  // Protect all CRM domain routes below with valid Bearer session token
  api.use((req: Request, res: Response, next) => {
    const actor = requireActor(req, res);
    if (!actor) return;
    res.locals.actor = actor;
    next();
  });

  const getActor = (_req: Request, res?: Response): SessionActor => {
    if (res && res.locals.actor) {
      return res.locals.actor as SessionActor;
    }
    const state = db.loadState();
    const emp = state.employees.find((e) => e.id === 'EMP-03') || state.employees[0];
    return {
      employeeId: emp?.id || 'EMP-03',
      name: emp?.name || 'Supriya Rajan Kubal',
      accessRole: emp?.accessRole || 'Admin',
      branch: emp?.branch || 'Mumbai — BKC',
    };
  };

  api.post('/auth/set-password', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const state = db.loadState();
    const targetEmployeeId = String(req.body?.employeeId || actor.employeeId);
    const newPassword = String(req.body?.newPassword || '');
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const mustChangePassword = Boolean(req.body?.mustChangePassword);

    if (actor.accessRole !== 'Admin' && targetEmployeeId !== actor.employeeId) {
      res.status(403).json({ error: 'Only Admin (Supriya Rajan Kubal) can reset another team member password.' });
      return;
    }
    const targetEmp = state.employees.find((e) => e.id === targetEmployeeId && e.isActive);
    if (!targetEmp) {
      res.status(404).json({ error: 'Active employee not found.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }

    const existingCred = db.getEmployeeCredential(targetEmployeeId);
    if (targetEmployeeId === actor.employeeId && existingCred && actor.accessRole !== 'Admin') {
      if (!verifyPasswordScrypt(currentPassword, existingCred.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    db.withTransaction(() => {
      db.upsertEmployeeCredentialTx({
        employeeId: targetEmployeeId,
        passwordHash: hashPasswordScrypt(newPassword),
        mustChangePassword: targetEmployeeId === actor.employeeId ? false : mustChangePassword,
        updatedById: actor.employeeId,
      });
    });

    res.json({ updated: true, employeeId: targetEmployeeId });
  });

  api.get('/state', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    const today = getTodayISO_IST();
    const shared = Boolean(state.settings.sharedTeamVisibility);
    const isMgmt = actor.accessRole === 'Admin' || actor.accessRole === 'Manager';

    const visibleClients = state.clients
      .filter((c) => canAccessClient(actor, c, shared))
      .map((c) => applyClientPrivacyMask(c, actor));
    const visibleClientIds = new Set(visibleClients.map((c) => c.id));

    const visibleLeads = isMgmt || shared
      ? state.leads
      : state.leads.filter((l) => l.leadOwnerId === actor.employeeId || !l.leadOwnerId);
    const visibleLeadIds = new Set(visibleLeads.map((l) => l.id));

    const visibleInvestments = isMgmt
      ? state.investments
      : state.investments.filter((i) => visibleClientIds.has(i.clientId));
    const visibleRevenues = isMgmt
      ? state.revenues
      : state.revenues.filter((r) => visibleClientIds.has(r.clientId));
    const visibleGoals = isMgmt
      ? state.goals
      : state.goals.filter((g) =>
          g.linkedType === 'Client' ? visibleClientIds.has(g.linkedId) : visibleLeadIds.has(g.linkedId)
        );
    const visibleTasks = isMgmt
      ? state.tasks
      : state.tasks.filter(
          (t) =>
            t.assignedToId === actor.employeeId ||
            (t.relatedType === 'Client' && visibleClientIds.has(t.relatedId)) ||
            (t.relatedType === 'Lead' && visibleLeadIds.has(t.relatedId))
        );
    const visibleReviews = isMgmt
      ? state.reviews
      : state.reviews.filter((r) => visibleClientIds.has(r.clientId));
    const visibleMeetings = isMgmt
      ? state.meetings || []
      : (state.meetings || []).filter(
          (m) => m.advisorId === actor.employeeId || visibleClientIds.has(m.clientId)
        );
    const visibleComms = isMgmt
      ? state.communicationLogs || []
      : (state.communicationLogs || []).filter((c) => visibleClientIds.has(c.clientId));
    const visibleAiPlans = isMgmt
      ? state.aiGoalPlans || []
      : (state.aiGoalPlans || []).filter((p) => visibleClientIds.has(p.clientId));
    const visibleBaskets = isMgmt
      ? state.approvedBaskets || []
      : (state.approvedBaskets || []).filter((b) => visibleClientIds.has(b.clientId));
    const visibleGoogleAccounts =
      actor.accessRole === 'Admin'
        ? state.googleAccounts || []
        : (state.googleAccounts || []).filter((a) => a.employeeId === actor.employeeId);
    const visibleGoogleLinks = (state.googleEventLinks || []).filter(
      (l) => l.employeeId === actor.employeeId
    );
    const visibleRisk = isMgmt
      ? state.riskAssessments || []
      : (state.riskAssessments || []).filter((r) => visibleClientIds.has(r.clientId));
    const visibleSip = isMgmt
      ? state.sipProposals || []
      : (state.sipProposals || []).filter((p) => visibleClientIds.has(p.clientId));

    res.json({
      actor,
      state: {
        ...state,
        clients: visibleClients,
        leads: visibleLeads,
        investments: visibleInvestments,
        revenues: visibleRevenues,
        goals: visibleGoals,
        tasks: sortTasksPriorityFirst(visibleTasks, today),
        reviews: visibleReviews,
        meetings: visibleMeetings,
        communicationLogs: visibleComms,
        aiGoalPlans: visibleAiPlans,
        approvedBaskets: visibleBaskets,
        importBatches: isMgmt ? state.importBatches || [] : [],
        aiAuditLogs:
          actor.accessRole === 'Admin'
            ? state.aiAuditLogs || []
            : (state.aiAuditLogs || []).filter((l) => l.actorId === actor.employeeId),
        employeeTargets: isMgmt
          ? state.employeeTargets || []
          : (state.employeeTargets || []).filter((t) => t.employeeId === actor.employeeId),
        fortnightlyReports: isMgmt
          ? state.fortnightlyReports || []
          : (state.fortnightlyReports || []).filter((r) => r.employeeId === actor.employeeId),
        googleAccounts: visibleGoogleAccounts,
        googleEventLinks: visibleGoogleLinks,
        riskAssessments: visibleRisk,
        sipProposals: visibleSip,
      },
    });
  });

  api.post('/workspace/clear', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can clear workspace data.' });
      return;
    }
    const fresh = db.clearAllOperationalData();
    res.json({ state: fresh });
  });

  api.post('/demo/reset', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can reset demonstration data.' });
      return;
    }
    if (!options?.seedDemo) {
      const fresh = db.clearAllOperationalData();
      res.json({ state: fresh });
      return;
    }
    const fresh = db.resetToSeed();
    res.json({ state: fresh });
  });

  api.post('/demo/backup', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin') {
      res.status(403).json({ error: 'Only Admin role can export full database backup.' });
      return;
    }
    const state = db.loadState(true);
    res.json({ exportedAt: new Date().toISOString(), state });
  });

  api.post('/demo/restore', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin') {
      res.status(403).json({ error: 'Only Admin role can restore database backup.' });
      return;
    }
    const backupState = req.body?.state as CRMState | undefined;
    if (!backupState || !Array.isArray(backupState.clients) || !Array.isArray(backupState.leads)) {
      res.status(400).json({ error: 'Invalid backup payload.' });
      return;
    }
    const restored = db.replaceAllState(backupState);
    res.json({ state: restored });
  });

  // ---------- Clients CRUD & Workflow ----------

  api.get('/clients', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    const shared = Boolean(state.settings.sharedTeamVisibility);
    const clients = state.clients
      .filter((c) => canAccessClient(actor, c, shared))
      .map((c) => applyClientPrivacyMask(c, actor));
    res.json({ clients });
  });

  api.get('/clients/:id', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    const shared = Boolean(state.settings.sharedTeamVisibility);
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    if (!canAccessClient(actor, client, shared)) {
      res.status(403).json({ error: 'Access denied for this client record.' });
      return;
    }
    res.json({ client: applyClientPrivacyMask(client, actor) });
  });

  api.post('/clients/check-duplicates', (req: Request, res: Response) => {
    const state = db.loadState();
    const matches = detectDuplicateClients(req.body || {}, state.clients);
    res.json({
      duplicates: matches.map((m) => ({
        clientId: m.client.id,
        fullName: m.client.fullName,
        matchedBy: m.matchedBy,
      })),
    });
  });

  api.post('/clients', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    if (actor.accessRole === 'Reviewer') {
      res.status(403).json({ error: 'Reviewers cannot create client profiles.' });
      return;
    }
    const today = getTodayISO_IST();
    const payload = req.body || {};

    const newId = nextSequentialId(
      'CL',
      state.clients.map((c) => c.id),
      2006
    );
    const fullName =
      payload.fullName?.trim() ||
      buildClientFullName(payload.firstName || '', payload.middleName, payload.lastName);

    const candidate = normalizeClientRecord({
      ...payload,
      id: newId,
      fullName,
      onboardedDate: payload.onboardedDate || today,
      clientSince: payload.clientSince || today,
      activities: [
        {
          id: `ACT-${Date.now()}`,
          date: today,
          time: nowTimeIST(),
          type: 'Review',
          summary: 'Client Master profile created.',
          actor: actor.name,
        },
      ],
      history: [
        makeHistoryEntry(actor, 'Profile', `Client profile ${newId} created (${payload.clientType || 'Individual'}).`),
      ],
    });

    // Server-side validation (cannot be bypassed)
    const issues = validateClientRecord(candidate, today);
    if (issues.length > 0) {
      res.status(400).json({ error: issues[0].message, issues });
      return;
    }

    if (!payload.allowDuplicateOverride) {
      const dups = detectDuplicateClients(
        {
          mobile: candidate.contact.primaryMobile,
          email: candidate.contact.email,
          panMasked: candidate.panMasked,
          fullName: candidate.fullName,
          dob: candidate.dob,
        },
        state.clients
      );
      if (dups.length > 0) {
        res.status(409).json({
          error: `Potential duplicate client detected: ${dups[0].client.fullName} (${dups[0].client.id}) matched by ${dups[0].matchedBy.join(', ')}.`,
          duplicates: dups.map((d) => ({
            clientId: d.client.id,
            fullName: d.client.fullName,
            matchedBy: d.matchedBy,
          })),
        });
        return;
      }
    }

    const createdTasks: TaskItem[] = [];
    db.withTransaction(() => {
      db.upsertClientNormalizedTx(candidate);
      const auto = evaluateClientAutomation(
        candidate,
        state.businessRules,
        state.investments,
        state.tasks,
        state.employees,
        today
      );
      let existingTaskIds = state.tasks.map((t) => t.id);
      for (const taskInput of auto.newTasks) {
        const tid = nextSequentialId('TSK', existingTaskIds, 709);
        existingTaskIds.push(tid);
        const fullTask: TaskItem = { ...taskInput, id: tid };
        db.upsertTaskTx(fullTask);
        createdTasks.push(fullTask);
      }
    });

    res.status(201).json({ client: candidate, autoGeneratedTasks: createdTasks });
  });

  api.put('/clients/:id', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    const today = getTodayISO_IST();
    const existing = state.clients.find((c) => c.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    if (!canEditClient(actor, existing)) {
      res.status(403).json({ error: 'You do not have permission to edit this client.' });
      return;
    }

    const incomingPan = typeof req.body?.panMasked === 'string' ? req.body.panMasked : undefined;
    const incomingMobile = typeof req.body?.mobile === 'string' ? req.body.mobile : undefined;
    const preservedPan =
      incomingPan && incomingPan === maskPanDisplay(existing.panMasked) ? existing.panMasked : incomingPan;
    const preservedMobile =
      incomingMobile && incomingMobile === maskPhoneDisplay(existing.mobile)
        ? existing.mobile
        : incomingMobile;

    const mergedRaw = {
      ...existing,
      ...req.body,
      id: existing.id,
      ...(preservedPan !== undefined ? { panMasked: preservedPan } : {}),
      ...(preservedMobile !== undefined ? { mobile: preservedMobile } : {}),
      // Preserve family records automatically even if maritalStatus becomes Unmarried or hasChildren toggles false
      familyMembers: Array.isArray(req.body?.familyMembers) ? req.body.familyMembers : existing.familyMembers,
      nominees: Array.isArray(req.body?.nominees) ? req.body.nominees : existing.nominees,
    };
    const updated = normalizeClientRecord(mergedRaw);

    const issues = validateClientRecord(updated, today);
    if (issues.length > 0) {
      res.status(400).json({ error: issues[0].message, issues });
      return;
    }

    if (existing.kycDetails.kycStatus !== updated.kycDetails.kycStatus) {
      const kycErr = validateKycTransition(existing.kycDetails.kycStatus, updated.kycDetails.kycStatus, {
        rejectionReason: updated.kycDetails.rejectionReason,
        panVerified: updated.documents.panVerified,
        ckycCompleted: updated.documents.ckycCompleted,
        hasUploadedDocs: updated.documentRecords.length > 0,
      });
      if (kycErr) {
        res.status(400).json({ error: kycErr });
        return;
      }
      if (updated.kycDetails.kycStatus === 'Verified') {
        updated.kycDetails = {
          ...updated.kycDetails,
          verifiedDate: updated.kycDetails.verifiedDate || today,
          verifiedByEmployeeId: updated.kycDetails.verifiedByEmployeeId || actor.employeeId,
        };
      }
    }

    // Track meaningful audit history changes
    const historyAdditions: ClientHistoryEntry[] = [];
    if (existing.clientStatus !== updated.clientStatus) {
      historyAdditions.push(
        makeHistoryEntry(
          actor,
          'Status Change',
          `Client Status changed from "${existing.clientStatus}" to "${updated.clientStatus}".`,
          existing.clientStatus,
          updated.clientStatus
        )
      );
    }
    if (existing.segment !== updated.segment) {
      historyAdditions.push(
        makeHistoryEntry(
          actor,
          'Classification Change',
          `Classification changed from "${existing.segment}" to "${updated.segment}".`,
          existing.segment,
          updated.segment
        )
      );
    }
    if (existing.kycDetails.kycStatus !== updated.kycDetails.kycStatus) {
      historyAdditions.push(
        makeHistoryEntry(
          actor,
          'KYC & Account',
          `KYC Status updated from "${existing.kycDetails.kycStatus}" to "${updated.kycDetails.kycStatus}".`,
          existing.kycDetails.kycStatus,
          updated.kycDetails.kycStatus
        )
      );
    }
    if (existing.kycDetails.accountOpeningStatus !== updated.kycDetails.accountOpeningStatus) {
      historyAdditions.push(
        makeHistoryEntry(
          actor,
          'KYC & Account',
          `Account Opening Status updated from "${existing.kycDetails.accountOpeningStatus}" to "${updated.kycDetails.accountOpeningStatus}".`,
          existing.kycDetails.accountOpeningStatus,
          updated.kycDetails.accountOpeningStatus
        )
      );
    }
    if (existing.assignments.primaryRmId !== updated.assignments.primaryRmId) {
      historyAdditions.push(
        makeHistoryEntry(
          actor,
          'Assignment',
          `Primary RM reassigned (${existing.assignments.primaryRmId} → ${updated.assignments.primaryRmId}).`,
          existing.assignments.primaryRmId,
          updated.assignments.primaryRmId
        )
      );
    }
    if (existing.financial.riskProfile !== updated.financial.riskProfile) {
      historyAdditions.push(
        makeHistoryEntry(
          actor,
          'Risk Profile',
          `Risk Profile updated from "${existing.financial.riskProfile}" to "${updated.financial.riskProfile}".`,
          existing.financial.riskProfile,
          updated.financial.riskProfile
        )
      );
    }
    if (historyAdditions.length === 0) {
      historyAdditions.push(
        makeHistoryEntry(actor, 'Profile', 'Updated client master details.')
      );
    }

    updated.history = [...historyAdditions, ...existing.history];

    const createdTasks: TaskItem[] = [];
    db.withTransaction(() => {
      db.upsertClientNormalizedTx(updated);
      const auto = evaluateClientAutomation(
        updated,
        state.businessRules,
        state.investments,
        state.tasks,
        state.employees,
        today
      );
      let existingTaskIds = state.tasks.map((t) => t.id);
      for (const taskInput of auto.newTasks) {
        const tid = nextSequentialId('TSK', existingTaskIds, 709);
        existingTaskIds.push(tid);
        const fullTask: TaskItem = { ...taskInput, id: tid };
        db.upsertTaskTx(fullTask);
        createdTasks.push(fullTask);
      }
    });

    res.json({ client: updated, autoGeneratedTasks: createdTasks });
  });

  api.delete('/clients/:id', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    if (!canPerformBulkOperation(actor)) {
      res.status(403).json({ error: 'Only Admin or Manager roles can archive client records.' });
      return;
    }
    const existing = state.clients.find((c) => c.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    const permanent = String(req.query.permanent || '').toLowerCase() === 'true';
    if (permanent) {
      db.withTransaction(() => {
        db.deleteClientTx(existing.id);
      });
      res.json({ deleted: true, permanent: true, clientId: existing.id });
      return;
    }
    const today = getTodayISO_IST();
    db.withTransaction(() => {
      const archived = {
        ...existing,
        history: [
          makeHistoryEntry(actor, 'Status Change', `Client ${existing.id} archived (soft-deleted).`),
          ...existing.history,
        ],
      };
      db.upsertClientNormalizedTx(archived);
      db.archiveClientTx(existing.id, today);
    });
    res.json({ archived: true, clientId: existing.id });
  });

  api.post('/clients/bulk', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    if (!canPerformBulkOperation(actor)) {
      res.status(403).json({ error: 'Bulk client modifications are restricted to Admin and Manager roles.' });
      return;
    }

    const { clientIds, action, value } = req.body || {};
    if (!Array.isArray(clientIds) || clientIds.length === 0) {
      res.status(400).json({ error: 'At least one client ID must be selected.' });
      return;
    }

    const updatedClients: Client[] = [];
    db.withTransaction(() => {
      for (const cid of clientIds) {
        const existing = state.clients.find((c) => c.id === cid);
        if (!existing || !canEditClient(actor, existing)) continue;
        let next: Client = { ...existing };

        if (action === 'assignRm' && typeof value === 'string') {
          const emp = value ? state.employees.find((e) => e.id === value) : undefined;
          if (value && !emp) continue;
          const label = emp ? emp.name : 'Unassigned';
          next = {
            ...next,
            relationshipManagerId: value,
            assignments: { ...next.assignments, primaryRmId: value },
            history: [
              makeHistoryEntry(actor, 'Assignment', `Bulk assigned Primary RM to ${label}.`, existing.relationshipManagerId, value),
              ...next.history,
            ],
          };
        } else if (action === 'updateStatus' && typeof value === 'string') {
          const status = value as ClientStatus;
          next = {
            ...next,
            clientStatus: status,
            history: [
              makeHistoryEntry(actor, 'Status Change', `Bulk updated status to "${status}".`, existing.clientStatus, status),
              ...next.history,
            ],
          };
        } else if (action === 'updateClassification' && typeof value === 'string') {
          const seg = normalizeSegment(value) as Segment;
          next = {
            ...next,
            segment: seg,
            history: [
              makeHistoryEntry(actor, 'Classification Change', `Bulk updated classification to "${seg}".`, existing.segment, seg),
              ...next.history,
            ],
          };
        }

        const normalized = normalizeClientRecord(next);
        db.upsertClientNormalizedTx(normalized);
        updatedClients.push(normalized);
      }
    });

    res.json({ updatedCount: updatedClients.length, clients: updatedClients });
  });

  // ---------- Document Vault & Access Control ----------

  api.post('/clients/:id/documents', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    if (!canReviewClientKycOrDocs(actor, client)) {
      res.status(403).json({ error: 'Unauthorized to upload documents for this client.' });
      return;
    }

    const rawFileName = String(req.body?.fileName || 'document.pdf').trim();
    const safeFileName = rawFileName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'document.pdf';
    const ext = path.extname(safeFileName).toLowerCase();
    const allowedExts = ['.pdf', '.png', '.jpg', '.jpeg', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt'];
    if (ext && !allowedExts.includes(ext)) {
      res.status(400).json({ error: `Unsupported document file type (${ext}).` });
      return;
    }

    const doc: ClientDocumentRecord = {
      id: `DOC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      clientId: client.id,
      category: req.body?.category || 'KYC Form',
      title: String(req.body?.title || 'Client Document').trim().slice(0, 140),
      fileName: safeFileName,
      fileSizeKB: Math.min(10240, Math.max(1, Number(req.body?.fileSizeKB) || 120)),
      uploadedAt: getTodayISO_IST(),
      uploadedById: actor.employeeId,
      verificationStatus:
        actor.accessRole === 'Admin' || actor.accessRole === 'Reviewer'
          ? (req.body?.verificationStatus === 'Verified' ? 'Verified' : 'Pending')
          : 'Pending',
      sensitive: Boolean(req.body?.sensitive),
      notes: typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 500) : undefined,
    };

    const updated: Client = {
      ...client,
      documentRecords: [doc, ...client.documentRecords],
      history: [
        makeHistoryEntry(actor, 'Document', `Uploaded document "${doc.title}" (${doc.category}).`),
        ...client.history,
      ],
    };

    db.withTransaction(() => {
      db.upsertClientNormalizedTx(updated);
    });

    res.status(201).json({ document: doc, client: updated });
  });

  api.get('/clients/:id/documents/:docId', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    const shared = Boolean(state.settings.sharedTeamVisibility);
    const client = state.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    const doc = client.documentRecords.find((d) => d.id === req.params.docId);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    if (!canAccessDocument(actor, doc, client, shared)) {
      res.status(403).json({ error: 'Insufficient permissions to access sensitive client document.' });
      return;
    }
    const logged = {
      ...client,
      history: [
        makeHistoryEntry(actor, 'Document', `Accessed document "${doc.title}" (${doc.id}).`),
        ...client.history,
      ],
    };
    db.withTransaction(() => db.upsertClientNormalizedTx(logged));
    res.json({ document: doc });
  });

  // ---------- Leads & Transactional Lead-to-Client Conversion ----------

  api.post('/leads', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create leads.' });
      return;
    }
    const rawFirst = String(req.body?.firstName || '').trim();
    const rawLast = String(req.body?.lastName || '').trim();
    const computedFullName =
      String(req.body?.fullName || '').trim() || [rawFirst, rawLast].filter(Boolean).join(' ').trim();
    if (!computedFullName) {
      res.status(400).json({ error: 'Lead Full Name is required.' });
      return;
    }
    if (!req.body?.allowDuplicateOverride) {
      const dup = findDuplicateLead(state.leads, {
        mobile: req.body?.mobile,
        email: req.body?.email,
      });
      if (dup) {
        res.status(409).json({
          error: `Duplicate lead detected (${dup.existingLead.id} — ${dup.existingLead.fullName}) matching ${dup.matchedBy}. Duplicate leads are blocked.`,
          duplicateLeadId: dup.existingLead.id,
          duplicateLeadName: dup.existingLead.fullName,
          matchedBy: dup.matchedBy,
        });
        return;
      }
    }
    const today = getTodayISO_IST();
    const nowIso = new Date().toISOString();
    const newId = nextSequentialId(
      'LD',
      state.leads.map((l) => l.id),
      1015
    );
    const initialStage = req.body?.workingStage || 'Initial Contact';
    const lead: Lead = {
      ...req.body,
      id: newId,
      fullName: computedFullName,
      mobile: String(req.body?.mobile || '').trim(),
      email: String(req.body?.email || '').trim(),
      leadOwnerId: String(req.body?.leadOwnerId || actor.employeeId),
      leadSource: req.body?.leadSource || 'Direct',
      leadStatus: req.body?.leadStatus || 'OPEN',
      workingStage: initialStage,
      productInterest: req.body?.productInterest || 'Mutual Funds',
      expectedInvestment: Number(req.body?.expectedInvestment) || 0,
      priority: req.body?.priority || 'Medium',
      nextFollowUpDate: req.body?.nextFollowUpDate || today,
      meetingStatus: req.body?.meetingStatus || 'Not Scheduled',
      followUpStatus: req.body?.followUpStatus || 'Pending',
      kycStatus: req.body?.kycStatus || 'Not Started',
      documentStatus: req.body?.documentStatus || 'Not Requested',
      accountOpeningStatus: req.body?.accountOpeningStatus || 'Not Initiated',
      conversionReadiness: req.body?.conversionReadiness || 'Not Ready',
      notes: String(req.body?.notes || ''),
      segment: normalizeSegment(req.body?.segment),
      createdAt: today,
      enquiryDate: req.body?.enquiryDate || today,
      stageEnteredAt: nowIso,
      stageHistory: [
        {
          stage: initialStage,
          enteredAt: nowIso,
          updatedById: actor.employeeId,
        },
      ],
      activities: [
        {
          id: `ACT-${Date.now()}`,
          date: today,
          time: nowTimeIST(),
          type: 'Stage Update',
          summary: `Lead created at stage "${initialStage}".`,
          actor: actor.name,
        },
      ],
    };
    if (lead.closureOutcome === 'Converted' || lead.workingStage === 'Converted to Client') {
      res.status(400).json({ error: 'Leads can only be marked Converted through the Convert to Client onboarding workflow.' });
      return;
    }
    if (
      (lead.closureOutcome === 'Lost' || lead.closureOutcome === 'Unqualified') &&
      !String(lead.lostReason || '').trim()
    ) {
      res.status(400).json({ error: 'Lost / Unqualified Reason is mandatory when closing a lead as Lost or Unqualified.' });
      return;
    }
    let createdTask: TaskItem | null = null;
    if (lead.nextFollowUpDate && lead.leadStatus !== 'CLOSED') {
      const autoKey = `lead-followup-${lead.id}-${lead.nextFollowUpDate}`;
      const exists = state.tasks.some((t) => t.automationKey === autoKey && t.status !== 'Cancelled');
      if (!exists) {
        createdTask = {
          id: nextSequentialId('TSK', state.tasks.map((t) => t.id), 709),
          title: `Lead Follow-up: ${lead.fullName} (${lead.productInterest || 'Advisory'})`,
          relatedType: 'Lead',
          relatedId: lead.id,
          assignedToId: lead.leadOwnerId || actor.employeeId,
          dueDate: lead.nextFollowUpDate,
          dueTime: '11:00 AM',
          type: 'Follow-up',
          priority: lead.priority || 'Medium',
          status: lead.nextFollowUpDate < today ? 'Overdue' : 'Pending',
          automationKey: autoKey,
          isAutoGenerated: true,
          notes: `Auto-scheduled from Lead ${lead.id} next follow-up date.`,
        };
      }
    }
    db.withTransaction(() => {
      db.upsertLeadTx(lead);
      if (createdTask) db.upsertTaskTx(createdTask);
    });
    res.status(201).json({ lead, createdTask });
  });

  api.put('/leads/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot modify leads.' });
      return;
    }
    const state = db.loadState();
    const existing = state.leads.find((l) => l.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    if (existing.convertedClientId && req.body?.leadStatus === 'OPEN') {
      res.status(400).json({ error: 'Converted leads cannot be reopened. Manage the linked Client Master profile instead.' });
      return;
    }
    const today = getTodayISO_IST();
    const nowIso = new Date().toISOString();
    const nextStage = req.body?.workingStage || existing.workingStage;
    const stageChanged = nextStage !== existing.workingStage;
    const nextHistory = [...(existing.stageHistory || [])];
    if (stageChanged) {
      if (nextHistory.length > 0 && !nextHistory[nextHistory.length - 1].exitedAt) {
        nextHistory[nextHistory.length - 1] = {
          ...nextHistory[nextHistory.length - 1],
          exitedAt: nowIso,
        };
      }
      nextHistory.push({
        stage: nextStage,
        enteredAt: nowIso,
        updatedById: actor.employeeId,
      });
    }
    if (
      !existing.convertedClientId &&
      (req.body?.closureOutcome === 'Converted' || req.body?.workingStage === 'Converted to Client')
    ) {
      res.status(400).json({
        error: 'Leads become Converted automatically when onboarded via the Convert to Client workflow.',
      });
      return;
    }
    if (!req.body?.allowDuplicateOverride) {
      const dup = findDuplicateLead(state.leads, {
        mobile: req.body?.mobile ?? existing.mobile,
        email: req.body?.email ?? existing.email,
        excludeLeadId: existing.id,
      });
      if (dup) {
        res.status(409).json({
          error: `Duplicate lead detected (${dup.existingLead.id} — ${dup.existingLead.fullName}) matching ${dup.matchedBy}.`,
          duplicateLeadId: dup.existingLead.id,
          duplicateLeadName: dup.existingLead.fullName,
          matchedBy: dup.matchedBy,
        });
        return;
      }
    }
    const lead: Lead = {
      ...existing,
      ...req.body,
      id: existing.id,
      segment: normalizeSegment(req.body?.segment || existing.segment),
      stageEnteredAt: stageChanged ? nowIso : existing.stageEnteredAt || existing.createdAt,
      stageHistory: nextHistory,
    };
    const workflowRuleErr = !existing.convertedClientId ? validateLeadManualUpdate(lead) : null;
    if (workflowRuleErr) {
      res.status(400).json({ error: workflowRuleErr });
      return;
    }
    if (
      (lead.closureOutcome === 'Lost' || lead.closureOutcome === 'Unqualified') &&
      !String(lead.lostReason || '').trim()
    ) {
      res.status(400).json({ error: 'Lost / Unqualified Reason is mandatory when closing a lead as Lost or Unqualified.' });
      return;
    }
    let createdTask: TaskItem | null = null;
    if (
      lead.leadStatus !== 'CLOSED' &&
      !lead.isArchived &&
      lead.nextFollowUpDate &&
      lead.nextFollowUpDate !== existing.nextFollowUpDate
    ) {
      const autoKey = `lead-followup-${lead.id}-${lead.nextFollowUpDate}`;
      const exists = state.tasks.some((t) => t.automationKey === autoKey && t.status !== 'Cancelled');
      if (!exists) {
        createdTask = {
          id: nextSequentialId('TSK', state.tasks.map((t) => t.id), 709),
          title: `Lead Follow-up: ${lead.fullName} (${lead.productInterest || 'Advisory'})`,
          relatedType: 'Lead',
          relatedId: lead.id,
          assignedToId: lead.leadOwnerId || actor.employeeId,
          dueDate: lead.nextFollowUpDate,
          dueTime: '11:00 AM',
          type: 'Follow-up',
          priority: lead.priority || 'Medium',
          status: lead.nextFollowUpDate < today ? 'Overdue' : 'Pending',
          automationKey: autoKey,
          isAutoGenerated: true,
          notes: `Auto-scheduled from Lead ${lead.id} follow-up update.`,
        };
      }
    }
    db.withTransaction(() => {
      db.upsertLeadTx(lead);
      if (createdTask) db.upsertTaskTx(createdTask);
    });
    res.json({ lead, createdTask });
  });

  api.post('/leads/:id/archive', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot archive leads.' });
      return;
    }
    const state = db.loadState();
    const existing = state.leads.find((l) => l.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    const today = getTodayISO_IST();
    const updated: Lead = {
      ...existing,
      isArchived: true,
      archivedAt: today,
      activities: [
        {
          id: `ACT-${Date.now()}`,
          date: today,
          time: nowTimeIST(),
          type: 'Stage Update',
          summary: `Lead archived${req.body?.reason ? `: ${String(req.body.reason)}` : '.'}`,
          actor: actor.name,
        },
        ...existing.activities,
      ],
    };
    db.withTransaction(() => db.upsertLeadTx(updated));
    res.json({ lead: updated });
  });

  api.post('/leads/:id/restore', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot restore leads.' });
      return;
    }
    const state = db.loadState();
    const existing = state.leads.find((l) => l.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    const today = getTodayISO_IST();
    const updated: Lead = {
      ...existing,
      isArchived: false,
      archivedAt: undefined,
      activities: [
        {
          id: `ACT-${Date.now()}`,
          date: today,
          time: nowTimeIST(),
          type: 'Stage Update',
          summary: 'Lead restored from archive.',
          actor: actor.name,
        },
        ...existing.activities,
      ],
    };
    db.withTransaction(() => db.upsertLeadTx(updated));
    res.json({ lead: updated });
  });

  api.delete('/leads/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot delete leads.' });
      return;
    }
    const state = db.loadState();
    const existing = state.leads.find((l) => l.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    if (existing.convertedClientId || existing.closureOutcome === 'Converted') {
      res.status(400).json({ error: 'Converted leads cannot be deleted to preserve Client Master audit traceability.' });
      return;
    }
    db.withTransaction(() => db.deleteLeadTx(req.params.id));
    res.json({ deleted: true });
  });

  api.post('/leads/:id/convert', (req: Request, res: Response) => {
    const state = db.loadState();
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot convert leads into clients.' });
      return;
    }
    const lead = state.leads.find((l) => l.id === req.params.id);
    if (!lead) {
      res.status(404).json({ error: 'Lead not found.' });
      return;
    }
    if (lead.convertedClientId || lead.closureOutcome === 'Converted') {
      res.status(409).json({
        error: `Lead ${lead.id} has already been converted (${lead.convertedClientId || 'Converted'}). Duplicate conversion blocked.`,
      });
      return;
    }

    if (
      actor.accessRole !== 'Admin' &&
      actor.accessRole !== 'Manager' &&
      lead.leadOwnerId &&
      lead.leadOwnerId !== actor.employeeId
    ) {
      res.status(403).json({ error: 'Only Admin, Manager, or the assigned Lead Owner can convert this lead.' });
      return;
    }

    const today = getTodayISO_IST();
    const payload = req.body || {};
    const conversionActivity: ActivityLog = {
      id: `ACT-CONV-${Date.now()}`,
      date: today,
      time: nowTimeIST(),
      type: 'Conversion',
      summary: `Converted from Lead ${lead.id} (${lead.productInterest}).`,
      actor: actor.name,
    };

    const linkedGoals = state.goals.filter((g) => g.linkedType === 'Lead' && g.linkedId === lead.id);

    let resultingClient: Client;
    if (payload.mode === 'link' && payload.existingClientId) {
      const existing = state.clients.find((c) => c.id === payload.existingClientId);
      if (!existing) {
        res.status(404).json({ error: 'Target existing client not found.' });
        return;
      }
      if (!canEditClient(actor, existing)) {
        res.status(403).json({ error: 'Unauthorized to link lead to another advisor client.' });
        return;
      }
      resultingClient = normalizeClientRecord({
        ...existing,
        activities: [conversionActivity, ...lead.activities, ...existing.activities],
        history: [
          makeHistoryEntry(actor, 'Conversion', `Linked Lead ${lead.id} to existing Client ${existing.id}.`),
          ...existing.history,
        ],
        notes: existing.notes ? `${existing.notes}\nLinked Lead ${lead.id}: ${lead.notes}` : lead.notes,
      });
    } else {
      if (!payload.allowDuplicate) {
        const dupes = detectDuplicateClients(
          { fullName: lead.fullName, mobile: lead.mobile, email: lead.email, dob: payload.dob || lead.dob },
          state.clients
        );
        if (dupes.length > 0) {
          res.status(409).json({
            error: `Possible duplicate client found (${dupes[0].client.id} — ${dupes[0].client.fullName}). Link to existing client or confirm allowDuplicate.`,
            duplicates: dupes.map((d) => ({ id: d.client.id, fullName: d.client.fullName, matchedBy: d.matchedBy })),
          });
          return;
        }
      }
      const newClientId = nextSequentialId(
        'CL',
        state.clients.map((c) => c.id),
        2006
      );
      const [y, m, d] = today.split('-').map(Number);
      const nextReviewDate = new Date(
        Date.UTC(y, m - 1, d + (state.settings.defaultReviewCycleDays || 90))
      )
        .toISOString()
        .slice(0, 10);

      const kycDocs = lead.kycChecklist;
      const convertedRiskProfile = lead.riskAssessment?.category || 'Moderate';
      resultingClient = normalizeClientRecord({
        id: newClientId,
        fullName: lead.fullName,
        mobile: lead.mobile,
        email: lead.email,
        dob: payload.dob || lead.dob || '',
        city: payload.city || lead.city || '',
        maritalStatus: payload.maritalStatus || lead.maritalStatus || 'Unmarried',
        panMasked: payload.panMasked || '',
        segment: normalizeSegment(lead.segment),
        relationshipManagerId: lead.leadOwnerId || actor.employeeId,
        investmentHeadId: payload.investmentHeadId || actor.employeeId,
        clientStatus: 'New',
        kycStatus: payload.checklist?.kycVerified ? 'Verified' : kycDocs && Object.values(kycDocs).some(Boolean) ? 'Documents Received' : 'Documents Requested',
        accountOpeningStatus: lead.accountOpeningStatus === 'Opened' ? 'Opened' : 'Application Started',
        onboardedDate: today,
        clientSince: today,
        nextClientReview: nextReviewDate,
        sourceLeadId: lead.id,
        sourceOfClient: lead.leadSource,
        financial: {
          riskProfile: lead.riskAssessment ? convertedRiskProfile : 'Not Assessed',
          riskAssessmentDate: lead.riskAssessment?.assessedAt?.slice(0, 10),
          advisorConfirmed: false,
        },
        documents: {
          panVerified: Boolean(kycDocs?.panCard || payload.checklist?.documentsCollected),
          ckycCompleted: Boolean(kycDocs?.fatcaCkyc || payload.checklist?.kycVerified),
          aadhaarLinked: Boolean(kycDocs?.aadhaarCard || payload.checklist?.kycVerified),
          bankMandateVerified: Boolean(kycDocs?.bankStatement || payload.checklist?.documentsCollected),
          nomineeUpdated: Boolean(kycDocs?.nomineeDetails || payload.checklist?.goalAlignmentReviewed),
          fatcaSigned: Boolean(kycDocs?.fatcaCkyc || payload.checklist?.clientConsentConfirmed),
        },
        activities: [conversionActivity, ...lead.activities],
        history: [
          makeHistoryEntry(
            actor,
            'Conversion',
            `Converted Lead ${lead.id} into new Client ${newClientId}. Transferred ${linkedGoals.length} goals, ${lead.activities.length} activity logs${lead.riskAssessment ? ', Risk Appetite assessment' : ''}${lead.savedSipProposals?.length ? `, and ${lead.savedSipProposals.length} SIP proposal(s)` : ''}.`
          ),
        ],
        notes: lead.notes,
      });
    }

    let transferredRiskId: string | undefined;
    let proposalsTransferred = 0;

    db.withTransaction(() => {
      db.upsertClientNormalizedTx(resultingClient);
      db.upsertLeadTx({
        ...lead,
        leadStatus: 'CLOSED',
        closureOutcome: 'Converted',
        convertedClientId: resultingClient.id,
        workingStage: 'Ready for Conversion',
        conversionReadiness: 'Ready for Conversion',
        activities: [conversionActivity, ...lead.activities],
      });
      for (const g of linkedGoals) {
        db.upsertGoalTx({ ...g, linkedType: 'Client', linkedId: resultingClient.id });
      }
      for (const t of state.tasks) {
        if (t.relatedType === 'Lead' && t.relatedId === lead.id) {
          db.upsertTaskTx({ ...t, relatedType: 'Client', relatedId: resultingClient.id });
        }
      }
      // Transfer Lead Risk Appetite assessment into client risk_assessments table
      if (lead.riskAssessment) {
        transferredRiskId = nextSequentialId(
          'RSK',
          db.loadRiskAssessments().map((r) => r.id),
          100
        );
        db.saveRiskAssessmentTx({
          id: transferredRiskId,
          clientId: resultingClient.id,
          answers: lead.riskAssessment.answers,
          totalScore: lead.riskAssessment.totalScore,
          maxScore: lead.riskAssessment.maxScore,
          category: lead.riskAssessment.category,
          rationale: lead.riskAssessment.rationale,
          assessedById: lead.riskAssessment.assessedById || actor.employeeId,
          assessedAt: lead.riskAssessment.assessedAt || new Date().toISOString(),
          isCurrent: true,
        });
      }
      // Transfer saved Lead SIP Proposals into client sip_proposals table
      if (Array.isArray(lead.savedSipProposals) && lead.savedSipProposals.length > 0) {
        const existingIds = db.loadSipProposals().map((p) => p.id);
        for (const draft of lead.savedSipProposals) {
          const propId = nextSequentialId('SIPP', existingIds, 100);
          existingIds.push(propId);
          db.upsertSipProposalTx({
            id: propId,
            clientId: resultingClient.id,
            riskAssessmentId: transferredRiskId,
            title: draft.title,
            objective: draft.objective,
            monthlyBudget: draft.monthlyBudget,
            lumpsum: draft.lumpsum,
            stepUpPct: draft.stepUpPct,
            durationYears: draft.durationYears,
            expectedReturnPct: draft.expectedReturnPct,
            targetCorpus: draft.targetCorpus,
            linkedGoalIds: linkedGoals.map((g) => g.id),
            preferredProducts: [],
            riskCategory: draft.riskCategory,
            scenarios: draft.scenarios,
            version: 1,
            status: 'Shared',
            notes: NON_GUARANTEED_DISCLAIMER,
            createdById: actor.employeeId,
            updatedById: actor.employeeId,
            createdAt: draft.createdAt || new Date().toISOString(),
            updatedAt: draft.updatedAt || new Date().toISOString(),
          });
          proposalsTransferred += 1;
        }
      }
    });

    res.json({
      client: resultingClient,
      goalsTransferred: linkedGoals.length,
      activitiesTransferred: lead.activities.length,
      proposalsTransferred,
      riskTransferred: Boolean(transferredRiskId),
    });
  });

  // ---------- Supporting Entities (Investments, Goals, Tasks, Reviews, Revenues, Products, Settings, Rules) ----------

  const syncAutoSegmentForClient = (
    client: Client,
    investmentsList: Investment[],
    reviewsList: ClientReview[],
    tasksList: TaskItem[],
    actor: SessionActor,
    settings: OrganizationSettings,
    todayISO: string
  ) => {
    const metrics = computeClientAumMetrics(client, investmentsList, reviewsList, tasksList, todayISO);
    const evalSeg = evaluateAutoSegmentFromAum(client, metrics.currentAum, settings.classificationThresholds);
    if (evalSeg.changed) {
      const updatedClient = normalizeClientRecord({
        ...client,
        segment: evalSeg.nextSegment,
        history: [
          makeHistoryEntry(
            actor,
            'Classification Change',
            `Auto-classified from "${client.segment}" to "${evalSeg.nextSegment}" based on portfolio AUM (${evalSeg.reason}).`,
            client.segment,
            evalSeg.nextSegment
          ),
          ...client.history,
        ],
      });
      db.upsertClientNormalizedTx(updatedClient);
      return updatedClient;
    }
    return client;
  };

  api.post('/investments', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create investment holdings.' });
      return;
    }
    const state = db.loadState();
    const err = validateInvestmentPayload(req.body || {});
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    const client = state.clients.find((c) => c.id === req.body?.clientId);
    if (!client) {
      res.status(404).json({ error: 'Linked client not found.' });
      return;
    }
    if (!canEditClient(actor, client)) {
      res.status(403).json({ error: 'Insufficient permission to add investments for this client.' });
      return;
    }
    const id = nextSequentialId(
      'INV',
      state.investments.map((i) => i.id),
      4011
    );
    const inv: Investment = { ...req.body, id };
    let updatedClient = client;
    db.withTransaction(() => {
      db.upsertInvestmentTx(inv);
      const nextInvList = [inv, ...state.investments];
      updatedClient = syncAutoSegmentForClient(
        client,
        nextInvList,
        state.reviews,
        state.tasks,
        actor,
        state.settings,
        getTodayISO_IST()
      );
    });
    res.status(201).json({ investment: inv, updatedClient });
  });

  api.put('/investments/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot modify investment holdings.' });
      return;
    }
    const state = db.loadState();
    const existing = state.investments.find((i) => i.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Investment holding not found.' });
      return;
    }
    const merged: Investment = { ...existing, ...req.body, id: existing.id };
    const err = validateInvestmentPayload(merged);
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    const client = state.clients.find((c) => c.id === merged.clientId);
    if (!client) {
      res.status(404).json({ error: 'Linked client not found.' });
      return;
    }
    if (!canEditClient(actor, client)) {
      res.status(403).json({ error: 'Insufficient permission to modify investments for this client.' });
      return;
    }
    let updatedClient = client;
    db.withTransaction(() => {
      db.upsertInvestmentTx(merged);
      const nextInvList = state.investments.map((i) => (i.id === merged.id ? merged : i));
      updatedClient = syncAutoSegmentForClient(
        client,
        nextInvList,
        state.reviews,
        state.tasks,
        actor,
        state.settings,
        getTodayISO_IST()
      );
      const histEntry = makeHistoryEntry(
        actor,
        'Investment',
        `Updated product holding "${merged.productName}" (${merged.id}) — Invested: ₹${Number(merged.investedAmount || 0).toLocaleString('en-IN')}, Current: ₹${Number(merged.currentValue || 0).toLocaleString('en-IN')}, Status: ${merged.valuationStatus || 'Updated'}.`
      );
      updatedClient = {
        ...updatedClient,
        history: [histEntry, ...updatedClient.history],
      };
      db.upsertClientNormalizedTx(updatedClient);
    });
    res.json({ investment: merged, updatedClient });
  });

  api.delete('/investments/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot delete investment holdings.' });
      return;
    }
    const state = db.loadState();
    const existing = state.investments.find((i) => i.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Investment holding not found.' });
      return;
    }
    const client = state.clients.find((c) => c.id === existing.clientId);
    if (client && !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Insufficient permission to delete investments for this client.' });
      return;
    }
    db.withTransaction(() => {
      db.deleteInvestmentTx(req.params.id);
      if (client) {
        const nextInvList = state.investments.filter((i) => i.id !== req.params.id);
        syncAutoSegmentForClient(
          client,
          nextInvList,
          state.reviews,
          state.tasks,
          actor,
          state.settings,
          getTodayISO_IST()
        );
      }
    });
    res.json({ deleted: true });
  });

  api.post('/goals', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create financial goals.' });
      return;
    }
    if (!String(req.body?.goalName || req.body?.name || '').trim() || Number(req.body?.targetAmount) <= 0) {
      res.status(400).json({ error: 'Goal name and positive Target Amount are required.' });
      return;
    }
    const state = db.loadState();
    if (req.body?.linkedType === 'Client') {
      const client = state.clients.find((c) => c.id === req.body?.linkedId);
      if (!client) {
        res.status(404).json({ error: 'Linked client not found.' });
        return;
      }
      if (!canEditClient(actor, client)) {
        res.status(403).json({ error: 'Insufficient permission to add goals for this client.' });
        return;
      }
    }
    const id = nextSequentialId(
      'GL',
      state.goals.map((g) => g.id),
      3011
    );
    const goal: FinancialGoal = { ...req.body, id };
    db.withTransaction(() => db.upsertGoalTx(goal));
    res.status(201).json({ goal });
  });

  api.put('/goals/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot update financial goals.' });
      return;
    }
    const state = db.loadState();
    const existing = state.goals.find((g) => g.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Financial goal not found.' });
      return;
    }
    if (existing.linkedType === 'Client') {
      const client = state.clients.find((c) => c.id === existing.linkedId);
      if (client && !canEditClient(actor, client)) {
        res.status(403).json({ error: 'Insufficient permission to update goals for this client.' });
        return;
      }
    }
    const goal: FinancialGoal = { ...existing, ...req.body, id: existing.id };
    if (!String(goal.goalName || (req.body as { name?: string })?.name || '').trim() || Number(goal.targetAmount) <= 0) {
      res.status(400).json({ error: 'Goal name and positive Target Amount are required.' });
      return;
    }
    db.withTransaction(() => db.upsertGoalTx(goal));
    res.json({ goal });
  });

  api.delete('/goals/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot delete financial goals.' });
      return;
    }
    const state = db.loadState();
    const existing = state.goals.find((g) => g.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Financial goal not found.' });
      return;
    }
    if (existing.linkedType === 'Client') {
      const client = state.clients.find((c) => c.id === existing.linkedId);
      if (client && !canEditClient(actor, client)) {
        res.status(403).json({ error: 'Insufficient permission to delete goals for this client.' });
        return;
      }
    }
    db.withTransaction(() => db.deleteGoalTx(req.params.id));
    res.json({ deleted: true });
  });

  api.post('/tasks', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create general tasks.' });
      return;
    }
    if (!String(req.body?.title || '').trim() || !String(req.body?.dueDate || '').trim()) {
      res.status(400).json({ error: 'Task title and due date are required.' });
      return;
    }
    const state = db.loadState();
    const id = nextSequentialId(
      'TSK',
      state.tasks.map((t) => t.id),
      709
    );
    const task: TaskItem = { ...req.body, id };
    db.withTransaction(() => db.upsertTaskTx(task));
    res.status(201).json({ task });
  });

  api.put('/tasks/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const state = db.loadState();
    const existing = state.tasks.find((t) => t.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (actor.accessRole === 'Reviewer' && existing.assignedToId !== actor.employeeId) {
      res.status(403).json({ error: 'Reviewers can only update tasks assigned to them.' });
      return;
    }
    if (actor.accessRole === 'Advisor' && existing.assignedToId !== actor.employeeId) {
      const linkedClient =
        existing.relatedType === 'Client'
          ? state.clients.find((c) => c.id === existing.relatedId)
          : null;
      if (!linkedClient || !canEditClient(actor, linkedClient)) {
        res.status(403).json({ error: 'Advisors can only update tasks assigned to them or their clients.' });
        return;
      }
    }
    const today = getTodayISO_IST();
    const task: TaskItem = { ...existing, ...req.body, id: existing.id };
    if (task.status === 'Cancelled' && !String(task.cancelledReason || '').trim()) {
      res.status(400).json({ error: 'A cancellation reason is required when cancelling a task.' });
      return;
    }
    if (task.status === 'Completed' && !task.completionDate) {
      task.completionDate = today;
    }
    if (task.status !== existing.status || task.dueDate !== existing.dueDate) {
      const historyEntry = {
        timestamp: new Date().toISOString(),
        actor: actor.name,
        summary:
          task.status === 'Cancelled'
            ? `Cancelled: ${task.cancelledReason || 'No reason provided'}`
            : task.dueDate !== existing.dueDate
            ? `Due date changed ${existing.dueDate} -> ${task.dueDate}`
            : `Status ${existing.status} -> ${task.status}`,
      };
      task.activityHistory = [historyEntry, ...(existing.activityHistory || [])].slice(0, 30);
    }
    db.withTransaction(() => db.upsertTaskTx(task));
    res.json({ task });
  });

  api.post('/reviews', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot log portfolio reviews.' });
      return;
    }
    const state = db.loadState();
    const id = nextSequentialId(
      'REVW',
      state.reviews.map((r) => r.id),
      804
    );
    const review: ClientReview = { ...req.body, id };
    db.withTransaction(() => db.upsertReviewTx(review));
    res.status(201).json({ review });
  });

  api.put('/reviews/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot modify portfolio reviews.' });
      return;
    }
    const state = db.loadState();
    const existing = state.reviews.find((r) => r.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Client review not found.' });
      return;
    }
    const reviewClient = state.clients.find((c) => c.id === existing.clientId);
    if (reviewClient && !canEditClient(actor, reviewClient)) {
      res.status(403).json({ error: 'Insufficient permission to update reviews for this client.' });
      return;
    }
    const review: ClientReview = { ...existing, ...req.body, id: existing.id };
    db.withTransaction(() => db.upsertReviewTx(review));
    res.json({ review });
  });

  api.post('/revenues', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create revenue records.' });
      return;
    }
    const err = validateRevenuePayload(req.body || {});
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    const state = db.loadState();
    const client = state.clients.find((c) => c.id === req.body?.clientId);
    if (!client) {
      res.status(404).json({ error: 'Linked client not found for revenue entry.' });
      return;
    }
    if (!canEditClient(actor, client)) {
      res.status(403).json({ error: 'Insufficient permission to log revenue for this client.' });
      return;
    }
    const id = nextSequentialId(
      'REV',
      state.revenues.map((r) => r.id),
      5008
    );
    const revenue: RevenueRecord = { ...req.body, id };
    db.withTransaction(() => db.upsertRevenueTx(revenue));
    res.status(201).json({ revenue });
  });

  api.put('/revenues/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot modify revenue records.' });
      return;
    }
    const state = db.loadState();
    const existing = state.revenues.find((r) => r.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Revenue record not found.' });
      return;
    }
    const revClient = state.clients.find((c) => c.id === existing.clientId);
    if (revClient && !canEditClient(actor, revClient)) {
      res.status(403).json({ error: 'Insufficient permission to modify revenue for this client.' });
      return;
    }
    const revenue: RevenueRecord = { ...existing, ...req.body, id: existing.id };
    const err = validateRevenuePayload(revenue);
    if (err) {
      res.status(400).json({ error: err });
      return;
    }
    db.withTransaction(() => db.upsertRevenueTx(revenue));
    res.json({ revenue });
  });

  api.post('/products', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can add products.' });
      return;
    }
    if (!String(req.body?.name || '').trim()) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }
    const state = db.loadState();
    const maxNum = state.products.reduce((max, p) => {
      const n = parseInt(p.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 7);
    const product: Product = { ...req.body, id: `PRD-${String(maxNum + 1).padStart(2, '0')}` };
    db.withTransaction(() => db.upsertProductTx(product));
    res.status(201).json({ product });
  });

  api.put('/products/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can edit products.' });
      return;
    }
    const product: Product = { ...req.body, id: req.params.id };
    db.withTransaction(() => db.upsertProductTx(product));
    res.json({ product });
  });

  api.delete('/products/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can delete products.' });
      return;
    }
    const state = db.loadState();
    const existing = state.products.find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    db.withTransaction(() => db.deleteProductTx(existing.id));
    res.json({ deletedId: existing.id });
  });

  api.post('/business-goals', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can create business targets.' });
      return;
    }
    if (Number(req.body?.targetValue) < 0) {
      res.status(400).json({ error: 'Business target value cannot be negative.' });
      return;
    }
    const state = db.loadState();
    const maxNum = state.businessGoals.reduce((max, b) => {
      const n = parseInt(b.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 11);
    const bg: BusinessGoal = { ...req.body, id: `BG-${String(maxNum + 1).padStart(2, '0')}` };
    db.withTransaction(() => db.upsertBusinessGoalTx(bg));
    res.status(201).json({ businessGoal: bg });
  });

  api.put('/business-goals/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can update business targets.' });
      return;
    }
    if (req.body?.targetValue !== undefined && Number(req.body.targetValue) < 0) {
      res.status(400).json({ error: 'Business target value cannot be negative.' });
      return;
    }
    const bg: BusinessGoal = { ...req.body, id: req.params.id };
    db.withTransaction(() => db.upsertBusinessGoalTx(bg));
    res.json({ businessGoal: bg });
  });

  api.put('/settings', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canManageBusinessRules(actor) && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can update organization settings.' });
      return;
    }
    const settings: OrganizationSettings = req.body;
    db.withTransaction(() => db.upsertSettingsTx(settings));
    res.json({ settings });
  });

  api.put('/rules', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canManageBusinessRules(actor)) {
      res.status(403).json({ error: 'Only Admin role can modify business automation rules.' });
      return;
    }
    const rules = req.body?.rules as BusinessRule[] | undefined;
    if (!Array.isArray(rules)) {
      res.status(400).json({ error: 'Expected rules array.' });
      return;
    }
    db.withTransaction(() => {
      for (const r of rules) db.upsertRuleTx(r);
    });
    res.json({ rules });
  });

  api.post('/rules/run-automation', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can run organization-wide rule automation.' });
      return;
    }
    const state = db.loadState();
    const today = getTodayISO_IST();
    const createdTasks: TaskItem[] = [];

    db.withTransaction(() => {
      const existingTaskIds = state.tasks.map((t) => t.id);
      const accumulatedTasks = [...state.tasks];
      for (const client of state.clients) {
        const auto = evaluateClientAutomation(
          client,
          state.businessRules,
          state.investments,
          accumulatedTasks,
          state.employees,
          today
        );
        for (const t of auto.newTasks) {
          const tid = nextSequentialId('TSK', existingTaskIds, 709);
          existingTaskIds.push(tid);
          const fullTask: TaskItem = { ...t, id: tid };
          db.upsertTaskTx(fullTask);
          accumulatedTasks.push(fullTask);
          createdTasks.push(fullTask);
        }
      }
    });

    res.json({ createdCount: createdTasks.length, createdTasks });
  });

  api.put('/employees/:id/status', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canManageBusinessRules(actor)) {
      res.status(403).json({ error: 'Only Admin role can activate or deactivate employees.' });
      return;
    }
    const state = db.loadState();
    const emp = state.employees.find((e) => e.id === req.params.id);
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    const updated = { ...emp, isActive: Boolean(req.body?.isActive) };
    db.withTransaction(() => db.upsertEmployeeTx(updated));
    res.json({ employee: updated });
  });

  // ---------- Excel / CSV Import Pipeline & Rollback ----------

  api.get('/imports', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can view import audit batches.' });
      return;
    }
    const state = db.loadState();
    res.json({ batches: state.importBatches || [] });
  });

  api.post('/imports/execute', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole === 'Reviewer') {
      res.status(403).json({ error: 'Reviewers cannot execute data imports.' });
      return;
    }

    const state = db.loadState();
    const body = req.body || {};
    const targetModule = body.targetModule;
    if (
      targetModule !== 'Clients' &&
      targetModule !== 'Investments' &&
      targetModule !== 'Leads' &&
      targetModule !== 'Contacts'
    ) {
      res.status(400).json({ error: 'Invalid targetModule. Expected Clients, Investments, Leads, or Contacts.' });
      return;
    }

    const incomingClients: Client[] = Array.isArray(body.clients)
      ? body.clients.map((c: Partial<Client> & { fullName: string }) => normalizeClientRecord(c))
      : [];
    const incomingInvestments: Investment[] = Array.isArray(body.investments) ? body.investments : [];
    const incomingLeads: Lead[] = Array.isArray(body.leads) ? body.leads : [];
    const incomingContacts: SmartContact[] = Array.isArray(body.contacts) ? body.contacts : [];

    const validClientIds = new Set([
      ...state.clients.map((c) => c.id),
      ...incomingClients.map((c) => c.id),
    ]);
    for (const inv of incomingInvestments) {
      if (!inv.clientId || !validClientIds.has(inv.clientId)) {
        res.status(400).json({
          error: `Imported investment ${inv.id || ''} references unknown clientId "${inv.clientId || ''}".`,
        });
        return;
      }
    }

    const existingIdSet = new Set(
      targetModule === 'Clients'
        ? state.clients.map((c) => c.id)
        : targetModule === 'Investments'
        ? state.investments.map((i) => i.id)
        : targetModule === 'Leads'
        ? state.leads.map((l) => l.id)
        : (state.contacts || []).map((ct) => ct.id)
    );

    const affectedRecords =
      targetModule === 'Clients'
        ? incomingClients
        : targetModule === 'Investments'
        ? incomingInvestments
        : targetModule === 'Leads'
        ? incomingLeads
        : incomingContacts;

    const insertedIds: string[] = [];
    const updatedIds: string[] = [];
    for (const rec of affectedRecords) {
      if (existingIdSet.has(rec.id)) {
        updatedIds.push(rec.id);
      } else {
        insertedIds.push(rec.id);
      }
    }

    const batchId = `IMP-${Date.now()}`;
    const batch: ImportBatchRecord = {
      id: batchId,
      targetModule,
      fileName: String(body.fileName || 'import.xlsx'),
      sheetName: String(body.sheetName || 'Sheet1'),
      duplicatePolicy:
        body.duplicatePolicy === 'update' || body.duplicatePolicy === 'create'
          ? body.duplicatePolicy
          : 'skip',
      importedAt: new Date().toISOString(),
      importedById: actor.employeeId,
      totalRows: Number(body.totalRows) || affectedRecords.length,
      validRows: Number(body.validRows) || affectedRecords.length,
      warningRows: Number(body.warningRows) || 0,
      errorRows: Number(body.errorRows) || 0,
      skippedRows: Number(body.skippedRows) || 0,
      insertedIds,
      updatedIds,
      validationIssues: Array.isArray(body.validationIssues) ? body.validationIssues.slice(0, 200) : [],
    };

    const saved = db.executeImportBatchTx(
      batch,
      incomingClients,
      incomingInvestments,
      incomingLeads,
      incomingContacts
    );
    res.status(201).json({
      batch: saved,
      clients: incomingClients,
      investments: incomingInvestments,
      leads: incomingLeads,
      contacts: incomingContacts,
    });
  });

  api.post('/imports/:id/rollback', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can roll back import batches.' });
      return;
    }

    const state = db.loadState();
    const existing = (state.importBatches || []).find((b) => b.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Import batch not found.' });
      return;
    }
    if (existing.rolledBackAt) {
      res.status(400).json({ error: 'Import batch has already been rolled back.' });
      return;
    }

    const rolledBack = db.rollbackImportBatchTx(existing.id, actor.employeeId);
    res.json({ batch: rolledBack, rolledBack: true });
  });

  // ---------- Insurance Master & Digital Proposal Form API ----------

  const makeInsuranceAuditEntry = (
    actor: SessionActor,
    proposalId: string,
    action: InsuranceAuditLogEntry['action'],
    summary: string
  ): InsuranceAuditLogEntry => ({
    id: `INSAUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    proposalId,
    timestamp: new Date().toISOString(),
    actorId: actor.employeeId,
    actorName: actor.name,
    actorRole: actor.accessRole,
    action,
    summary,
  });

  const isValidMagicFileBytes = (mimeType: string, buf: Buffer): boolean => {
    if (buf.length < 4) return false;
    if (mimeType === 'application/pdf') {
      return buf.subarray(0, 5).toString('ascii') === '%PDF-';
    }
    if (mimeType === 'image/jpeg') {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (mimeType === 'image/png') {
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    }
    return false;
  };

  api.get('/insurance/overview', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const state = db.loadState();
    const proposals = db
      .loadInsuranceProposals(true)
      .filter((p) => canAccessInsuranceProposal(actor, p))
      .map((p) => applyInsuranceProposalPrivacyMask(p, actor, { listView: true }));

    const storedPolicies = db.loadInsurancePolicies();
    const linkedInvIds = new Set(storedPolicies.map((p) => p.linkedInvestmentId).filter(Boolean));
    const portfolioInsurancePolicies: InsurancePolicyRecord[] = state.investments
      .filter(
        (inv) =>
          (inv.productCategory === 'Life Insurance' ||
            inv.productCategory === 'Health Insurance' ||
            inv.productCategory === 'Insurance') &&
          !linkedInvIds.has(inv.id)
      )
      .map((inv) => {
        const client = state.clients.find((c) => c.id === inv.clientId);
        return {
          id: `POL-INV-${inv.id}`,
          clientId: inv.clientId,
          linkedInvestmentId: inv.id,
          provider: inv.provider,
          insuranceType: inv.productCategory === 'Health Insurance' ? 'Health Insurance' : 'Life Insurance',
          planName: inv.productName,
          planAndTerm: inv.planCode ? `${inv.productName} (${inv.planCode})` : inv.productName,
          policyNumber: inv.folioOrPolicyNo || inv.id,
          sumAssured: inv.sumAssured || inv.currentValue || inv.investedAmount,
          premiumAmount: inv.sipAmount || inv.investedAmount,
          paymentMode: inv.sipFrequency || 'Yearly',
          dateOfCommencement: inv.investmentDate,
          renewalDate: inv.renewalDate || inv.valuationDate,
          maturityDate: inv.maturityDate,
          assignedAdvisorId: client?.assignments.primaryRmId || 'EMP-03',
          status:
            inv.transactionStatus === 'Cancelled' || inv.transactionStatus === 'Rejected'
              ? 'Surrendered'
              : 'Active',
          sourceOrigin: 'Client Portfolio',
        };
      });

    const visibleProposalIds = new Set(proposals.map((p) => p.id));
    const followUps = db
      .loadInsuranceFollowUps()
      .filter((fu) => !fu.proposalId || visibleProposalIds.has(fu.proposalId) || actor.accessRole === 'Admin' || actor.accessRole === 'Manager');

    res.json({
      proposals,
      policies: [...storedPolicies, ...portfolioInsurancePolicies],
      followUps,
      config: db.getInsuranceConfig(),
      fieldMappings: INSURANCE_FIELD_MAPPINGS,
    });
  });

  api.get('/insurance/proposals/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const proposal = db.loadInsuranceProposals(true).find((p) => p.id === req.params.id);
    if (!proposal) {
      res.status(404).json({ error: 'Insurance proposal not found.' });
      return;
    }
    if (!canAccessInsuranceProposal(actor, proposal)) {
      res.status(403).json({ error: 'Access denied for this insurance proposal.' });
      return;
    }
    if (
      canViewInsuranceMedicalDetails(actor, proposal) &&
      (proposal.medicalDetails.heightCm !== '' || proposal.medicalDetails.doctorName)
    ) {
      db.withTransaction(() => {
        db.insertInsuranceAuditLogTx(
          makeInsuranceAuditEntry(actor, proposal.id, 'Medical Record Viewed', 'Authorized user viewed medical section.')
        );
      });
    }
    res.json({
      proposal: applyInsuranceProposalPrivacyMask(proposal, actor, { listView: false }),
      auditLogs: db.loadInsuranceAuditLogs(proposal.id),
    });
  });

  api.post('/insurance/proposals', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole === 'Reviewer') {
      res.status(403).json({ error: 'Reviewers cannot create insurance proposals.' });
      return;
    }

    const state = db.loadState();
    const today = getTodayISO_IST();
    const body = (req.body || {}) as {
      proposal?: Partial<InsuranceProposal>;
      createClientPayload?: Partial<Client> & { fullName?: string; firstName?: string };
    };
    const incoming = (body.proposal || req.body) as InsuranceProposal;

    let linkedClientId = incoming.clientId || '';
    let createdClient: Client | null = null;

    if (body.createClientPayload) {
      const cp = body.createClientPayload;
      const newClientId = nextSequentialId(
        'CL',
        state.clients.map((c) => c.id),
        2006
      );
      const fullName =
        cp.fullName?.trim() ||
        buildClientFullName(cp.firstName || 'Client', cp.middleName, cp.lastName);
      createdClient = normalizeClientRecord({
        ...cp,
        id: newClientId,
        fullName,
        onboardedDate: today,
        clientSince: today,
        activities: [
          {
            id: `ACT-${Date.now()}`,
            date: today,
            time: nowTimeIST(),
            type: 'Review',
            summary: 'Client created directly from Insurance Master.',
            actor: actor.name,
          },
        ],
        history: [
          makeHistoryEntry(actor, 'Profile', `Client profile ${newClientId} created via Insurance Master.`),
        ],
      });
      const clientIssues = validateClientRecord(createdClient, today);
      if (clientIssues.length > 0) {
        res.status(400).json({ error: clientIssues[0].message, issues: clientIssues });
        return;
      }
      linkedClientId = createdClient.id;
    } else if (linkedClientId) {
      const exists = state.clients.some((c) => c.id === linkedClientId);
      if (!exists) {
        res.status(404).json({ error: `Linked Client Master ID "${linkedClientId}" not found.` });
        return;
      }
    }

    const existingProposals = db.loadInsuranceProposals(false);
    const newProposalId = nextSequentialId(
      'INS-PROP',
      existingProposals.map((p) => p.id),
      1005
    );

    const candidate: InsuranceProposal = {
      ...incoming,
      id: newProposalId,
      clientId: linkedClientId,
      createdAt: today,
      updatedAt: today,
      createdById: incoming.createdById || actor.employeeId,
      dataRedactionStatus: 'Active',
      nominees: (incoming.nominees || []).map((n, idx) => ({
        ...n,
        id: n.id || `INSNOM-${newProposalId}-${idx + 1}`,
        proposalId: newProposalId,
      })),
      appointee: incoming.appointee
        ? {
            ...incoming.appointee,
            id: incoming.appointee.id || `INSAPP-${newProposalId}`,
            proposalId: newProposalId,
          }
        : null,
      bankDetails: {
        ...incoming.bankDetails,
        id: incoming.bankDetails?.id || `INSBNK-${newProposalId}`,
        proposalId: newProposalId,
      },
      medicalDetails: {
        ...incoming.medicalDetails,
        id: incoming.medicalDetails?.id || `INSMED-${newProposalId}`,
        proposalId: newProposalId,
      },
      familyHistory: (incoming.familyHistory || []).map((fh, idx) => ({
        ...fh,
        id: fh.id || `INSFAM-${newProposalId}-${idx + 1}`,
        proposalId: newProposalId,
      })),
      documents: (incoming.documents || []).map((doc, idx) => ({
        ...doc,
        id: doc.id || `INSDOC-${newProposalId}-${idx + 1}`,
        proposalId: newProposalId,
      })),
      payments: (incoming.payments || []).map((pay, idx) => ({
        ...pay,
        id: pay.id || `INSPAY-${newProposalId}-${idx + 1}`,
        proposalId: newProposalId,
      })),
      followUps: incoming.followUps || [],
      statusHistory: [
        {
          id: `INSSH-${Date.now()}`,
          proposalId: newProposalId,
          changedAt: new Date().toISOString(),
          changedById: actor.employeeId,
          changedByName: actor.name,
          fromStatus: 'Created',
          toStatus: incoming.proposalDetails?.proposalStatus || 'Draft',
          remarks: 'Digital insurance proposal initiated.',
        },
      ],
      auditLogs: [],
    };

    const issues = validateFullInsuranceProposal(candidate, today);
    if (issues.length > 0) {
      res.status(400).json({ error: issues[0].message, issues });
      return;
    }

    const createdAudit = makeInsuranceAuditEntry(
      actor,
      newProposalId,
      'Proposal Created',
      `Created ${candidate.proposalDetails.insuranceType} proposal for ${candidate.personalDetails.fullName || linkedClientId}.`
    );

    db.withTransaction(() => {
      if (createdClient) {
        db.upsertClientNormalizedTx(createdClient);
      }
      db.upsertInsuranceProposalNormalizedTx(candidate);
      db.insertInsuranceAuditLogTx(createdAudit);
    });

    const saved = db.loadInsuranceProposals(true).find((p) => p.id === newProposalId)!;
    res.status(201).json({
      proposal: applyInsuranceProposalPrivacyMask(saved, actor, { listView: false }),
      createdClient,
    });
  });

  api.put('/insurance/proposals/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const today = getTodayISO_IST();
    const existing = db.loadInsuranceProposals(true).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Insurance proposal not found.' });
      return;
    }
    if (!canEditInsuranceProposal(actor, existing)) {
      res.status(403).json({ error: 'You do not have permission to edit this insurance proposal.' });
      return;
    }

    const body = (req.body || {}) as {
      proposal?: Partial<InsuranceProposal>;
      confirmClientSync?: boolean;
    };
    const incoming = (body.proposal || req.body) as InsuranceProposal;

    const incomingAadhaar = incoming.personalDetails?.aadhaarNumber;
    const incomingPan = incoming.personalDetails?.panNumber;
    const incomingAcct = incoming.bankDetails?.accountNumber;

    const preservedAadhaar =
      !incomingAadhaar ||
      incomingAadhaar === '—' ||
      incomingAadhaar === maskAadhaarDisplay(existing.personalDetails.aadhaarNumber)
        ? existing.personalDetails.aadhaarNumber
        : incomingAadhaar;
    const preservedPan =
      !incomingPan ||
      incomingPan === '—' ||
      incomingPan === maskPanDisplay(existing.personalDetails.panNumber)
        ? existing.personalDetails.panNumber
        : incomingPan;
    const preservedAcct =
      !incomingAcct ||
      incomingAcct === '—' ||
      incomingAcct === maskBankAccountDisplay(existing.bankDetails.accountNumber)
        ? existing.bankDetails.accountNumber
        : incomingAcct;

    const canTouchMedical = canViewInsuranceMedicalDetails(actor, existing);

    const statusChanged =
      incoming.proposalDetails?.proposalStatus &&
      incoming.proposalDetails.proposalStatus !== existing.proposalDetails.proposalStatus;

    const nextStatusHistory = statusChanged
      ? [
          {
            id: `INSSH-${Date.now()}`,
            proposalId: existing.id,
            changedAt: new Date().toISOString(),
            changedById: actor.employeeId,
            changedByName: actor.name,
            fromStatus: existing.proposalDetails.proposalStatus,
            toStatus: incoming.proposalDetails.proposalStatus,
            remarks: `Updated to ${incoming.proposalDetails.proposalStatus}`,
          },
          ...existing.statusHistory,
        ]
      : existing.statusHistory;

    const updated: InsuranceProposal = {
      ...existing,
      ...incoming,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: today,
      personalDetails: {
        ...existing.personalDetails,
        ...incoming.personalDetails,
        aadhaarNumber: preservedAadhaar,
        panNumber: preservedPan,
      },
      bankDetails: {
        ...existing.bankDetails,
        ...incoming.bankDetails,
        id: existing.bankDetails.id,
        proposalId: existing.id,
        accountNumber: preservedAcct,
      },
      medicalDetails: canTouchMedical
        ? {
            ...existing.medicalDetails,
            ...incoming.medicalDetails,
            id: existing.medicalDetails.id,
            proposalId: existing.id,
          }
        : existing.medicalDetails,
      statusHistory: nextStatusHistory,
    };

    const issues = validateFullInsuranceProposal(updated, today);
    if (issues.length > 0) {
      res.status(400).json({ error: issues[0].message, issues });
      return;
    }

    const medicalEdited =
      canTouchMedical &&
      JSON.stringify(existing.medicalDetails) !== JSON.stringify(updated.medicalDetails);

    let clientSynced = false;
    db.withTransaction(() => {
      db.upsertInsuranceProposalNormalizedTx(updated);
      db.insertInsuranceAuditLogTx(
        makeInsuranceAuditEntry(
          actor,
          existing.id,
          medicalEdited ? 'Medical Record Updated' : 'Proposal Updated',
          medicalEdited
            ? 'Updated proposal including authorized medical section.'
            : 'Saved updated insurance proposal details.'
        )
      );

      if (body.confirmClientSync && updated.clientId) {
        const state = db.loadState();
        const client = state.clients.find((c) => c.id === updated.clientId);
        if (client && canEditClient(actor, client)) {
          const syncedClient = normalizeClientRecord({
            ...client,
            dob: updated.personalDetails.dob || client.dob,
            gender: updated.personalDetails.gender || client.gender,
            maritalStatus: updated.personalDetails.maritalStatus || client.maritalStatus,
            spouseName:
              updated.personalDetails.maritalStatus === 'Married'
                ? updated.personalDetails.spouseFullName || client.spouseName
                : client.spouseName,
            contact: {
              ...client.contact,
              residentialAddress:
                updated.personalDetails.residentialAddress || client.contact.residentialAddress,
              primaryMobile: updated.personalDetails.mobile || client.contact.primaryMobile,
              email: updated.personalDetails.email || client.contact.email,
            },
            professional: {
              ...client.professional,
              employerOrBusinessName:
                updated.employmentDetails.employerName || client.professional.employerOrBusinessName,
              designationOrRole:
                updated.employmentDetails.designation || client.professional.designationOrRole,
            },
            history: [
              makeHistoryEntry(
                actor,
                'Profile',
                `Confirmed non-destructive sync from Insurance Proposal ${updated.id}.`
              ),
              ...client.history,
            ],
          });
          db.upsertClientNormalizedTx(syncedClient);
          db.insertInsuranceAuditLogTx(
            makeInsuranceAuditEntry(
              actor,
              existing.id,
              'Client Master Synced',
              `Confirmed non-destructive sync to Client Master ${client.id}.`
            )
          );
          clientSynced = true;
        }
      }
    });

    const refreshed = db.loadInsuranceProposals(true).find((p) => p.id === existing.id)!;
    res.json({
      proposal: applyInsuranceProposalPrivacyMask(refreshed, actor, { listView: false }),
      auditLogs: db.loadInsuranceAuditLogs(existing.id),
      clientSynced,
    });
  });

  api.post('/insurance/proposals/:id/status', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const today = getTodayISO_IST();
    const existing = db.loadInsuranceProposals(true).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Insurance proposal not found.' });
      return;
    }
    if (!canEditInsuranceProposal(actor, existing)) {
      res.status(403).json({ error: 'Insufficient permission to change proposal workflow status.' });
      return;
    }

    const toStatus = req.body?.toStatus as InsuranceProposalStatus | undefined;
    if (!toStatus || !INSURANCE_PROPOSAL_STATUSES.includes(toStatus)) {
      res.status(400).json({ error: 'Invalid insurance proposal status.' });
      return;
    }
    const policyNumber =
      typeof req.body?.policyNumber === 'string' && req.body.policyNumber.trim()
        ? req.body.policyNumber.trim()
        : existing.proposalDetails.policyNumber;

    if (toStatus === 'Policy Issued' && !policyNumber) {
      res.status(400).json({ error: 'Policy Number is required before marking status as Policy Issued.' });
      return;
    }

    const remarks = String(req.body?.remarks || `Status moved to ${toStatus}`).trim();
    const updated: InsuranceProposal = {
      ...existing,
      updatedAt: today,
      proposalDetails: {
        ...existing.proposalDetails,
        policyNumber,
        proposalStatus: toStatus,
      },
      statusHistory: [
        {
          id: `INSSH-${Date.now()}`,
          proposalId: existing.id,
          changedAt: new Date().toISOString(),
          changedById: actor.employeeId,
          changedByName: actor.name,
          fromStatus: existing.proposalDetails.proposalStatus,
          toStatus,
          remarks,
        },
        ...existing.statusHistory,
      ],
    };

    if (toStatus !== 'Draft') {
      const issues = validateFullInsuranceProposal(updated, today);
      if (issues.length > 0) {
        res.status(400).json({ error: issues[0].message, issues });
        return;
      }
    }

    let issuedPolicy: InsurancePolicyRecord | null = null;
    db.withTransaction(() => {
      db.upsertInsuranceProposalNormalizedTx(updated);
      db.insertInsuranceAuditLogTx(
        makeInsuranceAuditEntry(
          actor,
          existing.id,
          'Status Changed',
          `${existing.proposalDetails.proposalStatus} → ${toStatus}: ${remarks}`
        )
      );

      if (toStatus === 'Policy Issued' && updated.clientId) {
        const state = db.loadState();
        const existingPolicies = db.loadInsurancePolicies();
        const alreadyIssued = existingPolicies.find((p) => p.proposalId === existing.id);
        const docDate = updated.proposalDetails.paymentDate || today;
        const renewalDt = (() => {
          const [y, m, d] = docDate.split('-').map(Number);
          return new Date(Date.UTC(y + 1, m - 1, d)).toISOString().slice(0, 10);
        })();
        const maturityDt = (() => {
          const term = Number(updated.proposalDetails.policyTerm) || 15;
          const [y, m, d] = docDate.split('-').map(Number);
          return new Date(Date.UTC(y + term, m - 1, d)).toISOString().slice(0, 10);
        })();

        const invId =
          alreadyIssued?.linkedInvestmentId ||
          nextSequentialId(
            'INV',
            state.investments.map((i) => i.id),
            4011
          );
        const polId =
          alreadyIssued?.id ||
          nextSequentialId(
            'POL',
            existingPolicies.map((p) => p.id),
            1000
          );

        const premium = Number(updated.proposalDetails.premium) || 0;
        const sumAssured = Number(updated.proposalDetails.sumProposed) || 0;
        db.upsertInvestmentTx({
          id: invId,
          clientId: updated.clientId,
          productCategory: updated.proposalDetails.insuranceType,
          productName: updated.proposalDetails.planAndTerm || updated.proposalDetails.insuranceProvider,
          provider: updated.proposalDetails.insuranceProvider,
          investmentDate: docDate,
          investedAmount: premium,
          currentValue: premium,
          valuationDate: today,
          folioOrPolicyNo: policyNumber,
          sipAmount: premium,
          sipFrequency:
            updated.proposalDetails.paymentMode === 'Monthly'
              ? 'Monthly'
              : updated.proposalDetails.paymentMode === 'Quarterly'
              ? 'Quarterly'
              : 'Yearly',
          sumAssured,
          maturityDate: maturityDt,
          renewalDate: renewalDt,
          transactionStatus: 'Active',
          notes: `Issued from Insurance Proposal ${updated.id}`,
        });

        issuedPolicy = {
          id: polId,
          proposalId: updated.id,
          clientId: updated.clientId,
          linkedInvestmentId: invId,
          provider: updated.proposalDetails.insuranceProvider,
          insuranceType: updated.proposalDetails.insuranceType,
          planName: updated.proposalDetails.planAndTerm || updated.proposalDetails.insuranceType,
          planAndTerm: updated.proposalDetails.planAndTerm,
          policyNumber,
          sumAssured,
          premiumAmount: premium,
          paymentMode: updated.proposalDetails.paymentMode,
          dateOfCommencement: docDate,
          renewalDate: renewalDt,
          maturityDate: maturityDt,
          assignedAdvisorId: updated.proposalDetails.assignedAdvisorId,
          status: 'Active',
          sourceOrigin: 'Insurance Master',
        };
        db.upsertInsurancePolicyTx(issuedPolicy);
      }
    });

    const refreshed = db.loadInsuranceProposals(true).find((p) => p.id === existing.id)!;
    res.json({
      proposal: applyInsuranceProposalPrivacyMask(refreshed, actor, { listView: false }),
      auditLogs: db.loadInsuranceAuditLogs(existing.id),
      issuedPolicy,
    });
  });

  api.post('/insurance/proposals/:id/documents', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const today = getTodayISO_IST();
    const existing = db.loadInsuranceProposals(true).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Insurance proposal not found.' });
      return;
    }
    if (!canEditInsuranceProposal(actor, existing) && actor.accessRole !== 'Reviewer') {
      res.status(403).json({ error: 'Unauthorized to upload documents for this proposal.' });
      return;
    }

    const category = req.body?.category as InsuranceDocumentCategory | undefined;
    if (!category || !INSURANCE_DOCUMENT_CATEGORIES.includes(category)) {
      res.status(400).json({ error: 'Invalid insurance document category.' });
      return;
    }
    if (category === 'Medical report' && !canViewInsuranceMedicalDetails(actor, existing)) {
      res.status(403).json({ error: 'Insufficient permission to upload or access medical reports.' });
      return;
    }

    const mimeType = String(req.body?.mimeType || '').toLowerCase();
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(mimeType)) {
      res.status(400).json({ error: 'Invalid file format. Only PDF, JPG, JPEG, and PNG files are allowed.' });
      return;
    }

    const rawBase64Input = String(req.body?.fileBase64 || '');
    const cleanBase64 = rawBase64Input.includes(',') ? rawBase64Input.split(',')[1] : rawBase64Input;
    if (!cleanBase64) {
      res.status(400).json({ error: 'Uploaded file payload is empty.' });
      return;
    }

    const buf = Buffer.from(cleanBase64, 'base64');
    const maxBytes = 5 * 1024 * 1024;
    if (buf.length === 0 || buf.length > maxBytes) {
      res.status(400).json({ error: 'File size must be between 1 byte and 5 MB.' });
      return;
    }
    if (!isValidMagicFileBytes(mimeType, buf)) {
      res.status(400).json({ error: 'File contents do not match the declared PDF/JPG/PNG format.' });
      return;
    }

    const safeFileName =
      String(req.body?.fileName || 'document.pdf')
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, '_') || 'document.pdf';
    const remarks = String(req.body?.remarks || '').trim();

    const targetIdx = existing.documents.findIndex((d) => d.category === category);
    const docId =
      targetIdx >= 0 ? existing.documents[targetIdx].id : `INSDOC-${existing.id}-${Date.now()}`;

    const nextDoc = {
      id: docId,
      proposalId: existing.id,
      category,
      status: 'Uploaded' as InsuranceDocumentStatus,
      fileName: safeFileName,
      mimeType,
      fileSizeBytes: buf.length,
      uploadedDate: today,
      uploadedById: actor.employeeId,
      uploadedByName: actor.name,
      remarks: remarks || existing.documents[targetIdx]?.remarks || '',
      hasFileData: true,
      sensitive:
        category === 'Aadhaar proof' ||
        category === 'PAN proof' ||
        category === 'Bank proof' ||
        category === 'Medical report' ||
        category === 'Income proof',
    };

    const nextDocs =
      targetIdx >= 0
        ? existing.documents.map((d, idx) => (idx === targetIdx ? nextDoc : d))
        : [...existing.documents, nextDoc];

    const updated: InsuranceProposal = {
      ...existing,
      updatedAt: today,
      documents: nextDocs,
    };

    db.withTransaction(() => {
      db.upsertInsuranceProposalNormalizedTx(updated);
      db.upsertInsuranceDocumentFileTx({
        docId,
        proposalId: existing.id,
        fileName: safeFileName,
        mimeType,
        fileSizeBytes: buf.length,
        fileBase64: cleanBase64,
        uploadedAt: new Date().toISOString(),
      });
      db.insertInsuranceAuditLogTx(
        makeInsuranceAuditEntry(
          actor,
          existing.id,
          'Document Uploaded',
          `Uploaded "${safeFileName}" under "${category}".`
        )
      );
    });

    const refreshed = db.loadInsuranceProposals(true).find((p) => p.id === existing.id)!;
    res.status(201).json({
      document: nextDoc,
      proposal: applyInsuranceProposalPrivacyMask(refreshed, actor, { listView: false }),
      auditLogs: db.loadInsuranceAuditLogs(existing.id),
    });
  });

  api.patch('/insurance/proposals/:id/documents/:docId', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const today = getTodayISO_IST();
    const existing = db.loadInsuranceProposals(true).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Insurance proposal not found.' });
      return;
    }
    const target = existing.documents.find((d) => d.id === req.params.docId);
    if (!target) {
      res.status(404).json({ error: 'Document checklist entry not found.' });
      return;
    }
    if (!canAccessInsuranceDocument(actor, target, existing)) {
      res.status(403).json({ error: 'Insufficient permission to update this document checklist item.' });
      return;
    }

    const nextStatus = req.body?.status as InsuranceDocumentStatus | undefined;
    if (nextStatus && !INSURANCE_DOCUMENT_STATUSES.includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid document verification status.' });
      return;
    }

    const updatedDocs = existing.documents.map((d) =>
      d.id === target.id
        ? {
            ...d,
            status: nextStatus || d.status,
            remarks: req.body?.remarks !== undefined ? String(req.body.remarks) : d.remarks,
          }
        : d
    );

    const updated: InsuranceProposal = {
      ...existing,
      updatedAt: today,
      documents: updatedDocs,
    };

    db.withTransaction(() => {
      db.upsertInsuranceProposalNormalizedTx(updated);
      db.insertInsuranceAuditLogTx(
        makeInsuranceAuditEntry(
          actor,
          existing.id,
          'Document Verified',
          `Updated "${target.category}" status to "${nextStatus || target.status}".`
        )
      );
    });

    const refreshed = db.loadInsuranceProposals(true).find((p) => p.id === existing.id)!;
    res.json({
      proposal: applyInsuranceProposalPrivacyMask(refreshed, actor, { listView: false }),
      auditLogs: db.loadInsuranceAuditLogs(existing.id),
    });
  });

  api.get('/insurance/proposals/:id/documents/:docId/file', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const existing = db.loadInsuranceProposals(true).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Insurance proposal not found.' });
      return;
    }
    const doc = existing.documents.find((d) => d.id === req.params.docId);
    if (!doc) {
      res.status(404).json({ error: 'Document record not found.' });
      return;
    }
    if (!canAccessInsuranceDocument(actor, doc, existing)) {
      res.status(403).json({ error: 'Access denied to this sensitive insurance document.' });
      return;
    }

    const storedFile = db.getInsuranceDocumentFile(doc.id);
    if (!storedFile) {
      res.status(404).json({ error: 'No uploaded binary file stored for this document item yet.' });
      return;
    }

    db.withTransaction(() => {
      db.insertInsuranceAuditLogTx(
        makeInsuranceAuditEntry(actor, existing.id, 'Document Accessed', `Accessed "${doc.fileName}" (${doc.category}).`)
      );
    });

    res.json({
      docId: storedFile.docId,
      fileName: storedFile.fileName,
      mimeType: storedFile.mimeType,
      fileSizeBytes: storedFile.fileSizeBytes,
      fileBase64: storedFile.fileBase64,
    });
  });

  api.post('/insurance/proposals/:id/follow-ups', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole === 'Reviewer') {
      res.status(403).json({ error: 'Reviewers cannot schedule proposal follow-ups.' });
      return;
    }
    const existing = db.loadInsuranceProposals(true).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Insurance proposal not found.' });
      return;
    }

    const state = db.loadState();
    const existingFollowUps = db.loadInsuranceFollowUps();
    const fuId = nextSequentialId(
      'INSFU',
      existingFollowUps.map((f) => f.id),
      100
    );
    const taskId = nextSequentialId(
      'TSK',
      state.tasks.map((t) => t.id),
      709
    );

    const dueDate = String(req.body?.dueDate || getTodayISO_IST());
    const dueTime = String(req.body?.dueTime || '11:00 AM');
    const assignedToId = String(
      req.body?.assignedToId || existing.proposalDetails.assignedAdvisorId || actor.employeeId
    );
    const priority = (req.body?.priority === 'High' || req.body?.priority === 'Low'
      ? req.body.priority
      : 'Medium') as 'High' | 'Medium' | 'Low';
    const followUpType = (req.body?.followUpType || 'Underwriting Follow-up') as InsuranceFollowUp['followUpType'];
    const title = String(req.body?.title || `${followUpType} (${existing.id})`).trim();

    const followUp: InsuranceFollowUp = {
      id: fuId,
      proposalId: existing.id,
      clientId: existing.clientId,
      linkedTaskId: taskId,
      followUpType,
      title,
      dueDate,
      dueTime,
      assignedToId,
      priority,
      status: 'Pending',
      reminderEnabled: req.body?.reminderEnabled !== false,
      reminderDaysBefore: Number(req.body?.reminderDaysBefore) || 2,
      notes: req.body?.notes ? String(req.body.notes) : undefined,
    };

    const syncedTask: TaskItem = {
      id: taskId,
      title: `[Insurance] ${title}`,
      relatedType: 'Client',
      relatedId: existing.clientId || existing.id,
      assignedToId,
      dueDate,
      dueTime,
      type:
        followUpType === 'Policy Renewal Date' || followUpType === 'Premium Due Date'
          ? 'Insurance Renewal'
          : followUpType === 'Pending Documentation'
          ? 'Document Collection'
          : 'Follow-up',
      priority,
      status: 'Pending',
      notes: `Proposal ${existing.id} · ${followUpType}${followUp.notes ? ` · ${followUp.notes}` : ''}`,
    };

    db.withTransaction(() => {
      db.upsertInsuranceFollowUpTx(followUp);
      db.upsertTaskTx(syncedTask);
      db.insertInsuranceAuditLogTx(
        makeInsuranceAuditEntry(actor, existing.id, 'Follow-up Scheduled', `Scheduled "${title}" on ${dueDate} (synced to Task ${taskId}).`)
      );
    });

    res.status(201).json({ followUp, syncedTask });
  });

  api.patch('/insurance/follow-ups/:fid', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const existing = db.loadInsuranceFollowUps().find((f) => f.id === req.params.fid);
    if (!existing) {
      res.status(404).json({ error: 'Insurance follow-up not found.' });
      return;
    }

    const updated: InsuranceFollowUp = {
      ...existing,
      ...(req.body?.status ? { status: req.body.status } : {}),
      ...(req.body?.dueDate ? { dueDate: req.body.dueDate } : {}),
      ...(req.body?.notes !== undefined ? { notes: String(req.body.notes) } : {}),
    };

    db.withTransaction(() => {
      db.upsertInsuranceFollowUpTx(updated);
      if (updated.linkedTaskId) {
        const state = db.loadState();
        const linked = state.tasks.find((t) => t.id === updated.linkedTaskId);
        if (linked) {
          db.upsertTaskTx({
            ...linked,
            dueDate: updated.dueDate,
            status: updated.status === 'Completed' ? 'Completed' : 'Pending',
          });
        }
      }
      if (updated.proposalId) {
        db.insertInsuranceAuditLogTx(
          makeInsuranceAuditEntry(
            actor,
            updated.proposalId,
            'Follow-up Scheduled',
            `Follow-up ${updated.id} marked ${updated.status}.`
          )
        );
      }
    });

    res.json({ followUp: updated });
  });

  api.post('/insurance/proposals/:id/audit-pdf', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const existing = db.loadInsuranceProposals(true).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Insurance proposal not found.' });
      return;
    }
    if (!canDownloadInsurancePdf(actor, existing)) {
      res.status(403).json({ error: 'Your role is restricted from downloading or printing full insurance proposal PDFs.' });
      return;
    }

    const eventType =
      req.body?.eventType === 'PDF Printed'
        ? 'PDF Printed'
        : req.body?.eventType === 'PDF Downloaded'
        ? 'PDF Downloaded'
        : 'PDF Previewed';
    const format = req.body?.format === 'professional' ? 'Professional Proposal' : 'Original Form Style';
    const mode = req.body?.blankMode ? 'Blank Template' : 'Populated Proposal';

    const entry = makeInsuranceAuditEntry(actor, existing.id, eventType, `${eventType} (${format} · ${mode}).`);
    db.withTransaction(() => {
      db.insertInsuranceAuditLogTx(entry);
    });
    res.json({ logged: true, entry });
  });

  api.post('/insurance/proposals/:id/sync-client', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!req.body?.confirm) {
      res.status(400).json({ error: 'Explicit user confirmation is required before updating Client Master.' });
      return;
    }
    const existing = db.loadInsuranceProposals(true).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Insurance proposal not found.' });
      return;
    }
    if (!existing.clientId) {
      res.status(400).json({ error: 'Proposal is not linked to any Client Master record.' });
      return;
    }
    const state = db.loadState();
    const client = state.clients.find((c) => c.id === existing.clientId);
    if (!client) {
      res.status(404).json({ error: 'Linked client not found.' });
      return;
    }
    if (!canEditClient(actor, client)) {
      res.status(403).json({ error: 'Insufficient permission to update linked Client Master record.' });
      return;
    }

    const syncedClient = normalizeClientRecord({
      ...client,
      dob: existing.personalDetails.dob || client.dob,
      gender: existing.personalDetails.gender || client.gender,
      maritalStatus: existing.personalDetails.maritalStatus || client.maritalStatus,
      spouseName:
        existing.personalDetails.maritalStatus === 'Married'
          ? existing.personalDetails.spouseFullName || client.spouseName
          : client.spouseName,
      contact: {
        ...client.contact,
        residentialAddress: existing.personalDetails.residentialAddress || client.contact.residentialAddress,
        primaryMobile: existing.personalDetails.mobile || client.contact.primaryMobile,
        email: existing.personalDetails.email || client.contact.email,
      },
      professional: {
        ...client.professional,
        employerOrBusinessName: existing.employmentDetails.employerName || client.professional.employerOrBusinessName,
        designationOrRole: existing.employmentDetails.designation || client.professional.designationOrRole,
      },
      history: [
        makeHistoryEntry(actor, 'Profile', `Confirmed update from Insurance Proposal ${existing.id}.`),
        ...client.history,
      ],
    });

    db.withTransaction(() => {
      db.upsertClientNormalizedTx(syncedClient);
      db.insertInsuranceAuditLogTx(
        makeInsuranceAuditEntry(actor, existing.id, 'Client Master Synced', `Confirmed sync to Client ${client.id}.`)
      );
    });

    res.json({ synced: true, client: syncedClient });
  });

  api.put('/insurance/config', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can update Insurance Master configuration.' });
      return;
    }
    const config = req.body as InsuranceMasterConfig;
    if (!config || !Array.isArray(config.providers) || !Array.isArray(config.legacyLabels)) {
      res.status(400).json({ error: 'Invalid Insurance Master configuration payload.' });
      return;
    }
    db.withTransaction(() => {
      db.upsertInsuranceConfigTx(config);
    });
    res.json({ config });
  });

  // ---------- Mutual Fund Selection Criteria API ----------

  const buildCombinedMfSchemes = (state: CRMState, today: string) => {
    const baseSchemes = db.loadMfSchemes();
    const productSchemes = buildSchemesFromProductMaster(state.products, today);
    const existingIds = new Set(baseSchemes.map((s) => s.id));
    const existingLinkedIds = new Set(baseSchemes.map((s) => s.linkedProductId).filter(Boolean));
    const merged = [
      ...baseSchemes,
      ...productSchemes.filter((ps) => !existingIds.has(ps.id) && !existingLinkedIds.has(ps.linkedProductId)),
    ];
    return merged;
  };

  api.get('/mf-selection/catalog', (_req: Request, res: Response) => {
    const state = db.loadState();
    const today = getTodayISO_IST();
    const schemes = buildCombinedMfSchemes(state, today);
    const schemeAumRanges =
      state.settings.mfSchemeAumRanges && state.settings.mfSchemeAumRanges.length > 0
        ? state.settings.mfSchemeAumRanges
        : DEFAULT_MF_SCHEME_AUM_RANGES;
    res.json({ schemes, schemeAumRanges });
  });

  api.put('/mf-selection/scheme-aum-ranges', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin or Manager roles can configure Scheme AUM screening ranges.' });
      return;
    }
    const ranges = req.body?.ranges as MFSchemeAumRangeConfig[] | undefined;
    if (!Array.isArray(ranges) || ranges.length === 0) {
      res.status(400).json({ error: 'At least one Scheme AUM range configuration is required.' });
      return;
    }
    const sanitized = ranges.map((r, idx) => ({
      id: String(r.id || `MF_RANGE_${idx + 1}`).trim(),
      label: String(r.label || `Range ${idx + 1}`).trim(),
      minCr: Math.max(0, Number(r.minCr) || 0),
      maxCr: r.maxCr === null || r.maxCr === undefined || String(r.maxCr) === '' ? null : Math.max(0, Number(r.maxCr) || 0),
    }));
    const state = db.loadState();
    const updatedSettings: OrganizationSettings = {
      ...state.settings,
      mfSchemeAumRanges: sanitized,
    };
    db.withTransaction(() => db.upsertSettingsTx(updatedSettings));
    res.json({ schemeAumRanges: sanitized, settings: updatedSettings });
  });

  api.get('/mf-selection/clients/:clientId/assessments', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const state = db.loadState();
    const client = state.clients.find((c) => c.id === req.params.clientId);
    if (!client) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    if (!canAccessClient(actor, client)) {
      res.status(403).json({ error: 'Access denied for this client.' });
      return;
    }
    const assessments = db.loadMfAssessments(client.id);
    res.json({ assessments });
  });

  api.post('/mf-selection/clients/:clientId/assessments', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole === 'Reviewer') {
      res.status(403).json({ error: 'Reviewers cannot create Mutual Fund selection assessments.' });
      return;
    }
    const state = db.loadState();
    const client = state.clients.find((c) => c.id === req.params.clientId);
    if (!client) {
      res.status(404).json({ error: 'Client not found.' });
      return;
    }
    if (!canEditClient(actor, client)) {
      res.status(403).json({ error: 'Insufficient permission to edit this client.' });
      return;
    }

    const today = getTodayISO_IST();
    const body = (req.body || {}) as Partial<MFCriteriaAssessment>;
    const allExisting = db.loadMfAssessments();
    const newId = nextSequentialId(
      'MFASS',
      allExisting.map((a) => a.id),
      1001
    );

    const schemes = buildCombinedMfSchemes(state, today);
    const schemesById = new Map(schemes.map((s) => [s.id, s]));

    const riskProfile = body.riskProfile || client.financial.riskProfile || 'Not Assessed';
    const baseCandidate: MFCriteriaAssessment = {
      id: newId,
      clientId: client.id,
      investmentObjective: body.investmentObjective || 'Wealth Creation',
      customObjectiveNote: body.customObjectiveNote?.trim() || undefined,
      riskProfile,
      investmentHorizon: body.investmentHorizon || '3–5 years',
      investmentType: body.investmentType || 'SIP',
      expectedInvestmentAmount: Math.max(0, Number(body.expectedInvestmentAmount) || 0),
      monthlyInvestmentCapacity: Math.max(0, Number(body.monthlyInvestmentCapacity) || 0),
      liquidityRequirements: body.liquidityRequirements || 'Moderate (1–3 Years)',
      investmentExperience: body.investmentExperience || 'Intermediate (1–5 yrs)',
      incomeStability: body.incomeStability || 'High / Stable Salaried',
      existingFinancialObligations: String(body.existingFinancialObligations || ''),
      expectedReturnAssumptionPct: Number(body.expectedReturnAssumptionPct) || 12,
      sipDetails: body.sipDetails,
      lumpSumDetails: body.lumpSumDetails,
      swpDetails: body.swpDetails,
      stpDetails: body.stpDetails,
      shortlistedSchemeIds: Array.isArray(body.shortlistedSchemeIds) ? body.shortlistedSchemeIds : [],
      selectedSchemeId: String(body.selectedSchemeId || ''),
      selectionRationale: String(body.selectionRationale || ''),
      assignedAdvisorId: body.assignedAdvisorId || client.assignments.primaryRmId || actor.employeeId,
      advisorRemarks: String(body.advisorRemarks || ''),
      clientApprovalStatus: 'Pending',
      approvalStatus:
        riskProfile === 'Not Assessed'
          ? 'Assessment Pending'
          : body.selectedSchemeId || (body.shortlistedSchemeIds && body.shortlistedSchemeIds.length > 0)
          ? 'Scheme Shortlisted'
          : 'Criteria Completed',
      selectionDate: body.selectionDate || today,
      nextFollowUpDate: body.nextFollowUpDate || today,
      followUpPriority: body.followUpPriority || 'Medium',
      linkedGoalId: body.linkedGoalId || undefined,
      linkedDocumentRef: body.linkedDocumentRef || undefined,
      projectedTrailOrFeeNote: body.projectedTrailOrFeeNote || undefined,
      suitabilityWarningsSnapshot: [],
      historyLog: [],
      createdAt: today,
      updatedAt: today,
      createdById: actor.employeeId,
    };

    const warnings = evaluateMfSuitabilityWarnings(baseCandidate, schemesById, client, today);
    const initialHistory: MFAssessmentHistoryEntry = {
      id: `MFHIS-${Date.now()}`,
      timestamp: new Date().toISOString(),
      date: today,
      actorId: actor.employeeId,
      actorName: actor.name,
      actorRole: actor.accessRole,
      fromStatus: 'New',
      toStatus: baseCandidate.approvalStatus,
      action: 'Assessment Saved',
      remarks: `Created MF Selection (${baseCandidate.investmentObjective} · ${baseCandidate.investmentType})`,
    };
    const finalAssessment: MFCriteriaAssessment = {
      ...baseCandidate,
      suitabilityWarningsSnapshot: warnings,
      historyLog: [initialHistory],
    };

    db.withTransaction(() => {
      db.upsertMfAssessmentTx(finalAssessment);
      db.upsertClientNormalizedTx({
        ...client,
        history: [
          makeHistoryEntry(
            actor,
            'Mutual Fund Selection',
            `Created Mutual Fund Selection Assessment ${finalAssessment.id} (${finalAssessment.investmentObjective}, ${finalAssessment.investmentType}).`
          ),
          ...client.history,
        ],
      });
    });

    res.status(201).json({ assessment: finalAssessment, warnings });
  });

  api.put('/mf-selection/assessments/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole === 'Reviewer') {
      res.status(403).json({ error: 'Reviewers cannot modify Mutual Fund selection assessments.' });
      return;
    }
    const existing = db.getMfAssessmentById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Mutual Fund selection assessment not found.' });
      return;
    }
    const state = db.loadState();
    const client = state.clients.find((c) => c.id === existing.clientId);
    if (!client) {
      res.status(404).json({ error: 'Linked client not found.' });
      return;
    }
    if (!canEditClient(actor, client)) {
      res.status(403).json({ error: 'Insufficient permission to edit this assessment.' });
      return;
    }

    const today = getTodayISO_IST();
    const body = (req.body || {}) as Partial<MFCriteriaAssessment>;
    const schemes = buildCombinedMfSchemes(state, today);
    const schemesById = new Map(schemes.map((s) => [s.id, s]));

    const nextRisk = body.riskProfile ?? existing.riskProfile;
    const nextShortlist = Array.isArray(body.shortlistedSchemeIds)
      ? body.shortlistedSchemeIds
      : existing.shortlistedSchemeIds;
    const nextSelected = body.selectedSchemeId !== undefined ? body.selectedSchemeId : existing.selectedSchemeId;

    let nextStatus: MFAssessmentStatus = existing.approvalStatus;
    if (nextRisk === 'Not Assessed') {
      nextStatus = 'Assessment Pending';
    } else if (existing.approvalStatus === 'Assessment Pending' || existing.approvalStatus === 'Criteria Completed') {
      nextStatus = nextSelected || nextShortlist.length > 0 ? 'Scheme Shortlisted' : 'Criteria Completed';
    }

    const merged: MFCriteriaAssessment = {
      ...existing,
      ...body,
      id: existing.id,
      clientId: existing.clientId,
      createdAt: existing.createdAt,
      createdById: existing.createdById,
      updatedAt: today,
      riskProfile: nextRisk,
      shortlistedSchemeIds: nextShortlist,
      selectedSchemeId: nextSelected,
      approvalStatus: nextStatus,
      historyLog: existing.historyLog,
    };

    const warnings = evaluateMfSuitabilityWarnings(merged, schemesById, client, today);
    const revisionEntry: MFAssessmentHistoryEntry = {
      id: `MFHIS-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      timestamp: new Date().toISOString(),
      date: today,
      actorId: actor.employeeId,
      actorName: actor.name,
      actorRole: actor.accessRole,
      fromStatus: existing.approvalStatus,
      toStatus: nextStatus,
      action: 'Criteria & Shortlist Updated',
      remarks: body.advisorRemarks?.trim()
        ? `Saved changes · ${body.advisorRemarks.trim().slice(0, 120)}`
        : 'Updated investment criteria and shortlisted Mutual Fund schemes.',
    };
    const finalAssessment: MFCriteriaAssessment = {
      ...merged,
      suitabilityWarningsSnapshot: warnings,
      historyLog: [revisionEntry, ...existing.historyLog].slice(0, 50),
    };

    db.withTransaction(() => {
      db.upsertMfAssessmentTx(finalAssessment);
    });

    res.json({ assessment: finalAssessment, warnings });
  });

  api.post('/mf-selection/assessments/:id/transition', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole === 'Reviewer') {
      res.status(403).json({ error: 'Reviewers cannot approve or advance Mutual Fund workflow.' });
      return;
    }
    const existing = db.getMfAssessmentById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Mutual Fund selection assessment not found.' });
      return;
    }
    const state = db.loadState();
    const client = state.clients.find((c) => c.id === existing.clientId);
    if (!client) {
      res.status(404).json({ error: 'Linked client not found.' });
      return;
    }
    if (!canEditClient(actor, client)) {
      res.status(403).json({ error: 'Insufficient permission to update this client assessment.' });
      return;
    }

    const toStatus = req.body?.toStatus as MFAssessmentStatus | undefined;
    if (!toStatus || !MF_ASSESSMENT_STATUSES.includes(toStatus)) {
      res.status(400).json({ error: 'Invalid Mutual Fund assessment workflow status.' });
      return;
    }

    const today = getTodayISO_IST();
    const schemes = buildCombinedMfSchemes(state, today);
    const schemesById = new Map(schemes.map((s) => [s.id, s]));

    const patched: MFCriteriaAssessment = {
      ...existing,
      ...(req.body?.patch && typeof req.body.patch === 'object' ? req.body.patch : {}),
      id: existing.id,
      clientId: existing.clientId,
    };

    const warnings = evaluateMfSuitabilityWarnings(patched, schemesById, client, today);
    const gate = canTransitionMfStatus(patched, toStatus, warnings);
    if (!gate.allowed) {
      res.status(400).json({ error: gate.reason || 'Workflow transition blocked by suitability rules.', warnings });
      return;
    }

    const remarks = String(req.body?.remarks || `Status changed to ${toStatus}`).trim();
    const clientApprovalStatus =
      toStatus === 'Client Approved' || toStatus === 'Investment Initiated' || toStatus === 'Investment Completed'
        ? 'Approved'
        : toStatus === 'Rejected'
        ? 'Rejected'
        : toStatus === 'On Hold'
        ? 'On Hold'
        : 'Pending';

    const historyEntry: MFAssessmentHistoryEntry = {
      id: `MFHIS-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      timestamp: new Date().toISOString(),
      date: today,
      actorId: actor.employeeId,
      actorName: actor.name,
      actorRole: actor.accessRole,
      fromStatus: existing.approvalStatus,
      toStatus,
      action: `Workflow → ${toStatus}`,
      remarks,
    };

    let createdTask: TaskItem | null = null;
    const autoKey = `mf-followup-${existing.id}`;
    const shouldCreateFollowUpTask =
      req.body?.createFollowUpTask !== false &&
      (toStatus === 'Advisor Review' || toStatus === 'Client Approval Pending' || toStatus === 'On Hold');
    const existingOpenAutoTask = state.tasks.find(
      (t) => t.automationKey === autoKey && t.status !== 'Completed'
    );

    const linkedTaskIds = [...(patched.linkedTaskIds || [])];
    if (shouldCreateFollowUpTask && !existingOpenAutoTask) {
      const taskId = nextSequentialId(
        'TSK',
        state.tasks.map((t) => t.id),
        709
      );
      const selectedScheme = schemesById.get(patched.selectedSchemeId);
      createdTask = {
        id: taskId,
        title: `[MF Selection] ${toStatus}: ${selectedScheme?.schemeName || patched.investmentObjective} (${client.fullName})`,
        relatedType: 'Client',
        relatedId: client.id,
        assignedToId: patched.assignedAdvisorId || client.assignments.primaryRmId || actor.employeeId,
        dueDate: patched.nextFollowUpDate || today,
        type: 'Follow-up',
        priority: patched.followUpPriority || 'High',
        status: 'Pending',
        automationKey: autoKey,
        notes: `Assessment ${existing.id} · ${remarks}`,
      };
      linkedTaskIds.push(taskId);
    }

    const updatedAssessment: MFCriteriaAssessment = {
      ...patched,
      approvalStatus: toStatus,
      clientApprovalStatus,
      clientApprovalTimestamp:
        clientApprovalStatus === 'Approved'
          ? patched.clientApprovalTimestamp || new Date().toISOString()
          : patched.clientApprovalTimestamp,
      linkedTaskIds,
      suitabilityWarningsSnapshot: warnings,
      updatedAt: today,
      historyLog: [historyEntry, ...existing.historyLog].slice(0, 50),
    };

    db.withTransaction(() => {
      db.upsertMfAssessmentTx(updatedAssessment);
      if (createdTask) {
        db.upsertTaskTx(createdTask);
      }
      db.upsertClientNormalizedTx({
        ...client,
        history: [
          makeHistoryEntry(
            actor,
            'Mutual Fund Selection',
            `MF Assessment ${existing.id} transitioned from "${existing.approvalStatus}" to "${toStatus}".`,
            existing.approvalStatus,
            toStatus
          ),
          ...client.history,
        ],
      });
    });

    res.json({ assessment: updatedAssessment, warnings, createdTask });
  });

  api.post('/mf-selection/assessments/:id/initiate-investment', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole === 'Reviewer') {
      res.status(403).json({ error: 'Reviewers cannot initiate Investment Master entries.' });
      return;
    }
    const existing = db.getMfAssessmentById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Mutual Fund selection assessment not found.' });
      return;
    }
    const state = db.loadState();
    const client = state.clients.find((c) => c.id === existing.clientId);
    if (!client) {
      res.status(404).json({ error: 'Linked client not found.' });
      return;
    }
    if (!canEditClient(actor, client)) {
      res.status(403).json({ error: 'Insufficient permission to initiate investment for this client.' });
      return;
    }

    if (
      existing.approvalStatus !== 'Client Approved' &&
      existing.approvalStatus !== 'Investment Initiated'
    ) {
      res.status(400).json({
        error: 'Client Approval must be recorded before adding this Mutual Fund selection to Investment Master.',
      });
      return;
    }
    if (existing.linkedInvestmentId) {
      const existingInv = state.investments.find((i) => i.id === existing.linkedInvestmentId);
      if (existingInv) {
        res.status(400).json({
          error: `Investment Master entry ${existingInv.id} has already been created for this assessment.`,
        });
        return;
      }
    }

    const today = getTodayISO_IST();
    const schemes = buildCombinedMfSchemes(state, today);
    const schemesById = new Map(schemes.map((s) => [s.id, s]));
    const selectedScheme = schemesById.get(existing.selectedSchemeId);
    if (!selectedScheme) {
      res.status(400).json({ error: 'Selected Mutual Fund scheme not found in catalog.' });
      return;
    }

    const warnings = evaluateMfSuitabilityWarnings(existing, schemesById, client, today);
    const gate = canTransitionMfStatus(existing, 'Investment Initiated', warnings);
    if (!gate.allowed) {
      res.status(400).json({ error: gate.reason || 'Investment initiation blocked by suitability check.', warnings });
      return;
    }

    const invPayload = buildInvestmentPayloadFromAssessment(existing, selectedScheme, client, today);
    const invId = nextSequentialId(
      'INV',
      state.investments.map((i) => i.id),
      4011
    );
    const createdInvestment: Investment = {
      ...invPayload,
      id: invId,
      folioOrPolicyNo:
        typeof req.body?.folioNumber === 'string' && req.body.folioNumber.trim()
          ? req.body.folioNumber.trim()
          : invPayload.folioOrPolicyNo,
    };

    const markCompleted = Boolean(req.body?.markCompleted);
    const nextStatus: MFAssessmentStatus = markCompleted ? 'Investment Completed' : 'Investment Initiated';

    let createdTask: TaskItem | null = null;
    const taskId = nextSequentialId(
      'TSK',
      state.tasks.map((t) => t.id),
      709
    );
    if (!markCompleted) {
      createdTask = {
        id: taskId,
        title: `[MF Execution] Complete Mandate & Folio Allotment for ${selectedScheme.schemeName} (${client.fullName})`,
        relatedType: 'Client',
        relatedId: client.id,
        assignedToId: existing.assignedAdvisorId || client.assignments.primaryRmId || actor.employeeId,
        dueDate: existing.nextFollowUpDate || today,
        type: 'Document Collection',
        priority: 'High',
        status: 'Pending',
        automationKey: `mf-exec-${existing.id}`,
        notes: `Linked Investment ${invId} from MF Selection ${existing.id}`,
      };
    }

    const historyEntry: MFAssessmentHistoryEntry = {
      id: `MFHIS-${Date.now()}-${Math.floor(Math.random() * 100)}`,
      timestamp: new Date().toISOString(),
      date: today,
      actorId: actor.employeeId,
      actorName: actor.name,
      actorRole: actor.accessRole,
      fromStatus: existing.approvalStatus,
      toStatus: nextStatus,
      action: 'Added to Investment Master',
      remarks: `Created Investment ${invId} (${selectedScheme.schemeName} · ₹${createdInvestment.investedAmount.toLocaleString('en-IN')}).`,
    };

    const updatedAssessment: MFCriteriaAssessment = {
      ...existing,
      linkedInvestmentId: invId,
      linkedTaskIds: createdTask ? [...(existing.linkedTaskIds || []), taskId] : existing.linkedTaskIds,
      approvalStatus: nextStatus,
      updatedAt: today,
      historyLog: [historyEntry, ...existing.historyLog].slice(0, 50),
    };

    db.withTransaction(() => {
      db.upsertInvestmentTx(createdInvestment);
      if (existing.linkedGoalId) {
        const goal = state.goals.find((g) => g.id === existing.linkedGoalId);
        if (goal) {
          const nextLinked = Array.from(new Set([...(goal.linkedInvestmentIds || []), invId]));
          db.upsertGoalTx({ ...goal, linkedInvestmentIds: nextLinked });
        }
      }
      if (createdTask) {
        db.upsertTaskTx(createdTask);
      }
      db.upsertMfAssessmentTx(updatedAssessment);
      db.upsertClientNormalizedTx({
        ...client,
        history: [
          makeHistoryEntry(
            actor,
            'Mutual Fund Selection',
            `Initiated Investment ${invId} (${selectedScheme.schemeName}) from MF Assessment ${existing.id}.`
          ),
          ...client.history,
        ],
      });
    });

    res.status(201).json({
      assessment: updatedAssessment,
      investment: createdInvestment,
      createdTask,
    });
  });

  // ---------- Smart Contacts & Visiting Card Scanner API ----------

  api.get('/contacts', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const state = db.loadState();
    const shared = Boolean(state.settings.sharedTeamVisibility);
    const contactsList = state.contacts || [];
    const contacts =
      actor.accessRole === 'Admin' || shared
        ? contactsList
        : contactsList.filter((c) => c.ownerId === actor.employeeId);
    res.json({ contacts });
  });

  api.post('/contacts', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create Smart Contacts.' });
      return;
    }
    const state = db.loadState();
    const contactsList = state.contacts || [];
    const body = req.body || {};
    const fullName = String(body.fullName || '').trim();
    if (!fullName) {
      res.status(400).json({ error: 'Contact Full Name is required.' });
      return;
    }
    const today = getTodayISO_IST();
    const normMobile = String(body.mobile || '').replace(/\D/g, '').slice(-10);
    const duplicate = contactsList.find(
      (c) =>
        (normMobile && c.mobile.replace(/\D/g, '').slice(-10) === normMobile) ||
        (body.email && c.email && c.email.toLowerCase() === String(body.email).trim().toLowerCase())
    );
    if (duplicate && !body.allowDuplicateOverride) {
      res.status(409).json({
        error: `Duplicate Smart Contact found: ${duplicate.fullName} (${duplicate.id}). Pass allowDuplicateOverride to save anyway.`,
        duplicateContactId: duplicate.id,
      });
      return;
    }

    const id = nextSequentialId(
      'CNT',
      contactsList.map((c) => c.id),
      100
    );
    const contact: SmartContact = {
      id,
      fullName,
      company: String(body.company || '').trim(),
      designation: String(body.designation || '').trim(),
      mobile: String(body.mobile || '').trim(),
      altMobile: body.altMobile ? String(body.altMobile).trim() : undefined,
      email: String(body.email || '').trim(),
      website: body.website ? String(body.website).trim() : undefined,
      address: body.address ? String(body.address).trim() : undefined,
      city: body.city ? String(body.city).trim() : undefined,
      tags: Array.isArray(body.tags) ? body.tags.map(String) : ['Event Contact'],
      clientNeed: body.clientNeed ? String(body.clientNeed).trim() : undefined,
      preferredProduct: body.preferredProduct ? (String(body.preferredProduct) as SmartContact['preferredProduct']) : undefined,
      captureSource: body.captureSource || 'Manual',
      ocrRawText: body.ocrRawText,
      ocrConfidence: typeof body.ocrConfidence === 'number' ? body.ocrConfidence : undefined,
      interactionHistory: Array.isArray(body.interactionHistory)
        ? body.interactionHistory
        : [`${today}: Contact added by ${actor.name}`],
      notes: String(body.notes || ''),
      ownerId: String(body.ownerId || actor.employeeId),
      conversionStatus: 'Contact Only',
      createdAt: today,
      updatedAt: today,
    };

    db.withTransaction(() => db.upsertContactTx(contact));
    res.status(201).json({ contact });
  });

  api.put('/contacts/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot modify Smart Contacts.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.contacts || []).find((c) => c.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Smart Contact not found.' });
      return;
    }
    const updated: SmartContact = {
      ...existing,
      ...req.body,
      id: existing.id,
      updatedAt: getTodayISO_IST(),
    };
    db.withTransaction(() => db.upsertContactTx(updated));
    res.json({ contact: updated });
  });

  api.delete('/contacts/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot delete Smart Contacts.' });
      return;
    }
    db.withTransaction(() => db.deleteContactTx(req.params.id));
    res.json({ deleted: true });
  });

  api.post('/contacts/:id/convert-to-lead', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot convert Smart Contacts to Leads.' });
      return;
    }
    const state = db.loadState();
    const contact = (state.contacts || []).find((c) => c.id === req.params.id);
    if (!contact) {
      res.status(404).json({ error: 'Smart Contact not found.' });
      return;
    }
    if (contact.convertedLeadId) {
      const existingLead = state.leads.find((l) => l.id === contact.convertedLeadId);
      if (existingLead) {
        res.status(409).json({
          error: `Contact ${contact.id} is already converted to Lead ${existingLead.id}.`,
          lead: existingLead,
        });
        return;
      }
    }

    const today = getTodayISO_IST();
    const nowIso = new Date().toISOString();
    const leadId = nextSequentialId(
      'LD',
      state.leads.map((l) => l.id),
      1015
    );
    const body = req.body || {};
    const resolvedProduct = body.productInterest || contact.preferredProduct || 'Mutual Funds';
    const resolvedNeed = String(body.clientNeed || contact.clientNeed || '').trim();
    const lead: Lead = {
      id: leadId,
      fullName: contact.fullName,
      mobile: contact.mobile,
      altMobile: contact.altMobile,
      email: contact.email || 'contact@iyojana.demo',
      company: contact.company,
      designation: contact.designation,
      city: contact.city,
      address: contact.address,
      leadSource: body.leadSource || 'Visiting card',
      productInterest: resolvedProduct,
      interestedProducts: Array.isArray(body.interestedProducts) ? body.interestedProducts : [resolvedProduct],
      financialRequirements: resolvedNeed || undefined,
      financialGoalsSummary: resolvedNeed || undefined,
      segment: normalizeSegment(body.segment || 'Retail'),
      priority: body.priority || 'Medium',
      workingStage: 'Initial Contact',
      leadStatus: 'OPEN',
      leadOwnerId: body.leadOwnerId || contact.ownerId || actor.employeeId,
      createdAt: today,
      enquiryDate: today,
      stageEnteredAt: nowIso,
      stageHistory: [{ stage: 'Initial Contact', enteredAt: nowIso, updatedById: actor.employeeId }],
      nextFollowUpDate: body.nextFollowUpDate || '',
      expectedInvestment: Number(body.expectedInvestment) || Number(body.estimatedPotentialAum) || 0,
      estimatedPotentialAum: Number(body.estimatedPotentialAum) || 0,
      sourceContactId: contact.id,
      notes: [
        resolvedNeed ? `Client Need: ${resolvedNeed}` : '',
        contact.notes || `Converted from Smart Contact ${contact.id} (${contact.captureSource}).`,
      ]
        .filter(Boolean)
        .join(' · '),
      meetingStatus: 'Not Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      activities: [
        {
          id: `ACT-${Date.now()}`,
          date: today,
          time: nowTimeIST(),
          type: 'Stage Update',
          summary: `Lead created by converting Smart Contact ${contact.id}.`,
          actor: actor.name,
        },
      ],
    };

    const updatedContact: SmartContact = {
      ...contact,
      conversionStatus: 'Converted to Lead',
      convertedLeadId: lead.id,
      updatedAt: today,
      interactionHistory: [
        `${today}: Converted to Lead ${lead.id} by ${actor.name}`,
        ...(contact.interactionHistory || []),
      ],
    };

    db.withTransaction(() => {
      db.upsertLeadTx(lead);
      db.upsertContactTx(updatedContact);
    });

    res.status(201).json({ contact: updatedContact, lead });
  });

  // ---------- Partner Master, 12-Stage Onboarding, Approved Baskets & Doc Templates ----------

  api.get('/partners', (_req: Request, res: Response) => {
    const state = db.loadState();
    res.json({
      partners: state.partners,
      partnerOnboardings: state.partnerOnboardings,
      approvedBaskets: state.approvedBaskets,
      docTemplates: state.docTemplates,
    });
  });

  api.post('/partners', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin can add or configure Partner Master entries.' });
      return;
    }
    const state = db.loadState();
    const id = nextSequentialId('PTR', (state.partners || []).map((p) => p.id), 5);
    const partner: PartnerRecord = {
      id,
      name: String(req.body?.name || '').trim(),
      category: req.body?.category || 'Multi-Product Platform',
      verificationStatus: req.body?.verificationStatus || 'Verified Platform',
      integrationMode: req.body?.integrationMode || 'Manual Workflow',
      officialWebsite: req.body?.officialWebsite,
      supportedProducts: Array.isArray(req.body?.supportedProducts) ? req.body.supportedProducts : ['Mutual Funds'],
      portalUrl: req.body?.portalUrl,
      rmSupportContact: req.body?.rmSupportContact,
      notes: String(req.body?.notes || ''),
      isActive: req.body?.isActive !== false,
    };
    if (!partner.name) {
      res.status(400).json({ error: 'Partner name is required.' });
      return;
    }
    db.withTransaction(() => db.upsertPartnerTx(partner));
    res.status(201).json({ partner });
  });

  api.put('/partners/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin can modify Partner Master configuration.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.partners || []).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Partner not found.' });
      return;
    }
    const partner: PartnerRecord = { ...existing, ...req.body, id: existing.id };
    db.withTransaction(() => db.upsertPartnerTx(partner));
    res.json({ partner });
  });

  api.delete('/partners/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin can delete Partner Master entries.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.partners || []).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Partner not found.' });
      return;
    }
    db.withTransaction(() => db.deletePartnerTx(existing.id));
    res.json({ deletedId: existing.id });
  });

  api.post('/partner-onboardings', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot initiate partner onboarding workflows.' });
      return;
    }
    const state = db.loadState();
    const body = req.body || {};
    const client = state.clients.find((c) => c.id === body.clientId);
    const partner = (state.partners || []).find((p) => p.id === body.partnerId);
    if (!client || !partner) {
      res.status(404).json({ error: 'Valid Client and Partner are required for partner onboarding.' });
      return;
    }
    const today = getTodayISO_IST();
    const id = nextSequentialId('POB', (state.partnerOnboardings || []).map((p) => p.id), 100);
    const po: PartnerOnboardingRecord = {
      id,
      clientId: client.id,
      partnerId: partner.id,
      partnerNameSnapshot: partner.name,
      currentStage: body.currentStage || 'Qualified Lead',
      completedStages: Array.isArray(body.completedStages) ? body.completedStages : ['Qualified Lead'],
      overallStatus: body.overallStatus || 'In Progress',
      kycStatusSnapshot: client.kycDetails.kycStatus,
      accountOpeningStatusSnapshot: client.kycDetails.accountOpeningStatus,
      accountReferenceNumber: body.accountReferenceNumber,
      startedDate: today,
      updatedAt: today,
      nextActionDueDate: body.nextActionDueDate,
      assignedToId: body.assignedToId || client.assignments.primaryRmId || actor.employeeId,
      remarks: String(body.remarks || ''),
    };
    db.withTransaction(() => db.upsertPartnerOnboardingTx(po));
    res.status(201).json({ onboarding: po });
  });

  api.put('/partner-onboardings/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot update partner onboarding workflows.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.partnerOnboardings || []).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Partner onboarding record not found.' });
      return;
    }
    const today = getTodayISO_IST();
    const updated: PartnerOnboardingRecord = {
      ...existing,
      ...req.body,
      id: existing.id,
      updatedAt: today,
    };
    db.withTransaction(() => db.upsertPartnerOnboardingTx(updated));
    res.json({ onboarding: updated });
  });

  api.post('/baskets', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create approved baskets.' });
      return;
    }
    const state = db.loadState();
    const body = req.body || {};
    const client = state.clients.find((c) => c.id === body.clientId);
    const partner = (state.partners || []).find((p) => p.id === body.partnerId);
    if (!client || !partner) {
      res.status(404).json({ error: 'Valid Client and Partner are required.' });
      return;
    }
    const today = getTodayISO_IST();
    const id = nextSequentialId('BSK', (state.approvedBaskets || []).map((b) => b.id), 100);
    const basket: ApprovedBasketRecord = {
      id,
      clientId: client.id,
      partnerId: partner.id,
      partnerNameSnapshot: partner.name,
      basketName: String(body.basketName || '').trim() || 'Core Advisory Basket',
      productCategory: body.productCategory || 'Mutual Funds',
      proposedAmount: Number(body.proposedAmount) || 0,
      status: body.status || 'Draft',
      createdDate: today,
      updatedAt: today,
      assignedToId: body.assignedToId || client.assignments.primaryRmId || actor.employeeId,
      notes: String(body.notes || ''),
    };
    db.withTransaction(() => db.upsertApprovedBasketTx(basket));
    res.status(201).json({ basket });
  });

  api.put('/baskets/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot modify approved baskets.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.approvedBaskets || []).find((b) => b.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Approved basket not found.' });
      return;
    }
    const today = getTodayISO_IST();
    const updated: ApprovedBasketRecord = {
      ...existing,
      ...req.body,
      id: existing.id,
      updatedAt: today,
    };
    db.withTransaction(() => db.upsertApprovedBasketTx(updated));
    res.json({ basket: updated });
  });

  api.delete('/baskets/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot delete approved baskets.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.approvedBaskets || []).find((b) => b.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Approved basket not found.' });
      return;
    }
    db.withTransaction(() => db.deleteApprovedBasketTx(existing.id));
    res.json({ deletedId: existing.id });
  });

  api.post('/doc-templates', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin can create documentation checklist templates.' });
      return;
    }
    const state = db.loadState();
    const id = nextSequentialId('DOCTPL', (state.docTemplates || []).map((d) => d.id), 10);
    const tpl: DocumentationChecklistTemplate = {
      id,
      name: String(req.body?.name || '').trim(),
      productCategory: req.body?.productCategory || 'Life Insurance',
      partnerName: req.body?.partnerName,
      sections: Array.isArray(req.body?.sections) ? req.body.sections : [],
      requiredDocuments: Array.isArray(req.body?.requiredDocuments) ? req.body.requiredDocuments : [],
      sourceVerificationNote: String(req.body?.sourceVerificationNote || ''),
      isActive: true,
    };
    db.withTransaction(() => db.upsertDocTemplateTx(tpl));
    res.status(201).json({ template: tpl });
  });

  api.put('/doc-templates/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin can edit documentation checklist templates.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.docTemplates || []).find((d) => d.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Documentation template not found.' });
      return;
    }
    const updated: DocumentationChecklistTemplate = { ...existing, ...req.body, id: existing.id };
    db.withTransaction(() => db.upsertDocTemplateTx(updated));
    res.json({ template: updated });
  });

  api.delete('/doc-templates/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin can delete documentation checklist templates.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.docTemplates || []).find((d) => d.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Documentation template not found.' });
      return;
    }
    db.withTransaction(() => db.deleteDocTemplateTx(existing.id));
    res.json({ deletedId: existing.id });
  });

  // ---------- Connected iYojana AI Operations Assistant API ----------

  api.post('/ai/agent', async (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Prompt text is required.' });
      return;
    }
    try {
      const result = await runAIAgentQuery({
        db,
        actor,
        prompt,
        contextRoute: typeof req.body?.contextRoute === 'string' ? req.body.contextRoute : undefined,
        contextEntityId:
          typeof req.body?.contextEntityId === 'string' ? req.body.contextEntityId : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'AI assistant error.',
      });
    }
  });

  api.post('/ai/execute', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const body = req.body || {};
    try {
      const result = executeConfirmedAIAction({
        db,
        actor,
        auditId: typeof body.auditId === 'string' ? body.auditId : undefined,
        actionType: body.actionType,
        payload: body.payload && typeof body.payload === 'object' ? body.payload : {},
        confirmExecute: Boolean(body.confirmExecute),
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'AI action execution rejected.',
      });
    }
  });

  api.get('/ai/audit-logs', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const logs =
      actor.accessRole === 'Admin'
        ? db.loadAiAuditLogs()
        : db.loadAiAuditLogs(actor.employeeId);
    res.json({ auditLogs: logs });
  });

  // ---------- Integration Readiness Status (No Secrets Exposed) ----------
  api.get('/integrations/status', (_req: Request, res: Response) => {
    const googleOAuthReady = fs.existsSync(path.resolve(process.cwd(), 'firebase-applet-config.json'));
    res.json({
      whatsappConfigured: Boolean(process.env.WHATSAPP_API_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()),
      whatsappClickToChatReady: true,
      emailConfigured: Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()),
      smsConfigured: Boolean(process.env.SMS_GATEWAY_API_KEY?.trim()),
      googleCalendarConfigured: googleOAuthReady,
      googleGmailConfigured: googleOAuthReady,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      schedulerMode: 'On-Demand & Request-Time Trigger (No external OS cron daemon in container)',
    });
  });

  // ---------- AI Goal Planner API ----------
  api.post('/ai-goal-plans', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create or modify financial goal plans.' });
      return;
    }
    const state = db.loadState();
    const body = req.body || {};
    const client = state.clients.find((c) => c.id === body.clientId);
    if (!client || !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Client not found or unauthorized for AI Goal Plan.' });
      return;
    }

    const computed = computeAIGoalPlan(
      {
        clientId: client.id,
        linkedGoalId: body.linkedGoalId,
        linkedFamilyMemberId: body.linkedFamilyMemberId,
        goalName: String(body.goalName || 'Client Financial Goal'),
        goalType: body.goalType || 'Wealth Creation',
        currentAge: Number(body.currentAge ?? 35),
        targetAge: Number(body.targetAge ?? 45),
        durationYears: body.durationYears !== undefined ? Number(body.durationYears) : undefined,
        presentCost: Number(body.presentCost ?? 1000000),
        inflationPct: Number(body.inflationPct ?? 6),
        expectedReturnPct: Number(body.expectedReturnPct ?? 11),
        existingSavings: Number(body.existingSavings ?? 0),
        monthlyCapacity: Number(body.monthlyCapacity ?? 15000),
        lumpsumAvailable: Number(body.lumpsumAvailable ?? 0),
        liquidityRequirement: body.liquidityRequirement || 'Low (3+ yrs)',
        dependentsCount: Number(body.dependentsCount ?? client.familyMembers.filter((f) => f.financiallyDependent).length),
        riskProfile: body.riskProfile || client.financial?.riskProfile || 'Moderate',
        postRetirementYears: body.postRetirementYears !== undefined ? Number(body.postRetirementYears) : undefined,
        currentMonthlyExpenses: body.currentMonthlyExpenses !== undefined ? Number(body.currentMonthlyExpenses) : undefined,
        postRetirementReturnPct: body.postRetirementReturnPct !== undefined ? Number(body.postRetirementReturnPct) : undefined,
        postRetirementInflationPct: body.postRetirementInflationPct !== undefined ? Number(body.postRetirementInflationPct) : undefined,
      },
      client
    );

    const nowIso = new Date().toISOString();
    const planId = body.id
      ? String(body.id)
      : nextSequentialId('AIGP', (state.aiGoalPlans || []).map((p) => p.id), 100);

    let linkedGoalId = computed.linkedGoalId;
    const today = getTodayISO_IST();

    db.withTransaction(() => {
      if (body.linkToFinancialGoals) {
        const goalId = linkedGoalId || nextSequentialId('GL', state.goals.map((g) => g.id), 200);
        const targetYear = Number(today.slice(0, 4)) + Math.max(1, Math.round(computed.durationYears));
        const targetDate = `${targetYear}-${today.slice(5)}`;
        const fg: FinancialGoal = {
          id: goalId,
          goalName: computed.goalName,
          category: computed.goalType,
          linkedType: 'Client',
          linkedId: client.id,
          linkedFamilyMemberId: computed.linkedFamilyMemberId,
          targetAmount: computed.inflationAdjustedTarget,
          currentSavings: computed.existingSavings + computed.lumpsumAvailable,
          targetDate,
          priority: computed.durationYears <= 3 ? 'High' : 'Medium',
          goalStatus:
            computed.goalCompletionPct >= 100
              ? 'Achieved'
              : computed.goalCompletionPct >= 75
              ? 'On Track'
              : computed.goalCompletionPct >= 45
              ? 'At Risk'
              : 'Behind',
          notes: `Saved from AI Goal Planner (${planId}). Required SIP: ₹${computed.requiredMonthlySip.toLocaleString('en-IN')}/mo.`,
        };
        db.upsertGoalTx(fg);
        linkedGoalId = goalId;
      }

      const plan: AIGoalPlanRecord = {
        ...computed,
        id: planId,
        linkedGoalId,
        advisorApproved: Boolean(body.advisorApproved),
        advisorNotes: typeof body.advisorNotes === 'string' ? body.advisorNotes : undefined,
        createdById: actor.employeeId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.upsertAiGoalPlanTx(plan);

      const hist = makeHistoryEntry(
        actor,
        'AI Goal Plan',
        `Saved AI Goal Plan "${plan.goalName}" (${plan.goalTier}) — Target ₹${plan.inflationAdjustedTarget.toLocaleString('en-IN')}, Req SIP ₹${plan.requiredMonthlySip.toLocaleString('en-IN')}/mo.`
      );
      db.upsertClientNormalizedTx({ ...client, history: [hist, ...client.history] });

      res.status(201).json({ plan, linkedGoalId });
    });
  });

  api.post('/ai-goal-plans/:id/approve', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Only Advisors or Admin can approve AI Goal Plans.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.aiGoalPlans || []).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'AI Goal Plan not found.' });
      return;
    }
    const client = state.clients.find((c) => c.id === existing.clientId);
    if (!client || !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Unauthorized to approve plan for this client.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const updated: AIGoalPlanRecord = {
      ...existing,
      advisorApproved: true,
      advisorApprovedById: actor.employeeId,
      advisorApprovedAt: getTodayISO_IST(),
      advisorNotes: typeof req.body?.advisorNotes === 'string' ? req.body.advisorNotes : existing.advisorNotes,
      updatedAt: nowIso,
    };
    db.withTransaction(() => {
      db.upsertAiGoalPlanTx(updated);
      const hist = makeHistoryEntry(
        actor,
        'AI Goal Plan',
        `Advisor approved AI Goal Plan "${updated.goalName}" (${updated.id}).`
      );
      db.upsertClientNormalizedTx({ ...client, history: [hist, ...client.history] });
    });
    res.json({ plan: updated });
  });

  api.delete('/ai-goal-plans/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot delete AI Goal Plans.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.aiGoalPlans || []).find((p) => p.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'AI Goal Plan not found.' });
      return;
    }
    const client = state.clients.find((c) => c.id === existing.clientId);
    if (client && !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    db.withTransaction(() => db.deleteAiGoalPlanTx(existing.id));
    res.json({ deleted: true });
  });

  // ---------- Family Celebrations & Communication Logs (Honest Provider Delivery) ----------
  const isProviderConfiguredForChannel = (ch: CommunicationChannel): boolean => {
    if (ch === 'WhatsApp') {
      return Boolean(process.env.WHATSAPP_API_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
    }
    if (ch === 'Email') {
      return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
    }
    if (ch === 'SMS') {
      return Boolean(process.env.SMS_GATEWAY_API_KEY?.trim());
    }
    if (ch === 'Google Calendar') {
      return Boolean(process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim() && process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim());
    }
    return false;
  };

  api.post('/communications', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot send or queue client communications.' });
      return;
    }
    const state = db.loadState();
    const body = req.body || {};
    const client = state.clients.find((c) => c.id === body.clientId);
    if (!client || !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Client not found or unauthorized.' });
      return;
    }

    const dedupeKey = typeof body.dedupeKey === 'string' && body.dedupeKey.trim() ? body.dedupeKey.trim() : undefined;
    if (dedupeKey && !body.allowDuplicate && db.hasCommunicationWithDedupeKey(dedupeKey)) {
      res.status(409).json({
        error: 'Greeting already queued or logged for this person & year (duplicate protection active).',
      });
      return;
    }

    const channel = (body.channel as CommunicationChannel) || 'WhatsApp';
    const providerConfigured = isProviderConfiguredForChannel(channel);
    const nowIso = new Date().toISOString();
    const id = nextSequentialId('COM', (state.communicationLogs || []).map((c) => c.id), 100);

    // CRITICAL HONESTY RULE: Never report delivery as Provider Confirmed unless a real provider returns confirmation.
    const deliveryStatus: CommunicationLogEntry['deliveryStatus'] = providerConfigured
      ? 'Queued'
      : channel === 'Manual'
      ? 'Manual Copy Required'
      : 'Demo Logged';

    const logEntry: CommunicationLogEntry = {
      id,
      clientId: client.id,
      familyMemberId: body.familyMemberId ? String(body.familyMemberId) : undefined,
      meetingId: body.meetingId ? String(body.meetingId) : undefined,
      category: body.category || 'General Advisory',
      channel,
      recipientName: String(body.recipientName || client.fullName),
      recipientContact: String(body.recipientContact || client.mobile),
      subject: body.subject ? String(body.subject) : undefined,
      messageBody: String(body.messageBody || '').trim(),
      deliveryStatus,
      providerConfigured,
      errorMessage: providerConfigured
        ? undefined
        : `${channel} external credentials are not configured; message logged in Demo / Manual Copy mode.`,
      retryCount: 0,
      dedupeKey,
      approvedById: actor.employeeId,
      createdById: actor.employeeId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.withTransaction(() => {
      db.upsertCommunicationLogTx(logEntry);
      const hist = makeHistoryEntry(
        actor,
        'Communication',
        `${logEntry.category} (${logEntry.channel}) logged for ${logEntry.recipientName} — Status: ${logEntry.deliveryStatus}.`
      );
      db.upsertClientNormalizedTx({ ...client, history: [hist, ...client.history] });
    });

    res.status(201).json({ communicationLog: logEntry });
  });

  api.post('/communications/:id/retry', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.communicationLogs || []).find((c) => c.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Communication log entry not found.' });
      return;
    }
    const providerConfigured = isProviderConfiguredForChannel(existing.channel);
    const updated: CommunicationLogEntry = {
      ...existing,
      retryCount: (existing.retryCount || 0) + 1,
      providerConfigured,
      deliveryStatus: providerConfigured ? 'Queued' : 'Demo Logged',
      errorMessage: providerConfigured
        ? undefined
        : `Retry #${(existing.retryCount || 0) + 1}: ${existing.channel} credentials still not configured in environment.`,
      updatedAt: new Date().toISOString(),
    };
    db.withTransaction(() => db.upsertCommunicationLogTx(updated));
    res.json({ communicationLog: updated });
  });

  // ---------- Intelligent Meetings & Rescheduling Workflow ----------
  api.post('/meetings', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot schedule meetings.' });
      return;
    }
    const state = db.loadState();
    const body = req.body || {};
    const client = state.clients.find((c) => c.id === body.clientId);
    if (!client || !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Client not found or unauthorized.' });
      return;
    }
    const advisorId = String(body.advisorId || client.assignments?.primaryRmId || actor.employeeId);
    const id = nextSequentialId('MTG', (state.meetings || []).map((m) => m.id), 100);
    const nowIso = new Date().toISOString();

    const newMeeting: MeetingRecord = {
      id,
      title: String(body.title || `Advisory Meeting — ${client.fullName}`).trim(),
      clientId: client.id,
      advisorId,
      meetingDate: String(body.meetingDate || getTodayISO_IST()),
      startTime: String(body.startTime || '11:00'),
      endTime: String(body.endTime || '11:45'),
      durationMinutes: Math.max(15, Number(body.durationMinutes || 45)),
      mode: body.mode || 'Video Call',
      locationOrLink: body.locationOrLink ? String(body.locationOrLink) : undefined,
      purpose: String(body.purpose || 'Portfolio & goal consultation'),
      status: MEETING_WORKFLOW_STATUSES.includes(body.status) ? body.status : 'Scheduled',
      clientConfirmed: Boolean(body.clientConfirmed),
      gracePeriodMinutes: Math.max(0, Number(body.gracePeriodMinutes ?? 15)),
      riskFlagged: false,
      riskReasons: [],
      googleCalendarSyncStatus: 'Not Configured',
      notes: body.notes ? String(body.notes) : undefined,
      createdById: actor.employeeId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const evaluatedList = detectMeetingRisks({
      meetings: [...(state.meetings || []), newMeeting],
      availabilityRules: state.settings.employeeAvailability,
    });
    const evaluatedMeeting = evaluatedList.find((m) => m.id === id) || newMeeting;

    db.withTransaction(() => {
      db.upsertMeetingTx(evaluatedMeeting);
    });
    res.status(201).json({ meeting: evaluatedMeeting });
  });

  api.put('/meetings/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot modify meetings.' });
      return;
    }
    const state = db.loadState();
    const existing = (state.meetings || []).find((m) => m.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Meeting not found.' });
      return;
    }
    if (actor.accessRole !== 'Admin' && existing.advisorId !== actor.employeeId) {
      res.status(403).json({ error: 'Only Admin or the assigned advisor may update this meeting.' });
      return;
    }

    const body = req.body || {};
    const merged: MeetingRecord = {
      ...existing,
      ...body,
      id: existing.id,
      status: MEETING_WORKFLOW_STATUSES.includes(body.status) ? body.status : existing.status,
      updatedAt: new Date().toISOString(),
    };
    const evaluatedList = detectMeetingRisks({
      meetings: (state.meetings || []).map((m) => (m.id === existing.id ? merged : m)),
      availabilityRules: state.settings.employeeAvailability,
    });
    const evaluated = evaluatedList.find((m) => m.id === existing.id) || merged;

    db.withTransaction(() => db.upsertMeetingTx(evaluated));
    res.json({ meeting: evaluated });
  });

  api.post('/meetings/detect-risks', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot run meeting risk updates.' });
      return;
    }
    const state = db.loadState();
    const evaluated = detectMeetingRisks({
      meetings: state.meetings || [],
      availabilityRules: state.settings.employeeAvailability,
    });
    db.withTransaction(() => {
      for (const m of evaluated) {
        db.upsertMeetingTx(m);
      }
    });
    const scoped =
      actor.accessRole === 'Admin'
        ? evaluated
        : evaluated.filter((m) => m.advisorId === actor.employeeId);
    res.json({
      meetings: scoped,
      flaggedCount: scoped.filter((m) => m.riskFlagged || m.status === 'At Risk').length,
    });
  });

  api.post('/meetings/:id/request-reschedule', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot trigger client rescheduling links.' });
      return;
    }
    const state = db.loadState();
    const meeting = (state.meetings || []).find((m) => m.id === req.params.id);
    if (!meeting) {
      res.status(404).json({ error: 'Meeting not found.' });
      return;
    }
    if (actor.accessRole !== 'Admin' && meeting.advisorId !== actor.employeeId) {
      res.status(403).json({ error: 'Only Admin or assigned advisor can request meeting rescheduling.' });
      return;
    }

    const client = state.clients.find((c) => c.id === meeting.clientId);
    const advisor = state.employees.find((e) => e.id === meeting.advisorId);
    const today = getTodayISO_IST();
    const slots = generateAvailableMeetingSlots({
      advisorId: meeting.advisorId,
      durationMinutes: meeting.durationMinutes || 45,
      existingMeetings: state.meetings || [],
      availabilityRules: state.settings.employeeAvailability,
      fromDateISO: today,
      excludeMeetingId: meeting.id,
      desiredCount: 4,
    });

    if (slots.length < 3) {
      res.status(409).json({
        error: 'Unable to find at least 3 conflict-free slots in the next 14 days for this advisor.',
      });
      return;
    }

    const token = crypto.randomBytes(24).toString('hex');
    const reqId = nextSequentialId('RSR', (state.rescheduleRequests || []).map((r) => r.id), 100);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 48 * 3600 * 1000).toISOString();
    const baseUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL' ? process.env.APP_URL.replace(/\/$/, '') : '';
    const reschedulePath = `/reschedule/${token}`;
    const rescheduleUrl = baseUrl ? `${baseUrl}${reschedulePath}` : reschedulePath;

    const reqRec: MeetingRescheduleRequest = {
      id: reqId,
      meetingId: meeting.id,
      clientId: meeting.clientId,
      advisorId: meeting.advisorId,
      token,
      proposedSlots: slots,
      status: 'Pending Client Selection',
      expiresAt,
      createdById: actor.employeeId,
      createdAt: now.toISOString(),
    };

    const channel = (req.body?.channel as CommunicationChannel) || client?.contact?.preferredCommunicationMethod === 'Email' ? 'Email' : 'WhatsApp';
    const providerConfigured = isProviderConfiguredForChannel(channel);
    const messageBody = buildRescheduleClientMessage({
      clientName: client?.fullName || 'Client',
      advisorName: advisor?.name || actor.name,
      meetingTitle: meeting.title,
      rescheduleUrl,
      slots,
    });

    const commLog: CommunicationLogEntry = {
      id: nextSequentialId('COM', (state.communicationLogs || []).map((c) => c.id), 100),
      clientId: meeting.clientId,
      meetingId: meeting.id,
      category: 'Reschedule Link',
      channel,
      recipientName: client?.fullName || 'Client',
      recipientContact:
        channel === 'Email'
          ? client?.contact?.email || client?.email || ''
          : client?.contact?.whatsappNumber || client?.mobile || '',
      subject: `Reschedule Request: ${meeting.title}`,
      messageBody,
      deliveryStatus: providerConfigured ? 'Queued' : 'Demo Logged',
      providerConfigured,
      errorMessage: providerConfigured
        ? undefined
        : `${channel} credentials not configured — copy message manually or open shareable link.`,
      retryCount: 0,
      createdById: actor.employeeId,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const updatedMeeting: MeetingRecord = {
      ...meeting,
      status: 'Rescheduling Requested',
      rescheduleTokenId: reqRec.id,
      updatedAt: now.toISOString(),
    };

    db.withTransaction(() => {
      db.upsertRescheduleRequestTx(reqRec);
      db.upsertMeetingTx(updatedMeeting);
      db.upsertCommunicationLogTx(commLog);
      if (client) {
        const hist = makeHistoryEntry(
          actor,
          'Meeting',
          `Generated single-use rescheduling link (${reqRec.id}) with ${slots.length} open slots for "${meeting.title}".`
        );
        db.upsertClientNormalizedTx({ ...client, history: [hist, ...client.history] });
      }
    });

    res.status(201).json({
      rescheduleRequest: reqRec,
      meeting: updatedMeeting,
      communicationLog: commLog,
      reschedulePath,
      rescheduleUrl,
    });
  });

  // ---------- Employee Target Management & Fortnightly Reports ----------
  api.post('/targets', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Management / Admin (Supriya Rajan Kubal) can assign or modify employee targets.' });
      return;
    }
    const state = db.loadState();
    const body = req.body || {};
    const emp = state.employees.find((e) => e.id === body.employeeId);
    if (!emp) {
      res.status(404).json({ error: 'Target employee not found.' });
      return;
    }
    const id = body.id
      ? String(body.id)
      : nextSequentialId('TGT', (state.employeeTargets || []).map((t) => t.id), 100);
    const tgt: EmployeeTargetRecord = {
      id,
      employeeId: emp.id,
      periodType: body.periodType || 'Fortnightly',
      periodKey: String(body.periodKey || getTodayISO_IST().slice(0, 7)),
      periodStart: String(body.periodStart || getTodayISO_IST()),
      periodEnd: String(body.periodEnd || getTodayISO_IST()),
      kpiCategory: body.kpiCategory || 'Investment Business',
      kpiName: String(body.kpiName || 'Fresh Investment Business (INR)').trim(),
      unit: body.unit || 'INR',
      targetValue: Math.max(0, Number(body.targetValue ?? 0)),
      attributionPct: Math.max(1, Math.min(100, Number(body.attributionPct ?? 100))),
      managementRemarks: typeof body.managementRemarks === 'string' ? body.managementRemarks : undefined,
      updatedById: actor.employeeId,
      updatedAt: new Date().toISOString(),
    };
    db.withTransaction(() => db.upsertEmployeeTargetTx(tgt));
    res.status(201).json({ target: tgt });
  });

  api.delete('/targets/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin' && actor.accessRole !== 'Manager') {
      res.status(403).json({ error: 'Only Admin / Management can delete employee targets.' });
      return;
    }
    db.withTransaction(() => db.deleteEmployeeTargetTx(String(req.params.id)));
    res.json({ deleted: true });
  });

  api.post('/reports/fortnightly/generate', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const state = db.loadState();
    const body = req.body || {};
    const requestedEmployeeId = String(body.employeeId || actor.employeeId);

    if (
      actor.accessRole !== 'Admin' &&
      actor.accessRole !== 'Manager' &&
      requestedEmployeeId !== actor.employeeId
    ) {
      res.status(403).json({
        error: 'Advisors can generate fortnightly reports for their own book only. Consolidated management reports require Admin access.',
      });
      return;
    }

    const mode = (body.mode as FortnightMode) || 'first_half';
    const report = generateFortnightlyReport({
      state,
      employeeId: requestedEmployeeId,
      mode,
      monthYYYYMM: typeof body.monthYYYYMM === 'string' ? body.monthYYYYMM : undefined,
      customStartISO: typeof body.customStartISO === 'string' ? body.customStartISO : undefined,
      todayISO: getTodayISO_IST(),
      generatedById: actor.employeeId,
      generationMode: body.generationMode === 'Scheduled' ? 'Scheduled' : 'Manual',
    });

    db.withTransaction(() => db.upsertFortnightlyReportTx(report));
    res.status(201).json({ report });
  });

  // ---------- Google Workspace Employee Accounts & Privacy-Safe Sync Metadata ----------
  const ALLOWED_GOOGLE_STATUSES: GoogleServiceStatus[] = [
    'Connected',
    'Not Connected',
    'Authentication Required',
    'Connection Expired',
    'Synchronisation Error',
  ];

  const ensureGoogleAccountConfigs = (): GoogleAccountConfig[] => {
    const state = db.loadState();
    const existing = db.loadGoogleAccountConfigs();
    const byId = new Map(existing.map((c) => [c.employeeId, c]));
    const nowIso = new Date().toISOString();
    const merged: GoogleAccountConfig[] = [];
    for (const emp of state.employees) {
      const found = byId.get(emp.id);
      if (found) {
        merged.push(found);
      } else {
        const fresh: GoogleAccountConfig = {
          employeeId: emp.id,
          employeeName: emp.name,
          registeredEmail: (emp.email || '').trim().toLowerCase(),
          gmailStatus: 'Not Connected',
          calendarStatus: 'Not Connected',
          gmailGranted: false,
          calendarGranted: false,
          updatedAt: nowIso,
        };
        db.withTransaction(() => db.upsertGoogleAccountConfigTx(fresh));
        merged.push(fresh);
      }
    }
    return merged;
  };

  // Returns connection metadata ONLY (no OAuth tokens, no private emails, no calendar contents)
  api.get('/google-accounts', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const configs = ensureGoogleAccountConfigs();
    const oauthReady = fs.existsSync(path.resolve(process.cwd(), 'firebase-applet-config.json'));
    const visible =
      actor.accessRole === 'Admin' || actor.accessRole === 'Manager'
        ? configs
        : configs.filter((c) => c.employeeId === actor.employeeId);
    res.json({
      googleOAuthReady: oauthReady,
      accounts: visible,
    });
  });

  api.patch('/google-accounts/:employeeId/mapping', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (actor.accessRole !== 'Admin') {
      res.status(403).json({ error: 'Only Administrators can manage employee-to-Google account mappings.' });
      return;
    }
    const targetId = String(req.params.employeeId);
    const registeredEmail = String(req.body?.registeredEmail || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registeredEmail)) {
      res.status(400).json({ error: 'Please provide a valid Google email address.' });
      return;
    }
    const state = db.loadState();
    const emp = state.employees.find((e) => e.id === targetId);
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    const current = ensureGoogleAccountConfigs().find((c) => c.employeeId === targetId);
    const updated: GoogleAccountConfig = {
      employeeId: emp.id,
      employeeName: emp.name,
      registeredEmail,
      verifiedGoogleEmail: current?.registeredEmail === registeredEmail ? current.verifiedGoogleEmail : undefined,
      gmailStatus: current?.registeredEmail === registeredEmail ? current.gmailStatus : 'Authentication Required',
      calendarStatus: current?.registeredEmail === registeredEmail ? current.calendarStatus : 'Authentication Required',
      gmailGranted: current?.registeredEmail === registeredEmail ? Boolean(current.gmailGranted) : false,
      calendarGranted: current?.registeredEmail === registeredEmail ? Boolean(current.calendarGranted) : false,
      lastGmailSyncAt: current?.lastGmailSyncAt,
      lastCalendarSyncAt: current?.lastCalendarSyncAt,
      lastError: undefined,
      updatedAt: new Date().toISOString(),
    };
    db.withTransaction(() => db.upsertGoogleAccountConfigTx(updated));
    res.json({ account: updated });
  });

  api.post('/google-accounts/:employeeId/status', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const targetId = String(req.params.employeeId);
    // Strict ownership enforcement: employees may only update their own Google connection status
    if (actor.employeeId !== targetId && actor.accessRole !== 'Admin') {
      res.status(403).json({ error: 'You cannot modify another employee’s Google connection status.' });
      return;
    }
    const configs = ensureGoogleAccountConfigs();
    const existing = configs.find((c) => c.employeeId === targetId);
    if (!existing) {
      res.status(404).json({ error: 'Google account config not found.' });
      return;
    }
    const body = req.body || {};
    // Enforce account email ownership match when marking Connected
    const incomingEmail =
      typeof body.verifiedGoogleEmail === 'string' && body.verifiedGoogleEmail.trim()
        ? body.verifiedGoogleEmail.trim().toLowerCase()
        : existing.verifiedGoogleEmail;
    if (
      (body.gmailStatus === 'Connected' || body.calendarStatus === 'Connected') &&
      incomingEmail &&
      existing.registeredEmail &&
      incomingEmail !== existing.registeredEmail.trim().toLowerCase()
    ) {
      res.status(403).json({
        error: `Account mismatch: ${incomingEmail} does not match mapped CRM email ${existing.registeredEmail}.`,
      });
      return;
    }
    // Admins cannot arbitrarily mark another employee Connected without employee OAuth verification
    if (
      actor.employeeId !== targetId &&
      (body.gmailStatus === 'Connected' || body.calendarStatus === 'Connected')
    ) {
      res.status(403).json({
        error: 'Each employee must individually authorize their own Google account.',
      });
      return;
    }

    const nextGmailStatus: GoogleServiceStatus = ALLOWED_GOOGLE_STATUSES.includes(body.gmailStatus)
      ? body.gmailStatus
      : existing.gmailStatus;
    const nextCalendarStatus: GoogleServiceStatus = ALLOWED_GOOGLE_STATUSES.includes(body.calendarStatus)
      ? body.calendarStatus
      : existing.calendarStatus;

    const updated: GoogleAccountConfig = {
      ...existing,
      verifiedGoogleEmail: incomingEmail,
      gmailStatus: nextGmailStatus,
      calendarStatus: nextCalendarStatus,
      gmailGranted: typeof body.gmailGranted === 'boolean' ? body.gmailGranted : existing.gmailGranted,
      calendarGranted: typeof body.calendarGranted === 'boolean' ? body.calendarGranted : existing.calendarGranted,
      lastGmailSyncAt: typeof body.lastGmailSyncAt === 'string' ? body.lastGmailSyncAt : existing.lastGmailSyncAt,
      lastCalendarSyncAt: typeof body.lastCalendarSyncAt === 'string' ? body.lastCalendarSyncAt : existing.lastCalendarSyncAt,
      lastError: body.lastError === null ? undefined : typeof body.lastError === 'string' ? body.lastError.slice(0, 300) : existing.lastError,
      updatedAt: new Date().toISOString(),
    };
    db.withTransaction(() => db.upsertGoogleAccountConfigTx(updated));
    res.json({ account: updated });
  });

  api.post('/google-accounts/:employeeId/disconnect', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const targetId = String(req.params.employeeId);
    if (actor.employeeId !== targetId && actor.accessRole !== 'Admin') {
      res.status(403).json({ error: 'Only the account owner or an Admin can disconnect this account.' });
      return;
    }
    const existing = ensureGoogleAccountConfigs().find((c) => c.employeeId === targetId);
    if (!existing) {
      res.status(404).json({ error: 'Google account config not found.' });
      return;
    }
    const updated: GoogleAccountConfig = {
      ...existing,
      verifiedGoogleEmail: undefined,
      gmailStatus: 'Not Connected',
      calendarStatus: 'Not Connected',
      gmailGranted: false,
      calendarGranted: false,
      lastError: undefined,
      updatedAt: new Date().toISOString(),
    };
    db.withTransaction(() => db.upsertGoogleAccountConfigTx(updated));
    res.json({ account: updated });
  });

  // Owner-only calendar event link tracking (deduplication — Admins NEVER inspect private event links of other employees)
  api.get('/google-event-links', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const links = db.loadGoogleEventLinks(actor.employeeId);
    res.json({ links });
  });

  api.post('/google-event-links', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create calendar links.' });
      return;
    }
    const body = req.body || {};
    const dedupeKey = String(body.dedupeKey || '').trim();
    const googleEventId = String(body.googleEventId || '').trim();
    const clientId = String(body.clientId || '').trim();
    const summary = String(body.summary || '').trim();
    if (!dedupeKey || !googleEventId || !clientId || !summary) {
      res.status(400).json({ error: 'dedupeKey, googleEventId, clientId, and summary are required.' });
      return;
    }
    const state = db.loadState();
    const shared = Boolean(state.settings.sharedTeamVisibility);
    const targetClient = state.clients.find((c) => c.id === clientId);
    const targetLead = !targetClient ? state.leads.find((l) => l.id === clientId) : undefined;
    if (targetClient) {
      if (!canAccessClient(actor, targetClient, shared)) {
        res.status(403).json({ error: 'Client not found or unauthorized for this calendar link.' });
        return;
      }
    } else if (!targetLead) {
      res.status(403).json({ error: 'Client or Lead not found or unauthorized for this calendar link.' });
      return;
    }
    const existing = db.getGoogleEventLinkByDedupe(dedupeKey);
    if (existing && existing.employeeId !== actor.employeeId) {
      res.status(409).json({
        error: 'This reminder key is already registered.',
      });
      return;
    }
    if (existing && existing.status === 'active' && !body.allowUpdate) {
      res.status(409).json({
        error: 'A Google Calendar reminder/event already exists for this client and date (duplicate prevented).',
        existingLink: existing,
      });
      return;
    }
    const link: GoogleEventLink = {
      id: existing?.id || `GEL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      employeeId: actor.employeeId,
      clientId,
      eventKind: body.eventKind === 'birthday' ? 'birthday' : 'follow_up',
      dedupeKey,
      googleEventId,
      occurrenceDate: typeof body.occurrenceDate === 'string' ? body.occurrenceDate : undefined,
      summary,
      status: body.status === 'cancelled' ? 'cancelled' : 'active',
      updatedAt: new Date().toISOString(),
    };
    db.withTransaction(() => db.upsertGoogleEventLinkTx(link));
    res.status(existing ? 200 : 201).json({ link });
  });

  api.delete('/google-event-links/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const links = db.loadGoogleEventLinks(actor.employeeId);
    const target = links.find((l) => l.id === String(req.params.id));
    if (!target) {
      res.status(404).json({ error: 'Event link not found or belongs to another employee.' });
      return;
    }
    const cancelled: GoogleEventLink = {
      ...target,
      status: 'cancelled',
      updatedAt: new Date().toISOString(),
    };
    db.withTransaction(() => db.upsertGoogleEventLinkTx(cancelled));
    res.json({ link: cancelled });
  });

  // ---------- 6-Factor Risk Appetite Assessment ----------
  api.get('/risk-assessments', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const state = db.loadState();
    const shared = Boolean(state.settings.sharedTeamVisibility);
    const clientId = typeof req.query.clientId === 'string' ? req.query.clientId : undefined;
    if (clientId) {
      const client = state.clients.find((c) => c.id === clientId);
      if (!client || !canAccessClient(actor, client, shared)) {
        res.status(403).json({ error: 'Client not found or unauthorized.' });
        return;
      }
      res.json({ assessments: db.loadRiskAssessments(clientId) });
      return;
    }
    const visibleIds = new Set(state.clients.filter((c) => canAccessClient(actor, c, shared)).map((c) => c.id));
    res.json({
      assessments: db.loadRiskAssessments().filter((a) => visibleIds.has(a.clientId)),
    });
  });

  api.post('/risk-assessments', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot submit risk assessments.' });
      return;
    }
    const state = db.loadState();
    const body = req.body || {};
    const client = state.clients.find((c) => c.id === String(body.clientId || ''));
    if (!client || !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Client not found or unauthorized.' });
      return;
    }
    const selectedOptionByFactor = (body.selectedOptionByFactor || {}) as Record<string, string>;
    const result = calculateRiskAssessment(selectedOptionByFactor);
    const nowIso = new Date().toISOString();
    const today = getTodayISO_IST();
    const id = nextSequentialId('RSK', db.loadRiskAssessments().map((r) => r.id), 100);
    const record: RiskAssessmentRecord = {
      id,
      clientId: client.id,
      answers: result.answers,
      totalScore: result.totalScore,
      maxScore: result.maxScore,
      category: result.category,
      rationale: result.rationale,
      assessedById: actor.employeeId,
      assessedAt: nowIso,
      isCurrent: true,
    };
    const updatedClient: Client = {
      ...client,
      financial: {
        ...client.financial,
        riskProfile: result.category,
        riskAssessmentDate: today,
      },
      history: [
        makeHistoryEntry(
          actor,
          'Risk Profile',
          `Completed 6-factor Risk Appetite Assessment (${result.totalScore}/${result.maxScore}) — Classified as ${result.category}.`
        ),
        ...client.history,
      ],
    };
    db.withTransaction(() => {
      db.saveRiskAssessmentTx(record);
      db.upsertClientNormalizedTx(updatedClient);
    });
    res.status(201).json({ assessment: record, updatedClient });
  });

  // ---------- Intelligent SIP Proposals ----------
  api.get('/sip-proposals', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    const state = db.loadState();
    const shared = Boolean(state.settings.sharedTeamVisibility);
    const clientId = typeof req.query.clientId === 'string' ? req.query.clientId : undefined;
    if (clientId) {
      const client = state.clients.find((c) => c.id === clientId);
      if (!client || !canAccessClient(actor, client, shared)) {
        res.status(403).json({ error: 'Client not found or unauthorized.' });
        return;
      }
      res.json({ proposals: db.loadSipProposals(clientId) });
      return;
    }
    const visibleIds = new Set(state.clients.filter((c) => canAccessClient(actor, c, shared)).map((c) => c.id));
    res.json({
      proposals: db.loadSipProposals().filter((p) => visibleIds.has(p.clientId)),
    });
  });

  api.post('/sip-proposals', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot create SIP proposals.' });
      return;
    }
    const state = db.loadState();
    const body = req.body || {};
    const client = state.clients.find((c) => c.id === String(body.clientId || ''));
    if (!client || !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Client not found or unauthorized.' });
      return;
    }
    const monthlyBudget = Math.max(0, Number(body.monthlyBudget) || 0);
    const lumpsum = Math.max(0, Number(body.lumpsum) || 0);
    const stepUpPct = Math.max(0, Math.min(35, Number(body.stepUpPct) || 0));
    const durationYears = Math.max(1, Math.min(40, Math.round(Number(body.durationYears) || 10)));
    const targetCorpus = Math.max(0, Number(body.targetCorpus) || 0);
    if (monthlyBudget <= 0 && lumpsum <= 0) {
      res.status(400).json({ error: 'Monthly SIP budget or initial lumpsum must be greater than zero.' });
      return;
    }
    const latestRisk = db.loadRiskAssessments(client.id).find((r) => r.isCurrent);
    const riskCategory = (body.riskProfile || body.riskCategory || latestRisk?.category || client.financial.riskProfile || 'Moderate') as Client['financial']['riskProfile'];
    const scenarios = buildSipProposalScenarios(
      { lumpsum, monthlyBudget, stepUpPct, durationYears, targetCorpus },
      riskCategory
    );
    const moderatePct = scenarios.find((s) => s.label === 'Moderate')?.annualReturnPct ?? 10.5;
    const nowIso = new Date().toISOString();
    const id = nextSequentialId('SIPP', db.loadSipProposals().map((p) => p.id), 100);
    const proposal: SIPProposalRecord = {
      id,
      clientId: client.id,
      title: String(body.title || `${client.fullName} — SIP Plan`).trim(),
      objective: String(body.objective || 'Wealth Creation').trim(),
      riskAssessmentId: body.riskAssessmentId || latestRisk?.id || undefined,
      riskCategory,
      monthlyBudget,
      lumpsum,
      stepUpPct,
      durationYears,
      expectedReturnPct: Number(body.expectedReturnPct) || moderatePct,
      targetCorpus,
      linkedGoalIds: Array.isArray(body.linkedGoalIds || body.goalIds) ? (body.linkedGoalIds || body.goalIds).map(String) : [],
      preferredProducts: Array.isArray(body.preferredProducts) ? body.preferredProducts.map(String) : [],
      scenarios,
      notes: typeof body.notes === 'string' ? `${body.notes.trim()}\n\n${NON_GUARANTEED_DISCLAIMER}`.trim() : NON_GUARANTEED_DISCLAIMER,
      version: 1,
      status: body.status === 'Shared' || body.status === 'Approved' || body.status === 'Archived' ? body.status : 'Draft',
      createdById: actor.employeeId,
      updatedById: actor.employeeId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.withTransaction(() => {
      db.upsertSipProposalTx(proposal);
      db.upsertClientNormalizedTx({
        ...client,
        history: [
          makeHistoryEntry(
            actor,
            'SIP Proposal',
            `Saved illustrative SIP proposal "${proposal.title}" (${proposal.id}, v1) — ₹${monthlyBudget.toLocaleString('en-IN')}/mo for ${durationYears} yrs (${riskCategory}).`
          ),
          ...client.history,
        ],
      });
    });
    res.status(201).json({ proposal });
  });

  api.put('/sip-proposals/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot modify SIP proposals.' });
      return;
    }
    const state = db.loadState();
    const existing = db.loadSipProposals().find((p) => p.id === String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'SIP proposal not found.' });
      return;
    }
    const client = state.clients.find((c) => c.id === existing.clientId);
    if (!client || !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Unauthorized to edit this SIP proposal.' });
      return;
    }
    const body = req.body || {};
    const monthlyBudget = body.monthlyBudget !== undefined ? Math.max(0, Number(body.monthlyBudget) || 0) : existing.monthlyBudget;
    const lumpsum = body.lumpsum !== undefined ? Math.max(0, Number(body.lumpsum) || 0) : existing.lumpsum;
    const stepUpPct = body.stepUpPct !== undefined ? Math.max(0, Math.min(35, Number(body.stepUpPct) || 0)) : existing.stepUpPct;
    const durationYears = body.durationYears !== undefined ? Math.max(1, Math.min(40, Math.round(Number(body.durationYears) || 10))) : existing.durationYears;
    const targetCorpus = body.targetCorpus !== undefined ? Math.max(0, Number(body.targetCorpus) || 0) : existing.targetCorpus;
    const riskCategory = (body.riskProfile || body.riskCategory || existing.riskCategory) as Client['financial']['riskProfile'];
    const scenarios = buildSipProposalScenarios(
      { lumpsum, monthlyBudget, stepUpPct, durationYears, targetCorpus },
      riskCategory
    );
    const moderatePct = scenarios.find((s) => s.label === 'Moderate')?.annualReturnPct ?? existing.expectedReturnPct;
    const updated: SIPProposalRecord = {
      ...existing,
      title: body.title !== undefined ? String(body.title).trim() : existing.title,
      objective: body.objective !== undefined ? String(body.objective).trim() : existing.objective,
      riskAssessmentId: body.riskAssessmentId !== undefined ? String(body.riskAssessmentId) || undefined : existing.riskAssessmentId,
      riskCategory,
      monthlyBudget,
      lumpsum,
      stepUpPct,
      durationYears,
      expectedReturnPct: body.expectedReturnPct !== undefined ? Number(body.expectedReturnPct) || moderatePct : moderatePct,
      targetCorpus,
      linkedGoalIds: Array.isArray(body.linkedGoalIds || body.goalIds) ? (body.linkedGoalIds || body.goalIds).map(String) : existing.linkedGoalIds,
      preferredProducts: Array.isArray(body.preferredProducts) ? body.preferredProducts.map(String) : existing.preferredProducts,
      scenarios,
      notes: typeof body.notes === 'string' ? body.notes.trim() : existing.notes,
      status: body.status === 'Draft' || body.status === 'Shared' || body.status === 'Approved' || body.status === 'Archived' ? body.status : existing.status,
      version: existing.version + 1,
      updatedById: actor.employeeId,
      updatedAt: new Date().toISOString(),
    };
    db.withTransaction(() => {
      db.upsertSipProposalTx(updated);
    });
    res.json({ proposal: updated });
  });

  api.delete('/sip-proposals/:id', (req: Request, res: Response) => {
    const actor = getActor(req, res);
    if (!canModifyCrmRecord(actor)) {
      res.status(403).json({ error: 'Reviewers cannot delete SIP proposals.' });
      return;
    }
    const existing = db.loadSipProposals().find((p) => p.id === String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'SIP proposal not found.' });
      return;
    }
    const client = db.loadState().clients.find((c) => c.id === existing.clientId);
    if (!client || !canEditClient(actor, client)) {
      res.status(403).json({ error: 'Unauthorized to delete this SIP proposal.' });
      return;
    }
    db.withTransaction(() => db.deleteSipProposalTx(existing.id));
    res.json({ deleted: true });
  });

  return api;
}

export function createServerApp(options: ServerAppOptions = {}) {
  const db = new CRMDatabase(options.dbPath, { seedDemo: options.seedDemo });
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(
    '/api',
    createApiRouter(db, {
      seedDemo: options.seedDemo,
      requireCommonLogin: options.requireCommonLogin,
    })
  );
  app.use('/api', (err: Error, _req: Request, res: Response, _next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    res.status(500).json({ error: 'Unexpected server error. Please try again.' });
  });
  return { app, db };
}
