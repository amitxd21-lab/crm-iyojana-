import {
  DEFAULT_LEAD_SOURCES,
  type AumRangeConfig,
  type Client,
  type ClientHistoryEntry,
  type ClientStatus,
  type CRMState,
  type Employee,
  type Investment,
  type Lead,
  type OrganizationSettings,
  type TaskItem,
} from '../types/crm.ts';
import type { MFSchemeAumRangeConfig } from '../types/mutualFund.ts';
import {
  normalizeAccountOpeningStatus,
  normalizeKycStatus,
  normalizeSegment,
} from './validators.ts';
import { getDefaultBusinessRules } from './clientRules.ts';
import { getTodayISO_IST } from './formatters.ts';

export const CURRENT_SCHEMA_VERSION = 5;

export const DEFAULT_CONTACT_TAGS = [
  'Networking',
  'HNI Prospect',
  'LIC Policyholder',
  'Corporate Executive',
  'Referral Partner',
  'Seminar Attendee',
  'NRI Contact',
];

export const DEFAULT_AUM_RANGES: AumRangeConfig[] = [
  { id: 'NO_INVESTMENT', label: 'No investment: ₹0', minAmount: 0, maxAmount: 0, kind: 'no_investment' },
  { id: 'MISSING_AUM', label: 'Missing / Unavailable AUM (N/A)', minAmount: 0, maxAmount: 0, kind: 'missing_aum' },
  { id: 'BELOW_1L', label: 'Below ₹1 lakh', minAmount: 0, maxAmount: 100000, kind: 'bracket' },
  { id: '1L_TO_5L', label: '₹1 lakh to ₹5 lakh', minAmount: 100000, maxAmount: 500000, kind: 'bracket' },
  { id: '5L_TO_10L', label: '₹5 lakh to ₹10 lakh', minAmount: 500000, maxAmount: 1000000, kind: 'bracket' },
  { id: '10L_TO_25L', label: '₹10 lakh to ₹25 lakh', minAmount: 1000000, maxAmount: 2500000, kind: 'bracket' },
  { id: '25L_TO_50L', label: '₹25 lakh to ₹50 lakh', minAmount: 2500000, maxAmount: 5000000, kind: 'bracket' },
  { id: '50L_TO_1CR', label: '₹50 lakh to ₹1 crore', minAmount: 5000000, maxAmount: 10000000, kind: 'bracket' },
  { id: '1CR_TO_5CR', label: '₹1 crore to ₹5 crore', minAmount: 10000000, maxAmount: 50000000, kind: 'bracket' },
  { id: '5CR_PLUS', label: '₹5 crore and above', minAmount: 50000000, maxAmount: null, kind: 'bracket' },
];

export const DEFAULT_MF_SCHEME_AUM_RANGES: MFSchemeAumRangeConfig[] = [
  { id: 'MF_BELOW_100', label: 'Below ₹100 crore', minCr: 0, maxCr: 100 },
  { id: 'MF_100_500', label: '₹100–500 crore', minCr: 100, maxCr: 500 },
  { id: 'MF_500_1000', label: '₹500–1,000 crore', minCr: 500, maxCr: 1000 },
  { id: 'MF_1000_5000', label: '₹1,000–5,000 crore', minCr: 1000, maxCr: 5000 },
  { id: 'MF_5000_10000', label: '₹5,000–10,000 crore', minCr: 5000, maxCr: 10000 },
  { id: 'MF_ABOVE_10000', label: 'Above ₹10,000 crore', minCr: 10000, maxCr: null },
];

export const DEFAULT_RM_COLORS: Record<string, string> = {
  'EMP-03': '#2563EB',
  'EMP-04': '#7C3AED',
  'EMP-07': '#16A34A',
};

export function getDefaultSettings(partial?: Partial<OrganizationSettings>): OrganizationSettings {
  return {
    nifDisplayName: partial?.nifDisplayName || 'NIF (Structured / Niche Investment Fund)',
    nifDefinitionNote:
      partial?.nifDefinitionNote ||
      'Organization-configurable product category. Currently configured as Niche / Structured Investment Fund pending final internal product taxonomy sign-off.',
    nifEnabled: partial?.nifEnabled ?? true,
    monthlyCompanyRevenueTarget: partial?.monthlyCompanyRevenueTarget ?? 1850000,
    defaultReviewCycleDays: partial?.defaultReviewCycleDays ?? 90,
    currencyLabel: partial?.currencyLabel || 'INR (₹)',
    timezone: partial?.timezone || 'Asia/Kolkata',
    dateFormat: partial?.dateFormat || 'DD/MM/YYYY',
    classificationThresholds: partial?.classificationThresholds || {
      hniMinAum: 2500000, // ₹25 Lakh
      hniMinAnnualIncome: 3000000, // ₹30 Lakh
      ultraHniMinAum: 20000000, // ₹2 Crore
      ultraHniMinAnnualIncome: 15000000, // ₹1.5 Crore
      autoSuggestOnClientForm: true,
    },
    aumRanges:
      Array.isArray(partial?.aumRanges) && partial.aumRanges.length > 0
        ? partial.aumRanges
        : DEFAULT_AUM_RANGES.map((r) => ({ ...r })),
    mfSchemeAumRanges:
      Array.isArray(partial?.mfSchemeAumRanges) && partial.mfSchemeAumRanges.length > 0
        ? partial.mfSchemeAumRanges
        : DEFAULT_MF_SCHEME_AUM_RANGES.map((r) => ({ ...r })),
    rmColors: {
      ...DEFAULT_RM_COLORS,
      ...(partial?.rmColors || {}),
    },
    leadSources:
      Array.isArray(partial?.leadSources) && partial.leadSources.length > 0
        ? partial.leadSources
        : [...DEFAULT_LEAD_SOURCES],
    contactTags:
      Array.isArray(partial?.contactTags) && partial.contactTags.length > 0
        ? partial.contactTags
        : [...DEFAULT_CONTACT_TAGS],
    sharedTeamVisibility: partial?.sharedTeamVisibility ?? false,
    celebrationConfig: partial?.celebrationConfig || {
      birthdayReminderDays: 7,
      anniversaryReminderDays: 7,
      upcomingWindowDays: 30,
      requireOfficeApprovalBeforeQueue: true,
      defaultBirthdayTemplate:
        'Warm Birthday Wishes {{name}}! Wishing you and your family good health, peace, and continued prosperity. Warm regards, {{advisorName}}, iYojana Wealth Advisory.',
      defaultAnniversaryTemplate:
        'Happy Marriage Anniversary {{name}}! Wishing you many more years of togetherness and financial harmony. Warm regards, {{advisorName}}, iYojana Wealth Advisory.',
    },
    targetThresholds: partial?.targetThresholds || {
      needsAttentionMaxPct: 50,
      inProgressMaxPct: 80,
      nearTargetMaxPct: 100,
      achievedPct: 100,
    },
    employeeAvailability:
      Array.isArray(partial?.employeeAvailability) && partial.employeeAvailability.length > 0
        ? partial.employeeAvailability
        : [
            { employeeId: 'EMP-03', workingDays: [1, 2, 3, 4, 5, 6], startHour: '09:30', endHour: '18:30', unavailableDates: [] },
            { employeeId: 'EMP-07', workingDays: [1, 2, 3, 4, 5, 6], startHour: '09:30', endHour: '18:30', unavailableDates: [] },
            { employeeId: 'EMP-04', workingDays: [1, 2, 3, 4, 5, 6], startHour: '10:00', endHour: '18:30', unavailableDates: [] },
          ],
    savedClientViews: partial?.savedClientViews || [
      {
        id: 'view-default',
        name: 'All Active Portfolio View',
        visibleColumns: [
          'id',
          'fullName',
          'mobile',
          'segment',
          'clientType',
          'relationshipManagerId',
          'clientStatus',
          'kycStatus',
          'nomineeStatus',
          'invested',
          'currentValue',
          'gainLoss',
          'nextClientReview',
        ],
        filters: {},
        sortBy: 'currentValue',
        sortDir: 'desc',
      },
      {
        id: 'view-compliance',
        name: 'KYC & Nominee Compliance View',
        visibleColumns: [
          'id',
          'fullName',
          'clientType',
          'relationshipManagerId',
          'kycStatus',
          'accountOpeningStatus',
          'nomineeStatus',
          'clientStatus',
          'nextClientReview',
        ],
        filters: {},
        sortBy: 'id',
        sortDir: 'asc',
      },
    ],
  };
}

function splitNameParts(fullName: string): { firstName: string; middleName?: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: 'Client', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  if (parts.length === 2) return { firstName: parts[0], lastName: parts[1] };
  return {
    firstName: parts[0],
    middleName: parts.slice(1, -1).join(' '),
    lastName: parts[parts.length - 1],
  };
}

function mapLegacyClientStatus(status?: string): ClientStatus {
  if (status === 'Onboarding') return 'New';
  if (
    status === 'New' ||
    status === 'Active' ||
    status === 'Existing' ||
    status === 'Inactive' ||
    status === 'High Priority' ||
    status === 'Review Due'
  ) {
    return status;
  }
  return 'Active';
}

function resolvePrimaryRmId(raw: Partial<Client>): string {
  const fromAssignments = raw.assignments?.primaryRmId;
  if (fromAssignments !== undefined) {
    return fromAssignments === 'UNASSIGNED' ? '' : fromAssignments;
  }
  if (raw.relationshipManagerId !== undefined) {
    return raw.relationshipManagerId === 'UNASSIGNED' ? '' : raw.relationshipManagerId;
  }
  return 'EMP-03';
}

export function normalizeClientRecord(raw: Partial<Client> & { fullName: string; id?: string }): Client {
  const clientId = raw.id || 'CL-DRAFT';
  const today = getTodayISO_IST();
  const nameParts = splitNameParts(raw.fullName || 'Client');
  const firstName = raw.firstName || nameParts.firstName;
  const middleName = raw.middleName ?? nameParts.middleName;
  const lastName = raw.lastName ?? nameParts.lastName;
  const segment = normalizeSegment(raw.segment);
  const kycStatus = normalizeKycStatus(raw.kycDetails?.kycStatus || raw.kycStatus);
  const accountOpeningStatus = normalizeAccountOpeningStatus(
    raw.kycDetails?.accountOpeningStatus || raw.accountOpeningStatus
  );
  const clientStatus = mapLegacyClientStatus(raw.clientStatus);
  const servicingPriority =
    raw.servicingPriority ||
    (clientStatus === 'High Priority'
      ? 'High Priority'
      : clientStatus === 'Review Due'
      ? 'Review Due'
      : 'Normal');
  const primaryMobile =
    raw.contact?.primaryMobile !== undefined
      ? raw.contact.primaryMobile
      : raw.mobile !== undefined
      ? raw.mobile
      : '+91 90000 00000';
  const email =
    raw.contact?.email !== undefined
      ? raw.contact.email
      : raw.email !== undefined
      ? raw.email
      : 'client@iyojana-demo.in';
  const city = raw.contact?.city || raw.city || 'Mumbai';
  const primaryRmId = resolvePrimaryRmId(raw);

  const familyMembers = Array.isArray(raw.familyMembers) ? raw.familyMembers : [];
  const nominees = Array.isArray(raw.nominees) ? raw.nominees : [];
  const nomineeStatus =
    raw.nomineeStatus ||
    (nominees.length > 0
      ? 'Available'
      : raw.documents?.nomineeUpdated
      ? 'Available'
      : 'Pending');

  const history: ClientHistoryEntry[] =
    Array.isArray(raw.history) && raw.history.length > 0
      ? raw.history
      : [
          {
            id: `HIS-INIT-${clientId}`,
            timestamp: `${raw.onboardedDate || today}T10:00:00+05:30`,
            date: raw.onboardedDate || today,
            actorId: primaryRmId || 'EMP-03',
            actorName: 'System Migration',
            actorRole: 'Admin',
            category: 'Profile',
            summary: `Client ${clientId} normalized to Client Master schema.`,
          },
        ];

  return {
    id: clientId,
    firstName,
    middleName,
    lastName,
    fullName: raw.fullName,
    gender: raw.gender || 'Prefer not to say',
    dob: raw.dob !== undefined ? raw.dob : '1980-01-01',
    maritalStatus: raw.maritalStatus || 'Unmarried',
    marriageAnniversary: raw.maritalStatus === 'Married' ? raw.marriageAnniversary : raw.marriageAnniversary,
    spouseName: raw.spouseName,
    spouseDob: raw.spouseDob,
    spouseClientId: raw.spouseClientId,
    nationality: raw.nationality || 'Indian',
    clientType: raw.clientType || 'Individual',
    clientTypeDetails: raw.clientTypeDetails,
    segment,
    classificationOverride: raw.classificationOverride,
    familyGroupId: raw.familyGroupId,
    clientStatus,
    servicingPriority,
    clientSince: raw.clientSince || raw.onboardedDate || today,
    sourceOfClient: raw.sourceOfClient || 'Referral',
    referredBy: raw.referredBy,
    remarks: raw.remarks ?? raw.notes,
    mobile: primaryMobile,
    email,
    city,
    panMasked: raw.panMasked !== undefined ? raw.panMasked : 'ABCDE1234F',
    relationshipManagerId: primaryRmId,
    investmentHeadId: raw.assignments?.reportingManagerId || raw.investmentHeadId || 'EMP-03',
    kycStatus,
    accountOpeningStatus,
    onboardedDate: raw.onboardedDate || today,
    nextClientReview: raw.nextClientReview || today,
    sourceLeadId: raw.sourceLeadId,
    broadcastOptIn: raw.broadcastOptIn,
    dataSource: raw.dataSource,
    contact: {
      primaryMobile,
      alternateMobile: raw.contact?.alternateMobile || '',
      whatsappSameAsPrimary: raw.contact?.whatsappSameAsPrimary ?? true,
      whatsappNumber:
        raw.contact?.whatsappSameAsPrimary ?? true
          ? primaryMobile
          : raw.contact?.whatsappNumber || primaryMobile,
      email,
      residentialAddress: raw.contact?.residentialAddress || `${city}, Maharashtra, India`,
      correspondenceSameAsResidential: raw.contact?.correspondenceSameAsResidential ?? true,
      correspondenceAddress:
        raw.contact?.correspondenceSameAsResidential ?? true
          ? raw.contact?.residentialAddress || `${city}, Maharashtra, India`
          : raw.contact?.correspondenceAddress || '',
      city,
      state: raw.contact?.state || (city === 'Bengaluru' ? 'Karnataka' : 'Maharashtra'),
      pinCode: raw.contact?.pinCode || (city === 'Pune' ? '411001' : city === 'Bengaluru' ? '560001' : '400051'),
      country: raw.contact?.country || 'India',
      preferredCommunicationMethod: raw.contact?.preferredCommunicationMethod || 'WhatsApp',
    },
    professional: raw.professional || {
      occupationType: 'Business Owner',
      employerOrBusinessName: 'Private Enterprise',
      designationOrRole: 'Director',
      industryOrSector: 'Financial & Commercial Services',
    },
    hasChildren: raw.hasChildren ?? familyMembers.some((f) => f.relationship === 'Son' || f.relationship === 'Daughter'),
    childrenCount:
      raw.childrenCount ??
      familyMembers.filter((f) => f.relationship === 'Son' || f.relationship === 'Daughter').length,
    familyMembers,
    nomineeStatus,
    nominees,
    nominationHistory: Array.isArray(raw.nominationHistory) ? raw.nominationHistory : [],
    financial: raw.financial || {
      riskProfile: 'Not Assessed',
      advisorConfirmed: false,
    },
    kycDetails: {
      kycStatus,
      accountOpeningStatus,
      submissionReference: raw.kycDetails?.submissionReference,
      rejectionReason: raw.kycDetails?.rejectionReason,
      verifiedDate: raw.kycDetails?.verifiedDate,
      verifiedByEmployeeId: raw.kycDetails?.verifiedByEmployeeId,
      reverificationDueDate: raw.kycDetails?.reverificationDueDate,
      ckycNumber: raw.kycDetails?.ckycNumber,
      accountOpeningRemarks: raw.kycDetails?.accountOpeningRemarks,
    },
    assignments: {
      primaryRmId,
      secondaryAdvisorId: raw.assignments?.secondaryAdvisorId,
      operationsEmployeeId: raw.assignments?.operationsEmployeeId || 'EMP-03',
      kycReviewerId: raw.assignments?.kycReviewerId || 'EMP-03',
      reportingManagerId: raw.assignments?.reportingManagerId || raw.investmentHeadId || 'EMP-03',
    },
    documents: raw.documents || {
      panVerified: false,
      ckycCompleted: false,
      aadhaarLinked: false,
      bankMandateVerified: false,
      nomineeUpdated: false,
      fatcaSigned: false,
    },
    documentRecords: Array.isArray(raw.documentRecords) ? raw.documentRecords : [],
    activities: Array.isArray(raw.activities) ? raw.activities : [],
    history,
    notes: raw.notes || '',
    isArchived: Boolean(raw.isArchived),
    archivedAt: raw.archivedAt,
  };
}

export function migrateCRMState(rawState: Partial<CRMState>): CRMState {
  const settings = getDefaultSettings(rawState.settings);
  const employees: Employee[] = (rawState.employees || []).map((e) => ({
    ...e,
    accessRole:
      e.accessRole ||
      (e.role === 'Principal Advisor' ||
      e.role === 'Wealth Director' ||
      e.role === 'Admin'
        ? 'Admin'
        : e.role === 'Investment Head'
        ? 'Manager'
        : e.role === 'KYC Reviewer' || e.role === 'Operations Specialist'
        ? 'Reviewer'
        : 'Advisor'),
    isActive: e.isActive ?? true,
  }));

  const leads: Lead[] = (rawState.leads || []).map((l) => ({
    ...l,
    segment: normalizeSegment(l.segment),
    enquiryDate: l.enquiryDate || l.createdAt,
    relationshipCategory: l.relationshipCategory || l.leadType || 'New',
    leadType: l.leadType || l.relationshipCategory || 'New',
    financialSegment: l.financialSegment || normalizeSegment(l.segment),
    interestedProducts:
      Array.isArray(l.interestedProducts) && l.interestedProducts.length > 0
        ? l.interestedProducts
        : [l.productInterest],
    stageEnteredAt: l.stageEnteredAt || l.createdAt,
    stageHistory: Array.isArray(l.stageHistory) ? l.stageHistory : [],
  }));

  const clients: Client[] = (rawState.clients || []).map((c) => normalizeClientRecord(c));

  const investments: Investment[] = (rawState.investments || []).map((i) => ({ ...i }));
  const tasks: TaskItem[] = (rawState.tasks || []).map((t) => ({ ...t }));

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    leads,
    clients,
    goals: rawState.goals || [],
    products: rawState.products || [],
    investments,
    revenues: rawState.revenues || [],
    businessGoals: rawState.businessGoals || [],
    employees,
    tasks,
    reviews: rawState.reviews || [],
    businessRules:
      Array.isArray(rawState.businessRules) && rawState.businessRules.length > 0
        ? rawState.businessRules
        : getDefaultBusinessRules(),
    settings,
    importBatches: Array.isArray(rawState.importBatches) ? rawState.importBatches : [],
    contacts: Array.isArray(rawState.contacts) ? rawState.contacts : [],
    partners: Array.isArray(rawState.partners) ? rawState.partners : [],
    partnerOnboardings: Array.isArray(rawState.partnerOnboardings) ? rawState.partnerOnboardings : [],
    approvedBaskets: Array.isArray(rawState.approvedBaskets) ? rawState.approvedBaskets : [],
    docTemplates: Array.isArray(rawState.docTemplates) ? rawState.docTemplates : [],
    aiAuditLogs: Array.isArray(rawState.aiAuditLogs) ? rawState.aiAuditLogs : [],
    aiGoalPlans: Array.isArray(rawState.aiGoalPlans) ? rawState.aiGoalPlans : [],
    meetings: Array.isArray(rawState.meetings) ? rawState.meetings : [],
    rescheduleRequests: Array.isArray(rawState.rescheduleRequests) ? rawState.rescheduleRequests : [],
    communicationLogs: Array.isArray(rawState.communicationLogs) ? rawState.communicationLogs : [],
    employeeTargets: Array.isArray(rawState.employeeTargets) ? rawState.employeeTargets : [],
    fortnightlyReports: Array.isArray(rawState.fortnightlyReports) ? rawState.fortnightlyReports : [],
  };
}
