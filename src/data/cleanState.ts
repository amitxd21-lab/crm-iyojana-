import type { CRMState, DocumentationChecklistTemplate, PartnerRecord } from '../types/crm.ts';
import { getDefaultSettings } from '../lib/migrations.ts';
import { getDefaultBusinessRules } from '../lib/clientRules.ts';

export function getDefaultPartners(): PartnerRecord[] {
  return [];
}

export function getDefaultDocTemplates(): DocumentationChecklistTemplate[] {
  return [
    {
      id: 'DOCTPL-LIC-300',
      name: 'LIC Form 300 — Proposal for Insurance on Own Life (Adult)',
      productCategory: 'LIC',
      partnerName: 'LIC of India',
      formCode: 'LIC Form 300',
      sourceVerificationNote:
        'Verified against standard LIC Own-Life Proposal Form 300 (Adult proposers; not for minors) via licindia.in.',
      isActive: true,
      requiredDocuments: [
        'Proof of Identity (Aadhaar / PAN / Passport / Voter ID / Driving Licence)',
        'Proof of Address (Aadhaar / Utility Bill / Bank Statement / Passport)',
        'Standard Age Proof (Birth Cert / School Leaving / Passport / PAN)',
        'Nominee & Appointee Identity Proof (Appointee mandatory if nominee is minor)',
        'Cancelled Cheque leaf / Passbook copy with pre-printed name & IFSC',
        'Details of previous/existing LIC & other insurer policies (last 3 years)',
        'Income Proof (Salary Slips / Form 16 / 2-3 yrs ITR — SA-dependent)',
        'Medical Examination Reports (when triggered by age & Sum Assured chart)',
      ],
      sections: [
        {
          sectionTitle: 'Section I — Details of Life to be Assured, Nominee & Bank',
          items: [
            { id: 'f300-1', label: 'Proof of Identity (Aadhaar / PAN / Passport / Voter ID / Driving Licence)', required: true },
            { id: 'f300-2', label: 'Proof of Address (Aadhaar / Utility Bill / Bank Statement / Passport)', required: true },
            { id: 'f300-3', label: 'Standard Age Proof (Birth Cert / School Leaving / Passport / PAN)', required: true },
            {
              id: 'f300-4',
              label: 'Nominee & Appointee Identity Proof (Appointee mandatory if nominee is minor)',
              required: true,
              conditionalRule: 'Minor nominee requires adult appointee',
            },
            { id: 'f300-5', label: 'Cancelled Cheque leaf / Passbook copy with pre-printed name & IFSC', required: true },
            { id: 'f300-6', label: 'Details of previous/existing LIC & other insurer policies (last 3 years)', required: true },
          ],
        },
        {
          sectionTitle: 'Section II — Proposed Plan, Term, Payment Mode & Riders',
          items: [
            { id: 'f300-7', label: 'Plan Number, Sum Assured, Policy Term, PPT & Payment Mode confirmed', required: true },
            { id: 'f300-8', label: 'Rider Selection (Term Assurance / Critical Illness / ADB / PWB)', required: false },
          ],
        },
        {
          sectionTitle: 'Section III — Personal & Family Health, Occupation & Income',
          items: [
            {
              id: 'f300-9',
              label: 'Income Proof (Last 3–6m Salary Slips / Form 16 / 2–3 yrs ITR / CA Cert)',
              required: false,
              conditionalRule: 'Required for higher Sum Assured underwriting brackets',
            },
            { id: 'f300-10', label: 'Height, Weight, Family Medical History & Habits Declaration completed', required: true },
            {
              id: 'f300-11',
              label: 'Pre-policy Medical Examination Reports (ECG / Blood Sugar / Lipid)',
              required: false,
              conditionalRule: 'Triggered by LIC age & Sum Assured underwriting chart',
            },
          ],
        },
        {
          sectionTitle: 'Section IV — Declarations, Consent & Signatures',
          items: [
            { id: 'f300-12', label: 'Signed Declaration by Life to be Assured, Witness & Authorized Agent/Advisor', required: true },
          ],
        },
      ],
    },
    {
      id: 'DOCTPL-MF-CAN',
      name: 'Mutual Fund / SIP Client Onboarding & CKYC Pack',
      productCategory: 'Mutual Funds',
      partnerName: 'Own Distribution Partner',
      formCode: 'CKYC + CAN + NACH',
      sourceVerificationNote: 'SEBI Master Circular on KYC & AMFI Mutual Fund Guidelines.',
      isActive: true,
      requiredDocuments: [
        'PAN Card Copy & Aadhaar e-KYC / OVD',
        'KRA / CKYC Verified Status & FATCA Declaration',
        'Cancelled Cheque & Bank E-Mandate / NACH Authorization',
        'Nomination Opt-in / Opt-out Signed Confirmation',
      ],
      sections: [
        {
          sectionTitle: 'Core KYC & Mandate Checklist',
          items: [
            { id: 'mf-1', label: 'PAN Card Copy & Aadhaar e-KYC / OVD', required: true },
            { id: 'mf-2', label: 'KRA / CKYC Verified Status & FATCA Declaration', required: true },
            { id: 'mf-3', label: 'Cancelled Cheque & Bank E-Mandate / NACH Authorization', required: true },
            { id: 'mf-4', label: 'Nomination Opt-in / Opt-out Signed Confirmation', required: true },
          ],
        },
      ],
    },
  ];
}

export function createCleanProductionState(): CRMState {
  return {
    schemaVersion: 5,
    settings: getDefaultSettings({
      monthlyCompanyRevenueTarget: 0,
    }),
    businessRules: getDefaultBusinessRules(),
    importBatches: [],
    employees: [
      {
        id: 'EMP-08',
        name: 'Amit Adkar',
        role: 'Admin',
        accessRole: 'Admin',
        isActive: true,
        avatarUrl: '/src/assets/images/avatar_advisor_male_1795241218722.jpg',
        email: 'amitadkhar123@gmail.com',
        branch: 'Mumbai — Dadar',
        monthlyRevenueTarget: 0,
        monthlyAumTarget: 0,
      },
      {
        id: 'EMP-03',
        name: 'Supriya Rajan Kubal',
        role: 'Principal Advisor',
        accessRole: 'Admin',
        isActive: true,
        avatarUrl: '/src/assets/images/avatar_advisor_female_1795241218292.jpg',
        email: 'supriyaa@iyojana.com',
        branch: 'Mumbai — Dadar',
        monthlyRevenueTarget: 0,
        monthlyAumTarget: 0,
      },
      {
        id: 'EMP-07',
        name: 'Aditya Hirve',
        role: 'Senior Relationship Manager',
        accessRole: 'Advisor',
        reportingManagerId: 'EMP-03',
        isActive: true,
        avatarUrl: '/src/assets/images/avatar_advisor_male_1795241218722.jpg',
        email: 'adityahirve95@gmail.com',
        branch: 'Mumbai — Dadar',
        monthlyRevenueTarget: 0,
        monthlyAumTarget: 0,
      },
      {
        id: 'EMP-04',
        name: 'Devashree Naik',
        role: 'Relationship Manager',
        accessRole: 'Advisor',
        reportingManagerId: 'EMP-03',
        isActive: true,
        avatarUrl: '/src/assets/images/avatar_advisor_female_1795241218292.jpg',
        email: 'naikdevashree22@gmail.com',
        branch: 'Mumbai — Fort',
        monthlyRevenueTarget: 0,
        monthlyAumTarget: 0,
      },
    ],
    products: [],
    leads: [],
    clients: [],
    goals: [],
    investments: [],
    revenues: [],
    businessGoals: [],
    tasks: [],
    reviews: [],
    contacts: [],
    partners: getDefaultPartners(),
    partnerOnboardings: [],
    approvedBaskets: [],
    docTemplates: getDefaultDocTemplates(),
    aiAuditLogs: [],
    aiGoalPlans: [],
    meetings: [],
    rescheduleRequests: [],
    communicationLogs: [],
    employeeTargets: [],
    fortnightlyReports: [],
    googleAccounts: [],
    googleEventLinks: [],
    riskAssessments: [],
    sipProposals: [],
  };
}
