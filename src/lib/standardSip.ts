export interface SipYearRow {
  year: number;
  invested: number;
  returns: number;
  totalValue: number;
}

export interface StandardSipResult {
  mode: 'sip' | 'lumpsum';
  investedAmount: number;
  estimatedReturns: number;
  totalValue: number;
  rows: SipYearRow[];
}

/**
 * Standard Indian SIP & Lumpsum calculator formula matching Google / Groww / ClearTax references.
 * Uses nominal monthly rate i = (annualRatePct / 100) / 12 with beginning-of-month investment (annuity due).
 */
export function calculateStandardSipOrLumpsum(params: {
  mode: 'sip' | 'lumpsum';
  amount: number;
  annualReturnPct: number;
  years: number;
  stepUpPct?: number;
}): StandardSipResult {
  const mode = params.mode;
  const principal = Math.max(0, Number(params.amount) || 0);
  const annualRate = Math.max(0, Math.min(40, Number(params.annualReturnPct) || 0));
  const totalYears = Math.max(1, Math.min(45, Math.round(Number(params.years) || 1)));
  const stepUp = Math.max(0, Math.min(50, Number(params.stepUpPct) || 0));

  const rows: SipYearRow[] = [];

  if (mode === 'lumpsum') {
    const r = annualRate / 100;
    for (let y = 1; y <= totalYears; y += 1) {
      const value = Math.round(principal * Math.pow(1 + r, y));
      const invested = Math.round(principal);
      rows.push({
        year: y,
        invested,
        returns: Math.max(0, value - invested),
        totalValue: value,
      });
    }
    const last = rows[rows.length - 1];
    return {
      mode,
      investedAmount: last.invested,
      estimatedReturns: last.returns,
      totalValue: last.totalValue,
      rows,
    };
  }

  const i = annualRate / 100 / 12;

  if (stepUp === 0) {
    for (let y = 1; y <= totalYears; y += 1) {
      const n = y * 12;
      const invested = Math.round(principal * n);
      const total =
        i > 0
          ? Math.round(principal * ((Math.pow(1 + i, n) - 1) / i) * (1 + i))
          : invested;
      rows.push({
        year: y,
        invested,
        returns: Math.max(0, total - invested),
        totalValue: total,
      });
    }
  } else {
    let monthly = principal;
    let invested = 0;
    let balance = 0;
    for (let y = 1; y <= totalYears; y += 1) {
      for (let m = 1; m <= 12; m += 1) {
        invested += monthly;
        balance = (balance + monthly) * (1 + i);
      }
      const roundedInv = Math.round(invested);
      const roundedBal = Math.round(balance);
      rows.push({
        year: y,
        invested: roundedInv,
        returns: Math.max(0, roundedBal - roundedInv),
        totalValue: roundedBal,
      });
      monthly = monthly * (1 + stepUp / 100);
    }
  }

  const last = rows[rows.length - 1];
  return {
    mode,
    investedAmount: last.invested,
    estimatedReturns: last.returns,
    totalValue: last.totalValue,
    rows,
  };
}
