import type { RiskProfile, SIPProposalScenario } from '../types/crm.ts';

export interface SipSimulationYearPoint {
  year: string;
  yearNum: number;
  monthlySip: number;
  annualContribution: number;
  invested: number;
  projectedValue: number;
  wealthGain: number;
}

export interface SipSimulationInput {
  lumpsum: number;
  monthlyBudget: number;
  stepUpPct: number;
  durationYears: number;
  expectedReturnPct: number;
  targetCorpus: number;
}

export function simulateSipTrajectory(input: SipSimulationInput) {
  const initial = Math.max(0, Number(input.lumpsum) || 0);
  const baseSip = Math.max(0, Number(input.monthlyBudget) || 0);
  const stepUp = Math.max(0, Math.min(35, Number(input.stepUpPct) || 0)) / 100;
  const years = Math.max(1, Math.min(40, Math.round(Number(input.durationYears) || 10)));
  const annualRate = Math.max(1, Math.min(30, Number(input.expectedReturnPct) || 11)) / 100;
  // Standard Indian SIP formula (matches Google / Groww / ClearTax / SIP Calculator)
  const monthlyRate = annualRate / 12;
  const target = Math.max(0, Number(input.targetCorpus) || 0);

  let balance = initial;
  let totalInvested = initial;
  let currentSip = baseSip;

  const chartData: SipSimulationYearPoint[] = [
    {
      year: 'Start',
      yearNum: 0,
      monthlySip: Math.round(baseSip),
      annualContribution: Math.round(initial),
      invested: Math.round(initial),
      projectedValue: Math.round(initial),
      wealthGain: 0,
    },
  ];

  for (let yr = 1; yr <= years; yr += 1) {
    for (let m = 0; m < 12; m += 1) {
      balance = (balance + currentSip) * (1 + monthlyRate);
      totalInvested += currentSip;
    }
    chartData.push({
      year: `Yr ${yr}`,
      yearNum: yr,
      monthlySip: Math.round(currentSip),
      annualContribution: Math.round(currentSip * 12),
      invested: Math.round(totalInvested),
      projectedValue: Math.round(balance),
      wealthGain: Math.round(balance - totalInvested),
    });
    currentSip = currentSip * (1 + stepUp);
  }

  const finalValue = Math.round(balance);
  const finalInvested = Math.round(totalInvested);
  const wealthGain = finalValue - finalInvested;
  const gapOrSurplus = finalValue - target;
  const targetAchievedPct = target > 0 ? (finalValue / target) * 100 : 100;

  const months = years * 12;
  const fvLumpsum = initial * Math.pow(1 + monthlyRate, months);
  const remainingTarget = Math.max(0, target - fvLumpsum);
  const annuityFactor =
    monthlyRate > 0
      ? ((Math.pow(1 + monthlyRate, months) - 1) / monthlyRate) * (1 + monthlyRate)
      : months;
  const requiredFlatSip = annuityFactor > 0 ? Math.round(remainingTarget / annuityFactor) : 0;

  return {
    chartData,
    finalValue,
    finalInvested,
    wealthGain,
    gapOrSurplus,
    targetAchievedPct,
    requiredFlatSip,
    target,
    years,
  };
}

export function getIllustrativeReturnForRisk(riskProfile: RiskProfile): {
  defaultReturnPct: number;
  conservativePct: number;
  moderatePct: number;
  optimisticPct: number;
} {
  if (riskProfile === 'Conservative') {
    return { defaultReturnPct: 7.5, conservativePct: 6, moderatePct: 7.5, optimisticPct: 9 };
  }
  if (riskProfile === 'Aggressive') {
    return { defaultReturnPct: 12.5, conservativePct: 10, moderatePct: 12.5, optimisticPct: 15 };
  }
  return { defaultReturnPct: 10.5, conservativePct: 8.5, moderatePct: 10.5, optimisticPct: 12.5 };
}

/**
 * Generates 3 clearly illustrative, non-guaranteed scenarios anchored to the client's risk appetite.
 */
export function buildSipProposalScenarios(
  input: Omit<SipSimulationInput, 'expectedReturnPct'>,
  riskProfile: RiskProfile
): SIPProposalScenario[] {
  const rates = getIllustrativeReturnForRisk(riskProfile);
  const defs: Array<{ label: SIPProposalScenario['label']; pct: number }> = [
    { label: 'Conservative', pct: rates.conservativePct },
    { label: 'Moderate', pct: rates.moderatePct },
    { label: 'Optimistic', pct: rates.optimisticPct },
  ];

  return defs.map((d) => {
    const sim = simulateSipTrajectory({ ...input, expectedReturnPct: d.pct });
    return {
      label: d.label,
      annualReturnPct: d.pct,
      finalValue: sim.finalValue,
      totalInvested: sim.finalInvested,
      wealthGain: sim.wealthGain,
      requiredFlatSip: sim.requiredFlatSip,
    };
  });
}

export const NON_GUARANTEED_DISCLAIMER =
  'Illustrative projections only — Mutual fund & market-linked investments are subject to market risks. Returns are NOT guaranteed.';
