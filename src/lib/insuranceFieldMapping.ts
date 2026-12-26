import type {
  InsuranceLegacyLabelConfig,
  InsuranceMasterConfig,
  InsuranceProviderConfig,
} from '../types/insurance.ts';

export interface InsuranceFieldMappingRow {
  originalSection: string;
  originalFieldLabel: string;
  digitalStep: string;
  digitalFieldKey: string;
  databaseTable: string;
  databaseColumn: string;
  pdfExportTarget: string;
  needsAdminConfirmation?: boolean;
}

export const DEFAULT_INSURANCE_PROVIDERS: InsuranceProviderConfig[] = [
  {
    id: 'PROV-LIC',
    name: 'LIC of India',
    supportedTypes: ['Life Insurance'],
    plans: [
      'Jeevan Lakshya (Plan 933)',
      'Jeevan Umang (Plan 945)',
      'New Endowment Plan (Plan 914 / 814)',
      'New Jeevan Anand (Plan 915)',
      'Jeevan Labh (Plan 936)',
      'Jeevan Amar Term (Plan 855)',
      'Single Premium Endowment (Plan 917)',
      'Jeevan Akshay VII (Plan 857)',
    ],
    active: true,
  },
  {
    id: 'PROV-HDFC-LIFE',
    name: 'HDFC Life',
    supportedTypes: ['Life Insurance'],
    plans: [
      'Click 2 Protect Super',
      'Sanchay Plus Guaranteed Income',
      'Sanchay Par Advantage',
    ],
    active: true,
  },
  {
    id: 'PROV-ICICI-PRU',
    name: 'ICICI Prudential Life',
    supportedTypes: ['Life Insurance'],
    plans: ['iProtect Smart', 'Guaranteed Income for Tomorrow', 'Signature ULIP'],
    active: true,
  },
  {
    id: 'PROV-SBI-LIFE',
    name: 'SBI Life',
    supportedTypes: ['Life Insurance'],
    plans: ['eShield Next', 'Smart Platina Plus', 'Smart Wealth Builder'],
    active: true,
  },
  {
    id: 'PROV-HDFC-ERGO',
    name: 'HDFC Ergo Health',
    supportedTypes: ['Health Insurance'],
    plans: ['Optima Secure', 'Optima Restore', 'Energy Diabetes Cover', 'my:Health Suraksha'],
    active: true,
  },
  {
    id: 'PROV-STAR',
    name: 'Star Health & Allied Insurance',
    supportedTypes: ['Health Insurance'],
    plans: ['Star Comprehensive', 'Assure Family Floater', 'Senior Citizens Red Carpet'],
    active: true,
  },
  {
    id: 'PROV-CARE',
    name: 'Care Health Insurance',
    supportedTypes: ['Health Insurance'],
    plans: ['Care Supreme', 'Care Advantage', 'Care Freedom'],
    active: true,
  },
  {
    id: 'PROV-NIVA',
    name: 'Niva Bupa Health Insurance',
    supportedTypes: ['Health Insurance'],
    plans: ['ReAssure 2.0', 'Aspire Titanium+'],
    active: true,
  },
];

export const DEFAULT_LEGACY_FIELD_LABELS: InsuranceLegacyLabelConfig[] = [
  {
    key: 'bocNumber',
    originalLabel: 'BOC Number',
    confirmedMeaning: 'Branch Office Collection / Deposit Receipt Number (Flagged for Insurer Confirmation)',
    confirmedByAdmin: false,
    notes: 'Preserved verbatim from physical proposal header until admin signs off branch-specific receipt format.',
  },
  {
    key: 'paCodeDepartment',
    originalLabel: 'PA Code Department',
    confirmedMeaning: 'Paying Authority (Salary Saving Scheme) Code & Department (Flagged for Admin Confirmation)',
    confirmedByAdmin: false,
    notes: 'Applies to Salary Saving / Employer deduction proposals; retain exact label until confirmed.',
  },
  {
    key: 'branchOrDo',
    originalLabel: 'Branch / D.O.',
    confirmedMeaning: 'Servicing Branch Office / Divisional Office Code (Flagged for Admin Confirmation)',
    confirmedByAdmin: false,
    notes: 'Column 2 of Previous Insurance and Parent/Spouse Insurance tables.',
  },
  {
    key: 'orExtraLien',
    originalLabel: 'OR / Extra / Lien',
    confirmedMeaning: 'Ordinary Rate / Extra Premium / Lien Clause (Flagged for Underwriting Confirmation)',
    confirmedByAdmin: false,
    notes: 'Column 7 of Previous Insurance table preserved verbatim from physical form.',
  },
  {
    key: 'accidentBenefit',
    originalLabel: 'Accident Benefit',
    confirmedMeaning: 'Accidental Death & Disability Benefit Rider (DAB / ADB)',
    confirmedByAdmin: false,
    notes: 'Column 8 of Previous Insurance table.',
  },
];

export function getDefaultInsuranceConfig(): InsuranceMasterConfig {
  return {
    providers: DEFAULT_INSURANCE_PROVIDERS,
    legacyLabels: DEFAULT_LEGACY_FIELD_LABELS,
    defaultRetentionYears: 10,
  };
}

export const INSURANCE_FIELD_MAPPINGS: InsuranceFieldMappingRow[] = [
  // Step 1
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Proposal ID / Ref No.', digitalStep: 'Step 1', digitalFieldKey: 'id', databaseTable: 'insurance_proposals', databaseColumn: 'id', pdfExportTarget: 'Header & Policy Block' },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Insurer / Provider', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.insuranceProvider', databaseTable: 'insurance_proposals', databaseColumn: 'provider', pdfExportTarget: 'Part I · Provider' },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Insurance Type (Life / Health)', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.insuranceType', databaseTable: 'insurance_proposals', databaseColumn: 'insurance_type', pdfExportTarget: 'Part I · Insurance Type' },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Sum Proposed', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.sumProposed', databaseTable: 'insurance_proposals', databaseColumn: 'sum_proposed', pdfExportTarget: 'Part I · Sum Proposed (INR)' },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Premium', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.premium', databaseTable: 'insurance_proposals', databaseColumn: 'premium', pdfExportTarget: 'Part I · Instalment Premium (INR)' },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'BOC Number', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.bocNumber', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.bocNumber', pdfExportTarget: 'Part I · BOC Number', needsAdminConfirmation: true },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Plan & Term', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.planAndTerm', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.planAndTerm', pdfExportTarget: 'Part I · Plan & Term' },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Payment Date', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.paymentDate', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.paymentDate', pdfExportTarget: 'Part I · Payment Date (DD/MM/YYYY)' },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Policy Number', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.policyNumber', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.policyNumber', pdfExportTarget: 'Part I · Policy Number' },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Mode of Payment', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.paymentMode', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.paymentMode', pdfExportTarget: 'Part I · Payment Mode' },
  { originalSection: 'Header / Policy Block', originalFieldLabel: 'Policy Term & PPT', digitalStep: 'Step 1', digitalFieldKey: 'proposalDetails.policyTerm / premiumPaymentTerm', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.policyTerm', pdfExportTarget: 'Part I · Policy Term / PPT' },

  // Step 2
  { originalSection: 'Personal Details', originalFieldLabel: 'Full Name of Life to be Assured / Proposer', digitalStep: 'Step 2', digitalFieldKey: 'personalDetails.fullName', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.personalDetails.fullName', pdfExportTarget: 'Part II · Full Name' },
  { originalSection: 'Personal Details', originalFieldLabel: 'Passport Size Photograph Box', digitalStep: 'Step 2', digitalFieldKey: 'personalDetails.photographDataUrl', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.personalDetails.photographDataUrl', pdfExportTarget: 'Top-Right Photograph Box' },
  { originalSection: 'Personal Details', originalFieldLabel: 'Sex / Gender & DOB & Age', digitalStep: 'Step 2', digitalFieldKey: 'personalDetails.gender / dob', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.personalDetails', pdfExportTarget: 'Part II · Gender / DOB / Age' },
  { originalSection: 'Personal Details', originalFieldLabel: 'Marital Status & Spouse Full Name', digitalStep: 'Step 2', digitalFieldKey: 'personalDetails.maritalStatus / spouseFullName', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.personalDetails', pdfExportTarget: 'Part II · Marital Status & Spouse' },
  { originalSection: 'Personal Details', originalFieldLabel: "Father's Name & Mother's Name", digitalStep: 'Step 2', digitalFieldKey: 'personalDetails.fatherName / motherName', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.personalDetails', pdfExportTarget: 'Part II · Parents Names' },
  { originalSection: 'Personal Details', originalFieldLabel: 'Present Residential Address', digitalStep: 'Step 2', digitalFieldKey: 'personalDetails.residentialAddress', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.personalDetails', pdfExportTarget: 'Part II · Residential Address' },
  { originalSection: 'Personal Details', originalFieldLabel: 'Aadhaar Number & PAN Number', digitalStep: 'Step 2', digitalFieldKey: 'personalDetails.aadhaarNumber / panNumber', databaseTable: 'insurance_proposals', databaseColumn: 'aadhaar_encrypted / pan_encrypted', pdfExportTarget: 'Part II · Masked/Authorized KYC IDs' },
  { originalSection: 'Personal Details', originalFieldLabel: 'Tel/Mobile, Email, Place of Birth, Education', digitalStep: 'Step 2', digitalFieldKey: 'personalDetails.mobile / email / placeOfBirth / educationalQualification', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.personalDetails', pdfExportTarget: 'Part II · Contact, Birthplace & Qualification' },

  // Step 3
  { originalSection: 'Occupation & Service', originalFieldLabel: 'Occupation, Nature of Duties, Length of Service', digitalStep: 'Step 3', digitalFieldKey: 'employmentDetails.occupation / natureOfDuties / lengthOfService', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.employmentDetails', pdfExportTarget: 'Part III · Occupation & Duties' },
  { originalSection: 'Occupation & Service', originalFieldLabel: 'Employer Name, Office Address, Designation, Dept, Emp No.', digitalStep: 'Step 3', digitalFieldKey: 'employmentDetails.employerName / employerOfficeAddress / designation / department / employeeNumber', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.employmentDetails', pdfExportTarget: 'Part III · Employer & Designation' },
  { originalSection: 'Occupation & Service', originalFieldLabel: 'PA Code Department & Employment Type', digitalStep: 'Step 3', digitalFieldKey: 'employmentDetails.paCodeDepartment / employmentType', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.employmentDetails', pdfExportTarget: 'Part III · PA Code Dept & Type', needsAdminConfirmation: true },

  // Step 4
  { originalSection: 'Nomination & Appointee', originalFieldLabel: 'Nominee Name, Relationship, Gender, DOB, Age, Share %, Contact', digitalStep: 'Step 4', digitalFieldKey: 'nominees[]', databaseTable: 'insurance_nominees', databaseColumn: 'payload_json', pdfExportTarget: 'Part IV · Nominee Table' },
  { originalSection: 'Nomination & Appointee', originalFieldLabel: 'Appointee Name, Relation, DOB, Age, Signature (Minor Nominee)', digitalStep: 'Step 4', digitalFieldKey: 'appointee', databaseTable: 'insurance_appointees', databaseColumn: 'payload_json', pdfExportTarget: 'Part IV · Appointee & Signature Box' },

  // Step 5
  { originalSection: 'Income & Bank Details', originalFieldLabel: 'Self Income, Husband/Wife Income, Father Income', digitalStep: 'Step 5', digitalFieldKey: 'bankDetails.selfIncome / spouseIncome / fatherIncome', databaseTable: 'insurance_bank_details', databaseColumn: 'payload_json', pdfExportTarget: 'Part V · Annual Income Summary' },
  { originalSection: 'Income & Bank Details', originalFieldLabel: 'Bank Name, Address, Type (S/B or C/A), A/c No, Branch, IFSC, Payment Details', digitalStep: 'Step 5', digitalFieldKey: 'bankDetails.*', databaseTable: 'insurance_bank_details', databaseColumn: 'account_encrypted / ifsc_code / payload_json', pdfExportTarget: 'Part V · Bank & NEFT/ECS Particulars' },

  // Step 6
  { originalSection: 'Personal Health & Measurements', originalFieldLabel: 'Identification Mark, Doctor Name, Height (cm), Weight (kg)', digitalStep: 'Step 6', digitalFieldKey: 'medicalDetails.identificationMark / doctorName / heightCm / weightKg', databaseTable: 'insurance_medical_details', databaseColumn: 'payload_json', pdfExportTarget: 'Part VI · Physical Measurements' },
  { originalSection: 'Personal Health & Measurements', originalFieldLabel: 'Abdomen (cm), Chest Unexpanded/Expanded (cm), Pulse (bpm), BP (mmHg)', digitalStep: 'Step 6', digitalFieldKey: 'medicalDetails.abdomenMeasurementCm / chestUnexpandedCm / chestExpandedCm / pulseBpm / bloodPressure', databaseTable: 'insurance_medical_details', databaseColumn: 'payload_json', pdfExportTarget: 'Part VI · Clinical Measurements' },
  { originalSection: 'Personal Health & Measurements', originalFieldLabel: 'Operations, Illness, Sick Leave (5 Yrs), Teeth Lost, Spectacles', digitalStep: 'Step 6', digitalFieldKey: 'medicalDetails.operationHistory / illnessHistory / sickLeaveLast5Years / teethLost / spectacles', databaseTable: 'insurance_medical_details', databaseColumn: 'payload_json', pdfExportTarget: 'Part VI · Medical History' },
  { originalSection: 'Female Proposers Section', originalFieldLabel: 'Last Delivery Date, Date of Menstrual Cycle, Pregnancy Information', digitalStep: 'Step 6', digitalFieldKey: 'medicalDetails.lastDeliveryDate / dateOfMenstrualCycle / pregnancyInformation', databaseTable: 'insurance_medical_details', databaseColumn: 'payload_json', pdfExportTarget: 'Part VI · Female Health Declaration' },

  // Step 7
  { originalSection: 'Previous Insurance Table', originalFieldLabel: '1. Policy No | 2. Branch/D.O. | 3. Sum Assured | 4. Plan & Term | 5. DOC | 6. Mode | 7. OR/Extra/Lien | 8. Accident Benefit | 9. Med/Non-Med | 10. Status', digitalStep: 'Step 7', digitalFieldKey: 'previousInsurance[]', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.previousInsurance', pdfExportTarget: 'Part VII · 10-Column Previous Insurance Grid', needsAdminConfirmation: true },

  // Step 8
  { originalSection: 'Parent / Spouse Insurance', originalFieldLabel: 'Husband/Father Name, Occupation & Equivalent 10-Column Policy Table', digitalStep: 'Step 8', digitalFieldKey: 'parentOrSpouseInsurance.*', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.parentOrSpouseInsurance', pdfExportTarget: 'Part VIII · Parent / Spouse Insurance Grid' },

  // Step 9
  { originalSection: 'Family History', originalFieldLabel: 'Father, Mother, Spouse, Siblings, Children (Living Age/Health vs Deceased Age/Cause) + Marriage Date, Spouse DOB, Children DOBs', digitalStep: 'Step 9', digitalFieldKey: 'familyHistory[] + familySupplemental', databaseTable: 'insurance_family_history', databaseColumn: 'payload_json', pdfExportTarget: 'Part IX · Family History & Children Table' },

  // Step 10
  { originalSection: 'Documents & Requirements', originalFieldLabel: 'Proposal Form, ECS/SSS Form, Age/Income/Residence/Aadhaar/PAN/Bank Proofs, Photo, Medical, Minor School Proof, Payment Proof', digitalStep: 'Step 10', digitalFieldKey: 'documents[]', databaseTable: 'insurance_documents + insurance_document_files', databaseColumn: 'payload_json / file_base64', pdfExportTarget: 'Part X · Document Verification Checklist' },

  // Step 11
  { originalSection: 'Declaration & Signatures', originalFieldLabel: 'Place, Date, Declaration, Proposer, Life Assured, Parent/Guardian, Witness/Advisor (+ Appointee)', digitalStep: 'Step 11', digitalFieldKey: 'signatures.*', databaseTable: 'insurance_proposals', databaseColumn: 'payload_json.signatures', pdfExportTarget: 'Part XI · Four Printed Signature Areas + Appointee' },
];
