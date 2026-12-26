import type {
  BusinessRule,
  Client,
  ClassificationThresholds,
  Employee,
  Investment,
  RuleBranch,
  RuleCondition,
  Segment,
  TaskItem,
} from '../types/crm.ts';
import {
  calculateAge,
  cleanIndianMobileDigits,
  getEighteenthBirthdayISO,
  isAccountOpenedStatus,
  isKycVerifiedStatus,
} from './validators.ts';

export function getDefaultBusinessRules(): BusinessRule[] {
  return [
    {
      id: 'RULE-MARITAL-SPOUSE',
      name: 'Spouse Fields Conditional Visibility',
      category: 'Personal & Family',
      description: 'IF Marital Status = Married -> Show Spouse fields & anniversary; ELSE hide without deleting family records.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [{ field: 'maritalStatus', operator: 'EQUALS', value: 'Married' }],
        actions: [
          {
            type: 'SHOW_FIELD_GROUP',
            target: 'spouse_section',
            message: 'Display spouse details, optional marriage anniversary, and spouse nominee/client linking.',
          },
        ],
      },
      elseBranch: {
        actions: [
          {
            type: 'HIDE_FIELD_GROUP',
            target: 'spouse_section',
            message: 'Hide spouse-specific fields while preserving stored family members and children.',
          },
        ],
      },
    },
    {
      id: 'RULE-MINOR-NOMINEE-GUARDIAN',
      name: 'Minor Nominee Guardian Compliance',
      category: 'Nominee Compliance',
      description: 'IF Nominee Age < 18 -> Require Guardian details & supporting document; generate minor-to-adult review task.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [
          { field: 'nomineeStatus', operator: 'EQUALS', value: 'Available' },
          { field: 'hasMinorNomineeWithoutGuardian', operator: 'EQUALS', value: true },
        ],
        actions: [
          {
            type: 'REQUIRE_FIELD',
            target: 'nominee_guardian',
            message: 'Guardian Name, Relationship, and Contact Number are mandatory for minor nominees (<18 years).',
          },
          {
            type: 'CREATE_TASK',
            target: 'minor_nominee_guardian_task',
            message: 'Collect guardian declaration & supporting ID for minor nominee',
            priority: 'High',
            taskType: 'Nominee Verification',
            assignRole: 'operationsEmployeeId',
            dueOffsetDays: 2,
          },
        ],
      },
    },
    {
      id: 'RULE-NOMINEE-PENDING-TASK',
      name: 'Missing or Pending Nominee Follow-up',
      category: 'Nominee Compliance',
      description: 'IF Nominee Status IN (Pending, Not Available) -> Create Nominee Follow-up Task for Primary RM.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [{ field: 'nomineeStatus', operator: 'IN', value: ['Pending', 'Not Available'] }],
        actions: [
          {
            type: 'CREATE_TASK',
            target: 'missing_nominee_task',
            message: 'Complete nominee declaration & institution confirmation',
            priority: 'Medium',
            taskType: 'Nominee Verification',
            assignRole: 'primaryRmId',
            dueOffsetDays: 3,
          },
        ],
      },
    },
    {
      id: 'RULE-KYC-DOCS-PENDING',
      name: 'KYC Documents Pending / Requested Task',
      category: 'KYC & Onboarding',
      description: 'IF KYC Status IN (Not Started, Documents Requested, Additional Information Required) -> Assign KYC document task.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [
          {
            field: 'kycStatus',
            operator: 'IN',
            value: ['Not Started', 'Documents Requested', 'Additional Information Required', 'Pending'],
          },
        ],
        actions: [
          {
            type: 'CREATE_TASK',
            target: 'kyc_docs_pending_task',
            message: 'Collect pending KYC documents & verify CKYC submission',
            priority: 'High',
            taskType: 'KYC',
            assignRole: 'operationsEmployeeId',
            dueOffsetDays: 2,
          },
        ],
      },
    },
    {
      id: 'RULE-KYC-REJECTED-CORRECTION',
      name: 'KYC Rejected Urgent Correction',
      category: 'KYC & Onboarding',
      description: 'IF KYC Status = Rejected -> Create High-priority correction task for KYC Reviewer & Primary RM.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [{ field: 'kycStatus', operator: 'EQUALS', value: 'Rejected' }],
        actions: [
          {
            type: 'CREATE_TASK',
            target: 'kyc_rejected_correction_task',
            message: 'Urgent KYC rejection resolution & re-submission',
            priority: 'High',
            taskType: 'KYC',
            assignRole: 'kycReviewerId',
            dueOffsetDays: 1,
          },
        ],
      },
    },
    {
      id: 'RULE-ACCOUNT-OPENING-INCOMPLETE',
      name: 'Incomplete Account Opening Operations Follow-up',
      category: 'KYC & Onboarding',
      description: 'IF Account Opening Status NOT IN (Opened, Cancelled) AND Client Status != Inactive -> Assign Ops task.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [
          {
            field: 'accountOpeningStatus',
            operator: 'IN',
            value: [
              'Application Started',
              'Documents Pending',
              'Additional Information Required',
              'Rejected',
              'Pending',
              'In Progress',
            ],
          },
          { field: 'clientStatus', operator: 'NOT_EQUALS', value: 'Inactive' },
        ],
        actions: [
          {
            type: 'CREATE_TASK',
            target: 'account_opening_task',
            message: 'Complete account opening forms & bank mandate activation',
            priority: 'High',
            taskType: 'Account Opening',
            assignRole: 'operationsEmployeeId',
            dueOffsetDays: 2,
          },
        ],
      },
    },
    {
      id: 'RULE-REVIEW-APPROACHING',
      name: 'Approaching Portfolio Review Task',
      category: 'Renewals & Reviews',
      description: 'IF daysToNextReview <= 7 AND Client Status != Inactive -> Create Portfolio Review task.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [
          { field: 'daysToNextReview', operator: 'LTE', value: 7 },
          { field: 'clientStatus', operator: 'NOT_EQUALS', value: 'Inactive' },
        ],
        actions: [
          {
            type: 'CREATE_TASK',
            target: 'approaching_review_task',
            message: 'Conduct upcoming Client Portfolio Review',
            priority: 'Medium',
            taskType: 'Client Review',
            assignRole: 'primaryRmId',
            dueOffsetDays: 0,
          },
        ],
      },
    },
    {
      id: 'RULE-INSURANCE-RENEWAL',
      name: 'Insurance Policy Renewal Alert',
      category: 'Renewals & Reviews',
      description: 'IF Insurance Renewal within 30 days -> Create Renewal Follow-up task.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [{ field: 'hasUpcomingInsuranceRenewal', operator: 'EQUALS', value: true }],
        actions: [
          {
            type: 'CREATE_TASK',
            target: 'insurance_renewal_task',
            message: 'Insurance premium renewal confirmation & coverage review',
            priority: 'High',
            taskType: 'Insurance Renewal',
            assignRole: 'primaryRmId',
            dueOffsetDays: 5,
          },
        ],
      },
    },
    {
      id: 'RULE-OVERDUE-ESCALATION',
      name: 'Overdue High-Priority Escalation to Reporting Manager',
      category: 'Assignments & Escalation',
      description: 'IF High-priority task overdue > 2 days -> Escalate to Reporting Manager without duplicating escalation.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [{ field: 'hasCriticalOverdueTask', operator: 'EQUALS', value: true }],
        actions: [
          {
            type: 'ESCALATE_MANAGER',
            target: 'reporting_manager_escalation',
            message: 'Escalation: Critical client task overdue > 2 days',
            priority: 'High',
            taskType: 'Escalation',
            assignRole: 'reportingManagerId',
            dueOffsetDays: 0,
          },
        ],
      },
    },
    {
      id: 'RULE-INACTIVE-EMPLOYEE-FLAG',
      name: 'Inactive Assigned Employee Reassignment Flag',
      category: 'Assignments & Escalation',
      description: 'IF any assigned RM/Ops/KYC employee is inactive -> Flag for Reporting Manager reassignment.',
      enabled: true,
      ifBranch: {
        logicalOperator: 'AND',
        conditions: [{ field: 'hasInactiveAssignedEmployee', operator: 'EQUALS', value: true }],
        actions: [
          {
            type: 'CREATE_TASK',
            target: 'inactive_employee_reassignment',
            message: 'Reassign client ownership from inactive employee',
            priority: 'High',
            taskType: 'Escalation',
            assignRole: 'reportingManagerId',
            dueOffsetDays: 1,
          },
        ],
      },
    },
  ];
}

function resolveFieldPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, part) => {
    if (acc && typeof acc === 'object' && part in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, obj);
}

export function evaluateCondition(cond: RuleCondition, context: Record<string, unknown>): boolean {
  const actual = resolveFieldPath(context, cond.field);
  switch (cond.operator) {
    case 'EQUALS':
      return actual === cond.value;
    case 'NOT_EQUALS':
      return actual !== cond.value;
    case 'IN':
      return Array.isArray(cond.value) && cond.value.includes(String(actual));
    case 'LT':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual < cond.value;
    case 'LTE':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual <= cond.value;
    case 'GT':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual > cond.value;
    case 'GTE':
      return typeof actual === 'number' && typeof cond.value === 'number' && actual >= cond.value;
    case 'IS_EMPTY':
      return actual === undefined || actual === null || String(actual).trim() === '';
    default:
      return false;
  }
}

export function evaluateBranch(branch: RuleBranch, context: Record<string, unknown>): boolean {
  if (branch.conditions.length === 0) return true;
  if (branch.logicalOperator === 'OR') {
    return branch.conditions.some((c) => evaluateCondition(c, context));
  }
  return branch.conditions.every((c) => evaluateCondition(c, context));
}

export function evaluateBusinessRule(rule: BusinessRule, context: Record<string, unknown>): RuleBranch['actions'] {
  if (!rule.enabled) return [];
  if (evaluateBranch(rule.ifBranch, context)) {
    return rule.ifBranch.actions;
  }
  if (rule.elseIfBranches) {
    for (const branch of rule.elseIfBranches) {
      if (evaluateBranch(branch, context)) {
        return branch.actions;
      }
    }
  }
  return rule.elseBranch?.actions || [];
}

function addDaysISO(baseISO: string, offsetDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

function diffDaysISO(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86_400_000);
}

export function buildClientRuleContext(
  client: Client,
  investments: Investment[],
  tasks: TaskItem[],
  employees: Employee[],
  todayISO: string
): Record<string, unknown> {
  const activeEmpIds = new Set(employees.filter((e) => e.isActive !== false).map((e) => e.id));
  const assignedIds = [
    client.assignments?.primaryRmId || client.relationshipManagerId,
    client.assignments?.secondaryAdvisorId,
    client.assignments?.operationsEmployeeId,
    client.assignments?.kycReviewerId,
    client.assignments?.reportingManagerId || client.investmentHeadId,
  ].filter(Boolean) as string[];

  const hasInactiveAssignedEmployee = assignedIds.some((id) => !activeEmpIds.has(id));

  const hasMinorNomineeWithoutGuardian = (client.nominees || []).some((n) => {
    const age = calculateAge(n.dob, todayISO);
    return (
      age !== null &&
      age < 18 &&
      (!n.guardianName?.trim() || !n.guardianRelationship?.trim() || !n.guardianContact?.trim())
    );
  });

  const hasUpcomingInsuranceRenewal = investments.some((inv) => {
    if (inv.clientId !== client.id || !inv.renewalDate) return false;
    const days = diffDaysISO(todayISO, inv.renewalDate);
    return days >= 0 && days <= 30;
  });

  const clientTasks = tasks.filter(
    (t) =>
      t.relatedType === 'Client' &&
      t.relatedId === client.id &&
      t.status !== 'Completed' &&
      t.status !== 'Cancelled'
  );
  const hasCriticalOverdueTask = clientTasks.some((t) => {
    if (t.priority !== 'High' || t.type === 'Escalation') return false;
    return diffDaysISO(t.dueDate, todayISO) > 2;
  });

  const daysToNextReview = client.nextClientReview ? diffDaysISO(todayISO, client.nextClientReview) : 999;

  return {
    ...client,
    kycStatus: client.kycDetails?.kycStatus || client.kycStatus,
    accountOpeningStatus: client.kycDetails?.accountOpeningStatus || client.accountOpeningStatus,
    hasMinorNomineeWithoutGuardian,
    hasUpcomingInsuranceRenewal,
    hasCriticalOverdueTask,
    hasInactiveAssignedEmployee,
    daysToNextReview,
  };
}

export interface AutomationEvaluationResult {
  newTasks: Omit<TaskItem, 'id'>[];
  flags: { ruleId: string; target: string; message: string; severity: 'High' | 'Medium' | 'Low' }[];
}

/**
 * Evaluates all active business rules against a Client idempotently using deterministic automationKey
 * to guarantee zero duplicate automated tasks and zero infinite loops.
 */
export function evaluateClientAutomation(
  client: Client,
  rules: BusinessRule[],
  investments: Investment[],
  existingTasks: TaskItem[],
  employees: Employee[],
  todayISO: string
): AutomationEvaluationResult {
  if (client.isArchived) {
    return { newTasks: [], flags: [] };
  }

  const context = buildClientRuleContext(client, investments, existingTasks, employees, todayISO);
  const existingKeys = new Set(existingTasks.map((t) => t.automationKey).filter(Boolean));
  const newTasks: Omit<TaskItem, 'id'>[] = [];
  const flags: AutomationEvaluationResult['flags'] = [];

  const resolveAssignee = (role?: 'primaryRmId' | 'operationsEmployeeId' | 'kycReviewerId' | 'reportingManagerId'): string => {
    const a = client.assignments;
    if (role === 'operationsEmployeeId') return a?.operationsEmployeeId || client.relationshipManagerId;
    if (role === 'kycReviewerId') return a?.kycReviewerId || a?.operationsEmployeeId || client.investmentHeadId;
    if (role === 'reportingManagerId') {
      const rm = employees.find((e) => e.id === (a?.primaryRmId || client.relationshipManagerId));
      return a?.reportingManagerId || rm?.reportingManagerId || client.investmentHeadId || 'EMP-03';
    }
    return a?.primaryRmId || client.relationshipManagerId;
  };

  for (const rule of rules) {
    const triggeredActions = evaluateBusinessRule(rule, context);
    for (const action of triggeredActions) {
      if (action.type === 'CREATE_TASK' || action.type === 'ESCALATE_MANAGER') {
        const key = `${rule.id}:${action.target}:${client.id}`;
        flags.push({
          ruleId: rule.id,
          target: action.target,
          message: action.message,
          severity: action.priority || 'Medium',
        });
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          const dueDate = addDaysISO(todayISO, action.dueOffsetDays ?? 2);
          newTasks.push({
            title: `${action.message} — ${client.fullName}`,
            relatedType: 'Client',
            relatedId: client.id,
            assignedToId: resolveAssignee(action.assignRole),
            dueDate,
            dueTime: '11:30 AM',
            type: action.taskType || 'Follow-up',
            priority: action.priority || 'Medium',
            status: dueDate < todayISO ? 'Overdue' : 'Pending',
            notes: `Auto-generated by rule "${rule.name}" (${rule.id}).`,
            automationKey: key,
            isAutoGenerated: true,
          });
        }
      } else if (action.type === 'REQUIRE_FIELD' || action.type === 'FLAG_COMPLIANCE') {
        flags.push({
          ruleId: rule.id,
          target: action.target,
          message: action.message,
          severity: 'High',
        });
      }
    }
  }

  // Minor nominee turning 18 review trigger (within 90 days before or on 18th birthday)
  for (const nom of client.nominees || []) {
    const age = calculateAge(nom.dob, todayISO);
    const eighteenth = getEighteenthBirthdayISO(nom.dob);
    if (age !== null && age < 18 && eighteenth) {
      const daysUntilMajor = diffDaysISO(todayISO, eighteenth);
      if (daysUntilMajor >= 0 && daysUntilMajor <= 90) {
        const key = `MINOR-ADULT-REVIEW:${client.id}:${nom.id}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newTasks.push({
            title: `Nominee "${nom.fullName}" turns 18 on ${eighteenth} — Re-verify major KYC`,
            relatedType: 'Client',
            relatedId: client.id,
            assignedToId: resolveAssignee('primaryRmId'),
            dueDate: eighteenth,
            dueTime: '10:30 AM',
            type: 'Nominee Verification',
            priority: 'Medium',
            status: 'Pending',
            notes: 'Guardian nomination requires update when minor nominee attains adulthood.',
            automationKey: key,
            isAutoGenerated: true,
          });
        }
      }
    }
  }

  return { newTasks, flags };
}

export function suggestClientClassification(
  aumValue: number,
  annualIncome: number | undefined,
  thresholds: ClassificationThresholds
): { suggested: Segment; reason: string } {
  const inc = annualIncome || 0;
  if (aumValue >= thresholds.ultraHniMinAum || inc >= thresholds.ultraHniMinAnnualIncome) {
    return {
      suggested: 'Ultra HNI',
      reason: `Meets configurable Ultra HNI threshold (AUM ≥ ₹${(thresholds.ultraHniMinAum / 1e7).toFixed(2)} Cr or Income ≥ ₹${(thresholds.ultraHniMinAnnualIncome / 1e5).toFixed(1)} L).`,
    };
  }
  if (aumValue >= thresholds.hniMinAum || inc >= thresholds.hniMinAnnualIncome) {
    return {
      suggested: 'HNI',
      reason: `Meets configurable HNI threshold (AUM ≥ ₹${(thresholds.hniMinAum / 1e5).toFixed(1)} L or Income ≥ ₹${(thresholds.hniMinAnnualIncome / 1e5).toFixed(1)} L).`,
    };
  }
  return {
    suggested: 'Retail',
    reason: 'Below configured HNI thresholds.',
  };
}

export function evaluateAutoSegmentFromAum(
  client: Client,
  currentAum: number | null,
  thresholds: ClassificationThresholds
): { changed: boolean; nextSegment: Segment; reason: string } {
  if (client.classificationOverride?.isOverridden) {
    return {
      changed: false,
      nextSegment: client.segment,
      reason: 'Manual classification override preserved.',
    };
  }
  const annualIncome = client.financial?.annualIncome ?? client.professional?.annualIncome;
  const evaluation = suggestClientClassification(currentAum ?? 0, annualIncome, thresholds);
  return {
    changed: evaluation.suggested !== client.segment,
    nextSegment: evaluation.suggested,
    reason: evaluation.reason,
  };
}

export interface DuplicateClientMatch {
  client: Client;
  matchedBy: ('Mobile' | 'Email' | 'PAN' | 'Name+DOB')[];
}

export function detectDuplicateClients(
  candidate: {
    id?: string;
    mobile?: string;
    email?: string;
    panMasked?: string;
    fullName?: string;
    dob?: string;
  },
  existingClients: Client[]
): DuplicateClientMatch[] {
  const candPhone = cleanIndianMobileDigits(candidate.mobile);
  const candEmail = candidate.email?.trim().toLowerCase() || '';
  const candPan = candidate.panMasked?.trim().toUpperCase() || '';
  const candName = candidate.fullName?.trim().toLowerCase() || '';
  const candDob = candidate.dob?.trim() || '';

  const matches: DuplicateClientMatch[] = [];

  for (const c of existingClients) {
    if (candidate.id && c.id === candidate.id) continue;
    if (c.isArchived) continue;
    const matchedBy: DuplicateClientMatch['matchedBy'] = [];

    if (candPhone.length >= 10 && cleanIndianMobileDigits(c.contact?.primaryMobile || c.mobile) === candPhone) {
      matchedBy.push('Mobile');
    }
    if (candEmail && (c.contact?.email || c.email).trim().toLowerCase() === candEmail) {
      matchedBy.push('Email');
    }
    if (candPan && !candPan.includes('*') && c.panMasked && c.panMasked.trim().toUpperCase() === candPan) {
      matchedBy.push('PAN');
    }
    if (candName && candDob && c.fullName.trim().toLowerCase() === candName && c.dob === candDob) {
      matchedBy.push('Name+DOB');
    }

    if (matchedBy.length > 0) {
      matches.push({ client: c, matchedBy });
    }
  }

  return matches;
}

export function computeKycProgressChecklist(client: Client): { key: string; label: string; done: boolean; required: boolean }[] {
  const base = [
    { key: 'panVerified', label: 'PAN Card Verified', done: Boolean(client.documents?.panVerified), required: true },
    { key: 'ckycCompleted', label: 'CKYC Registration Completed', done: Boolean(client.documents?.ckycCompleted), required: true },
    { key: 'aadhaarLinked', label: 'Aadhaar / Address Proof Verified', done: Boolean(client.documents?.aadhaarLinked), required: true },
    { key: 'bankMandateVerified', label: 'Bank Account & Cancelled Cheque / Mandate', done: Boolean(client.documents?.bankMandateVerified), required: true },
    {
      key: 'nomineeUpdated',
      label: 'Nominee Declaration Updated',
      done: Boolean(client.documents?.nomineeUpdated) || (client.nomineeStatus === 'Not Applicable') || (client.nomineeStatus === 'Available' && client.nominees.length > 0),
      required: client.clientType === 'Individual' || client.clientType === 'Joint',
    },
    { key: 'fatcaSigned', label: 'FATCA / CRS Self-Certification', done: Boolean(client.documents?.fatcaSigned), required: true },
  ];

  if (client.clientType === 'HUF') {
    base.push({
      key: 'hufDeed',
      label: 'HUF Deed & Karta Declaration',
      done: Boolean(client.clientTypeDetails?.hufKartaName) && (client.documentRecords || []).some((d) => d.category === 'HUF / Corporate / Trust'),
      required: true,
    });
  } else if (client.clientType === 'Corporate') {
    base.push({
      key: 'corpResolution',
      label: 'Board Resolution, COI & Authorized Signatories',
      done: Boolean(client.clientTypeDetails?.corporateCin) && (client.documentRecords || []).some((d) => d.category === 'HUF / Corporate / Trust'),
      required: true,
    });
  } else if (client.clientType === 'Trust') {
    base.push({
      key: 'trustDeed',
      label: 'Registered Trust Deed & Trustee List',
      done: Boolean(client.clientTypeDetails?.trustRegistrationNo) && (client.documentRecords || []).some((d) => d.category === 'HUF / Corporate / Trust'),
      required: true,
    });
  }

  return base;
}

export function isClientComplianceComplete(client: Client): boolean {
  const kycOk = isKycVerifiedStatus(client.kycDetails?.kycStatus || client.kycStatus);
  const accOk = isAccountOpenedStatus(client.kycDetails?.accountOpeningStatus || client.accountOpeningStatus);
  return kycOk && accOk;
}
