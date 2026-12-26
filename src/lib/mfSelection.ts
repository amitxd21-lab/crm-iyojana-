import type { Client, Investment, Product } from '../types/crm.ts';
import type {
  MFAssessmentStatus,
  MFCriteriaAssessment,
  MFFundCategory,
  MFRiskProfile,
  MFRiskometerLevel,
  MFScheme,
  MFSchemeAumRangeConfig,
  MFSchemeFilterState,
  MFSuitabilityWarning,
} from '../types/mutualFund.ts';
import { formatDateIN } from './formatters.ts';

export const CATEGORY_SUBCATEGORIES: Record<MFFundCategory, string[]> = {
  Equity: ['Large & Mid Cap', 'Focused Equity', 'Sectoral / Thematic', 'Value / Contra'],
  Debt: ['Corporate Bond', 'Short Duration', 'Dynamic Bond', 'Gilt / Banking & PSU'],
  Hybrid: [
    'Balanced Advantage / Dynamic Asset Allocation',
    'Aggressive Hybrid',
    'Conservative Hybrid',
    'Equity Savings',
  ],
  Index: ['Nifty 50 Index', 'Sensex Index', 'Nifty Next 50 / Midcap Index'],
  ELSS: ['ELSS Tax Saving (Sec 80C)'],
  'Large Cap': ['Large Cap Equity'],
  'Mid Cap': ['Mid Cap Equity'],
  'Small Cap': ['Small Cap Equity'],
  'Flexi Cap': ['Flexi Cap Equity'],
  'Multi Cap': ['Multi Cap Equity'],
  Liquid: ['Liquid Overnight / Money Market'],
  'Other approved categories': ['Commodity / Gold FoF', 'International FoF', 'Arbitrage'],
};

export function createEmptyMfSchemeFilters(): MFSchemeFilterState {
  return {
    amcName: '',
    schemeName: '',
    category: 'ALL',
    subcategory: 'ALL',
    schemeAumRangeId: 'ALL',
    customAumMinCr: '',
    customAumMaxCr: '',
    riskometer: 'ALL',
    expenseRatioMax: '',
    minReturn1Y: '',
    minReturn3Y: '',
    minReturn5Y: '',
    maxMinSip: '',
    maxMinLumpSum: '',
    benchmark: '',
    exitLoadFilter: 'ALL',
    lockInFilter: 'ALL',
    planType: 'ALL',
    optionType: 'ALL',
    onlyTaxSavingElss: false,
  };
}

export function formatSchemeAumCr(aumCr: number | null | undefined): string {
  if (aumCr === null || aumCr === undefined || !Number.isFinite(aumCr)) return 'N/A';
  return `₹${aumCr.toLocaleString('en-IN')} Cr`;
}

export function isSchemeDataOutdated(lastUpdatedDate: string, todayISO: string, maxAgeDays = 90): boolean {
  if (!lastUpdatedDate) return true;
  const parsed = Date.parse(`${lastUpdatedDate}T00:00:00Z`);
  const today = Date.parse(`${todayISO}T00:00:00Z`);
  if (!Number.isFinite(parsed) || !Number.isFinite(today)) return true;
  const ageDays = Math.floor((today - parsed) / 86400000);
  return ageDays > maxAgeDays;
}

export function hasMissingSchemeMetadata(scheme: MFScheme): boolean {
  return (
    !scheme.amcName?.trim() ||
    !scheme.schemeName?.trim() ||
    scheme.schemeAumCr === null ||
    scheme.expenseRatioPct === null ||
    !scheme.benchmark?.trim() ||
    !scheme.verifiedSource?.trim() ||
    !scheme.lastUpdatedDate?.trim()
  );
}

export function matchesSchemeAumRange(
  schemeAumCr: number | null | undefined,
  filters: Pick<MFSchemeFilterState, 'schemeAumRangeId' | 'customAumMinCr' | 'customAumMaxCr'>,
  ranges: MFSchemeAumRangeConfig[]
): boolean {
  if (filters.schemeAumRangeId === 'ALL') return true;
  if (schemeAumCr === null || schemeAumCr === undefined || !Number.isFinite(schemeAumCr)) {
    return false;
  }

  if (filters.schemeAumRangeId === 'CUSTOM') {
    const min = filters.customAumMinCr.trim() !== '' ? Number(filters.customAumMinCr) : null;
    const max = filters.customAumMaxCr.trim() !== '' ? Number(filters.customAumMaxCr) : null;
    if (min !== null && Number.isFinite(min) && schemeAumCr < min) return false;
    if (max !== null && Number.isFinite(max) && schemeAumCr > max) return false;
    return true;
  }

  const bracket = ranges.find((r) => r.id === filters.schemeAumRangeId);
  if (!bracket) return true;
  if (schemeAumCr < bracket.minCr) return false;
  if (bracket.maxCr !== null && schemeAumCr >= bracket.maxCr) return false;
  return true;
}

export function filterMfSchemes(
  schemes: MFScheme[],
  filters: MFSchemeFilterState,
  schemeAumRanges: MFSchemeAumRangeConfig[]
): MFScheme[] {
  const amcQ = filters.amcName.trim().toLowerCase();
  const nameQ = filters.schemeName.trim().toLowerCase();
  const benchQ = filters.benchmark.trim().toLowerCase();

  const expMax = filters.expenseRatioMax.trim() !== '' ? Number(filters.expenseRatioMax) : null;
  const r1Min = filters.minReturn1Y.trim() !== '' ? Number(filters.minReturn1Y) : null;
  const r3Min = filters.minReturn3Y.trim() !== '' ? Number(filters.minReturn3Y) : null;
  const r5Min = filters.minReturn5Y.trim() !== '' ? Number(filters.minReturn5Y) : null;
  const sipMax = filters.maxMinSip.trim() !== '' ? Number(filters.maxMinSip) : null;
  const lumpMax = filters.maxMinLumpSum.trim() !== '' ? Number(filters.maxMinLumpSum) : null;

  return schemes.filter((s) => {
    if (amcQ && !s.amcName.toLowerCase().includes(amcQ)) return false;
    if (nameQ && !s.schemeName.toLowerCase().includes(nameQ)) return false;
    if (filters.category !== 'ALL' && s.category !== filters.category) return false;
    if (filters.subcategory !== 'ALL' && s.subcategory !== filters.subcategory) return false;

    if (!matchesSchemeAumRange(s.schemeAumCr, filters, schemeAumRanges)) return false;

    if (filters.riskometer !== 'ALL' && s.riskometer !== filters.riskometer) return false;
    if (expMax !== null && Number.isFinite(expMax)) {
      if (s.expenseRatioPct === null || s.expenseRatioPct > expMax) return false;
    }
    if (r1Min !== null && Number.isFinite(r1Min)) {
      if (s.return1Y === null || s.return1Y < r1Min) return false;
    }
    if (r3Min !== null && Number.isFinite(r3Min)) {
      if (s.return3Y === null || s.return3Y < r3Min) return false;
    }
    if (r5Min !== null && Number.isFinite(r5Min)) {
      if (s.return5Y === null || s.return5Y < r5Min) return false;
    }
    if (sipMax !== null && Number.isFinite(sipMax) && s.minSipAmount > sipMax) return false;
    if (lumpMax !== null && Number.isFinite(lumpMax) && s.minLumpSumAmount > lumpMax) return false;
    if (benchQ && !s.benchmark.toLowerCase().includes(benchQ)) return false;

    if (filters.exitLoadFilter === 'NO_EXIT_LOAD') {
      if (s.exitLoad.toLowerCase() !== 'nil' && !s.exitLoad.toLowerCase().startsWith('nil')) return false;
    } else if (filters.exitLoadFilter === 'HAS_EXIT_LOAD') {
      if (s.exitLoad.toLowerCase().startsWith('nil')) return false;
    }

    if (filters.lockInFilter === 'NO_LOCKIN' && s.lockInPeriod !== 'None') return false;
    if (filters.lockInFilter === 'ELSS_3YR' && !s.taxBenefit80C && s.category !== 'ELSS') return false;
    if (
      filters.lockInFilter === 'OTHER_LOCKIN' &&
      (s.lockInPeriod === 'None' || s.category === 'ELSS')
    ) {
      return false;
    }

    if (filters.planType !== 'ALL' && s.planType !== filters.planType) return false;
    if (filters.optionType !== 'ALL' && s.optionType !== filters.optionType) return false;
    if (filters.onlyTaxSavingElss && s.category !== 'ELSS' && !s.taxBenefit80C) return false;

    return true;
  });
}

const RISKOMETER_RANK: Record<MFRiskometerLevel, number> = {
  Low: 1,
  'Low to Moderate': 2,
  Moderate: 3,
  'Moderately High': 4,
  High: 5,
  'Very High': 6,
};

export function isRiskConflict(clientRisk: MFRiskProfile, schemeRiskometer: MFRiskometerLevel): boolean {
  const rank = RISKOMETER_RANK[schemeRiskometer];
  if (clientRisk === 'Conservative') return rank >= 4; // Moderately High, High, Very High
  if (clientRisk === 'Moderate') return rank >= 6; // Very High equity/small-cap requires explicit review
  return false;
}

export function evaluateMfSuitabilityWarnings(
  assessment: Pick<
    MFCriteriaAssessment,
    | 'investmentObjective'
    | 'riskProfile'
    | 'investmentHorizon'
    | 'investmentType'
    | 'expectedInvestmentAmount'
    | 'monthlyInvestmentCapacity'
    | 'expectedReturnAssumptionPct'
    | 'sipDetails'
    | 'lumpSumDetails'
    | 'swpDetails'
    | 'stpDetails'
    | 'shortlistedSchemeIds'
    | 'selectedSchemeId'
  >,
  schemesById: Map<string, MFScheme>,
  client: Pick<Client, 'financial' | 'kycDetails' | 'kycStatus'>,
  todayISO: string
): MFSuitabilityWarning[] {
  const warnings: MFSuitabilityWarning[] = [];

  // 1. Risk Profile Assessment Pending Gate
  if (assessment.riskProfile === 'Not Assessed') {
    warnings.push({
      id: 'warn-risk-not-assessed',
      severity: 'error',
      code: 'SUITABILITY_PENDING',
      title: 'Risk Profile Not Assessed',
      message:
        'Client Risk Profile is "Not Assessed". Suitability assessment stays Pending and final Advisor Review / Client Approval / Investment Initiation is blocked until risk profiling is completed.',
      blocksApproval: true,
    });
  } else if (!client.financial.advisorConfirmed && client.financial.riskProfile === 'Not Assessed') {
    warnings.push({
      id: 'warn-risk-unconfirmed',
      severity: 'warning',
      code: 'RISK_ADVISOR_CONFIRM',
      title: 'Confirm Risk Profile in Client Master',
      message:
        'Client Master risk profile is unconfirmed by an advisor; ensure signed Risk Profiling documentation is recorded.',
    });
  }

  // 2. Conditional Investment Type Requirements
  if (assessment.investmentType === 'SIP') {
    const sip = assessment.sipDetails;
    if (!sip || sip.amount <= 0 || !sip.startDate || sip.durationMonths <= 0) {
      warnings.push({
        id: 'warn-sip-incomplete',
        severity: 'error',
        code: 'CONDITIONAL_SIP_INCOMPLETE',
        title: 'Incomplete SIP Parameters',
        message: 'SIP requires SIP amount, frequency, start date, and duration (months).',
        blocksApproval: true,
      });
    } else if (
      assessment.monthlyInvestmentCapacity > 0 &&
      sip.frequency === 'Monthly' &&
      sip.amount > assessment.monthlyInvestmentCapacity
    ) {
      warnings.push({
        id: 'warn-sip-capacity',
        severity: 'warning',
        code: 'CAPACITY_EXCEEDED',
        title: 'SIP Exceeds Monthly Capacity',
        message: `Proposed monthly SIP (₹${sip.amount.toLocaleString('en-IN')}) exceeds stated monthly investment capacity (₹${assessment.monthlyInvestmentCapacity.toLocaleString('en-IN')}).`,
      });
    }
  } else if (assessment.investmentType === 'Lump Sum') {
    const lump = assessment.lumpSumDetails;
    if (!lump || lump.amount <= 0 || !lump.proposedDate) {
      warnings.push({
        id: 'warn-lump-incomplete',
        severity: 'error',
        code: 'CONDITIONAL_LUMP_INCOMPLETE',
        title: 'Incomplete Lump Sum Details',
        message: 'Lump Sum requires investment amount and proposed investment date.',
        blocksApproval: true,
      });
    }
  } else if (assessment.investmentType === 'SWP') {
    const swp = assessment.swpDetails;
    if (!swp || swp.withdrawalAmount <= 0 || !swp.startDate) {
      warnings.push({
        id: 'warn-swp-incomplete',
        severity: 'error',
        code: 'CONDITIONAL_SWP_INCOMPLETE',
        title: 'Incomplete SWP Details',
        message: 'SWP requires withdrawal amount, frequency, and start date.',
        blocksApproval: true,
      });
    }
  } else if (assessment.investmentType === 'STP') {
    const stp = assessment.stpDetails;
    if (
      !stp ||
      !stp.sourceSchemeName.trim() ||
      !stp.destinationSchemeName.trim() ||
      stp.transferAmount <= 0
    ) {
      warnings.push({
        id: 'warn-stp-incomplete',
        severity: 'error',
        code: 'CONDITIONAL_STP_INCOMPLETE',
        title: 'Incomplete STP Details',
        message: 'STP requires source scheme, destination scheme, transfer amount, and frequency.',
        blocksApproval: true,
      });
    } else if (
      stp.sourceSchemeName.trim().toLowerCase() === stp.destinationSchemeName.trim().toLowerCase()
    ) {
      warnings.push({
        id: 'warn-stp-same-scheme',
        severity: 'error',
        code: 'STP_SAME_SCHEME',
        title: 'Invalid STP Source & Destination',
        message: 'STP source scheme and destination scheme must be different schemes.',
        blocksApproval: true,
      });
    }
  }

  // 3. Evaluate Selected & Shortlisted Schemes
  const evaluatedIds = Array.from(
    new Set([
      ...(assessment.selectedSchemeId ? [assessment.selectedSchemeId] : []),
      ...(assessment.shortlistedSchemeIds || []),
    ])
  );

  for (const id of evaluatedIds) {
    const scheme = schemesById.get(id);
    if (!scheme) continue;
    const isPrimary = id === assessment.selectedSchemeId;
    const prefix = isPrimary ? 'Selected scheme' : 'Shortlisted scheme';

    if (
      assessment.riskProfile !== 'Not Assessed' &&
      isRiskConflict(assessment.riskProfile, scheme.riskometer)
    ) {
      warnings.push({
        id: `warn-risk-conflict-${id}`,
        severity: isPrimary ? 'warning' : 'info',
        code: 'RISK_MISMATCH',
        title: `Suitability Review Required (${scheme.schemeName})`,
        message: `${prefix} carries "${scheme.riskometer}" riskometer, which exceeds the client's "${assessment.riskProfile}" risk profile. Document explicit suitability rationale and client acknowledgement.`,
      });
    }

    if (
      (assessment.investmentHorizon === 'Below 1 year' || assessment.investmentHorizon === '1–3 years') &&
      ['Equity', 'Large Cap', 'Mid Cap', 'Small Cap', 'Flexi Cap', 'Multi Cap', 'ELSS', 'Index'].includes(
        scheme.category
      )
    ) {
      warnings.push({
        id: `warn-horizon-conflict-${id}`,
        severity: 'warning',
        code: 'HORIZON_MISMATCH',
        title: `Horizon Mismatch (${scheme.category})`,
        message: `${prefix} (${scheme.schemeName}) is equity-oriented while stated investment horizon is "${assessment.investmentHorizon}".`,
      });
    }

    if (assessment.investmentType === 'SIP' && assessment.sipDetails && assessment.sipDetails.amount > 0) {
      if (assessment.sipDetails.amount < scheme.minSipAmount) {
        warnings.push({
          id: `warn-minsip-${id}`,
          severity: isPrimary ? 'error' : 'warning',
          code: 'BELOW_MIN_SIP',
          title: `Below Minimum SIP (${scheme.schemeName})`,
          message: `Proposed SIP ₹${assessment.sipDetails.amount.toLocaleString('en-IN')} is below scheme minimum SIP ₹${scheme.minSipAmount.toLocaleString('en-IN')}.`,
          blocksApproval: isPrimary,
        });
      }
    }

    if (
      assessment.investmentType === 'Lump Sum' &&
      assessment.lumpSumDetails &&
      assessment.lumpSumDetails.amount > 0 &&
      assessment.lumpSumDetails.amount < scheme.minLumpSumAmount
    ) {
      warnings.push({
        id: `warn-minlump-${id}`,
        severity: isPrimary ? 'error' : 'warning',
        code: 'BELOW_MIN_LUMPSUM',
        title: `Below Minimum Lump Sum (${scheme.schemeName})`,
        message: `Proposed Lump Sum ₹${assessment.lumpSumDetails.amount.toLocaleString('en-IN')} is below scheme minimum ₹${scheme.minLumpSumAmount.toLocaleString('en-IN')}.`,
        blocksApproval: isPrimary,
      });
    }

    if (isSchemeDataOutdated(scheme.lastUpdatedDate, todayISO, 90) || hasMissingSchemeMetadata(scheme)) {
      warnings.push({
        id: `warn-stale-${id}`,
        severity: 'warning',
        code: 'DATA_VERIFICATION_REQUIRED',
        title: `Verify Scheme Data (${scheme.schemeName})`,
        message: `Factsheet data was last updated on ${formatDateIN(scheme.lastUpdatedDate)} (>90 days ago or incomplete metadata). Verify latest AMC SID/Factsheet before final client sign-off.`,
      });
    }
  }

  // 4. Tax Saving (Section 80C / ELSS 3-year lock-in) Rule
  if (assessment.investmentObjective === 'Tax Saving') {
    const primary = assessment.selectedSchemeId ? schemesById.get(assessment.selectedSchemeId) : undefined;
    if (primary && primary.category !== 'ELSS' && !primary.taxBenefit80C) {
      warnings.push({
        id: 'warn-tax-non-elss',
        severity: 'warning',
        code: 'TAX_SAVING_ELSS_CHECK',
        title: 'Tax Saving Objective vs Non-ELSS Scheme',
        message: `Objective is "Tax Saving", but "${primary.schemeName}" (${primary.category}) does not qualify under Section 80C ELSS. Consider filtering ELSS schemes (mandatory 3-year lock-in).`,
      });
    } else {
      warnings.push({
        id: 'info-elss-lockin',
        severity: 'info',
        code: 'ELSS_LOCKIN_DISCLOSURE',
        title: 'ELSS Section 80C Statutory 3-Year Lock-in',
        message:
          'ELSS investments carry a mandatory 3-year lock-in period from each unit allotment date (each SIP installment locks in separately for 3 years).',
      });
    }
  }

  // 5. Expected Return Assumption Non-Guaranteed Disclosure
  if (assessment.expectedReturnAssumptionPct > 15) {
    warnings.push({
      id: 'warn-return-assumption-high',
      severity: 'info',
      code: 'NON_GUARANTEED_ASSUMPTION',
      title: 'High Return Assumption Notice (Non-Guaranteed)',
      message: `Illustrated return assumption (${assessment.expectedReturnAssumptionPct}% p.a.) is strictly non-guaranteed and subject to market risks. Historical returns do not assure future performance.`,
    });
  }

  return warnings;
}

export function canTransitionMfStatus(
  assessment: MFCriteriaAssessment,
  targetStatus: MFAssessmentStatus,
  warnings: MFSuitabilityWarning[]
): { allowed: boolean; reason?: string } {
  const blockingWarning = warnings.find((w) => w.blocksApproval);

  if (targetStatus === 'Advisor Review' || targetStatus === 'Client Approval Pending') {
    if (blockingWarning) {
      return { allowed: false, reason: blockingWarning.message };
    }
    if (!assessment.selectedSchemeId && assessment.shortlistedSchemeIds.length === 0) {
      return {
        allowed: false,
        reason: 'Shortlist or select at least one Mutual Fund scheme before submitting for Advisor Review.',
      };
    }
    if (!assessment.selectionRationale.trim()) {
      return {
        allowed: false,
        reason: 'Selection rationale is required before submitting for Advisor Review.',
      };
    }
  }

  if (targetStatus === 'Client Approved' || targetStatus === 'Investment Initiated' || targetStatus === 'Investment Completed') {
    if (blockingWarning) {
      return { allowed: false, reason: blockingWarning.message };
    }
    if (!assessment.selectedSchemeId) {
      return {
        allowed: false,
        reason: 'A primary Mutual Fund scheme must be selected before recording Client Approval or initiating investment.',
      };
    }
    if (!assessment.selectionRationale.trim()) {
      return {
        allowed: false,
        reason: 'Selection rationale is required before Client Approval.',
      };
    }
  }

  return { allowed: true };
}

/**
 * Derive supplementary Mutual Fund schemes from Product Master so Product Master stays integrated
 * without duplicating product administration.
 */
export function buildSchemesFromProductMaster(products: Product[], todayISO: string): MFScheme[] {
  return products
    .filter((p) => p.isActive && (p.category === 'Mutual Funds' || p.category === 'SIP'))
    .map((p) => ({
      id: `MFS-PRD-${p.id}`,
      amcName: p.provider || 'Approved AMC Partner',
      schemeName: `${p.name} (${p.code})`,
      category: p.riskProfile === 'Conservative' ? 'Debt' : 'Flexi Cap',
      subcategory: p.riskProfile === 'Conservative' ? 'Short Duration' : 'Flexi Cap Equity',
      schemeAumCr: null,
      riskometer:
        p.riskProfile === 'Conservative'
          ? 'Low to Moderate'
          : p.riskProfile === 'Moderate'
          ? 'Moderately High'
          : 'Very High',
      expenseRatioPct: null,
      return1Y: null,
      return3Y: null,
      return5Y: null,
      minSipAmount: p.category === 'SIP' ? Math.max(500, Math.min(5000, p.minInvestment || 500)) : 500,
      minLumpSumAmount: Math.max(500, p.minInvestment || 5000),
      benchmark: 'Verify against AMC SID',
      exitLoad: 'Refer Scheme Information Document',
      lockInPeriod: 'None',
      planType: 'Regular',
      optionType: 'Growth',
      taxBenefit80C: false,
      verifiedSource: `CRM Product Master (${p.code})`,
      lastUpdatedDate: todayISO,
      dataSourceOrigin: 'Product Master Sync',
      linkedProductId: p.id,
    }));
}

export function buildMfComparisonCsvRows(
  schemes: MFScheme[],
  assessment?: MFCriteriaAssessment | null,
  clientName?: string
): Record<string, string | number>[] {
  return schemes.map((s) => ({
    Client: clientName || '',
    AssessmentID: assessment?.id || '',
    SelectedScheme: assessment?.selectedSchemeId === s.id ? 'PRIMARY SELECTED' : 'SHORTLISTED',
    SchemeID: s.id,
    AMC: s.amcName,
    SchemeName: s.schemeName,
    Category: s.category,
    Subcategory: s.subcategory,
    SchemeAUM_Cr: s.schemeAumCr !== null ? s.schemeAumCr : 'N/A',
    Riskometer: s.riskometer,
    Plan: s.planType,
    Option: s.optionType,
    ExpenseRatio_Pct: s.expenseRatioPct !== null ? s.expenseRatioPct : 'N/A',
    HistoricalReturn_1Y_NonGuaranteed: s.return1Y !== null ? `${s.return1Y}%` : 'N/A',
    HistoricalReturn_3Y_NonGuaranteed: s.return3Y !== null ? `${s.return3Y}%` : 'N/A',
    HistoricalReturn_5Y_NonGuaranteed: s.return5Y !== null ? `${s.return5Y}%` : 'N/A',
    MinSIP_INR: s.minSipAmount,
    MinLumpSum_INR: s.minLumpSumAmount,
    Benchmark: s.benchmark,
    ExitLoad: s.exitLoad,
    LockInPeriod: s.lockInPeriod,
    VerifiedSource: s.verifiedSource,
    LastUpdatedDate: formatDateIN(s.lastUpdatedDate),
  }));
}

export function buildInvestmentPayloadFromAssessment(
  assessment: MFCriteriaAssessment,
  scheme: MFScheme,
  client: Client,
  todayISO: string
): Omit<Investment, 'id'> {
  const isSip = assessment.investmentType === 'SIP';
  const isLump = assessment.investmentType === 'Lump Sum';
  const isSwp = assessment.investmentType === 'SWP';
  const isStp = assessment.investmentType === 'STP';

  const amount = isSip
    ? assessment.sipDetails?.amount || assessment.expectedInvestmentAmount || scheme.minSipAmount
    : isLump
    ? assessment.lumpSumDetails?.amount || assessment.expectedInvestmentAmount || scheme.minLumpSumAmount
    : isSwp
    ? assessment.swpDetails?.withdrawalAmount || assessment.expectedInvestmentAmount || 0
    : assessment.stpDetails?.transferAmount || assessment.expectedInvestmentAmount || 0;

  const invDate = isSip
    ? assessment.sipDetails?.startDate || todayISO
    : isLump
    ? assessment.lumpSumDetails?.proposedDate || todayISO
    : isSwp
    ? assessment.swpDetails?.startDate || todayISO
    : todayISO;

  return {
    clientId: client.id,
    productCategory: isSip ? 'SIP' : 'Mutual Funds',
    productName: scheme.schemeName,
    provider: scheme.amcName,
    investmentDate: invDate,
    investedAmount: Math.max(0, amount),
    currentValue: Math.max(0, amount),
    valuationDate: todayISO,
    folioOrPolicyNo: `MF-PROP-${assessment.id}`,
    broughtByEmployeeId: assessment.assignedAdvisorId || client.assignments.primaryRmId,
    transactionStatus: 'Active',
    sipAmount: isSip ? amount : undefined,
    sipFrequency: isSip
      ? assessment.sipDetails?.frequency || 'Monthly'
      : isSwp
      ? assessment.swpDetails?.frequency || 'Monthly'
      : isStp
      ? assessment.stpDetails?.frequency || 'Monthly'
      : 'Single',
    sipStartDate: isSip ? invDate : undefined,
    planCode: `${scheme.planType} · ${scheme.optionType}`,
    notes: `Initiated from MF Selection Assessment ${assessment.id} (${assessment.investmentObjective}, ${assessment.investmentType}). Rationale: ${assessment.selectionRationale}`,
  };
}
