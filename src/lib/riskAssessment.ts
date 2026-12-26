import type { RiskAssessmentFactorAnswer, RiskProfile } from '../types/crm.ts';

export interface RiskFactorOption {
  id: string;
  label: string;
  score: number;
  hint: string;
}

export interface RiskFactorQuestion {
  id: string;
  title: string;
  description: string;
  options: RiskFactorOption[];
}

export const RISK_ASSESSMENT_QUESTIONS: RiskFactorQuestion[] = [
  {
    id: 'experience',
    title: '1. Investment Experience',
    description: 'Familiarity with market-linked financial products (equity, debt, hybrid mutual funds, etc.).',
    options: [
      { id: 'exp_none', label: 'Beginner / Savings & FD only', score: 1, hint: 'Limited exposure to market fluctuations.' },
      { id: 'exp_basic', label: 'Basic (1–3 yrs in MF / SIP)', score: 2, hint: 'Understands basic SIP compounding and volatility.' },
      { id: 'exp_moderate', label: 'Intermediate (3–7 yrs diversified)', score: 3, hint: 'Experienced across equity and debt cycles.' },
      { id: 'exp_high', label: 'Experienced (7+ yrs across cycles)', score: 4, hint: 'Comfortable navigating multi-year market drawdowns.' },
    ],
  },
  {
    id: 'objective',
    title: '2. Primary Investment Objective',
    description: 'Main outcome expected from this investment portfolio.',
    options: [
      { id: 'obj_preserve', label: 'Capital preservation & stability', score: 1, hint: 'Prioritizes protecting principal over higher returns.' },
      { id: 'obj_income', label: 'Regular income with mild growth', score: 2, hint: 'Balances steady cash flows with moderate upside.' },
      { id: 'obj_balanced', label: 'Balanced wealth accumulation', score: 3, hint: 'Targets inflation-beating growth with controlled risk.' },
      { id: 'obj_growth', label: 'Long-term aggressive wealth creation', score: 4, hint: 'Accepts short-term volatility for higher compounding potential.' },
    ],
  },
  {
    id: 'horizon',
    title: '3. Investment Time Horizon',
    description: 'Duration before the client expects to redeem the majority of this corpus.',
    options: [
      { id: 'hor_short', label: 'Under 3 years', score: 1, hint: 'Short horizon favours capital stability.' },
      { id: 'hor_med', label: '3 to 5 years', score: 2, hint: 'Moderate window suited to balanced risk.' },
      { id: 'hor_long', label: '5 to 10 years', score: 3, hint: 'Longer horizon helps smooth market cycles.' },
      { id: 'hor_vlong', label: 'Above 10 years', score: 4, hint: 'Extended compounding window absorbs interim volatility.' },
    ],
  },
  {
    id: 'fluctuation',
    title: '4. Market Fluctuation Tolerance',
    description: 'Likely reaction if the portfolio drops 15–20% temporarily during a market correction.',
    options: [
      { id: 'flu_exit', label: 'Exit immediately to avoid further loss', score: 1, hint: 'Low comfort with temporary paper losses.' },
      { id: 'flu_reduce', label: 'Reduce exposure & shift to safer assets', score: 2, hint: 'Prefers limiting downside volatility.' },
      { id: 'flu_hold', label: 'Stay invested and wait for recovery', score: 3, hint: 'Disciplined approach through normal cycles.' },
      { id: 'flu_add', label: 'Top up / continue SIPs at lower valuations', score: 4, hint: 'Strong conviction and volatility resilience.' },
    ],
  },
  {
    id: 'liquidity',
    title: '5. Liquidity Requirements',
    description: 'Likelihood of needing unexpected cash withdrawals from this investment.',
    options: [
      { id: 'liq_high', label: 'High — may need funds within 1 year', score: 1, hint: 'Requires liquid, low-volatility holdings.' },
      { id: 'liq_med', label: 'Moderate — partial need in 1–3 years', score: 2, hint: 'Keep a dedicated liquidity buffer.' },
      { id: 'liq_low', label: 'Low — emergency fund already in place', score: 3, hint: 'Most capital can stay invested longer.' },
      { id: 'liq_minimal', label: 'Minimal — surplus capital for 7+ years', score: 4, hint: 'No near-term redemption pressure.' },
    ],
  },
  {
    id: 'commitments',
    title: '6. Existing Financial Commitments',
    description: 'Share of monthly income tied up in EMIs, rent, dependants, or fixed obligations.',
    options: [
      { id: 'com_heavy', label: 'Very high (>60% of income committed)', score: 1, hint: 'Limited cushion to absorb income or market shocks.' },
      { id: 'com_mod', label: 'Moderate-high (40%–60% committed)', score: 2, hint: 'Requires prudent balance between debt and equity.' },
      { id: 'com_light', label: 'Manageable (20%–40% committed)', score: 3, hint: 'Healthy monthly surplus and risk cushion.' },
      { id: 'com_minimal', label: 'Minimal (<20% committed, strong reserves)', score: 4, hint: 'Strong financial capacity for long-term risk.' },
    ],
  },
];

export interface RiskScoringResult {
  answers: RiskAssessmentFactorAnswer[];
  totalScore: number;
  maxScore: number;
  category: Exclude<RiskProfile, 'Not Assessed'>;
  rationale: string;
  illustrativeAllocation: {
    equityPct: number;
    debtPct: number;
    liquidPct: number;
  };
}

/**
 * Deterministic 6-factor scoring (6–24 points):
 * - 6–11  => Conservative
 * - 12–17 => Moderate
 * - 18–24 => Aggressive
 * Includes a liquidity safety guard: if horizon is < 3 yrs AND liquidity need is high,
 * caps recommendation at Conservative with an explicit note.
 */
export function calculateRiskAssessment(
  selectedOptionByFactor: Record<string, string>
): RiskScoringResult {
  const answers: RiskAssessmentFactorAnswer[] = [];
  let totalScore = 0;
  let maxScore = 0;

  for (const q of RISK_ASSESSMENT_QUESTIONS) {
    const chosenId = selectedOptionByFactor[q.id];
    const opt = q.options.find((o) => o.id === chosenId) || q.options[1]; // default moderate-safe if missing
    const qMax = Math.max(...q.options.map((o) => o.score));
    answers.push({
      factorId: q.id,
      label: q.title.replace(/^\d+\.\s*/, ''),
      selectedOptionId: opt.id,
      selectedLabel: opt.label,
      score: opt.score,
      maxScore: qMax,
    });
    totalScore += opt.score;
    maxScore += qMax;
  }

  let category: Exclude<RiskProfile, 'Not Assessed'>;
  if (totalScore <= 11) {
    category = 'Conservative';
  } else if (totalScore <= 17) {
    category = 'Moderate';
  } else {
    category = 'Aggressive';
  }

  const horizonId = selectedOptionByFactor.horizon;
  const liquidityId = selectedOptionByFactor.liquidity;
  const safetyCapped = horizonId === 'hor_short' && liquidityId === 'liq_high' && category !== 'Conservative';
  if (safetyCapped) {
    category = 'Conservative';
  }

  const illustrativeAllocation =
    category === 'Conservative'
      ? { equityPct: 20, debtPct: 60, liquidPct: 20 }
      : category === 'Moderate'
      ? { equityPct: 55, debtPct: 35, liquidPct: 10 }
      : { equityPct: 80, debtPct: 15, liquidPct: 5 };

  const rationale = safetyCapped
    ? `Scored ${totalScore}/${maxScore}, capped at Conservative because short time horizon (<3 years) combined with high liquidity needs requires prioritizing capital stability over equity volatility.`
    : category === 'Conservative'
    ? `Scored ${totalScore}/${maxScore} (Conservative band: 6–11). Focus on capital preservation, low-volatility debt/hybrid funds, and maintaining ample liquidity.`
    : category === 'Moderate'
    ? `Scored ${totalScore}/${maxScore} (Moderate band: 12–17). A balanced blend of diversified equity and stability-oriented debt helps pursue inflation-beating growth with moderated drawdowns.`
    : `Scored ${totalScore}/${maxScore} (Aggressive band: 18–24). Suitable for long-term wealth creation with higher equity orientation, assuming emergency reserves remain intact.`;

  return {
    answers,
    totalScore,
    maxScore,
    category,
    rationale,
    illustrativeAllocation,
  };
}
