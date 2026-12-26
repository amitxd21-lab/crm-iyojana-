import crypto from 'node:crypto';
import type { Client, ClientDocumentRecord, Employee, SystemAccessRole } from '../types/crm.ts';
import { maskPanDisplay, maskPhoneDisplay } from '../lib/validators.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SECRET;
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexDigest, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface SessionActor {
  employeeId: string;
  name: string;
  accessRole: SystemAccessRole;
  branch: string;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function issueSessionToken(actor: SessionActor): string {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({
      ...actor,
      iat: now,
      exp: now + SESSION_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): SessionActor | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionActor & {
      iat?: number;
      exp?: number;
    };
    if (!parsed.employeeId || !parsed.accessRole) return null;
    const now = Date.now();
    if (typeof parsed.exp === 'number' && now > parsed.exp) return null;
    if (typeof parsed.exp !== 'number' && typeof parsed.iat === 'number' && now - parsed.iat > SESSION_TTL_MS) {
      return null;
    }
    return {
      employeeId: parsed.employeeId,
      name: parsed.name,
      accessRole: parsed.accessRole,
      branch: parsed.branch,
    };
  } catch {
    return null;
  }
}

export function resolveActorFromRequest(
  authHeader: string | undefined,
  employees: Employee[]
): SessionActor | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const verified = verifySessionToken(token);
  if (!verified) return null;
  const liveEmp = employees.find((e) => e.id === verified.employeeId);
  if (!liveEmp || liveEmp.isActive === false) {
    return null;
  }
  return {
    employeeId: liveEmp.id,
    name: liveEmp.name,
    accessRole: liveEmp.accessRole,
    branch: liveEmp.branch,
  };
}

export function canAccessClient(
  actor: SessionActor,
  client: Client,
  sharedTeamVisibility = false
): boolean {
  if (actor.accessRole === 'Admin') return true;
  if (sharedTeamVisibility && (actor.accessRole === 'Manager' || actor.accessRole === 'Advisor')) {
    return true;
  }
  const a = client.assignments;
  if (actor.accessRole === 'Manager') {
    return (
      a.reportingManagerId === actor.employeeId ||
      a.primaryRmId === actor.employeeId ||
      a.secondaryAdvisorId === actor.employeeId ||
      client.investmentHeadId === actor.employeeId ||
      !a.primaryRmId
    );
  }
  if (actor.accessRole === 'Advisor') {
    return (
      a.primaryRmId === actor.employeeId ||
      a.secondaryAdvisorId === actor.employeeId ||
      client.relationshipManagerId === actor.employeeId
    );
  }
  if (actor.accessRole === 'Reviewer') {
    return (
      a.operationsEmployeeId === actor.employeeId ||
      a.kycReviewerId === actor.employeeId
    );
  }
  return false;
}

export function canViewSensitiveFinancials(actor: SessionActor, client: Client): boolean {
  if (actor.accessRole === 'Admin') return true;
  if (actor.accessRole === 'Manager') return canAccessClient(actor, client);
  if (actor.accessRole === 'Advisor') {
    return client.assignments.primaryRmId === actor.employeeId || client.relationshipManagerId === actor.employeeId;
  }
  return false;
}

export function canEditClient(actor: SessionActor, client: Client): boolean {
  if (actor.accessRole === 'Admin') return true;
  if (actor.accessRole === 'Manager') return canAccessClient(actor, client);
  if (actor.accessRole === 'Advisor') {
    return (
      client.assignments.primaryRmId === actor.employeeId ||
      client.assignments.secondaryAdvisorId === actor.employeeId ||
      client.relationshipManagerId === actor.employeeId
    );
  }
  return false;
}

export function canModifyCrmRecord(actor: SessionActor): boolean {
  return actor.accessRole !== 'Reviewer';
}

export function canReviewClientKycOrDocs(actor: SessionActor, client: Client): boolean {
  if (canEditClient(actor, client)) return true;
  if (actor.accessRole === 'Reviewer') {
    return (
      client.assignments.operationsEmployeeId === actor.employeeId ||
      client.assignments.kycReviewerId === actor.employeeId
    );
  }
  return false;
}

export function canPerformBulkOperation(actor: SessionActor): boolean {
  return actor.accessRole === 'Admin' || actor.accessRole === 'Manager';
}

export function canManageBusinessRules(actor: SessionActor): boolean {
  return actor.accessRole === 'Admin';
}

export function canAccessDocument(
  actor: SessionActor,
  doc: ClientDocumentRecord,
  client: Client,
  sharedTeamVisibility = false
): boolean {
  if (!canAccessClient(actor, client, sharedTeamVisibility)) return false;
  if (!doc.sensitive) return true;
  if (actor.accessRole === 'Admin' || actor.accessRole === 'Manager') return true;
  if (actor.accessRole === 'Advisor') {
    return client.assignments.primaryRmId === actor.employeeId;
  }
  if (actor.accessRole === 'Reviewer') {
    return doc.category === 'Identity (PAN/Aadhaar)' || doc.category === 'KYC Form' || doc.category === 'HUF / Corporate / Trust';
  }
  return false;
}

export function applyClientPrivacyMask(client: Client, actor: SessionActor): Client {
  if (canViewSensitiveFinancials(actor, client)) {
    return {
      ...client,
      panMasked: maskPanDisplay(client.panMasked),
    };
  }
  return {
    ...client,
    panMasked: maskPanDisplay(client.panMasked),
    mobile: maskPhoneDisplay(client.mobile),
    contact: {
      ...client.contact,
      primaryMobile: maskPhoneDisplay(client.contact.primaryMobile),
      whatsappNumber: maskPhoneDisplay(client.contact.whatsappNumber),
    },
    professional: {
      ...client.professional,
      annualIncome: undefined,
    },
    financial: {
      ...client.financial,
      annualIncome: undefined,
      monthlyInvestableSurplus: undefined,
      existingAssetsSummary: 'Restricted to assigned RM / Management',
      liabilitiesSummary: 'Restricted to assigned RM / Management',
    },
  };
}

// ---------- Insurance Master RBAC & Medical Confidentiality ----------

import type { InsuranceDocumentRecord, InsuranceProposal } from '../types/insurance.ts';
import { maskAadhaarDisplay, maskBankAccountDisplay } from '../lib/insuranceValidators.ts';

export function canAccessInsuranceProposal(actor: SessionActor, proposal: InsuranceProposal): boolean {
  if (actor.accessRole === 'Admin' || actor.accessRole === 'Manager') return true;
  if (actor.accessRole === 'Advisor') {
    return (
      proposal.proposalDetails.assignedAdvisorId === actor.employeeId ||
      proposal.createdById === actor.employeeId
    );
  }
  if (actor.accessRole === 'Reviewer') {
    // Reviewers can inspect proposals for KYC/document verification only
    return true;
  }
  return false;
}

export function canEditInsuranceProposal(actor: SessionActor, proposal: InsuranceProposal): boolean {
  if (actor.accessRole === 'Admin' || actor.accessRole === 'Manager') return true;
  if (actor.accessRole === 'Advisor') {
    return (
      proposal.proposalDetails.assignedAdvisorId === actor.employeeId ||
      proposal.createdById === actor.employeeId
    );
  }
  return false;
}

export function canViewInsuranceMedicalDetails(actor: SessionActor, proposal: InsuranceProposal): boolean {
  if (actor.accessRole === 'Admin' || actor.accessRole === 'Manager') return true;
  if (actor.accessRole === 'Advisor') {
    return (
      proposal.proposalDetails.assignedAdvisorId === actor.employeeId ||
      proposal.createdById === actor.employeeId
    );
  }
  // Reviewers have restricted medical record access (KYC/Ops verification only, no clinical medical disclosure)
  return false;
}

export function canAccessInsuranceDocument(
  actor: SessionActor,
  doc: InsuranceDocumentRecord,
  proposal: InsuranceProposal
): boolean {
  if (!canAccessInsuranceProposal(actor, proposal)) return false;
  if (doc.category === 'Medical report') {
    return canViewInsuranceMedicalDetails(actor, proposal);
  }
  if (actor.accessRole === 'Admin' || actor.accessRole === 'Manager') return true;
  if (actor.accessRole === 'Advisor') {
    return canEditInsuranceProposal(actor, proposal);
  }
  if (actor.accessRole === 'Reviewer') {
    return true;
  }
  return false;
}

export function canDownloadInsurancePdf(actor: SessionActor, proposal: InsuranceProposal): boolean {
  if (actor.accessRole === 'Reviewer') return false;
  return canAccessInsuranceProposal(actor, proposal);
}

export function applyInsuranceProposalPrivacyMask(
  proposal: InsuranceProposal,
  actor: SessionActor,
  options?: { listView?: boolean }
): InsuranceProposal {
  const allowMedical = canViewInsuranceMedicalDetails(actor, proposal);
  const canSeeUnmaskedFinancials =
    !options?.listView && (actor.accessRole === 'Admin' || actor.accessRole === 'Manager');

  return {
    ...proposal,
    personalDetails: {
      ...proposal.personalDetails,
      aadhaarNumber: maskAadhaarDisplay(proposal.personalDetails.aadhaarNumber),
      panNumber: maskPanDisplay(proposal.personalDetails.panNumber),
      mobile: canSeeUnmaskedFinancials
        ? proposal.personalDetails.mobile
        : maskPhoneDisplay(proposal.personalDetails.mobile),
    },
    bankDetails: {
      ...proposal.bankDetails,
      accountNumber: maskBankAccountDisplay(proposal.bankDetails.accountNumber),
    },
    medicalDetails: allowMedical
      ? { ...proposal.medicalDetails, restrictedAccess: false }
      : {
          id: proposal.medicalDetails.id,
          proposalId: proposal.id,
          restrictedAccess: true,
          enteredByAuthorizedPersonName: 'Restricted',
          enteredByRole: 'Restricted',
          medicalConfirmedAt: '',
          identificationMark: 'Restricted — Authorized Medical Access Only',
          doctorName: '',
          heightCm: '',
          weightKg: '',
          abdomenMeasurementCm: '',
          chestUnexpandedCm: '',
          chestExpandedCm: '',
          pulseBpm: '',
          bloodPressureSystolic: '',
          bloodPressureDiastolic: '',
          operationHistory: '',
          operationDetails: '',
          illnessHistory: '',
          illnessDetails: '',
          sickLeaveLast5Years: '',
          sickLeaveDetails: '',
          teethLost: '',
          spectacles: '',
          spectaclesDetails: '',
          femaleQuestionsApplicable: false,
          lastDeliveryDate: '',
          dateOfMenstrualCycle: '',
          currentlyPregnant: '',
          pregnancyInformation: '',
        },
  };
}

