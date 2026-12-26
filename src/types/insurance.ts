import type { Gender, MaritalStatus } from './crm.ts';

export type InsuranceLineType = 'Life Insurance' | 'Health Insurance';

export const INSURANCE_PROPOSAL_STATUSES = [
  'Draft',
  'Information Pending',
  'Documents Pending',
  'Proposal Completed',
  'Submitted to Insurer',
  'Underwriting',
  'Additional Requirements',
  'Approved',
  'Policy Issued',
  'On Hold',
  'Rejected',
  'Cancelled',
] as const;

export type InsuranceProposalStatus = (typeof INSURANCE_PROPOSAL_STATUSES)[number];

export const INSURANCE_PAYMENT_MODES = [
  'Yearly',
  'Half Yearly',
  'Quarterly',
  'Monthly',
  'Single',
  'Salary Saving / ECS',
] as const;

export type InsurancePaymentMode = (typeof INSURANCE_PAYMENT_MODES)[number];

export const INSURANCE_EMPLOYMENT_TYPES = [
  'Salaried',
  'Self-Employed',
  'Business Owner',
  'Government / PSU',
  'Professional',
  'Retired',
  'Homemaker',
  'Student',
  'Other',
] as const;

export type InsuranceEmploymentType = (typeof INSURANCE_EMPLOYMENT_TYPES)[number];

export const INSURANCE_DOCUMENT_CATEGORIES = [
  'Proposal form',
  'Salary Saving/ECS form',
  'Age proof',
  'Income proof',
  'Residence proof',
  'Medical report',
  'Photograph',
  'School-going proof for minors',
  'Cash/cheque payment proof',
  'Aadhaar proof',
  'PAN proof',
  'Bank proof',
  'Additional documents',
] as const;

export type InsuranceDocumentCategory = (typeof INSURANCE_DOCUMENT_CATEGORIES)[number];

export const INSURANCE_DOCUMENT_STATUSES = [
  'Not Required',
  'Pending',
  'Uploaded',
  'Under Verification',
  'Verified',
  'Rejected',
] as const;

export type InsuranceDocumentStatus = (typeof INSURANCE_DOCUMENT_STATUSES)[number];

export const INSURANCE_FAMILY_RELATIONSHIPS = [
  'Father',
  'Mother',
  'Husband/Wife',
  'Brother',
  'Sister',
  'Son',
  'Daughter',
  'Other family member',
] as const;

export type InsuranceFamilyRelationship = (typeof INSURANCE_FAMILY_RELATIONSHIPS)[number];

// Step 1 — Proposal and Policy Details
export interface InsuranceProposalPolicyDetails {
  insuranceProvider: string;
  insuranceType: InsuranceLineType;
  sumProposed: number | '';
  premium: number | '';
  bocNumber: string;
  planAndTerm: string;
  paymentDate: string; // YYYY-MM-DD or ''
  policyNumber: string;
  paymentMode: InsurancePaymentMode;
  policyTerm: number | '';
  premiumPaymentTerm: number | '';
  assignedAdvisorId: string;
  proposalStatus: InsuranceProposalStatus;
}

// Step 2 — Personal Information
export interface InsurancePersonalDetails {
  fullName: string;
  photographDataUrl?: string;
  photographFileName?: string;
  gender: Gender | '';
  dob: string; // YYYY-MM-DD or ''
  maritalStatus: MaritalStatus;
  spouseFullName: string;
  fatherName: string;
  motherName: string;
  residentialAddress: string;
  aadhaarNumber: string; // Stored encrypted/masked in API responses
  panNumber: string; // Stored encrypted/masked in API responses
  mobile: string;
  email: string;
  placeOfBirth: string;
  educationalQualification: string;
}

// Step 3 — Employment Information
export interface InsuranceEmploymentDetails {
  occupation: string;
  natureOfDuties: string;
  lengthOfService: string;
  employerName: string;
  employerOfficeAddress: string;
  designation: string;
  department: string;
  employeeNumber: string;
  paCodeDepartment: string;
  employmentType: InsuranceEmploymentType | '';
}

// Step 4 — Nominee and Appointee (Relational Entity: InsuranceNominees & InsuranceAppointees)
export interface InsuranceNominee {
  id: string;
  proposalId: string;
  linkedFamilyMemberId?: string;
  fullName: string;
  relationship: string;
  gender: Gender | '';
  dob: string; // YYYY-MM-DD
  nominationPct: number | '';
  contactDetails: string;
}

export interface InsuranceAppointee {
  id: string;
  proposalId: string;
  appointeeName: string;
  relationship: string;
  dob: string;
  signatureName: string;
  signed: boolean;
  signedAt?: string;
}

// Step 5 — Financial & Banking Information (Relational Entity: InsuranceBankDetails & InsurancePayments)
export interface InsuranceBankDetails {
  id: string;
  proposalId: string;
  selfIncome: number | '';
  spouseIncome: number | '';
  fatherIncome: number | '';
  bankName: string;
  bankAddress: string;
  accountType: 'Savings' | 'Current' | '';
  accountNumber: string; // Stored encrypted/masked in list views
  branch: string;
  ifscCode: string;
  paymentDetails: string;
}

export interface InsurancePaymentRecord {
  id: string;
  proposalId: string;
  paymentType: 'Initial Deposit / BOC' | 'Renewal Premium' | 'Top-up';
  amount: number;
  paymentDate: string;
  paymentMode: string;
  bocOrReceiptNo: string;
  instrumentRef: string;
  status: 'Recorded' | 'Cleared' | 'Pending' | 'Bounced';
}

// Step 6 — Medical Information (Relational Entity: InsuranceMedicalDetails — Restricted RBAC)
export interface InsuranceMedicalDetails {
  id: string;
  proposalId: string;
  restrictedAccess?: boolean;
  enteredByAuthorizedPersonName: string;
  enteredByRole: string;
  medicalConfirmedAt: string;
  identificationMark: string;
  doctorName: string;
  heightCm: number | '';
  weightKg: number | '';
  abdomenMeasurementCm: number | '';
  chestUnexpandedCm: number | '';
  chestExpandedCm: number | '';
  pulseBpm: number | '';
  bloodPressureSystolic: number | '';
  bloodPressureDiastolic: number | '';
  operationHistory: 'Yes' | 'No' | '';
  operationDetails: string;
  illnessHistory: 'Yes' | 'No' | '';
  illnessDetails: string;
  sickLeaveLast5Years: 'Yes' | 'No' | '';
  sickLeaveDetails: string;
  teethLost: string;
  spectacles: 'Yes' | 'No' | '';
  spectaclesDetails: string;
  // Applicable only when gender = Female & required by insurer
  femaleQuestionsApplicable: boolean;
  lastDeliveryDate: string;
  dateOfMenstrualCycle: string;
  currentlyPregnant: 'Yes' | 'No' | '';
  pregnancyInformation: string;
}

// Step 7 & Step 8 — Previous Insurance & Parent/Spouse Insurance
// Exact column sequence from physical reference form preserved
export interface InsurancePolicyTableRow {
  id: string;
  policyNumber: string;
  branchOrDo: string;
  sumAssured: number | '';
  planAndTerm: string;
  dateOfCommencement: string;
  paymentMode: string;
  orExtraLien: string;
  accidentBenefit: string;
  medicalOrNonMedical: 'Medical' | 'Non-Medical' | '';
  policyStatus: string;
}

export interface InsuranceParentOrSpouseInsurance {
  applicable: boolean;
  relationRole: 'Husband' | 'Father' | 'Spouse' | 'Mother' | '';
  personName: string;
  occupation: string;
  policies: InsurancePolicyTableRow[];
}

// Step 9 — Family History (Relational Entity: InsuranceFamilyHistory)
export interface InsuranceFamilyHistoryEntry {
  id: string;
  proposalId: string;
  name: string;
  relationship: InsuranceFamilyRelationship;
  livingOrDeceased: 'Living' | 'Deceased' | '';
  currentAge: number | '';
  presentHealthInfo: string;
  ageAtDeath: number | '';
  causeOfDeath: string;
}

export interface InsuranceChildBirthRow {
  id: string;
  name: string;
  dob: string;
}

export interface InsuranceFamilySupplemental {
  marriageDate: string;
  spouseDob: string;
  children: InsuranceChildBirthRow[];
}

// Step 10 — Documents & Requirements (Relational Entity: InsuranceDocuments)
export interface InsuranceDocumentRecord {
  id: string;
  proposalId: string;
  category: InsuranceDocumentCategory;
  status: InsuranceDocumentStatus;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadedDate: string;
  uploadedById: string;
  uploadedByName: string;
  remarks: string;
  hasFileData: boolean;
  sensitive: boolean;
}

// Step 11 — Declaration & Signatures (All 4 printed signature areas + Appointee)
export interface InsuranceSignatureBox {
  signed: boolean;
  signatoryName: string;
  signedAt: string;
  mode: 'Physical Wet Ink' | 'Authorized e-Sign Confirmation' | 'Unsigned';
}

export interface InsuranceDeclarationSignatures {
  place: string;
  date: string;
  declarationAccepted: boolean;
  consentCaptured: boolean;
  consentTimestamp: string;
  retentionPeriodYears: number;
  proposerSignature: InsuranceSignatureBox;
  lifeAssuredSignature: InsuranceSignatureBox;
  parentGuardianSignature: InsuranceSignatureBox;
  witnessAdvisorSignature: InsuranceSignatureBox;
}

// Follow-ups, Status History, Audit Logs & Issued Policies
export interface InsuranceFollowUp {
  id: string;
  proposalId: string;
  clientId: string;
  linkedTaskId?: string;
  followUpType:
    | 'Premium Due Date'
    | 'Policy Renewal Date'
    | 'Pending Documentation'
    | 'Medical Appointment'
    | 'Underwriting Follow-up'
    | 'Policy Issuance'
    | 'Client Review';
  title: string;
  dueDate: string;
  dueTime?: string;
  assignedToId: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Pending' | 'Completed' | 'Overdue';
  reminderEnabled: boolean;
  reminderDaysBefore: number;
  notes?: string;
}

export interface InsuranceStatusHistoryEntry {
  id: string;
  proposalId: string;
  changedAt: string;
  changedById: string;
  changedByName: string;
  fromStatus: InsuranceProposalStatus | 'Created';
  toStatus: InsuranceProposalStatus;
  remarks: string;
}

export interface InsuranceAuditLogEntry {
  id: string;
  proposalId: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action:
    | 'Proposal Created'
    | 'Proposal Updated'
    | 'Status Changed'
    | 'Document Uploaded'
    | 'Document Verified'
    | 'Document Accessed'
    | 'Medical Record Viewed'
    | 'Medical Record Updated'
    | 'PDF Previewed'
    | 'PDF Downloaded'
    | 'PDF Printed'
    | 'Client Master Synced'
    | 'Follow-up Scheduled';
  summary: string;
}

export interface InsurancePolicyRecord {
  id: string;
  proposalId?: string;
  clientId: string;
  linkedInvestmentId?: string;
  provider: string;
  insuranceType: InsuranceLineType;
  planName: string;
  planAndTerm: string;
  policyNumber: string;
  sumAssured: number;
  premiumAmount: number;
  paymentMode: string;
  dateOfCommencement: string;
  renewalDate?: string;
  maturityDate?: string;
  assignedAdvisorId: string;
  status: 'Active' | 'Grace Period' | 'Lapsed' | 'Paid-up' | 'Matured' | 'Surrendered';
  sourceOrigin: 'Insurance Master' | 'Client Portfolio';
}

export interface InsuranceProposal {
  id: string; // e.g. INS-PROP-1001
  clientId: string;
  createdAt: string;
  updatedAt: string;
  createdById: string;
  dataRedactionStatus: 'Active' | 'Archived';
  proposalDetails: InsuranceProposalPolicyDetails;
  personalDetails: InsurancePersonalDetails;
  employmentDetails: InsuranceEmploymentDetails;
  nominees: InsuranceNominee[];
  appointee: InsuranceAppointee | null;
  bankDetails: InsuranceBankDetails;
  medicalDetails: InsuranceMedicalDetails;
  previousInsurance: InsurancePolicyTableRow[];
  parentOrSpouseInsurance: InsuranceParentOrSpouseInsurance;
  familyHistory: InsuranceFamilyHistoryEntry[];
  familySupplemental: InsuranceFamilySupplemental;
  documents: InsuranceDocumentRecord[];
  signatures: InsuranceDeclarationSignatures;
  payments: InsurancePaymentRecord[];
  followUps: InsuranceFollowUp[];
  statusHistory: InsuranceStatusHistoryEntry[];
  auditLogs: InsuranceAuditLogEntry[];
}

export interface InsuranceProviderConfig {
  id: string;
  name: string;
  supportedTypes: InsuranceLineType[];
  plans: string[];
  active: boolean;
}

export interface InsuranceLegacyLabelConfig {
  key: string;
  originalLabel: string;
  confirmedMeaning: string;
  confirmedByAdmin: boolean;
  notes: string;
}

export interface InsuranceMasterConfig {
  providers: InsuranceProviderConfig[];
  legacyLabels: InsuranceLegacyLabelConfig[];
  defaultRetentionYears: number;
}

export interface InsuranceOverviewPayload {
  proposals: InsuranceProposal[];
  policies: InsurancePolicyRecord[];
  followUps: InsuranceFollowUp[];
  config: InsuranceMasterConfig;
}
