export type Segment = 'Retail' | 'HNI' | 'Ultra HNI';
export type ClientClassification = Segment;

export type ProductCategory =
  | 'SIF'
  | 'NIF'
  | 'PMS'
  | 'Insurance'
  | 'Mutual Funds'
  | 'SIP'
  | 'AIF'
  | 'LIC'
  | 'Life Insurance'
  | 'Health Insurance'
  | 'Fixed Deposits'
  | 'Bonds'
  | 'NPS'
  | 'Financial Planning'
  | 'Retirement Planning'
  | 'Estate Planning'
  | 'Contingency Planning'
  | 'Other';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Mutual Funds',
  'SIP',
  'PMS',
  'SIF',
  'NIF',
  'AIF',
  'LIC',
  'Life Insurance',
  'Health Insurance',
  'Insurance',
  'Fixed Deposits',
  'Bonds',
  'NPS',
  'Financial Planning',
  'Retirement Planning',
  'Estate Planning',
  'Contingency Planning',
  'Other',
];

export type InsuranceSubCategory = 'Life Insurance' | 'Health Insurance';

export type LeadStatus = 'OPEN' | 'WORKING' | 'CLOSED';
export type ClosureOutcome =
  | 'Converted'
  | 'Dropped'
  | 'Not Interested'
  | 'Deferred'
  | 'Unqualified'
  | 'On Hold'
  | 'Lost'
  | 'Duplicate';

export const WORKING_STAGES = [
  'New Lead',
  'Initial Contact',
  'Contact Attempted',
  'Connected',
  'KYC Discussion',
  'Meeting Scheduled',
  'Meeting Completed',
  'Follow-up',
  'Follow-up Required',
  'Follow-up in Progress',
  'Requirement Gathering',
  'Financial Goal Discussion',
  'Documents Requested',
  'Documents Pending',
  'Documents Received',
  'Document Verification',
  'KYC Pending',
  'KYC in Progress',
  'KYC Completed',
  'Account Opening Pending',
  'Account Opening In Progress',
  'Account Opening in Progress',
  'Account Opened',
  'Investment Proposal Shared',
  'Awaiting Lead Decision',
  'Investment Processing',
  'Conversion Pending',
  'Ready for Conversion',
  'Converted to Client',
] as const;

export type WorkingStage = (typeof WORKING_STAGES)[number];

export const ACTIVE_WORKING_STAGES = WORKING_STAGES.filter(
  (stage) => stage !== 'Converted to Client'
) as Exclude<WorkingStage, 'Converted to Client'>[];

export const DEFAULT_LEAD_SOURCES = [
  'Referral',
  'Existing Client Intro',
  'Employee referral',
  'Client referral',
  'Personal networking',
  'Website',
  'Website Inquiry',
  'Visiting card',
  'Walk-in',
  'Telephone',
  'WhatsApp',
  'Email',
  'Social media',
  'Business event',
  'Wealth Seminar',
  'Partner Channel',
  'Direct Outreach',
  'Broadcast List',
  'Existing relationship',
  'Excel Import',
  'Other',
] as const;

export type LeadSource = (typeof DEFAULT_LEAD_SOURCES)[number] | (string & {});

export type Priority = 'High' | 'Medium' | 'Low';

export type MeetingStatus = 'Not Scheduled' | 'Scheduled' | 'Completed' | 'Rescheduled';
export type FollowUpStatus = 'Pending' | 'In Progress' | 'Completed' | 'Overdue';

export const KYC_STATUSES = [
  'Not Started',
  'Documents Requested',
  'Documents Received',
  'Under Review',
  'Additional Information Required',
  'Verified',
  'Rejected',
  'Reverification Required',
  // Legacy compatibility values
  'Pending',
  'In Progress',
  'Completed',
] as const;

export type KYCStatus = (typeof KYC_STATUSES)[number];

export const CLIENT_KYC_STATUSES: KYCStatus[] = [
  'Not Started',
  'Documents Requested',
  'Documents Received',
  'Under Review',
  'Additional Information Required',
  'Verified',
  'Rejected',
  'Reverification Required',
];

export type DocumentStatus =
  | 'Not Requested'
  | 'Requested'
  | 'Pending'
  | 'Partially Complete'
  | 'Received'
  | 'Verified';

export type DiscoveryMeetingMode = 'Call' | 'Video / Zoom' | 'In-Person Office' | 'Client Visit';

export interface LeadDiscoveryChecklist {
  scheduledDate?: string; // YYYY-MM-DD
  scheduledTime?: string; // HH:mm or 11:00 AM
  mode?: DiscoveryMeetingMode;
  completed?: boolean;
  completedAt?: string;
  notes?: string;
  sipProposalShared?: boolean;
}

export interface LeadKycChecklist {
  panCard: boolean;
  aadhaarCard: boolean;
  bankStatement: boolean;
  passportPhoto: boolean;
  nomineeDetails: boolean;
  fatcaCkyc: boolean;
}

export interface LeadRiskProfileSummary {
  category: Exclude<RiskProfile, 'Not Assessed'>;
  totalScore: number;
  maxScore: number;
  rationale: string;
  answers: RiskAssessmentFactorAnswer[];
  assessedAt: string;
  assessedById?: string;
}

export interface LeadSipProposalDraft {
  id: string;
  title: string;
  objective: string;
  lumpsum: number;
  monthlyBudget: number;
  stepUpPct: number;
  durationYears: number;
  expectedReturnPct: number;
  targetCorpus: number;
  riskCategory: Exclude<RiskProfile, 'Not Assessed'>;
  scenarios: SIPProposalScenario[];
  createdAt: string;
  updatedAt: string;
}

export const ACCOUNT_OPENING_STATUSES = [
  'Not Initiated',
  'Application Started',
  'Documents Pending',
  'Submitted',
  'Under Processing',
  'Additional Information Required',
  'Opened',
  'Rejected',
  'Cancelled',
  // Legacy compatibility values
  'Pending',
  'In Progress',
] as const;

export type AccountOpeningStatus = (typeof ACCOUNT_OPENING_STATUSES)[number];

export const CLIENT_ACCOUNT_OPENING_STATUSES: AccountOpeningStatus[] = [
  'Not Initiated',
  'Application Started',
  'Documents Pending',
  'Submitted',
  'Under Processing',
  'Additional Information Required',
  'Opened',
  'Rejected',
  'Cancelled',
];

export type ConversionReadiness = 'Not Ready' | 'Partial' | 'Ready for Conversion';

export interface ActivityLog {
  id: string;
  date: string; // YYYY-MM-DD
  time: string;
  type:
    | 'Call'
    | 'Meeting'
    | 'Email'
    | 'WhatsApp'
    | 'KYC'
    | 'Document'
    | 'Stage Update'
    | 'Conversion'
    | 'Review'
    | 'Nominee'
    | 'Assignment';
  summary: string;
  actor: string;
}

export type DataSourceOrigin =
  | 'Excel Import'
  | 'Synthetic Demo'
  | 'Seed'
  | 'Financial Plan Template'
  | 'Visiting Card Scanner'
  | 'Manual Entry';

export interface LeadStageHistoryEntry {
  stage: string;
  enteredAt: string; // ISO
  exitedAt?: string; // ISO
  updatedById: string;
  reason?: string;
}

export interface Lead {
  id: string;
  firstName?: string;
  lastName?: string;
  fullName: string;
  mobile: string;
  altMobile?: string;
  email: string;
  company?: string;
  designation?: string;
  address?: string;
  enquiryDate?: string; // YYYY-MM-DD
  leadSource: LeadSource;
  referralDetails?: string;
  leadOwnerId: string;
  assignedEmployeeId?: string;
  leadType?: 'New' | 'Existing';
  relationshipCategory?: 'New' | 'Existing';
  segment: Segment;
  financialSegment?: 'Retail' | 'HNI' | 'Ultra HNI' | 'Unclassified';
  productInterest: ProductCategory;
  interestedProducts?: ProductCategory[];
  insuranceSubCategory?: InsuranceSubCategory;
  financialRequirements?: string;
  financialGoalsSummary?: string;
  expectedInvestment: number;
  expectedBusinessValue?: number;
  estimatedPotentialAum?: number;
  leadStatus: LeadStatus;
  workingStage: WorkingStage;
  closureOutcome?: ClosureOutcome;
  lostReason?: string;
  convertedClientId?: string;
  conversionDate?: string;
  priority: Priority;
  lastContactedDate?: string;
  nextFollowUpDate: string; // YYYY-MM-DD
  preferredChannel?: CommunicationMethod;
  communicationConsent?: boolean;
  createdAt: string; // YYYY-MM-DD
  meetingStatus: MeetingStatus;
  followUpStatus: FollowUpStatus;
  kycStatus: KYCStatus;
  documentStatus: DocumentStatus;
  accountOpeningStatus: AccountOpeningStatus;
  conversionReadiness: ConversionReadiness;
  notes: string;
  activities: ActivityLog[];
  stageEnteredAt?: string;
  stageHistory?: LeadStageHistoryEntry[];
  isArchived?: boolean;
  archivedAt?: string;
  sourceContactId?: string;
  // Optional pre-captured details transferred cleanly upon conversion
  city?: string;
  dob?: string;
  maritalStatus?: MaritalStatus;
  dataSource?: DataSourceOrigin;
  cohortSize?: number;
  // Structured checklists & pre-conversion SIP/risk data
  discoveryChecklist?: LeadDiscoveryChecklist;
  kycChecklist?: LeadKycChecklist;
  riskAssessment?: LeadRiskProfileSummary;
  savedSipProposals?: LeadSipProposalDraft[];
}

// ---------- Client Master Enhanced Models ----------

export type ClientStatus =
  | 'New'
  | 'Active'
  | 'Existing'
  | 'Inactive'
  | 'High Priority'
  | 'Review Due';

export type ServicingPriority = 'Normal' | 'High Priority' | 'Review Due';

export const CLIENT_STATUSES: ClientStatus[] = [
  'New',
  'Active',
  'Existing',
  'High Priority',
  'Review Due',
  'Inactive',
];

export type MaritalStatus = 'Married' | 'Unmarried';
export type Gender = 'Male' | 'Female' | 'Other' | 'Prefer not to say';
export type ClientType = 'Individual' | 'Joint' | 'HUF' | 'Corporate' | 'Trust' | 'Other';
export type CommunicationMethod = 'WhatsApp' | 'Phone Call' | 'Email' | 'In-Person Meeting';

export type OccupationType =
  | 'Salaried'
  | 'Self-employed'
  | 'Business Owner'
  | 'Professional'
  | 'Retired'
  | 'Student'
  | 'Homemaker'
  | 'Unemployed'
  | 'Other';

export const OCCUPATION_TYPES: OccupationType[] = [
  'Salaried',
  'Self-employed',
  'Business Owner',
  'Professional',
  'Retired',
  'Student',
  'Homemaker',
  'Unemployed',
  'Other',
];

export type RiskProfile = 'Conservative' | 'Moderate' | 'Aggressive' | 'Not Assessed';

export const RISK_PROFILES: RiskProfile[] = [
  'Conservative',
  'Moderate',
  'Aggressive',
  'Not Assessed',
];

export const FAMILY_RELATIONSHIPS = [
  'Husband',
  'Wife',
  'Spouse',
  'Father',
  'Mother',
  'Son',
  'Daughter',
  'Brother',
  'Sister',
  'Grandfather',
  'Grandmother',
  'Guardian',
  'Other',
] as const;

export type FamilyRelationship = (typeof FAMILY_RELATIONSHIPS)[number];

export interface FamilyMember {
  id: string;
  clientId: string;
  firstName: string;
  middleName?: string;
  lastName?: string;
  fullName: string;
  relationship: FamilyRelationship;
  customRelationship?: string;
  dob?: string;
  anniversaryDate?: string;
  gender?: Gender;
  occupation?: string;
  phone?: string;
  email?: string;
  financiallyDependent: boolean;
  financialSupportNote?: string;
  linkedGoalIds?: string[];
  linkedInsurancePolicyIds?: string[];
  isExistingClient: boolean;
  linkedClientId?: string;
  isNominee: boolean;
  isAlive?: boolean;
  notes?: string;
}

export type NomineeStatus = 'Available' | 'Not Available' | 'Pending' | 'Not Applicable';

export interface NomineeAllocation {
  investmentId: string;
  productName: string;
  allocationPct: number;
}

export interface NomineeRecord {
  id: string;
  clientId: string;
  linkedFamilyMemberId?: string;
  fullName: string;
  relationship: string;
  dob: string;
  phone?: string;
  email?: string;
  address?: string;
  allocationPct: number;
  productAllocations?: NomineeAllocation[];
  // Minor (<18) guardian requirements
  guardianName?: string;
  guardianRelationship?: string;
  guardianContact?: string;
  guardianDocumentRef?: string;
  institutionConfirmed: boolean;
  confirmationReference?: string;
  updatedAt: string;
}

export interface NominationHistoryEntry {
  id: string;
  date: string;
  actor: string;
  action: 'Added' | 'Updated' | 'Removed' | 'Verified' | 'Guardian Updated';
  summary: string;
}

export interface ClientContactInfo {
  primaryMobile: string;
  alternateMobile?: string;
  whatsappSameAsPrimary: boolean;
  whatsappNumber: string;
  email: string;
  residentialAddress: string;
  correspondenceSameAsResidential: boolean;
  correspondenceAddress: string;
  city: string;
  state: string;
  pinCode: string;
  country: string;
  preferredCommunicationMethod: CommunicationMethod;
}

export interface ClientProfessionalInfo {
  occupationType: OccupationType;
  customOccupation?: string;
  employerOrBusinessName?: string;
  designationOrRole?: string;
  industryOrSector?: string;
  practiceQualification?: string;
  yearsInExperience?: number;
  retirementYear?: number;
  pensionSource?: string;
  institutionOrCourse?: string;
  financialSupportSource?: string;
  annualIncome?: number;
  sourceOfWealth?: string;
}

export interface ClientFinancialInfo {
  annualIncome?: number;
  monthlyInvestableSurplus?: number;
  existingAssetsSummary?: string;
  liabilitiesSummary?: string;
  emergencyFundMonths?: number;
  existingInsuranceCover?: string;
  riskProfile: RiskProfile;
  riskAssessmentDate?: string;
  riskConfirmedByAdvisorId?: string;
  advisorConfirmed: boolean;
}

export interface ClientTypeDetails {
  jointHolders?: { fullName: string; panMasked: string; relation: string }[];
  hufKartaName?: string;
  hufPanMasked?: string;
  hufCoparcenersCount?: number;
  corporateLegalName?: string;
  corporateCin?: string;
  authorizedSignatories?: string;
  trustName?: string;
  trustRegistrationNo?: string;
  trusteesList?: string;
  otherTypeDescription?: string;
}

export interface ClientKycDetails {
  kycStatus: KYCStatus;
  accountOpeningStatus: AccountOpeningStatus;
  submissionReference?: string;
  rejectionReason?: string;
  verifiedDate?: string;
  verifiedByEmployeeId?: string;
  reverificationDueDate?: string;
  ckycNumber?: string;
  accountOpeningRemarks?: string;
}

export interface ClientEmployeeAssignments {
  primaryRmId: string;
  secondaryAdvisorId?: string;
  operationsEmployeeId?: string;
  kycReviewerId?: string;
  reportingManagerId?: string;
}

export interface ClientDocumentChecklist {
  panVerified: boolean;
  ckycCompleted: boolean;
  aadhaarLinked: boolean;
  bankMandateVerified: boolean;
  nomineeUpdated: boolean;
  fatcaSigned: boolean;
}

export interface ClientDocumentRecord {
  id: string;
  clientId: string;
  category:
    | 'Identity (PAN/Aadhaar)'
    | 'Address Proof'
    | 'Bank & Mandate'
    | 'Income Proof'
    | 'HUF / Corporate / Trust'
    | 'Nominee & Guardian'
    | 'KYC Form'
    | 'Policy / Statement';
  title: string;
  fileName: string;
  fileSizeKB: number;
  uploadedAt: string; // YYYY-MM-DD
  uploadedById: string;
  verificationStatus: 'Pending' | 'Verified' | 'Rejected';
  sensitive: boolean;
  notes?: string;
}

export interface ClientHistoryEntry {
  id: string;
  timestamp: string; // ISO
  date: string; // YYYY-MM-DD
  actorId: string;
  actorName: string;
  actorRole: string;
  category:
    | 'Profile'
    | 'Status Change'
    | 'Classification Change'
    | 'Family'
    | 'Nominee'
    | 'KYC & Account'
    | 'Assignment'
    | 'Document'
    | 'Risk Profile'
    | 'Conversion'
    | 'Automation'
    | 'Mutual Fund Selection'
    | 'AI Goal Plan'
    | 'Meeting'
    | 'Communication'
    | 'Investment'
    | 'SIP Proposal';
  summary: string;
  previousValue?: string;
  newValue?: string;
}

export interface Client {
  id: string;
  // Personal Information
  firstName: string;
  middleName?: string;
  lastName: string;
  fullName: string;
  gender: Gender;
  dob: string; // YYYY-MM-DD
  maritalStatus: MaritalStatus;
  marriageAnniversary?: string; // YYYY-MM-DD (only when Married)
  spouseName?: string;
  spouseDob?: string;
  spouseClientId?: string;
  nationality: string;
  clientType: ClientType;
  clientTypeDetails?: ClientTypeDetails;
  segment: Segment; // Retail | HNI | Ultra HNI
  classificationOverride?: {
    isOverridden: boolean;
    reason: string;
    overriddenById?: string;
    overriddenAt?: string;
  };
  familyGroupId?: string;
  clientStatus: ClientStatus;
  servicingPriority?: ServicingPriority;
  clientSince: string; // YYYY-MM-DD
  sourceOfClient: Lead['leadSource'] | 'Direct Walk-in' | 'Wealth Seminar' | 'Partner Channel';
  referredBy?: string;
  remarks?: string;

  // Quick-access mirrors kept in sync with contact/assignments for table & legacy modules
  mobile: string;
  email: string;
  city: string;
  panMasked: string;
  relationshipManagerId: string;
  investmentHeadId: string;
  kycStatus: KYCStatus;
  accountOpeningStatus: AccountOpeningStatus;
  onboardedDate: string; // YYYY-MM-DD
  nextClientReview: string; // YYYY-MM-DD
  sourceLeadId?: string;
  broadcastOptIn?: 'Y' | 'N' | 'NA';
  dataSource?: DataSourceOrigin;

  // Structured 13-Section Data
  contact: ClientContactInfo;
  professional: ClientProfessionalInfo;
  hasChildren: boolean;
  childrenCount: number;
  familyMembers: FamilyMember[];
  nomineeStatus: NomineeStatus;
  nominees: NomineeRecord[];
  nominationHistory: NominationHistoryEntry[];
  financial: ClientFinancialInfo;
  kycDetails: ClientKycDetails;
  assignments: ClientEmployeeAssignments;
  documents: ClientDocumentChecklist;
  documentRecords: ClientDocumentRecord[];
  activities: ActivityLog[];
  history: ClientHistoryEntry[];
  notes: string;
  isArchived?: boolean;
  archivedAt?: string;
}

// ---------- Financial Goals, Products, Investments, Revenue, Tasks ----------

export const GOAL_CATEGORIES = [
  'House Purchase',
  'Retirement Planning',
  'Car Purchase',
  "Children's Education",
  "Children's Marriage",
  'Wealth Creation',
  'Emergency Fund',
  'Life Protection',
  'Health Protection',
  'Business Expansion',
  'Tax Planning',
  'Other',
] as const;

export type GoalCategory = (typeof GOAL_CATEGORIES)[number];
export type GoalStatus = 'On Track' | 'At Risk' | 'Behind' | 'Achieved';

export interface FinancialGoal {
  id: string;
  goalName: string;
  category: GoalCategory;
  linkedType: 'Lead' | 'Client';
  linkedId: string;
  linkedFamilyMemberId?: string;
  linkedInvestmentIds?: string[];
  targetAmount: number;
  currentSavings: number;
  targetDate: string; // YYYY-MM-DD
  priority: Priority;
  goalStatus: GoalStatus;
  notes?: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: ProductCategory;
  subCategory?: InsuranceSubCategory;
  provider: string;
  riskProfile: 'Conservative' | 'Moderate' | 'Aggressive' | 'Protection';
  minInvestment: number;
  feeStructure: string;
  isActive: boolean;
  description: string;
}

export interface Investment {
  id: string;
  clientId: string;
  productCategory: ProductCategory;
  insuranceSubCategory?: InsuranceSubCategory;
  productName: string;
  provider: string;
  investmentDate: string; // YYYY-MM-DD
  investedAmount: number;
  currentValue: number;
  valuationDate: string; // YYYY-MM-DD
  hasMultipleTransactions?: boolean;
  netInvestedAmount?: number;
  cashFlows?: {
    date: string; // YYYY-MM-DD
    amount: number; // positive = contribution/inflow, negative = withdrawal
    type: 'contribution' | 'withdrawal';
  }[];
  folioOrPolicyNo: string;
  // Operational & Employee Contribution attribution
  broughtByEmployeeId?: string;
  transactionStatus?: 'Active' | 'Cancelled' | 'Rejected';
  dataSource?: DataSourceOrigin;
  // Category-specific attributes
  productId?: string;
  linkedGoalId?: string;
  valuationStatus?: 'Current' | 'Stale' | 'Missing';
  sipAmount?: number;
  sipFrequency?: 'Monthly' | 'Quarterly' | 'Weekly' | 'Yearly' | 'Half Yearly' | 'Single';
  sipStartDate?: string;
  maturityDate?: string; // For FD / Insurance / Lock-in
  renewalDate?: string; // For Insurance renewals
  sumAssured?: number;
  interestRatePct?: number;
  pranNumber?: string;
  planCode?: string;
  notes?: string;
  statusHistory?: {
    timestamp: string;
    actorId: string;
    actorName?: string;
    summary: string;
  }[];
}

export type RevenueType = 'Commission' | 'Advisory Fee' | 'Management Fee' | 'Renewal Income' | 'Other';
export type RevenueStatus = 'Expected' | 'Recognized' | 'Partially Received' | 'Received' | 'Cancelled';

export interface RevenueRecord {
  id: string;
  revenueDate: string; // YYYY-MM-DD
  clientId: string;
  clientOrigin: 'New Client' | 'Existing Client';
  productCategory: ProductCategory;
  productName: string;
  revenueType: RevenueType;
  expectedRevenue: number;
  recognizedRevenue: number;
  amountReceived: number;
  employeeId: string;
  revenueStatus: RevenueStatus;
  invoiceRef: string;
  reversalReason?: string;
  dataSource?: DataSourceOrigin;
}

export const COMPANY_KPI_TYPES = [
  'New Leads',
  'Qualified Leads',
  'Lead Conversion',
  'New Clients',
  'New Investment Business',
  'Additional Business from Existing Clients',
  'Revenue',
  'Client Retention',
  'Cross-Selling',
  'Client Reviews',
  'Follow-up Completion',
] as const;

export type CompanyKpiType = (typeof COMPANY_KPI_TYPES)[number];

export interface WeeklyProgressPoint {
  week: string;
  achieved: number;
  target: number;
}

export interface BusinessGoal {
  id: string;
  kpiType: CompanyKpiType;
  title: string;
  unit: 'Count' | 'INR' | 'Percent';
  targetValue: number;
  achievedValue: number;
  ownerId: string;
  deadline: string; // YYYY-MM-DD
  period: string;
  weeklyProgress: WeeklyProgressPoint[];
}

export type SystemAccessRole = 'Admin' | 'Manager' | 'Advisor' | 'Reviewer';

export interface Employee {
  id: string;
  name: string;
  role:
    | 'Admin'
    | 'Principal Advisor'
    | 'Relationship Manager'
    | 'Senior Relationship Manager'
    | 'Investment Head'
    | 'Wealth Director'
    | 'Operations Specialist'
    | 'KYC Reviewer';
  accessRole: SystemAccessRole;
  reportingManagerId?: string;
  isActive: boolean;
  avatarUrl: string;
  email: string;
  branch: string;
  monthlyRevenueTarget: number;
  monthlyAumTarget: number;
}

export type TaskStatus =
  | 'Pending'
  | 'In Progress'
  | 'Completed'
  | 'Overdue'
  | 'Rescheduled'
  | 'Cancelled';

export interface TaskActivityEntry {
  timestamp: string;
  actor: string;
  summary: string;
}

export interface TaskItem {
  id: string;
  title: string;
  relatedType: 'Lead' | 'Client';
  relatedId: string;
  assignedToId: string;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string;
  type:
    | 'Follow-up'
    | 'Meeting'
    | 'KYC'
    | 'Document Collection'
    | 'Account Opening'
    | 'Client Review'
    | 'Nominee Verification'
    | 'Insurance Renewal'
    | 'Escalation';
  priority: Priority;
  status: TaskStatus;
  completionDate?: string;
  cancelledReason?: string;
  notes?: string;
  automationKey?: string;
  isAutoGenerated?: boolean;
  escalatedToId?: string;
  activityHistory?: TaskActivityEntry[];
}

export interface ClientReview {
  id: string;
  clientId: string;
  reviewDate: string; // YYYY-MM-DD
  advisorId: string;
  reviewType:
    | 'Quarterly Portfolio Review'
    | 'Annual Financial Plan Review'
    | 'Goal Rebalancing'
    | 'Insurance Adequacy Check';
  status: 'Scheduled' | 'Completed' | 'Rescheduled';
  portfolioSnapshotValue: number;
  outcomeSummary: string;
  nextReviewDate: string; // YYYY-MM-DD
}

// ---------- Consolidated Overdue Activities & Excel Import Batches ----------

export type ConsolidatedOverdueSource = 'task' | 'review' | 'kyc' | 'client_review_due';

export interface ConsolidatedOverdueActivity {
  key: string;
  sourceKind: ConsolidatedOverdueSource;
  sourceId: string;
  title: string;
  relatedType: 'Client' | 'Lead';
  relatedId: string;
  relatedName: string;
  assignedToId: string;
  activityType: string;
  priority: Priority;
  dueDate: string; // YYYY-MM-DD
  overdueDays: number;
  statusLabel: string;
}

export type ImportTargetModule = 'Clients' | 'Investments' | 'Leads' | 'Contacts';
export type ImportDuplicatePolicy = 'skip' | 'update' | 'create';

export interface ImportValidationIssue {
  rowNumber: number;
  severity: 'error' | 'warning';
  field: string;
  message: string;
}

export interface ImportBatchRecord {
  id: string;
  targetModule: ImportTargetModule;
  fileName: string;
  sheetName: string;
  duplicatePolicy: ImportDuplicatePolicy;
  importedAt: string; // ISO
  importedById: string;
  totalRows: number;
  validRows: number;
  warningRows: number;
  errorRows: number;
  skippedRows: number;
  insertedIds: string[];
  updatedIds: string[];
  validationIssues: ImportValidationIssue[];
  rolledBackAt?: string;
  rolledBackById?: string;
}

// ---------- Declarative IF/ELSE Rules Engine & Configurable Settings ----------

export type RuleOperator = 'EQUALS' | 'NOT_EQUALS' | 'IN' | 'LT' | 'GT' | 'LTE' | 'GTE' | 'IS_EMPTY';

export interface RuleCondition {
  field: string;
  operator: RuleOperator;
  value?: string | number | boolean | string[];
}

export type RuleActionType =
  | 'SHOW_FIELD_GROUP'
  | 'HIDE_FIELD_GROUP'
  | 'REQUIRE_FIELD'
  | 'CREATE_TASK'
  | 'ESCALATE_MANAGER'
  | 'FLAG_COMPLIANCE'
  | 'SUGGEST_CLASSIFICATION';

export interface RuleBranch {
  logicalOperator: 'AND' | 'OR';
  conditions: RuleCondition[];
  actions: {
    type: RuleActionType;
    target: string;
    message: string;
    priority?: Priority;
    taskType?: TaskItem['type'];
    assignRole?: 'primaryRmId' | 'operationsEmployeeId' | 'kycReviewerId' | 'reportingManagerId';
    dueOffsetDays?: number;
  }[];
}

export interface BusinessRule {
  id: string;
  name: string;
  category:
    | 'Personal & Family'
    | 'Nominee Compliance'
    | 'KYC & Onboarding'
    | 'Assignments & Escalation'
    | 'Renewals & Reviews'
    | 'Classification';
  description: string;
  enabled: boolean;
  ifBranch: RuleBranch;
  elseIfBranches?: RuleBranch[];
  elseBranch?: { actions: RuleBranch['actions'] };
}

export interface ClassificationThresholds {
  hniMinAum: number;
  hniMinAnnualIncome: number;
  ultraHniMinAum: number;
  ultraHniMinAnnualIncome: number;
  autoSuggestOnClientForm: boolean;
}

export interface AumRangeConfig {
  id: string;
  label: string;
  minAmount: number;
  maxAmount: number | null;
  kind: 'no_investment' | 'missing_aum' | 'bracket';
}

export interface ClientTableSavedView {
  id: string;
  name: string;
  visibleColumns: string[];
  filters: {
    segment?: string;
    status?: string;
    kycStatus?: string;
    accountOpeningStatus?: string;
    clientType?: string;
    nomineeStatus?: string;
    rmId?: string;
    aumRangeId?: string;
    productCategory?: string;
  };
  sortBy: string;
  sortDir: 'asc' | 'desc';
}

export interface CelebrationSettings {
  birthdayReminderDays: number;
  anniversaryReminderDays: number;
  upcomingWindowDays: number;
  requireOfficeApprovalBeforeQueue: boolean;
  defaultBirthdayTemplate: string;
  defaultAnniversaryTemplate: string;
}

export interface TargetStatusThresholds {
  needsAttentionMaxPct: number;
  inProgressMaxPct: number;
  nearTargetMaxPct: number;
  achievedPct: number;
}

export interface EmployeeAvailabilityRule {
  employeeId: string;
  workingDays: number[]; // 1=Mon..6=Sat, 0=Sun
  startHour: string; // HH:mm
  endHour: string; // HH:mm
  unavailableDates: string[]; // YYYY-MM-DD
}

export interface OrganizationSettings {
  nifDisplayName: string;
  nifDefinitionNote: string;
  nifEnabled: boolean;
  monthlyCompanyRevenueTarget: number;
  defaultReviewCycleDays: number;
  currencyLabel: string;
  timezone: string;
  dateFormat: string;
  classificationThresholds: ClassificationThresholds;
  aumRanges?: AumRangeConfig[];
  mfSchemeAumRanges?: import('./mutualFund.ts').MFSchemeAumRangeConfig[];
  rmColors?: Record<string, string>;
  leadSources?: string[];
  contactTags?: string[];
  sharedTeamVisibility?: boolean;
  celebrationConfig?: CelebrationSettings;
  targetThresholds?: TargetStatusThresholds;
  employeeAvailability?: EmployeeAvailabilityRule[];
  savedClientViews: ClientTableSavedView[];
}

// ---------- Smart Contacts & Visiting Card Scanner (Separate from Lead Master) ----------

export type SmartContactCaptureSource =
  | 'Visiting Card OCR'
  | 'QR / vCard'
  | 'Digital Card'
  | 'Manual'
  | 'Excel Import';

export interface SmartContact {
  id: string;
  fullName: string;
  company?: string;
  designation?: string;
  mobile: string;
  altMobile?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  tags: string[];
  clientNeed?: string;
  preferredProduct?: ProductCategory;
  captureSource: SmartContactCaptureSource;
  ocrRawText?: string;
  ocrConfidence?: number;
  interactionHistory: string[];
  notes?: string;
  ownerId: string;
  conversionStatus: 'Contact Only' | 'Converted to Lead' | 'Duplicate';
  convertedLeadId?: string;
  createdAt: string;
  updatedAt: string;
}

// ---------- Partner Master, 12-Stage Onboarding, Baskets & Documentation Master ----------

export type PartnerIntegrationMode =
  | 'Manual Workflow'
  | 'Authorized Portal Link'
  | 'Approved File Import'
  | 'Official API';

export interface PartnerRecord {
  id: string;
  name: string;
  category: string;
  verificationStatus: 'Verified Platform' | 'Partner Verification Pending';
  integrationMode: PartnerIntegrationMode;
  officialWebsite?: string;
  supportedProducts: ProductCategory[];
  portalUrl?: string;
  rmSupportContact?: string;
  onboardingRequirements?: string[];
  notes?: string;
  isActive: boolean;
}

export const PARTNER_ONBOARDING_STAGES = [
  'Qualified Lead',
  'Client Creation',
  'Partner Selection',
  'Client Consent',
  'Registration Preparation',
  'Registration Submission',
  'KYC Documentation',
  'KYC Verification',
  'Account Activation',
  'Approved Basket Recording',
  'Implementation Confirmation',
  'Continuous Client Servicing',
] as const;

export type PartnerOnboardingStage = (typeof PARTNER_ONBOARDING_STAGES)[number];

export interface PartnerOnboardingRecord {
  id: string;
  clientId: string;
  partnerId: string;
  partnerNameSnapshot: string;
  currentStage: PartnerOnboardingStage;
  completedStages: PartnerOnboardingStage[];
  overallStatus: 'In Progress' | 'Activated' | 'On Hold' | 'Blocked';
  kycStatusSnapshot: KYCStatus;
  accountOpeningStatusSnapshot: AccountOpeningStatus;
  accountReferenceNumber?: string;
  startedDate: string;
  updatedAt: string;
  nextActionDueDate?: string;
  assignedToId: string;
  remarks?: string;
}

export const BASKET_STATUSES = [
  'Draft',
  'Sent for Approval',
  'Client Approved',
  'Pending Execution',
  'Executed',
  'Discussion Pending',
  'Under Review',
  'Approval Pending',
  'Approved',
  'Implementation Pending',
  'Provider Confirmation Pending',
  'Active',
  'Closed',
] as const;

export type BasketStatus = (typeof BASKET_STATUSES)[number];

export interface ApprovedBasketRecord {
  id: string;
  clientId: string;
  partnerId: string;
  partnerNameSnapshot: string;
  onboardingId?: string;
  basketName: string;
  productCategory: ProductCategory;
  proposedAmount: number;
  status: BasketStatus;
  createdDate: string;
  updatedAt: string;
  assignedToId: string;
  approvalReference?: string;
  notes?: string;
}

export interface DocChecklistSectionItem {
  id: string;
  label: string;
  required: boolean;
  conditionalRule?: string;
}

export interface DocumentationChecklistTemplate {
  id: string;
  name: string;
  productCategory: ProductCategory;
  partnerName?: string;
  formCode?: string;
  sections: {
    sectionTitle: string;
    items: DocChecklistSectionItem[];
  }[];
  requiredDocuments: string[];
  sourceVerificationNote: string;
  isActive: boolean;
}

// ---------- Connected AI Operations Agent Audit Log ----------

export type AIActionLevel = 'Read' | 'Prepare' | 'Execute';

export interface AIAgentProposalAction {
  actionType: 'create_task' | 'reschedule_task' | 'create_meeting_reschedule';
  summary: string;
  requiresConfirmation: boolean;
  payload: Record<string, unknown>;
}

export interface AIAuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: SystemAccessRole;
  prompt: string;
  contextRoute?: string;
  contextEntityId?: string;
  actionLevel: AIActionLevel;
  provider: 'Gemini' | 'Ollama' | 'Rule Engine';
  responseSummary: string;
  proposedAction?: AIAgentProposalAction;
  executionStatus: 'Info' | 'Pending Confirmation' | 'Executed' | 'Rejected' | 'Blocked';
  executedAt?: string;
  executedById?: string;
}

// ---------- AI Goal Planner ----------

export type GoalDurationTier =
  | 'Extra Short Term'
  | 'Short Term'
  | 'Medium Term'
  | 'Long Term'
  | 'Retirement';

export interface AIGoalPlanScenario {
  label: 'Conservative' | 'Moderate' | 'Optimistic';
  expectedReturnPct: number;
  projectedCorpus: number;
  requiredMonthlySip: number;
  shortfallOrSurplus: number;
}

export interface AIGoalPlanRecord {
  id: string;
  clientId: string;
  linkedGoalId?: string;
  linkedFamilyMemberId?: string;
  goalName: string;
  goalType: GoalCategory;
  goalTier: GoalDurationTier;
  isRetirementGoal: boolean;
  currentAge: number;
  targetAge: number;
  durationYears: number;
  presentCost: number;
  inflationPct: number;
  expectedReturnPct: number;
  existingSavings: number;
  monthlyCapacity: number;
  lumpsumAvailable: number;
  liquidityRequirement: 'High (Within 1 yr)' | 'Moderate (1–3 yrs)' | 'Low (3+ yrs)';
  dependentsCount: number;
  riskProfile: RiskProfile;
  postRetirementYears?: number;
  currentMonthlyExpenses?: number;
  postRetirementReturnPct?: number;
  postRetirementInflationPct?: number;
  inflationAdjustedTarget: number;
  projectedExistingValue: number;
  projectedMonthlySipValue: number;
  projectedTotalValue: number;
  requiredMonthlySip: number;
  investmentGap: number;
  goalCompletionPct: number;
  scenarios: AIGoalPlanScenario[];
  illustrativeCategories: string[];
  suitabilityWarnings: string[];
  aiExplanation: string;
  assumptionCheckNotes: string[];
  advisorApproved: boolean;
  advisorApprovedById?: string;
  advisorApprovedAt?: string;
  advisorNotes?: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

// ---------- Intelligent Meetings & Client Rescheduling Portal ----------

export const MEETING_WORKFLOW_STATUSES = [
  'Scheduled',
  'Confirmed',
  'Upcoming',
  'At Risk',
  'In Progress',
  'Completed',
  'Rescheduling Requested',
  'Rescheduled',
  'Missed',
  'Cancelled',
  'Client No-show',
] as const;

export type MeetingWorkflowStatus = (typeof MEETING_WORKFLOW_STATUSES)[number];

export interface MeetingRecord {
  id: string;
  title: string;
  clientId: string;
  advisorId: string;
  meetingDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm 24h IST
  endTime: string; // HH:mm 24h IST
  durationMinutes: number;
  mode: 'In-Person' | 'Video Call' | 'Phone Call';
  locationOrLink?: string;
  purpose: string;
  status: MeetingWorkflowStatus;
  clientConfirmed: boolean;
  gracePeriodMinutes: number;
  riskFlagged: boolean;
  riskReasons: string[];
  rescheduledFromMeetingId?: string;
  rescheduleTokenId?: string;
  googleCalendarEventId?: string;
  googleCalendarSyncStatus: 'Not Configured' | 'Exported ICS' | 'Synced' | 'Error';
  notes?: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingSlotOption {
  slotId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm 24h
  endTime: string; // HH:mm 24h
  label: string;
}

export interface MeetingRescheduleRequest {
  id: string;
  meetingId: string;
  clientId: string;
  advisorId: string;
  token: string;
  proposedSlots: MeetingSlotOption[];
  selectedSlot?: MeetingSlotOption;
  status: 'Pending Client Selection' | 'Confirmed' | 'Expired' | 'Cancelled';
  expiresAt: string;
  usedAt?: string;
  clientRemarks?: string;
  createdById: string;
  createdAt: string;
}

// ---------- Multi-Channel Communications Log ----------

export type CommunicationChannel = 'WhatsApp' | 'Email' | 'SMS' | 'Google Calendar' | 'Manual';

export type CommunicationDeliveryStatus =
  | 'Demo Logged'
  | 'Manual Copy Required'
  | 'Queued'
  | 'Failed'
  | 'Provider Confirmed';

export interface CommunicationLogEntry {
  id: string;
  clientId: string;
  familyMemberId?: string;
  meetingId?: string;
  category:
    | 'Birthday Greeting'
    | 'Anniversary Greeting'
    | 'Meeting Reminder'
    | 'Reschedule Link'
    | 'General Advisory';
  channel: CommunicationChannel;
  recipientName: string;
  recipientContact: string;
  subject?: string;
  messageBody: string;
  deliveryStatus: CommunicationDeliveryStatus;
  providerConfigured: boolean;
  providerMessageId?: string;
  errorMessage?: string;
  retryCount: number;
  dedupeKey?: string;
  channelMode?:
    | 'gmail_api'
    | 'whatsapp_click_to_chat'
    | 'whatsapp_business_api'
    | 'demo_log'
    | 'manual_copy';
  approvedById?: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

// ---------- Employee Target Management & Fortnightly Reports ----------

export type TargetPeriodType = 'Fortnightly' | 'Monthly' | 'Quarterly' | 'Annual';

export type TargetKpiCategory =
  | 'Lead Management'
  | 'Client Management'
  | 'Investment Business'
  | 'Insurance Business'
  | 'Operations'
  | 'Revenue';

export type TargetStatusLabel =
  | 'Not Started'
  | 'Needs Attention'
  | 'In Progress'
  | 'Near Target'
  | 'Achieved'
  | 'Exceeded';

export interface EmployeeTargetRecord {
  id: string;
  employeeId: string;
  periodType: TargetPeriodType;
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  kpiCategory: TargetKpiCategory;
  kpiName: string;
  unit: 'Count' | 'INR' | 'Percent';
  targetValue: number;
  attributionPct: number;
  managementRemarks?: string;
  updatedById: string;
  updatedAt: string;
}

export interface FortnightlyComparisonRow {
  category: TargetKpiCategory;
  parameter: string;
  unit: 'Count' | 'INR' | 'Percent';
  targetValue: number;
  previousValue: number;
  currentValue: number;
  achievementPct: number | null;
  changePct: number | null;
  changeLabel: string;
  status: TargetStatusLabel;
}

export interface FortnightlyReportSnapshot {
  id: string;
  employeeId: string; // 'ALL' or EMP-XX
  employeeName: string;
  periodLabel: string;
  periodType: 'First Fortnight (1-15)' | 'Second Fortnight (16-End)' | 'Custom 14-Day';
  periodStart: string;
  periodEnd: string;
  previousPeriodStart: string;
  previousPeriodEnd: string;
  normalizedNote?: string;
  rows: FortnightlyComparisonRow[];
  aiAnalysis: {
    highlights: string[];
    missedTargets: string[];
    needsAttention: string[];
    pendingWorkImpact: string[];
    recommendations: string[];
    summaryText: string;
  };
  generatedById: string;
  generationMode: 'Manual' | 'Scheduled';
  createdAt: string;
}

// ---------- Google Workspace Account Mapping & Event Links ----------

export type GoogleServiceStatus =
  | 'Connected'
  | 'Not Connected'
  | 'Authentication Required'
  | 'Connection Expired'
  | 'Synchronisation Error';

export interface GoogleAccountConfig {
  employeeId: string;
  employeeName: string;
  registeredEmail: string;
  verifiedGoogleEmail?: string;
  gmailStatus: GoogleServiceStatus;
  calendarStatus: GoogleServiceStatus;
  gmailGranted: boolean;
  calendarGranted: boolean;
  lastGmailSyncAt?: string;
  lastCalendarSyncAt?: string;
  lastError?: string;
  updatedAt: string;
}

export interface GoogleEventLink {
  id: string;
  employeeId: string;
  clientId: string;
  eventKind: 'follow_up' | 'birthday' | 'meeting';
  dedupeKey: string;
  googleEventId: string;
  occurrenceDate?: string;
  summary: string;
  status: 'active' | 'cancelled';
  updatedAt: string;
}

// ---------- Risk Appetite Assessment ----------

export interface RiskAssessmentFactorAnswer {
  factorId: string;
  label: string;
  selectedOptionId: string;
  selectedLabel: string;
  score: number;
  maxScore: number;
}

export interface RiskAssessmentRecord {
  id: string;
  clientId: string;
  answers: RiskAssessmentFactorAnswer[];
  totalScore: number;
  maxScore: number;
  category: Exclude<RiskProfile, 'Not Assessed'>;
  rationale: string;
  assessedById: string;
  assessedAt: string;
  isCurrent: boolean;
}

// ---------- Intelligent SIP Proposals ----------

export interface SIPProposalScenario {
  label: 'Conservative' | 'Moderate' | 'Optimistic';
  annualReturnPct: number;
  finalValue: number;
  totalInvested: number;
  wealthGain: number;
  requiredFlatSip: number;
}

export interface SIPProposalRecord {
  id: string;
  clientId: string;
  riskAssessmentId?: string;
  title: string;
  objective: string;
  monthlyBudget: number;
  lumpsum: number;
  stepUpPct: number;
  durationYears: number;
  expectedReturnPct: number;
  targetCorpus: number;
  linkedGoalIds: string[];
  preferredProducts: string[];
  riskCategory: RiskProfile;
  scenarios: SIPProposalScenario[];
  version: number;
  status: 'Draft' | 'Shared' | 'Approved' | 'Archived';
  notes?: string;
  createdById: string;
  updatedById: string;
  createdAt: string;
  updatedAt: string;
}

export interface CRMState {
  schemaVersion: number;
  leads: Lead[];
  clients: Client[];
  goals: FinancialGoal[];
  products: Product[];
  investments: Investment[];
  revenues: RevenueRecord[];
  businessGoals: BusinessGoal[];
  employees: Employee[];
  tasks: TaskItem[];
  reviews: ClientReview[];
  businessRules: BusinessRule[];
  settings: OrganizationSettings;
  importBatches?: ImportBatchRecord[];
  contacts?: SmartContact[];
  partners?: PartnerRecord[];
  partnerOnboardings?: PartnerOnboardingRecord[];
  approvedBaskets?: ApprovedBasketRecord[];
  docTemplates?: DocumentationChecklistTemplate[];
  aiAuditLogs?: AIAuditLogEntry[];
  aiGoalPlans?: AIGoalPlanRecord[];
  meetings?: MeetingRecord[];
  rescheduleRequests?: MeetingRescheduleRequest[];
  communicationLogs?: CommunicationLogEntry[];
  employeeTargets?: EmployeeTargetRecord[];
  fortnightlyReports?: FortnightlyReportSnapshot[];
  googleAccounts?: GoogleAccountConfig[];
  googleEventLinks?: GoogleEventLink[];
  riskAssessments?: RiskAssessmentRecord[];
  sipProposals?: SIPProposalRecord[];
}
