import type {
  AccountOpeningStatus,
  Client,
  DocumentStatus,
  FollowUpStatus,
  KYCStatus,
  Lead,
  MeetingStatus,
  TaskItem,
  WorkingStage,
} from '../types/crm.ts';
import {
  cleanIndianMobileDigits,
  isAccountOpenedStatus,
  isKycVerifiedStatus,
} from './validators.ts';
import { addDaysIST, getTodayISO_IST } from './formatters.ts';

export interface JourneyPhaseDef {
  id: 'discovery' | 'kyc' | 'account' | 'ready';
  index: number;
  label: string;
  shortLabel: string;
  stages: WorkingStage[];
}

export const LEAD_JOURNEY_PHASES: JourneyPhaseDef[] = [
  {
    id: 'discovery',
    index: 0,
    label: 'Discovery and Meeting',
    shortLabel: '1. Discovery & Meeting',
    stages: [
      'New Lead',
      'Initial Contact',
      'Contact Attempted',
      'Connected',
      'Meeting Scheduled',
      'Meeting Completed',
      'Follow-up',
      'Follow-up Required',
      'Follow-up in Progress',
      'Requirement Gathering',
      'Financial Goal Discussion',
    ],
  },
  {
    id: 'kyc',
    index: 1,
    label: 'Document and KYC',
    shortLabel: '2. Document & KYC',
    stages: [
      'Documents Requested',
      'Documents Pending',
      'Documents Received',
      'Document Verification',
      'KYC Discussion',
      'KYC Pending',
      'KYC in Progress',
      'KYC Completed',
    ],
  },
  {
    id: 'account',
    index: 2,
    label: 'Account and Proposal',
    shortLabel: '3. Account & Proposal',
    stages: [
      'Account Opening Pending',
      'Account Opening In Progress',
      'Account Opening in Progress',
      'Account Opened',
      'Investment Proposal Shared',
      'Awaiting Lead Decision',
      'Investment Processing',
    ],
  },
  {
    id: 'ready',
    index: 3,
    label: 'Conversion Ready',
    shortLabel: '4. Conversion Ready',
    stages: ['Conversion Pending', 'Ready for Conversion', 'Converted to Client'],
  },
];

const PLACEHOLDER_EMAILS = new Set([
  '',
  'prospect@iyojana.demo',
  'na@iyojana.demo',
  'noemail@iyojana.demo',
]);

export function normalizeLeadEmail(email?: string): string {
  const cleaned = (email || '').trim().toLowerCase();
  return PLACEHOLDER_EMAILS.has(cleaned) ? '' : cleaned;
}

export interface DuplicateLeadMatch {
  existingLead: Lead;
  matchedBy: 'mobile' | 'email' | 'both';
}

export function findDuplicateLead(
  leads: Lead[],
  input: { mobile?: string; email?: string; excludeLeadId?: string }
): DuplicateLeadMatch | null {
  const mobileDigits = cleanIndianMobileDigits(input.mobile);
  const cleanEmail = normalizeLeadEmail(input.email);
  if (mobileDigits.length < 10 && !cleanEmail) return null;

  for (const lead of leads) {
    if (lead.isArchived) continue;
    if (input.excludeLeadId && lead.id === input.excludeLeadId) continue;

    const existingDigits = cleanIndianMobileDigits(lead.mobile);
    const existingAltDigits = cleanIndianMobileDigits(lead.altMobile);
    const existingEmail = normalizeLeadEmail(lead.email);

    const mobileMatch =
      mobileDigits.length >= 10 &&
      (existingDigits === mobileDigits || existingAltDigits === mobileDigits);
    const emailMatch = Boolean(cleanEmail && existingEmail && existingEmail === cleanEmail);

    if (mobileMatch && emailMatch) {
      return { existingLead: lead, matchedBy: 'both' };
    }
    if (mobileMatch) {
      return { existingLead: lead, matchedBy: 'mobile' };
    }
    if (emailMatch) {
      return { existingLead: lead, matchedBy: 'email' };
    }
  }
  return null;
}

export function findMatchingExistingClient(
  clients: Client[],
  input: { mobile?: string; email?: string }
): Client | undefined {
  const mobileDigits = cleanIndianMobileDigits(input.mobile);
  const cleanEmail = normalizeLeadEmail(input.email);
  if (mobileDigits.length < 10 && !cleanEmail) return undefined;

  return clients.find((c) => {
    if (c.isArchived) return false;
    const cDigits = cleanIndianMobileDigits(c.mobile);
    const cEmail = normalizeLeadEmail(c.email);
    const phoneMatch = mobileDigits.length >= 10 && cDigits === mobileDigits;
    const emailMatch = Boolean(cleanEmail && cEmail === cleanEmail);
    return phoneMatch || emailMatch;
  });
}

export function getLeadPhaseIndex(lead: Lead): number {
  if (lead.convertedClientId || lead.closureOutcome === 'Converted') return 3;
  if (lead.conversionReadiness === 'Ready for Conversion') return 3;
  const idx = LEAD_JOURNEY_PHASES.findIndex((p) => p.stages.includes(lead.workingStage));
  return idx === -1 ? 0 : idx;
}

export interface LeadWorkflowRecommendation {
  phaseIndex: number;
  phaseLabel: string;
  currentStepSummary: string;
  nextActionLabel: string;
  nextTaskPreview: string;
  actionKind: 'advance' | 'convert' | 'reopen' | 'view_client' | 'resolve_blocker';
  ruleBlocker?: string;
  missingPrerequisites: string[];
  patch?: Partial<Lead>;
  nextTaskTitle?: string;
  nextTaskDueDate?: string;
  nextTaskType?: TaskItem['type'];
  activityNote?: string;
}

export function evaluateLeadJourney(
  lead: Lead,
  todayISO: string = getTodayISO_IST()
): LeadWorkflowRecommendation {
  const isConverted = Boolean(lead.convertedClientId) || lead.closureOutcome === 'Converted';
  if (isConverted) {
    return {
      phaseIndex: 3,
      phaseLabel: 'Conversion Ready',
      currentStepSummary: `Onboarded to Client Master${lead.convertedClientId ? ` (${lead.convertedClientId})` : ''}.`,
      nextActionLabel: lead.convertedClientId ? `Open Client ${lead.convertedClientId}` : 'Converted to Client',
      nextTaskPreview: 'All lead onboarding steps completed.',
      actionKind: 'view_client',
      missingPrerequisites: [],
    };
  }

  if (lead.leadStatus === 'CLOSED') {
    return {
      phaseIndex: getLeadPhaseIndex(lead),
      phaseLabel: LEAD_JOURNEY_PHASES[getLeadPhaseIndex(lead)].label,
      currentStepSummary: `Lead is Closed (${lead.closureOutcome || 'On Hold'})${lead.lostReason ? `: ${lead.lostReason}` : '.'}`,
      nextActionLabel: 'Reopen Lead to Active Pipeline',
      nextTaskPreview: 'Creates a follow-up task and resumes workflow from current stage.',
      actionKind: 'reopen',
      missingPrerequisites: [],
      patch: {
        leadStatus: 'WORKING',
        closureOutcome: undefined,
        followUpStatus: 'Pending',
        nextFollowUpDate: addDaysIST(todayISO, 1),
      },
      nextTaskTitle: `Re-engage ${lead.fullName} (${lead.productInterest})`,
      nextTaskDueDate: addDaysIST(todayISO, 1),
      nextTaskType: 'Follow-up',
      activityNote: `Reopened lead from "${lead.closureOutcome || 'Closed'}" to active WORKING pipeline.`,
    };
  }

  const docsReceivedOrVerified =
    lead.documentStatus === 'Received' || lead.documentStatus === 'Verified';
  const kycVerified = isKycVerifiedStatus(lead.kycStatus);
  const accountOpened = isAccountOpenedStatus(lead.accountOpeningStatus);
  const meetingCompleted = lead.meetingStatus === 'Completed';

  const missingPrerequisites: string[] = [];
  if (!meetingCompleted) missingPrerequisites.push('Discovery meeting not completed');
  if (!docsReceivedOrVerified) missingPrerequisites.push('KYC documents not received');
  if (!kycVerified) missingPrerequisites.push('KYC / CKYC not verified');
  if (!accountOpened) missingPrerequisites.push('Investment account / CAN not opened');

  const phaseIndex = getLeadPhaseIndex(lead);

  // PHASE 1: Discovery and Meeting
  if (phaseIndex === 0) {
    if (lead.meetingStatus === 'Not Scheduled') {
      const followDate = lead.nextFollowUpDate >= todayISO ? lead.nextFollowUpDate : addDaysIST(todayISO, 1);
      return {
        phaseIndex: 0,
        phaseLabel: 'Discovery and Meeting',
        currentStepSummary: 'Initial contact captured. Schedule discovery meeting to assess goals & risk.',
        nextActionLabel: 'Schedule Discovery Meeting',
        nextTaskPreview: `Creates task: Conduct Discovery Meeting with ${lead.fullName}`,
        actionKind: 'advance',
        missingPrerequisites,
        patch: {
          leadStatus: 'WORKING',
          workingStage: 'Meeting Scheduled',
          meetingStatus: 'Scheduled',
          followUpStatus: 'In Progress',
          nextFollowUpDate: followDate,
        },
        nextTaskTitle: `Conduct Discovery Meeting with ${lead.fullName}`,
        nextTaskDueDate: followDate,
        nextTaskType: 'Meeting',
        activityNote: `Scheduled discovery meeting for ${lead.productInterest} advisory.`,
      };
    }

    if (lead.meetingStatus === 'Scheduled' || lead.meetingStatus === 'Rescheduled') {
      const due = addDaysIST(todayISO, 2);
      return {
        phaseIndex: 0,
        phaseLabel: 'Discovery and Meeting',
        currentStepSummary:
          lead.meetingStatus === 'Rescheduled'
            ? 'Meeting was rescheduled. Confirm completion and move to Document & KYC.'
            : 'Discovery meeting is scheduled. Complete meeting to unlock Document & KYC.',
        nextActionLabel: 'Complete Meeting & Request KYC Docs',
        nextTaskPreview: `Advances to Document & KYC and creates doc collection task`,
        actionKind: 'advance',
        missingPrerequisites,
        patch: {
          leadStatus: 'WORKING',
          workingStage: 'Documents Requested',
          meetingStatus: 'Completed',
          documentStatus: 'Requested',
          kycStatus: 'Documents Requested',
          followUpStatus: 'Completed',
          nextFollowUpDate: due,
        },
        nextTaskTitle: `Collect PAN, Aadhaar & Bank Proof from ${lead.fullName}`,
        nextTaskDueDate: due,
        nextTaskType: 'Document Collection',
        activityNote: 'Completed discovery meeting and requested PAN, Aadhaar & Bank mandate documents.',
      };
    }

    // Meeting already marked Completed while still in Phase 1
    const due = addDaysIST(todayISO, 2);
    return {
      phaseIndex: 0,
      phaseLabel: 'Discovery and Meeting',
      currentStepSummary: 'Discovery meeting completed. Proceed to request onboarding & KYC documents.',
      nextActionLabel: 'Move to Document & KYC',
      nextTaskPreview: `Creates task: Collect PAN, Aadhaar & Bank Proof from ${lead.fullName}`,
      actionKind: 'advance',
      missingPrerequisites,
      patch: {
        leadStatus: 'WORKING',
        workingStage: 'Documents Requested',
        documentStatus: docsReceivedOrVerified ? lead.documentStatus : 'Requested',
        kycStatus: kycVerified ? lead.kycStatus : 'Documents Requested',
        nextFollowUpDate: due,
      },
      nextTaskTitle: `Collect PAN, Aadhaar & Bank Proof from ${lead.fullName}`,
      nextTaskDueDate: due,
      nextTaskType: 'Document Collection',
      activityNote: 'Moved lead to Document and KYC phase.',
    };
  }

  // PHASE 2: Document and KYC
  if (phaseIndex === 1) {
    // Business rule: If KYC rejected or additional info needed -> re-request docs
    if (lead.kycStatus === 'Rejected' || lead.kycStatus === 'Additional Information Required') {
      const due = addDaysIST(todayISO, 1);
      return {
        phaseIndex: 1,
        phaseLabel: 'Document and KYC',
        currentStepSummary: `KYC flagged as "${lead.kycStatus}". Collect corrected documents before verification.`,
        nextActionLabel: 'Mark Corrected Docs Received',
        nextTaskPreview: `Creates task: Re-submit CKYC / KRA Verification for ${lead.fullName}`,
        actionKind: 'resolve_blocker',
        ruleBlocker: `KYC status is ${lead.kycStatus}. Account opening is blocked until KYC passes.`,
        missingPrerequisites,
        patch: {
          leadStatus: 'WORKING',
          workingStage: 'Documents Received',
          documentStatus: 'Received',
          kycStatus: 'Documents Received',
          nextFollowUpDate: due,
        },
        nextTaskTitle: `Re-verify CKYC & PAN Docs for ${lead.fullName}`,
        nextTaskDueDate: due,
        nextTaskType: 'KYC',
        activityNote: 'Collected corrected KYC documents after discrepancy.',
      };
    }

    if (!docsReceivedOrVerified) {
      const due = addDaysIST(todayISO, 1);
      return {
        phaseIndex: 1,
        phaseLabel: 'Document and KYC',
        currentStepSummary: 'Waiting for PAN, Aadhaar, and cancelled cheque / bank proof.',
        nextActionLabel: 'Mark Documents Received',
        nextTaskPreview: `Creates task: Verify PAN & CKYC for ${lead.fullName}`,
        actionKind: 'advance',
        missingPrerequisites,
        patch: {
          leadStatus: 'WORKING',
          workingStage: 'Documents Received',
          documentStatus: 'Received',
          kycStatus: kycVerified ? lead.kycStatus : 'Documents Received',
          followUpStatus: 'In Progress',
          nextFollowUpDate: due,
        },
        nextTaskTitle: `Verify PAN, Bank Mandate & CKYC for ${lead.fullName}`,
        nextTaskDueDate: due,
        nextTaskType: 'KYC',
        activityNote: 'Marked onboarding documents as Received.',
      };
    }

    if (lead.documentStatus === 'Received' && !kycVerified) {
      const due = addDaysIST(todayISO, 1);
      return {
        phaseIndex: 1,
        phaseLabel: 'Document and KYC',
        currentStepSummary: 'Documents received. Verify documents and initiate CKYC / KRA check.',
        nextActionLabel: 'Verify Docs & Start KYC',
        nextTaskPreview: `Creates task: Complete CKYC / KRA Verification for ${lead.fullName}`,
        actionKind: 'advance',
        missingPrerequisites,
        patch: {
          leadStatus: 'WORKING',
          workingStage: 'KYC in Progress',
          documentStatus: 'Verified',
          kycStatus: 'Under Review',
          nextFollowUpDate: due,
        },
        nextTaskTitle: `Complete CKYC / KRA Verification for ${lead.fullName}`,
        nextTaskDueDate: due,
        nextTaskType: 'KYC',
        activityNote: 'Verified documents and initiated CKYC / KRA review.',
      };
    }

    // Documents verified -> complete KYC and enter Account & Proposal phase
    const due = addDaysIST(todayISO, 2);
    return {
      phaseIndex: 1,
      phaseLabel: 'Document and KYC',
      currentStepSummary: kycVerified
        ? 'KYC is Verified. Ready to initiate Investment Account / CAN opening.'
        : 'Documents verified. Complete KYC to unlock Account Opening & SIP Proposal.',
      nextActionLabel: 'Complete KYC & Open Account',
      nextTaskPreview: `Advances to Account & Proposal and schedules account activation`,
      actionKind: 'advance',
      missingPrerequisites,
      patch: {
        leadStatus: 'WORKING',
        workingStage: 'Account Opening In Progress',
        meetingStatus: meetingCompleted ? 'Completed' : 'Completed',
        documentStatus: 'Verified',
        kycStatus: 'Verified',
        accountOpeningStatus: accountOpened ? 'Opened' : 'Application Started',
        conversionReadiness: 'Partial',
        nextFollowUpDate: due,
      },
      nextTaskTitle: `Open CAN / Investment Account & Share SIP Proposal for ${lead.fullName}`,
      nextTaskDueDate: due,
      nextTaskType: 'Follow-up',
      activityNote: 'KYC verified; moved to Account Opening & Proposal stage.',
    };
  }

  // PHASE 3: Account and Proposal
  if (phaseIndex === 2) {
    // Business rule: If user dragged/skipped to Phase 3 without KYC verified, resolve blocker first!
    if (!kycVerified) {
      const due = addDaysIST(todayISO, 1);
      return {
        phaseIndex: 2,
        phaseLabel: 'Account and Proposal',
        currentStepSummary: 'Rule Check: KYC is still pending. Complete KYC before activating account.',
        nextActionLabel: 'Verify Documents & Complete KYC',
        nextTaskPreview: 'Resolves KYC blocker and updates status cleanly',
        actionKind: 'resolve_blocker',
        ruleBlocker: 'Cannot mark Account Opened or Conversion Ready while KYC is unverified.',
        missingPrerequisites,
        patch: {
          leadStatus: 'WORKING',
          workingStage: 'KYC Completed',
          documentStatus: 'Verified',
          kycStatus: 'Verified',
          nextFollowUpDate: due,
        },
        nextTaskTitle: `Open CAN / Investment Account for ${lead.fullName}`,
        nextTaskDueDate: due,
        nextTaskType: 'Follow-up',
        activityNote: 'Resolved KYC verification prerequisite.',
      };
    }

    if (!accountOpened) {
      const due = addDaysIST(todayISO, 1);
      return {
        phaseIndex: 2,
        phaseLabel: 'Account and Proposal',
        currentStepSummary: 'Account opening application in progress (BSE Star MF / CAN / Demat).',
        nextActionLabel: 'Mark Account Opened',
        nextTaskPreview: `Creates task: Share SIP Proposal PDF with ${lead.fullName}`,
        actionKind: 'advance',
        missingPrerequisites,
        patch: {
          leadStatus: 'WORKING',
          workingStage: 'Account Opened',
          accountOpeningStatus: 'Opened',
          conversionReadiness: 'Partial',
          nextFollowUpDate: due,
        },
        nextTaskTitle: `Share SIP / Wealth Proposal PDF with ${lead.fullName}`,
        nextTaskDueDate: due,
        nextTaskType: 'Follow-up',
        activityNote: 'Marked investment account / CAN as Opened.',
      };
    }

    if (lead.workingStage === 'Account Opened') {
      const due = addDaysIST(todayISO, 2);
      return {
        phaseIndex: 2,
        phaseLabel: 'Account and Proposal',
        currentStepSummary: 'Account is Opened! Share SIP Proposal PDF & finalize allocation consent.',
        nextActionLabel: 'Mark Proposal Shared',
        nextTaskPreview: `Creates task: Confirm Proposal & Consent with ${lead.fullName}`,
        actionKind: 'advance',
        missingPrerequisites,
        patch: {
          leadStatus: 'WORKING',
          workingStage: 'Investment Proposal Shared',
          followUpStatus: 'In Progress',
          conversionReadiness: 'Partial',
          nextFollowUpDate: due,
        },
        nextTaskTitle: `Follow up on SIP Proposal & Mandate Approval with ${lead.fullName}`,
        nextTaskDueDate: due,
        nextTaskType: 'Follow-up',
        activityNote: 'Investment / SIP Proposal shared with prospect.',
      };
    }

    // Proposal shared / Awaiting decision -> move to Phase 4 Conversion Ready
    const due = addDaysIST(todayISO, 1);
    return {
      phaseIndex: 2,
      phaseLabel: 'Account and Proposal',
      currentStepSummary: 'Proposal shared and prerequisites verified. Advance to Conversion Ready.',
      nextActionLabel: 'Mark Ready for Conversion',
      nextTaskPreview: `Creates task: Onboard ${lead.fullName} to Client Master`,
      actionKind: 'advance',
      missingPrerequisites,
      patch: {
        leadStatus: 'WORKING',
        workingStage: 'Ready for Conversion',
        meetingStatus: 'Completed',
        documentStatus: 'Verified',
        kycStatus: 'Verified',
        accountOpeningStatus: 'Opened',
        followUpStatus: 'Completed',
        conversionReadiness: 'Ready for Conversion',
        nextFollowUpDate: due,
      },
      nextTaskTitle: `Complete Client Master Onboarding for ${lead.fullName}`,
      nextTaskDueDate: due,
      nextTaskType: 'Follow-up',
      activityNote: 'All prerequisites verified; lead marked Ready for Conversion.',
    };
  }

  // PHASE 4: Conversion Ready
  if (missingPrerequisites.length > 0) {
    return {
      phaseIndex: 3,
      phaseLabel: 'Conversion Ready',
      currentStepSummary: `Stage is ${lead.workingStage}, but ${missingPrerequisites.length} prerequisite(s) remain incomplete.`,
      nextActionLabel: 'Complete Missing Prerequisites',
      nextTaskPreview: 'Completes Meeting, Verified KYC & Account Opened flags together.',
      actionKind: 'resolve_blocker',
      ruleBlocker: missingPrerequisites.join(' · '),
      missingPrerequisites,
      patch: {
        leadStatus: 'WORKING',
        workingStage: 'Ready for Conversion',
        meetingStatus: 'Completed',
        documentStatus: 'Verified',
        kycStatus: 'Verified',
        accountOpeningStatus: 'Opened',
        conversionReadiness: 'Ready for Conversion',
      },
      activityNote: 'Verified all prerequisites for Client Master conversion.',
    };
  }

  return {
    phaseIndex: 3,
    phaseLabel: 'Conversion Ready',
    currentStepSummary: 'Meeting, Documents, KYC, and Account Opening are complete. Ready to convert!',
    nextActionLabel: 'Convert to Client',
    nextTaskPreview: 'Transfers goals, activity logs & creates Client Master record.',
    actionKind: 'convert',
    missingPrerequisites: [],
  };
}

export function validateLeadManualUpdate(
  next: {
    kycStatus: KYCStatus;
    documentStatus: DocumentStatus;
    accountOpeningStatus: AccountOpeningStatus;
    conversionReadiness: Lead['conversionReadiness'];
    workingStage: WorkingStage;
    meetingStatus: MeetingStatus;
    followUpStatus?: FollowUpStatus;
  }
): string | null {
  if (isKycVerifiedStatus(next.kycStatus) && next.documentStatus === 'Not Requested') {
    return 'Business Rule: Cannot mark KYC Verified/Completed before Documents are Requested or Received.';
  }
  if (isAccountOpenedStatus(next.accountOpeningStatus) && !isKycVerifiedStatus(next.kycStatus)) {
    return 'Business Rule: Cannot mark Account Opened while KYC is not Verified/Completed.';
  }
  if (
    (next.workingStage === 'Ready for Conversion' || next.conversionReadiness === 'Ready for Conversion') &&
    (!isKycVerifiedStatus(next.kycStatus) || !isAccountOpenedStatus(next.accountOpeningStatus))
  ) {
    return 'Business Rule: Lead cannot be Ready for Conversion until KYC is Verified and Account is Opened.';
  }
  return null;
}

// ---------- KYC Document Checklist & Partial Completion Helpers ----------

export interface KycChecklistItemDef {
  key: keyof NonNullable<Lead['kycChecklist']>;
  label: string;
  shortLabel: string;
}

export const KYC_CHECKLIST_ITEMS: KycChecklistItemDef[] = [
  { key: 'panCard', label: 'PAN Card', shortLabel: 'PAN' },
  { key: 'aadhaarCard', label: 'Aadhaar Card (Address & ID)', shortLabel: 'Aadhaar' },
  { key: 'bankStatement', label: 'Bank Statement / Cancelled Cheque', shortLabel: 'Bank Proof' },
  { key: 'passportPhoto', label: 'Passport Size Photograph', shortLabel: 'Photo' },
  { key: 'nomineeDetails', label: 'Nominee Details', shortLabel: 'Nominee' },
  { key: 'fatcaCkyc', label: 'FATCA / CKYC Declaration', shortLabel: 'FATCA/CKYC' },
];

export function createEmptyKycChecklist(): NonNullable<Lead['kycChecklist']> {
  return {
    panCard: false,
    aadhaarCard: false,
    bankStatement: false,
    passportPhoto: false,
    nomineeDetails: false,
    fatcaCkyc: false,
  };
}

export function createFullKycChecklist(): NonNullable<Lead['kycChecklist']> {
  return {
    panCard: true,
    aadhaarCard: true,
    bankStatement: true,
    passportPhoto: true,
    nomineeDetails: true,
    fatcaCkyc: true,
  };
}

export interface KycChecklistSummary {
  total: number;
  collected: number;
  missingCount: number;
  pct: number;
  missingLabels: string[];
  collectedLabels: string[];
  derivedStatus: DocumentStatus;
  label: string;
}

export function summarizeLeadKycChecklist(
  checklist: Lead['kycChecklist'] | undefined,
  currentStatus: DocumentStatus = 'Not Requested'
): KycChecklistSummary {
  const map = checklist || createEmptyKycChecklist();
  const collectedLabels: string[] = [];
  const missingLabels: string[] = [];

  for (const item of KYC_CHECKLIST_ITEMS) {
    if (map[item.key]) collectedLabels.push(item.label);
    else missingLabels.push(item.label);
  }

  const total = KYC_CHECKLIST_ITEMS.length;
  const collected = collectedLabels.length;
  const missingCount = total - collected;
  const pct = Math.round((collected / total) * 100);

  let derivedStatus: DocumentStatus;
  let label: string;
  if (collected === total) {
    derivedStatus = currentStatus === 'Verified' ? 'Verified' : 'Received';
    label = currentStatus === 'Verified' ? `Verified (${total}/${total})` : `All Collected (${total}/${total})`;
  } else if (collected > 0) {
    derivedStatus = 'Partially Complete';
    label = `Partially Complete (${collected}/${total})`;
  } else {
    derivedStatus = currentStatus === 'Requested' ? 'Requested' : 'Pending';
    label = currentStatus === 'Requested' ? `Requested (0/${total})` : `Not Collected (0/${total})`;
  }

  return {
    total,
    collected,
    missingCount,
    pct,
    missingLabels,
    collectedLabels,
    derivedStatus,
    label,
  };
}

