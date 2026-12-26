import type { Priority } from './crm.ts';

export type MFInvestmentObjective =
  | 'Wealth Creation'
  | 'Retirement Planning'
  | 'Child Education'
  | 'House Purchase'
  | 'Tax Saving'
  | 'Regular Income'
  | 'Capital Preservation'
  | 'Other';

export const MF_INVESTMENT_OBJECTIVES: MFInvestmentObjective[] = [
  'Wealth Creation',
  'Retirement Planning',
  'Child Education',
  'House Purchase',
  'Tax Saving',
  'Regular Income',
  'Capital Preservation',
  'Other',
];

export type MFRiskProfile = 'Conservative' | 'Moderate' | 'Aggressive' | 'Not Assessed';

export const MF_RISK_PROFILES: MFRiskProfile[] = [
  'Conservative',
  'Moderate',
  'Aggressive',
  'Not Assessed',
];

export type MFInvestmentHorizon =
  | 'Below 1 year'
  | '1–3 years'
  | '3–5 years'
  | '5–10 years'
  | 'Above 10 years';

export const MF_INVESTMENT_HORIZONS: MFInvestmentHorizon[] = [
  'Below 1 year',
  '1–3 years',
  '3–5 years',
  '5–10 years',
  'Above 10 years',
];

export type MFInvestmentType = 'SIP' | 'Lump Sum' | 'STP' | 'SWP';

export const MF_INVESTMENT_TYPES: MFInvestmentType[] = ['SIP', 'Lump Sum', 'STP', 'SWP'];

export type MFFundCategory =
  | 'Equity'
  | 'Debt'
  | 'Hybrid'
  | 'Index'
  | 'ELSS'
  | 'Large Cap'
  | 'Mid Cap'
  | 'Small Cap'
  | 'Flexi Cap'
  | 'Multi Cap'
  | 'Liquid'
  | 'Other approved categories';

export const MF_FUND_CATEGORIES: MFFundCategory[] = [
  'Equity',
  'Debt',
  'Hybrid',
  'Index',
  'ELSS',
  'Large Cap',
  'Mid Cap',
  'Small Cap',
  'Flexi Cap',
  'Multi Cap',
  'Liquid',
  'Other approved categories',
];

export type MFRiskometerLevel =
  | 'Low'
  | 'Low to Moderate'
  | 'Moderate'
  | 'Moderately High'
  | 'High'
  | 'Very High';

export const MF_RISKOMETER_LEVELS: MFRiskometerLevel[] = [
  'Low',
  'Low to Moderate',
  'Moderate',
  'Moderately High',
  'High',
  'Very High',
];

export type MFPlanType = 'Direct' | 'Regular';
export type MFOptionType = 'Growth' | 'IDCW';
export type MFFrequency = 'Monthly' | 'Quarterly' | 'Weekly';

export type MFLiquidityRequirement = 'High (T+1 / Instant)' | 'Moderate (1–3 Years)' | 'Low (Long-Term Lock-in OK)';
export type MFInvestmentExperience = 'Beginner (< 1 yr)' | 'Intermediate (1–5 yrs)' | 'Experienced (5+ yrs)';
export type MFIncomeStability = 'High / Stable Salaried' | 'Moderate / Variable Business' | 'Retired / Fixed Income' | 'Irregular';

export const MF_ASSESSMENT_STATUSES = [
  'Assessment Pending',
  'Criteria Completed',
  'Scheme Shortlisted',
  'Advisor Review',
  'Client Approval Pending',
  'Client Approved',
  'Investment Initiated',
  'Investment Completed',
  'Rejected',
  'On Hold',
] as const;

export type MFAssessmentStatus = (typeof MF_ASSESSMENT_STATUSES)[number];

export type MFClientApprovalStatus = 'Pending' | 'Approved' | 'Rejected' | 'On Hold';

export interface MFScheme {
  id: string;
  amcName: string;
  schemeName: string;
  category: MFFundCategory;
  subcategory: string;
  schemeAumCr: number | null; // Scheme AUM in INR Crore
  riskometer: MFRiskometerLevel;
  expenseRatioPct: number | null;
  return1Y: number | null; // Historical % (non-guaranteed)
  return3Y: number | null; // Historical % CAGR (non-guaranteed)
  return5Y: number | null; // Historical % CAGR (non-guaranteed)
  minSipAmount: number;
  minLumpSumAmount: number;
  benchmark: string;
  exitLoad: string;
  lockInPeriod: string; // e.g., 'None' | '3 Years (ELSS Section 80C)'
  planType: MFPlanType;
  optionType: MFOptionType;
  taxBenefit80C?: boolean;
  verifiedSource: string;
  lastUpdatedDate: string; // YYYY-MM-DD
  dataSourceOrigin: 'Verified Demo Catalog' | 'Product Master Sync';
  linkedProductId?: string;
}

export interface MFSchemeAumRangeConfig {
  id: string;
  label: string;
  minCr: number;
  maxCr: number | null;
}

export interface MFSchemeFilterState {
  amcName: string;
  schemeName: string;
  category: string; // 'ALL' | MFFundCategory
  subcategory: string; // 'ALL' | string
  schemeAumRangeId: string; // 'ALL' | 'CUSTOM' | range.id
  customAumMinCr: string;
  customAumMaxCr: string;
  riskometer: string; // 'ALL' | MFRiskometerLevel
  expenseRatioMax: string;
  minReturn1Y: string;
  minReturn3Y: string;
  minReturn5Y: string;
  maxMinSip: string;
  maxMinLumpSum: string;
  benchmark: string;
  exitLoadFilter: 'ALL' | 'NO_EXIT_LOAD' | 'HAS_EXIT_LOAD';
  lockInFilter: 'ALL' | 'NO_LOCKIN' | 'ELSS_3YR' | 'OTHER_LOCKIN';
  planType: 'ALL' | MFPlanType;
  optionType: 'ALL' | MFOptionType;
  onlyTaxSavingElss: boolean;
}

export interface MFSuitabilityWarning {
  id: string;
  severity: 'error' | 'warning' | 'info';
  code: string;
  title: string;
  message: string;
  blocksApproval?: boolean;
}

export interface MFAssessmentHistoryEntry {
  id: string;
  timestamp: string; // ISO
  date: string; // YYYY-MM-DD
  actorId: string;
  actorName: string;
  actorRole: string;
  fromStatus: string;
  toStatus: string;
  action: string;
  remarks: string;
}

export interface MFCriteriaAssessment {
  id: string;
  clientId: string;
  // Client Investment Criteria
  investmentObjective: MFInvestmentObjective;
  customObjectiveNote?: string;
  riskProfile: MFRiskProfile;
  investmentHorizon: MFInvestmentHorizon;
  investmentType: MFInvestmentType;
  expectedInvestmentAmount: number;
  monthlyInvestmentCapacity: number;
  liquidityRequirements: MFLiquidityRequirement;
  investmentExperience: MFInvestmentExperience;
  incomeStability: MFIncomeStability;
  existingFinancialObligations: string;
  expectedReturnAssumptionPct: number; // Strictly non-guaranteed illustration assumption
  // Conditional Investment Type Details
  sipDetails?: {
    amount: number;
    frequency: MFFrequency;
    startDate: string; // YYYY-MM-DD
    durationMonths: number;
  };
  lumpSumDetails?: {
    amount: number;
    proposedDate: string; // YYYY-MM-DD
  };
  swpDetails?: {
    withdrawalAmount: number;
    frequency: MFFrequency;
    startDate: string; // YYYY-MM-DD
  };
  stpDetails?: {
    sourceSchemeId: string;
    sourceSchemeName: string;
    destinationSchemeId: string;
    destinationSchemeName: string;
    transferAmount: number;
    frequency: MFFrequency;
  };
  // Scheme Shortlist & Selection
  shortlistedSchemeIds: string[];
  selectedSchemeId: string;
  selectionRationale: string;
  // Approval & Workflow Tracking
  assignedAdvisorId: string;
  advisorRemarks: string;
  clientApprovalStatus: MFClientApprovalStatus;
  clientApprovalTimestamp?: string;
  approvalStatus: MFAssessmentStatus;
  selectionDate: string; // YYYY-MM-DD
  nextFollowUpDate: string; // YYYY-MM-DD
  followUpPriority?: Priority;
  // CRM Module Links
  linkedGoalId?: string;
  linkedInvestmentId?: string;
  linkedTaskIds?: string[];
  linkedDocumentRef?: string;
  projectedTrailOrFeeNote?: string;
  suitabilityWarningsSnapshot: MFSuitabilityWarning[];
  historyLog: MFAssessmentHistoryEntry[];
  createdAt: string; // YYYY-MM-DD
  updatedAt: string; // YYYY-MM-DD
  createdById: string;
}
