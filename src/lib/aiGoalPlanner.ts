import type {
  AIGoalPlanRecord,
  AIGoalPlanScenario,
  Client,
  GoalCategory,
  GoalDurationTier,
  RiskProfile,
} from '../types/crm.ts';

export interface AIGoalPlanInput {
  clientId: string;
  linkedGoalId?: string;
  linkedFamilyMemberId?: string;
  goalName: string;
  goalType: GoalCategory;
  currentAge: number;
  targetAge: number;
  durationYears?: number;
  presentCost: number;
  inflationPct: number;
  expectedReturnPct: number;
  existingSavings: number;
  monthlyCapacity: number;
  lumpsumAvailable: number;
  liquidityRequirement: AIGoalPlanRecord['liquidityRequirement'];
  dependentsCount: number;
  riskProfile: RiskProfile;
  postRetirementYears?: number;
  currentMonthlyExpenses?: number;
  postRetirementReturnPct?: number;
  postRetirementInflationPct?: number;
}

export interface GoalClassificationMeta {
  tier: GoalDurationTier;
  durationLabel: string;
  illustrativeCategories: string[];
  educationalNote: string;
}

const TIER_CATALOG: Record<GoalDurationTier, { durationLabel: string; categories: string[] }> = {
  'Extra Short Term': {
    durationLabel: '0–1 year',
    categories: ['Liquid Funds', 'Overnight Funds'],
  },
  'Short Term': {
    durationLabel: '1–3 years',
    categories: ['Money Market Funds', 'Short Duration Debt Funds'],
  },
  'Medium Term': {
    durationLabel: '3–7 years',
    categories: ['Conservative Hybrid Funds', 'Balanced Advantage Funds'],
  },
  'Long Term': {
    durationLabel: '7+ years',
    categories: ['Flexi Cap Funds', 'Broad Market Index Funds'],
  },
  Retirement: {
    durationLabel: '15+ years / Retirement',
    categories: ['Diversified Equity Funds', 'Retirement-Oriented Funds'],
  },
};

/**
 * Classifies goals by duration. Explicit Retirement goals are always treated as 'Retirement'
 * so retirement-specific corpus & expense inflation modeling applies regardless of remaining years.
 */
export function classifyGoalByDuration(durationYears: number, goalType: GoalCategory): GoalClassificationMeta {
  const safeYears = Number.isFinite(durationYears) ? Math.max(0, durationYears) : 0;
  let tier: GoalDurationTier;

  if (goalType === 'Retirement Planning' || safeYears >= 15) {
    tier = 'Retirement';
  } else if (safeYears <= 1) {
    tier = 'Extra Short Term';
  } else if (safeYears <= 3) {
    tier = 'Short Term';
  } else if (safeYears <= 7) {
    tier = 'Medium Term';
  } else {
    tier = 'Long Term';
  }

  const meta = TIER_CATALOG[tier];
  return {
    tier,
    durationLabel: meta.durationLabel,
    illustrativeCategories: meta.categories,
    educationalNote:
      'These fund categories are educational starting points only — not automatic investment recommendations. Final scheme suitability depends on risk profile, liquidity needs, and advisor review.',
  };
}

export function clampNonNegative(n: unknown, fallback = 0): number {
  const num = Number(n);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

export function calculateInflationAdjustedTarget(
  presentCost: number,
  inflationPct: number,
  years: number
): number {
  const cost = clampNonNegative(presentCost, 0);
  const inf = Number.isFinite(inflationPct) ? Math.max(0, Math.min(30, inflationPct)) / 100 : 0;
  const yrs = clampNonNegative(years, 0);
  if (cost <= 0) return 0;
  if (yrs <= 0) return Math.round(cost);
  return Math.round(cost * Math.pow(1 + inf, yrs));
}

export function calculateLumpsumFutureValue(
  principal: number,
  annualReturnPct: number,
  years: number
): number {
  const p = clampNonNegative(principal, 0);
  const r = Number.isFinite(annualReturnPct) ? Math.max(-50, Math.min(40, annualReturnPct)) / 100 : 0;
  const yrs = clampNonNegative(years, 0);
  if (p <= 0) return 0;
  if (yrs <= 0 || r === 0) return Math.round(p);
  return Math.round(p * Math.pow(1 + r, yrs));
}

/**
 * Standard end-of-month / beginning-of-month compounding SIP Future Value.
 * Safely handles 0% return and 0 years without NaN or Infinity.
 */
export function calculateSipFutureValue(
  monthlySip: number,
  annualReturnPct: number,
  years: number
): number {
  const pmt = clampNonNegative(monthlySip, 0);
  const yrs = clampNonNegative(years, 0);
  const months = Math.round(yrs * 12);
  if (pmt <= 0 || months <= 0) return 0;

  const monthlyRate = Number.isFinite(annualReturnPct) ? annualReturnPct / 100 / 12 : 0;
  if (Math.abs(monthlyRate) < 1e-9) {
    return Math.round(pmt * months);
  }
  const factor = ((Math.pow(1 + monthlyRate, months) - 1) / monthlyRate) * (1 + monthlyRate);
  return Math.round(pmt * factor);
}

/**
 * Required monthly SIP to bridge a target shortfall over `years`.
 * Safely handles 0% return and immediate (<1 month) horizons.
 */
export function calculateRequiredMonthlySip(
  targetGapToFund: number,
  annualReturnPct: number,
  years: number
): number {
  const gap = clampNonNegative(targetGapToFund, 0);
  if (gap <= 0) return 0;
  const months = Math.max(1, Math.round(clampNonNegative(years, 0) * 12));
  const monthlyRate = Number.isFinite(annualReturnPct) ? annualReturnPct / 100 / 12 : 0;
  if (Math.abs(monthlyRate) < 1e-9) {
    return Math.ceil(gap / months);
  }
  const factor = ((Math.pow(1 + monthlyRate, months) - 1) / monthlyRate) * (1 + monthlyRate);
  if (!Number.isFinite(factor) || factor <= 0) return Math.ceil(gap / months);
  return Math.ceil(gap / factor);
}

/**
 * Computes inflation-adjusted monthly expense at retirement and required retirement corpus
 * using real-return annuity present value across `postRetirementYears`.
 */
export function calculateRetirementCorpus(params: {
  currentMonthlyExpenses: number;
  yearsToRetirement: number;
  preRetirementInflationPct: number;
  postRetirementYears: number;
  postRetirementReturnPct: number;
  postRetirementInflationPct: number;
}): {
  monthlyExpenseAtRetirement: number;
  annualExpenseAtRetirement: number;
  requiredCorpus: number;
} {
  const currMonthly = clampNonNegative(params.currentMonthlyExpenses, 0);
  const yrsToRet = clampNonNegative(params.yearsToRetirement, 0);
  const preInf = clampNonNegative(params.preRetirementInflationPct, 6) / 100;
  const postYears = Math.max(1, Math.round(clampNonNegative(params.postRetirementYears, 25)));
  const postRet = clampNonNegative(params.postRetirementReturnPct, 7.5) / 100;
  const postInf = clampNonNegative(params.postRetirementInflationPct, 5.5) / 100;

  const monthlyAtRet = Math.round(currMonthly * Math.pow(1 + preInf, yrsToRet));
  const annualAtRet = monthlyAtRet * 12;
  if (annualAtRet <= 0) {
    return { monthlyExpenseAtRetirement: 0, annualExpenseAtRetirement: 0, requiredCorpus: 0 };
  }

  const realRate = (1 + postRet) / (1 + postInf) - 1;
  if (Math.abs(realRate) < 1e-6) {
    return {
      monthlyExpenseAtRetirement: monthlyAtRet,
      annualExpenseAtRetirement: annualAtRet,
      requiredCorpus: Math.round(annualAtRet * postYears),
    };
  }

  // Growing annuity PV (payments at start of each retirement year)
  const pvFactor = ((1 - Math.pow(1 + realRate, -postYears)) / realRate) * (1 + realRate);
  return {
    monthlyExpenseAtRetirement: monthlyAtRet,
    annualExpenseAtRetirement: annualAtRet,
    requiredCorpus: Math.round(Math.max(annualAtRet, annualAtRet * pvFactor)),
  };
}

export function evaluateGoalSuitabilityWarnings(params: {
  tier: GoalDurationTier;
  durationYears: number;
  riskProfile: RiskProfile;
  liquidityRequirement: AIGoalPlanRecord['liquidityRequirement'];
  dependentsCount: number;
  expectedReturnPct: number;
  inflationPct: number;
  monthlyCapacity: number;
  requiredMonthlySip: number;
  client?: Client;
}): string[] {
  const warnings: string[] = [];

  if (params.riskProfile === 'Not Assessed') {
    warnings.push(
      'Client Risk Profile is "Not Assessed" — complete risk profiling and advisor confirmation before selecting growth/equity categories.'
    );
  }
  if (params.riskProfile === 'Conservative' && (params.tier === 'Long Term' || params.tier === 'Retirement')) {
    warnings.push(
      'Conservative risk appetite conflicts with equity-oriented long-term categories; advisor must document client risk tolerance or favor hybrid/debt allocation.'
    );
  }
  if (params.liquidityRequirement === 'High (Within 1 yr)' && params.durationYears > 1) {
    warnings.push(
      'High liquidity requirement (within 1 year) noted: keep emergency/near-term reserves in Liquid/Overnight instruments rather than volatile assets.'
    );
  }
  if (params.dependentsCount >= 2 && params.client && (params.client.financial?.emergencyFundMonths ?? 0) < 6) {
    warnings.push(
      `Client supports ${params.dependentsCount} dependent(s): confirm 6+ months emergency reserve and term/health cover alongside this investment goal.`
    );
  }
  if (params.expectedReturnPct > 15) {
    warnings.push(
      `Expected return assumption (${params.expectedReturnPct}% p.a.) is aggressive and non-guaranteed; review Conservative scenario (${Math.max(
        4,
        params.expectedReturnPct - 3
      ).toFixed(1)}%) with client.`
    );
  }
  if (params.inflationPct < 4 && params.durationYears >= 5) {
    warnings.push(
      `Low inflation assumption (${params.inflationPct}%) over ${params.durationYears} yrs may understate future cost; Indian education/medical inflation often ranges 6%–9%.`
    );
  }
  if (params.requiredMonthlySip > params.monthlyCapacity && params.monthlyCapacity > 0) {
    const gapSip = params.requiredMonthlySip - params.monthlyCapacity;
    warnings.push(
      `Monthly capacity shortfall of ₹${gapSip.toLocaleString('en-IN')}/mo against required SIP — consider extending horizon, adding lumpsum, or annual SIP step-up.`
    );
  }

  return warnings;
}

export function computeAIGoalPlan(
  input: AIGoalPlanInput,
  client?: Client
): Omit<AIGoalPlanRecord, 'id' | 'advisorApproved' | 'createdById' | 'createdAt' | 'updatedAt'> {
  const currentAge = Math.max(0, Math.min(100, Math.round(clampNonNegative(input.currentAge, 30))));
  const rawDuration =
    input.durationYears !== undefined
      ? clampNonNegative(input.durationYears, 0)
      : Math.max(0, clampNonNegative(input.targetAge, currentAge) - currentAge);
  const durationYears = Math.max(0, Number(rawDuration.toFixed(1)));
  const targetAge = Math.max(currentAge, Math.round(currentAge + durationYears));

  const inflationPct = Number(clampNonNegative(input.inflationPct, 6).toFixed(2));
  const expectedReturnPct = Number(clampNonNegative(input.expectedReturnPct, 10).toFixed(2));
  const existingSavings = Math.round(clampNonNegative(input.existingSavings, 0));
  const lumpsumAvailable = Math.round(clampNonNegative(input.lumpsumAvailable, 0));
  const monthlyCapacity = Math.round(clampNonNegative(input.monthlyCapacity, 0));
  const presentCost = Math.round(clampNonNegative(input.presentCost, 0));
  const dependentsCount = Math.max(0, Math.round(clampNonNegative(input.dependentsCount, 0)));

  const classification = classifyGoalByDuration(durationYears, input.goalType);
  const isRetirementGoal = input.goalType === 'Retirement Planning' || classification.tier === 'Retirement';

  let inflationAdjustedTarget = calculateInflationAdjustedTarget(presentCost, inflationPct, durationYears);
  let retirementSummaryNote = '';

  if (input.goalType === 'Retirement Planning' && clampNonNegative(input.currentMonthlyExpenses, 0) > 0) {
    const retCalc = calculateRetirementCorpus({
      currentMonthlyExpenses: clampNonNegative(input.currentMonthlyExpenses, 0),
      yearsToRetirement: durationYears,
      preRetirementInflationPct: inflationPct,
      postRetirementYears: clampNonNegative(input.postRetirementYears, 25),
      postRetirementReturnPct: clampNonNegative(input.postRetirementReturnPct, 7.5),
      postRetirementInflationPct: clampNonNegative(input.postRetirementInflationPct, 5.5),
    });
    if (retCalc.requiredCorpus > 0) {
      inflationAdjustedTarget = retCalc.requiredCorpus;
      retirementSummaryNote = `At retirement (age ${targetAge}), inflation-adjusted monthly expenses are estimated at ₹${retCalc.monthlyExpenseAtRetirement.toLocaleString(
        'en-IN'
      )}/mo requiring a retirement corpus of ₹${retCalc.requiredCorpus.toLocaleString('en-IN')} over ${
        input.postRetirementYears || 25
      } post-retirement years.`;
    }
  }

  const totalExistingCapital = existingSavings + lumpsumAvailable;
  const projectedExistingValue = calculateLumpsumFutureValue(
    totalExistingCapital,
    expectedReturnPct,
    durationYears
  );
  const projectedMonthlySipValue = calculateSipFutureValue(monthlyCapacity, expectedReturnPct, durationYears);
  const projectedTotalValue = projectedExistingValue + projectedMonthlySipValue;

  const remainingAfterExisting = Math.max(0, inflationAdjustedTarget - projectedExistingValue);
  const requiredMonthlySip = calculateRequiredMonthlySip(
    remainingAfterExisting,
    expectedReturnPct,
    durationYears
  );
  const investmentGap = Math.max(0, inflationAdjustedTarget - projectedTotalValue);
  const goalCompletionPct =
    inflationAdjustedTarget > 0
      ? Math.min(100, Math.round((projectedTotalValue / inflationAdjustedTarget) * 1000) / 10)
      : 100;

  const scenarioRates: Array<{ label: AIGoalPlanScenario['label']; rate: number }> = [
    { label: 'Conservative', rate: Math.max(0, Number((expectedReturnPct - 2.5).toFixed(2))) },
    { label: 'Moderate', rate: expectedReturnPct },
    { label: 'Optimistic', rate: Math.min(25, Number((expectedReturnPct + 2.5).toFixed(2))) },
  ];

  const scenarios: AIGoalPlanScenario[] = scenarioRates.map((sc) => {
    const scExisting = calculateLumpsumFutureValue(totalExistingCapital, sc.rate, durationYears);
    const scSip = calculateSipFutureValue(monthlyCapacity, sc.rate, durationYears);
    const scCorpus = scExisting + scSip;
    const scReqSip = calculateRequiredMonthlySip(
      Math.max(0, inflationAdjustedTarget - scExisting),
      sc.rate,
      durationYears
    );
    return {
      label: sc.label,
      expectedReturnPct: sc.rate,
      projectedCorpus: scCorpus,
      requiredMonthlySip: scReqSip,
      shortfallOrSurplus: scCorpus - inflationAdjustedTarget,
    };
  });

  // Suitability-adjusted educational category pairing (deterministic guardrails)
  let illustrativeCategories = [...classification.illustrativeCategories];
  if (input.riskProfile === 'Conservative' && (classification.tier === 'Long Term' || classification.tier === 'Retirement')) {
    illustrativeCategories = ['Conservative Hybrid Funds', 'Short Duration Debt Funds'];
  } else if (input.liquidityRequirement === 'High (Within 1 yr)') {
    illustrativeCategories = ['Liquid Funds', 'Overnight Funds'];
  }

  const suitabilityWarnings = evaluateGoalSuitabilityWarnings({
    tier: classification.tier,
    durationYears,
    riskProfile: input.riskProfile,
    liquidityRequirement: input.liquidityRequirement,
    dependentsCount,
    expectedReturnPct,
    inflationPct,
    monthlyCapacity,
    requiredMonthlySip,
    client,
  });

  const assumptionCheckNotes = [
    `Horizon classified as "${classification.tier}" (${classification.durationLabel}) for ${durationYears} year(s).`,
    `Inflation rate ${inflationPct}% p.a. and non-guaranteed expected return ${expectedReturnPct}% p.a. applied deterministically.`,
    ...suitabilityWarnings,
  ];

  const aiExplanation = [
    `For "${input.goalName}" (${input.goalType}, ${durationYears} yr horizon), the inflation-adjusted target corpus is ₹${inflationAdjustedTarget.toLocaleString(
      'en-IN'
    )}.`,
    retirementSummaryNote,
    `Existing savings plus available lumpsum (₹${totalExistingCapital.toLocaleString(
      'en-IN'
    )}) are projected to grow to ₹${projectedExistingValue.toLocaleString(
      'en-IN'
    )}, and your ₹${monthlyCapacity.toLocaleString(
      'en-IN'
    )}/mo SIP capacity builds ₹${projectedMonthlySipValue.toLocaleString(
      'en-IN'
    )} (${goalCompletionPct}% projected goal funding).`,
    investmentGap > 0
      ? `There is an estimated funding gap of ₹${investmentGap.toLocaleString(
          'en-IN'
        )}; closing it requires a monthly SIP of ₹${requiredMonthlySip.toLocaleString(
          'en-IN'
        )} (educational starting categories: ${illustrativeCategories.join(' / ')}).`
      : `Current commitments cover the projected target corpus under the ${expectedReturnPct}% p.a. non-guaranteed assumption.`,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    clientId: input.clientId,
    linkedGoalId: input.linkedGoalId,
    linkedFamilyMemberId: input.linkedFamilyMemberId,
    goalName: input.goalName.trim() || `${input.goalType} Plan`,
    goalType: input.goalType,
    goalTier: classification.tier,
    isRetirementGoal,
    currentAge,
    targetAge,
    durationYears,
    presentCost,
    inflationPct,
    expectedReturnPct,
    existingSavings,
    monthlyCapacity,
    lumpsumAvailable,
    liquidityRequirement: input.liquidityRequirement,
    dependentsCount,
    riskProfile: input.riskProfile,
    postRetirementYears: input.postRetirementYears,
    currentMonthlyExpenses: input.currentMonthlyExpenses,
    postRetirementReturnPct: input.postRetirementReturnPct,
    postRetirementInflationPct: input.postRetirementInflationPct,
    inflationAdjustedTarget,
    projectedExistingValue,
    projectedMonthlySipValue,
    projectedTotalValue,
    requiredMonthlySip,
    investmentGap,
    goalCompletionPct,
    scenarios,
    illustrativeCategories,
    suitabilityWarnings,
    aiExplanation,
    assumptionCheckNotes,
  };
}
