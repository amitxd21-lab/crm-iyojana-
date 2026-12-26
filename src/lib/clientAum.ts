import type {
  AumRangeConfig,
  Client,
  ClientReview,
  Employee,
  Investment,
  OrganizationSettings,
  ProductCategory,
  TaskItem,
} from '../types/crm.ts';
import { calculateAge } from './validators.ts';
import { DEFAULT_AUM_RANGES, DEFAULT_RM_COLORS } from './migrations.ts';

export interface ClientAumMetrics {
  clientId: string;
  holdingCount: number;
  investedAmount: number;
  netInvestmentAmount: number;
  currentAum: number | null; // null = missing/unavailable valuation; 0 = no investment
  absoluteGainLoss: number | null;
  absoluteRoiPct: number | null;
  xirrPct: number | null;
  displayRoiPct: number | null;
  returnMethod: 'XIRR' | 'Absolute ROI' | 'N/A';
  hasNoInvestments: boolean;
  hasMissingAum: boolean;
  lastValuationDate: string | null;
  lastReviewDate: string | null;
  lastInteractionDate: string | null;
  nextFollowUpDate: string | null;
  isDueForReview: boolean;
  age: number | null;
  productCategories: ProductCategory[];
  aumRank: number | null; // 1-based global rank among active clients with valid AUM > 0
}

export type ClientSortOption =
  | 'aum_desc'
  | 'aum_asc'
  | 'invested_desc'
  | 'gain_desc'
  | 'loss_desc'
  | 'roi_desc'
  | 'recent_desc'
  | 'review_asc'
  | 'name_asc'
  | 'id_asc';

export type ClientQuickFilter =
  | 'NONE'
  | 'TOP_10_AUM'
  | 'TOP_25_AUM'
  | 'TOP_50_AUM'
  | 'NEGATIVE_RETURNS'
  | 'NO_INVESTMENTS'
  | 'HIGH_VALUE'
  | 'DUE_FOR_REVIEW';

export interface ClientAdvancedFilters {
  search: string;
  clientName: string;
  clientId: string;
  mobile: string;
  email: string;
  aumRangeId: string; // 'ALL' | 'CUSTOM' | AumRangeConfig.id
  customAumMin: string;
  customAumMax: string;
  investedMin: string;
  investedMax: string;
  roiMin: string;
  roiMax: string;
  ageMin: string;
  ageMax: string;
  rmId: string; // 'ALL' | '' (Unassigned) | employeeId
  segment: string; // 'ALL' | 'Retail' | 'HNI' | 'Ultra HNI'
  activeBand: 'ALL' | 'ACTIVE_ONLY' | 'INACTIVE_ONLY';
  clientStatus: string; // 'ALL' | ClientStatus
  productCategory: string; // 'ALL' | ProductCategory
  kycStatus: string;
  accountOpeningStatus: string;
  clientType: string;
  nomineeStatus: string;
  familyGroupId: string;
  joiningDateFrom: string;
  joiningDateTo: string;
  lastInteractionFrom: string;
  lastInteractionTo: string;
  nextReviewFrom: string;
  nextReviewTo: string;
  quickFilter: ClientQuickFilter;
  showArchived: boolean;
}

export function createDefaultClientFilters(): ClientAdvancedFilters {
  return {
    search: '',
    clientName: '',
    clientId: '',
    mobile: '',
    email: '',
    aumRangeId: 'ALL',
    customAumMin: '',
    customAumMax: '',
    investedMin: '',
    investedMax: '',
    roiMin: '',
    roiMax: '',
    ageMin: '',
    ageMax: '',
    rmId: 'ALL',
    segment: 'ALL',
    activeBand: 'ALL',
    clientStatus: 'ALL',
    productCategory: 'ALL',
    kycStatus: 'ALL',
    accountOpeningStatus: 'ALL',
    clientType: 'ALL',
    nomineeStatus: 'ALL',
    familyGroupId: 'ALL',
    joiningDateFrom: '',
    joiningDateTo: '',
    lastInteractionFrom: '',
    lastInteractionTo: '',
    nextReviewFrom: '',
    nextReviewTo: '',
    quickFilter: 'NONE',
    showArchived: false,
  };
}

export function countActiveClientFilters(f: ClientAdvancedFilters): number {
  let count = 0;
  if (f.search.trim()) count += 1;
  if (f.clientName.trim()) count += 1;
  if (f.clientId.trim()) count += 1;
  if (f.mobile.trim()) count += 1;
  if (f.email.trim()) count += 1;
  if (f.aumRangeId !== 'ALL') count += 1;
  if (f.investedMin.trim() || f.investedMax.trim()) count += 1;
  if (f.roiMin.trim() || f.roiMax.trim()) count += 1;
  if (f.ageMin.trim() || f.ageMax.trim()) count += 1;
  if (f.rmId !== 'ALL') count += 1;
  if (f.segment !== 'ALL') count += 1;
  if (f.activeBand !== 'ALL') count += 1;
  if (f.clientStatus !== 'ALL') count += 1;
  if (f.productCategory !== 'ALL') count += 1;
  if (f.kycStatus !== 'ALL') count += 1;
  if (f.accountOpeningStatus !== 'ALL') count += 1;
  if (f.clientType !== 'ALL') count += 1;
  if (f.nomineeStatus !== 'ALL') count += 1;
  if (f.familyGroupId !== 'ALL') count += 1;
  if (f.joiningDateFrom || f.joiningDateTo) count += 1;
  if (f.lastInteractionFrom || f.lastInteractionTo) count += 1;
  if (f.nextReviewFrom || f.nextReviewTo) count += 1;
  if (f.quickFilter !== 'NONE') count += 1;
  if (f.showArchived) count += 1;
  return count;
}

const FALLBACK_RM_PALETTE = [
  '#14243A',
  '#0F766E',
  '#2563EB',
  '#7C3AED',
  '#D97706',
  '#0891B2',
  '#16A34A',
  '#DB2777',
  '#4F46E5',
];

export function getRmColor(employeeId: string, settings?: OrganizationSettings): string {
  if (!employeeId || employeeId === 'UNASSIGNED') return '#64748B';
  if (settings?.rmColors?.[employeeId]) return settings.rmColors[employeeId];
  if (DEFAULT_RM_COLORS[employeeId]) return DEFAULT_RM_COLORS[employeeId];
  let hash = 0;
  for (let i = 0; i < employeeId.length; i += 1) {
    hash = (hash * 31 + employeeId.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_RM_PALETTE[hash % FALLBACK_RM_PALETTE.length];
}

/**
 * Computes annualized XIRR (%) from dated cash flows.
 * Signed amounts convention: contributions/investments < 0, withdrawals/terminal value > 0.
 */
export function calculateXIRR(cashFlows: { date: string; amount: number }[]): number | null {
  const valid = cashFlows
    .filter((cf) => /^\d{4}-\d{2}-\d{2}$/.test(cf.date) && Number.isFinite(cf.amount) && cf.amount !== 0)
    .map((cf) => ({
      ms: Date.parse(`${cf.date}T00:00:00Z`),
      amount: cf.amount,
    }))
    .filter((cf) => Number.isFinite(cf.ms))
    .sort((a, b) => a.ms - b.ms);

  if (valid.length < 2) return null;
  const hasNeg = valid.some((c) => c.amount < 0);
  const hasPos = valid.some((c) => c.amount > 0);
  if (!hasNeg || !hasPos) return null;

  const t0 = valid[0].ms;
  const maxDays = (valid[valid.length - 1].ms - t0) / 86_400_000;
  if (maxDays < 1) return null;

  const npv = (rate: number): number => {
    if (rate <= -0.9999) return Number.POSITIVE_INFINITY;
    return valid.reduce((sum, cf) => {
      const years = (cf.ms - t0) / (365 * 86_400_000);
      return sum + cf.amount / Math.pow(1 + rate, years);
    }, 0);
  };

  const dNpv = (rate: number): number => {
    if (rate <= -0.9999) return Number.NaN;
    return valid.reduce((sum, cf) => {
      const years = (cf.ms - t0) / (365 * 86_400_000);
      if (years === 0) return sum;
      return sum - (years * cf.amount) / Math.pow(1 + rate, years + 1);
    }, 0);
  };

  let rate = 0.12;
  for (let i = 0; i < 60; i += 1) {
    const f = npv(rate);
    if (!Number.isFinite(f)) break;
    if (Math.abs(f) < 1e-4) {
      return Number((rate * 100).toFixed(2));
    }
    const df = dNpv(rate);
    if (!Number.isFinite(df) || Math.abs(df) < 1e-10) break;
    const next = rate - f / df;
    if (!Number.isFinite(next) || next <= -0.99 || next > 50) break;
    if (Math.abs(next - rate) < 1e-7) {
      return Number((next * 100).toFixed(2));
    }
    rate = next;
  }

  // Bisection fallback across [-0.95, 5.0]
  let low = -0.95;
  let high = 5.0;
  let fLow = npv(low);
  let fHigh = npv(high);
  if (!Number.isFinite(fLow) || !Number.isFinite(fHigh) || fLow * fHigh > 0) {
    return null;
  }
  for (let i = 0; i < 80; i += 1) {
    const mid = (low + high) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-4 || Math.abs(high - low) < 1e-7) {
      return Number((mid * 100).toFixed(2));
    }
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }
  return null;
}

export function getValidClientHoldings(clientId: string, investments: Investment[]): Investment[] {
  const seenIds = new Set<string>();
  const seenFolios = new Set<string>();
  const out: Investment[] = [];

  for (const inv of investments) {
    if (inv.clientId !== clientId) continue;
    if (inv.transactionStatus === 'Cancelled' || inv.transactionStatus === 'Rejected') continue;
    if (seenIds.has(inv.id)) continue;
    const folioKey = inv.folioOrPolicyNo?.trim().toLowerCase();
    // Prevent duplicate identical folio+product+date+amount double counting while keeping distinct SIP dates
    if (folioKey) {
      const composite = `${folioKey}|${inv.productName.trim().toLowerCase()}|${inv.investmentDate || ''}|${inv.investedAmount}`;
      if (seenFolios.has(composite)) continue;
      seenFolios.add(composite);
    }
    seenIds.add(inv.id);
    out.push(inv);
  }
  return out;
}

export function computeClientAumMetrics(
  client: Client,
  investments: Investment[],
  reviews: ClientReview[],
  tasks: TaskItem[],
  todayISO: string
): ClientAumMetrics {
  const holdings = getValidClientHoldings(client.id, investments);

  let investedAmount = 0;
  let netInvestmentAmount = 0;
  let pricedNetInvestmentAmount = 0;
  let validValuationTotal = 0;
  let validValuationCount = 0;
  let missingValuationCount = 0;
  let lastValuationDate: string | null = null;
  const catSet = new Set<ProductCategory>();
  const datedCashFlows: { date: string; amount: number }[] = [];
  let hasExplicitCashFlows = false;

  for (const inv of holdings) {
    const grossInv = Number.isFinite(Number(inv.investedAmount)) ? Math.max(0, Number(inv.investedAmount)) : 0;
    investedAmount += grossInv;

    let invNetContribution = 0;
    if (Array.isArray(inv.cashFlows) && inv.cashFlows.length > 0) {
      hasExplicitCashFlows = true;
      let invNet = 0;
      for (const cf of inv.cashFlows) {
        if (!Number.isFinite(cf.amount)) continue;
        if (cf.type === 'contribution') {
          const amt = Math.abs(cf.amount);
          invNet += amt;
          datedCashFlows.push({ date: cf.date, amount: -amt });
        } else {
          const amt = Math.abs(cf.amount);
          invNet -= amt;
          datedCashFlows.push({ date: cf.date, amount: amt });
        }
      }
      invNetContribution = Number.isFinite(Number(inv.netInvestedAmount))
        ? Number(inv.netInvestedAmount)
        : invNet;
    } else {
      invNetContribution = Number.isFinite(Number(inv.netInvestedAmount))
        ? Number(inv.netInvestedAmount)
        : grossInv;
    }
    netInvestmentAmount += invNetContribution;

    const rawVal = inv.currentValue;
    if (
      inv.valuationStatus !== 'Missing' &&
      rawVal !== undefined &&
      rawVal !== null &&
      typeof rawVal === 'number' &&
      Number.isFinite(rawVal) &&
      rawVal >= 0
    ) {
      validValuationTotal += rawVal;
      pricedNetInvestmentAmount += invNetContribution;
      validValuationCount += 1;
    } else {
      missingValuationCount += 1;
    }

    if (inv.valuationDate && /^\d{4}-\d{2}-\d{2}$/.test(inv.valuationDate)) {
      if (!lastValuationDate || inv.valuationDate > lastValuationDate) {
        lastValuationDate = inv.valuationDate;
      }
    }

    if (inv.productCategory) catSet.add(inv.productCategory);
  }

  const holdingCount = holdings.length;
  const hasMissingAum = holdingCount > 0 && validValuationCount === 0 && missingValuationCount > 0;
  const currentAum = hasMissingAum ? null : holdingCount === 0 ? 0 : validValuationTotal;
  const hasNoInvestments = holdingCount === 0 || (currentAum === 0 && investedAmount === 0);

  const absoluteGainLoss =
    currentAum !== null && !hasNoInvestments && validValuationCount > 0
      ? currentAum - pricedNetInvestmentAmount
      : currentAum === 0 && investedAmount === 0
      ? 0
      : null;

  const absoluteRoiPct =
    currentAum !== null && pricedNetInvestmentAmount > 0 && absoluteGainLoss !== null
      ? Number(((absoluteGainLoss / pricedNetInvestmentAmount) * 100).toFixed(2))
      : null;

  let xirrPct: number | null = null;
  if (hasExplicitCashFlows && currentAum !== null && currentAum >= 0) {
    const termDate = lastValuationDate || todayISO;
    const allFlows = [...datedCashFlows, { date: termDate, amount: currentAum }];
    xirrPct = calculateXIRR(allFlows);
  }

  const displayRoiPct = xirrPct !== null ? xirrPct : absoluteRoiPct;
  const returnMethod: ClientAumMetrics['returnMethod'] =
    xirrPct !== null ? 'XIRR' : absoluteRoiPct !== null ? 'Absolute ROI' : 'N/A';

  // Last completed review
  let lastReviewDate: string | null = null;
  for (const r of reviews) {
    if (r.clientId === client.id && r.status === 'Completed' && /^\d{4}-\d{2}-\d{2}$/.test(r.reviewDate)) {
      if (!lastReviewDate || r.reviewDate > lastReviewDate) {
        lastReviewDate = r.reviewDate;
      }
    }
  }

  // Last interaction date from activities
  let lastInteractionDate: string | null = null;
  for (const a of client.activities || []) {
    if (a.date && /^\d{4}-\d{2}-\d{2}$/.test(a.date)) {
      if (!lastInteractionDate || a.date > lastInteractionDate) {
        lastInteractionDate = a.date;
      }
    }
  }

  // Next follow-up date: earliest pending task or nextClientReview
  let earliestOpenTaskDate: string | null = null;
  for (const t of tasks) {
    if (
      t.relatedType === 'Client' &&
      t.relatedId === client.id &&
      t.status !== 'Completed' &&
      t.status !== 'Cancelled' &&
      /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate)
    ) {
      if (!earliestOpenTaskDate || t.dueDate < earliestOpenTaskDate) {
        earliestOpenTaskDate = t.dueDate;
      }
    }
  }
  const nextFollowUpDate =
    earliestOpenTaskDate ||
    (client.nextClientReview && /^\d{4}-\d{2}-\d{2}$/.test(client.nextClientReview)
      ? client.nextClientReview
      : null);

  const isDueForReview =
    client.clientStatus === 'Review Due' ||
    (client.clientStatus !== 'Inactive' &&
      Boolean(client.nextClientReview) &&
      /^\d{4}-\d{2}-\d{2}$/.test(client.nextClientReview) &&
      client.nextClientReview <= todayISO);

  return {
    clientId: client.id,
    holdingCount,
    investedAmount,
    netInvestmentAmount,
    currentAum,
    absoluteGainLoss,
    absoluteRoiPct,
    xirrPct,
    displayRoiPct,
    returnMethod,
    hasNoInvestments,
    hasMissingAum,
    lastValuationDate,
    lastReviewDate,
    lastInteractionDate,
    nextFollowUpDate,
    isDueForReview,
    age: calculateAge(client.dob, todayISO),
    productCategories: Array.from(catSet),
    aumRank: null,
  };
}

export function buildAllClientMetricsMap(
  clients: Client[],
  investments: Investment[],
  reviews: ClientReview[],
  tasks: TaskItem[],
  todayISO: string
): Map<string, ClientAumMetrics> {
  const map = new Map<string, ClientAumMetrics>();
  for (const c of clients) {
    map.set(c.id, computeClientAumMetrics(c, investments, reviews, tasks, todayISO));
  }

  // Compute global AUM rank across non-archived clients with valid AUM > 0
  const ranked = clients
    .filter((c) => !c.isArchived)
    .map((c) => ({ id: c.id, aum: map.get(c.id)?.currentAum ?? null }))
    .filter((x): x is { id: string; aum: number } => x.aum !== null && x.aum > 0)
    .sort((a, b) => b.aum - a.aum || a.id.localeCompare(b.id));

  ranked.forEach((entry, idx) => {
    const m = map.get(entry.id);
    if (m) m.aumRank = idx + 1;
  });

  return map;
}

export function validateAumRangesNonOverlapping(ranges: AumRangeConfig[]): string[] {
  const errors: string[] = [];
  const brackets = ranges
    .filter((r) => r.kind === 'bracket')
    .sort((a, b) => a.minAmount - b.minAmount);

  for (let i = 0; i < brackets.length; i += 1) {
    const cur = brackets[i];
    if (cur.minAmount < 0) {
      errors.push(`Range "${cur.label}" has a negative minimum amount.`);
    }
    if (cur.maxAmount !== null && cur.maxAmount <= cur.minAmount) {
      errors.push(`Range "${cur.label}" maximum must be greater than minimum.`);
    }
    if (i > 0) {
      const prev = brackets[i - 1];
      if (prev.maxAmount === null) {
        errors.push(`Range "${prev.label}" has no upper bound and overlaps "${cur.label}".`);
      } else if (cur.minAmount < prev.maxAmount) {
        errors.push(`Range "${cur.label}" overlaps with "${prev.label}".`);
      }
    }
  }
  return errors;
}

export function matchesAumRange(
  metrics: ClientAumMetrics,
  rangeId: string,
  ranges: AumRangeConfig[],
  customMinRaw: string,
  customMaxRaw: string
): boolean {
  if (!rangeId || rangeId === 'ALL') return true;

  if (rangeId === 'CUSTOM') {
    if (metrics.hasMissingAum || metrics.currentAum === null) return false;
    const minVal = customMinRaw.trim() !== '' ? Number(customMinRaw) : null;
    const maxVal = customMaxRaw.trim() !== '' ? Number(customMaxRaw) : null;
    if (minVal !== null && Number.isFinite(minVal) && metrics.currentAum < minVal) return false;
    if (maxVal !== null && Number.isFinite(maxVal) && metrics.currentAum > maxVal) return false;
    return true;
  }

  const target = ranges.find((r) => r.id === rangeId);
  if (!target) return true;

  if (target.kind === 'no_investment') {
    return metrics.hasNoInvestments;
  }
  if (target.kind === 'missing_aum') {
    return metrics.hasMissingAum;
  }

  // Positive AUM bracket: keep ₹0 and N/A strictly separate
  if (metrics.hasMissingAum || metrics.hasNoInvestments || metrics.currentAum === null) {
    return false;
  }
  const aum = metrics.currentAum;
  if (target.minAmount === 0) {
    if (aum <= 0) return false;
  } else if (aum < target.minAmount) {
    return false;
  }
  if (target.maxAmount !== null && aum >= target.maxAmount) {
    return false;
  }
  return true;
}

export interface FamilyGroupSummary {
  familyGroupId: string;
  primaryClientId: string;
  familyLabel: string;
  memberClientIds: string[];
  members: {
    client: Client;
    metrics: ClientAumMetrics;
    relationHint: string;
  }[];
  nonClientFamilyMembersCount: number;
  nomineesWithoutClientPortfolioCount: number;
  consolidatedAum: number;
  consolidatedInvested: number;
  consolidatedGainLoss: number;
  rmIds: string[];
}

export function buildFamilyGroupsSummary(
  clients: Client[],
  investments: Investment[],
  metricsMap: Map<string, ClientAumMetrics>
): { groups: FamilyGroupSummary[]; clientToGroupId: Map<string, string> } {
  const activeClients = clients.filter((c) => !c.isArchived);
  const clientById = new Map(activeClients.map((c) => [c.id, c]));

  // Union-Find to cluster linked client households cleanly
  const parent = new Map<string, string>(activeClients.map((c) => [c.id, c.id]));
  const find = (id: string): string => {
    let cur = id;
    while (parent.get(cur) !== cur) {
      const p = parent.get(cur)!;
      parent.set(cur, parent.get(p) || p);
      cur = p;
    }
    return cur;
  };
  const union = (a: string, b: string) => {
    if (!clientById.has(a) || !clientById.has(b)) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      if (ra < rb) parent.set(rb, ra);
      else parent.set(ra, rb);
    }
  };

  // Explicit familyGroupId clustering
  const explicitGroupSeed = new Map<string, string>();
  for (const c of activeClients) {
    if (c.familyGroupId) {
      const key = c.familyGroupId.trim().toUpperCase();
      const existing = explicitGroupSeed.get(key);
      if (existing) union(existing, c.id);
      else explicitGroupSeed.set(key, c.id);
    }
    if (c.spouseClientId && clientById.has(c.spouseClientId)) {
      union(c.id, c.spouseClientId);
    }
    for (const fm of c.familyMembers || []) {
      if (fm.isExistingClient && fm.linkedClientId && clientById.has(fm.linkedClientId)) {
        union(c.id, fm.linkedClientId);
      }
    }
  }

  const clusters = new Map<string, Client[]>();
  for (const c of activeClients) {
    const root = find(c.id);
    const arr = clusters.get(root) || [];
    arr.push(c);
    clusters.set(root, arr);
  }

  // Only form formal Family Groups for multi-client households OR explicit familyGroupId OR clients with family records
  const sortedClusters = Array.from(clusters.values()).sort((a, b) => a[0].id.localeCompare(b[0].id));
  const groups: FamilyGroupSummary[] = [];
  const clientToGroupId = new Map<string, string>();
  let seq = 1;

  for (const clusterClients of sortedClusters) {
    const ordered = [...clusterClients].sort((a, b) => {
      const aumA = metricsMap.get(a.id)?.currentAum ?? 0;
      const aumB = metricsMap.get(b.id)?.currentAum ?? 0;
      return aumB - aumA || a.id.localeCompare(b.id);
    });
    const explicitId = ordered.find((c) => c.familyGroupId)?.familyGroupId;
    const familyGroupId = explicitId || `FAM-GRP-${String(seq).padStart(3, '0')}`;
    seq += 1;

    for (const member of ordered) {
      clientToGroupId.set(member.id, familyGroupId);
    }

    // Deduplicate holdings across all members of the family group so joint holdings are NEVER double-counted
    const seenHoldingKeys = new Set<string>();
    const seenInvIds = new Set<string>();
    let consolidatedAum = 0;
    let consolidatedInvested = 0;
    let consolidatedPricedInvested = 0;

    const memberIdsSet = new Set(ordered.map((c) => c.id));
    for (const inv of investments) {
      if (!memberIdsSet.has(inv.clientId)) continue;
      if (inv.transactionStatus === 'Cancelled' || inv.transactionStatus === 'Rejected') continue;
      if (seenInvIds.has(inv.id)) continue;
      seenInvIds.add(inv.id);

      const folioKey = inv.folioOrPolicyNo?.trim().toLowerCase();
      if (folioKey) {
        const jointKey = `${folioKey}|${inv.productName.trim().toLowerCase()}|${inv.investmentDate || ''}|${inv.investedAmount}`;
        if (seenHoldingKeys.has(jointKey)) continue;
        seenHoldingKeys.add(jointKey);
      }

      const invAmt = Number(inv.investedAmount) || 0;
      consolidatedInvested += invAmt;
      if (
        inv.valuationStatus !== 'Missing' &&
        typeof inv.currentValue === 'number' &&
        Number.isFinite(inv.currentValue) &&
        inv.currentValue >= 0
      ) {
        consolidatedAum += inv.currentValue;
        consolidatedPricedInvested += invAmt;
      }
    }

    let nonClientFamilyMembersCount = 0;
    let nomineesWithoutClientPortfolioCount = 0;
    for (const c of ordered) {
      for (const fm of c.familyMembers || []) {
        if (!fm.isExistingClient || !fm.linkedClientId || !clientById.has(fm.linkedClientId)) {
          nonClientFamilyMembersCount += 1;
        }
      }
      for (const nom of c.nominees || []) {
        const linkedFm = c.familyMembers?.find((f) => f.id === nom.linkedFamilyMemberId);
        const hasClientRecord = Boolean(linkedFm?.isExistingClient && linkedFm?.linkedClientId && clientById.has(linkedFm.linkedClientId));
        if (!hasClientRecord) {
          nomineesWithoutClientPortfolioCount += 1;
        }
      }
    }

    const head = ordered[0];
    const lastWord = head.lastName || head.fullName.split(' ').slice(-1)[0] || head.fullName;
    const familyLabel =
      ordered.length > 1 ? `${lastWord} Household (${ordered.length} clients)` : `${head.fullName}`;

    groups.push({
      familyGroupId,
      primaryClientId: head.id,
      familyLabel,
      memberClientIds: ordered.map((c) => c.id),
      members: ordered.map((c, idx) => ({
        client: c,
        metrics: metricsMap.get(c.id)!,
        relationHint: idx === 0 ? 'Primary / Head' : 'Linked Family Client',
      })),
      nonClientFamilyMembersCount,
      nomineesWithoutClientPortfolioCount,
      consolidatedAum,
      consolidatedInvested,
      consolidatedGainLoss: consolidatedAum - consolidatedPricedInvested,
      rmIds: Array.from(new Set(ordered.map((c) => c.assignments.primaryRmId).filter(Boolean))),
    });
  }

  // Sort multi-client & highest-AUM families first
  groups.sort((a, b) => {
    if (b.memberClientIds.length !== a.memberClientIds.length) {
      return b.memberClientIds.length - a.memberClientIds.length;
    }
    return b.consolidatedAum - a.consolidatedAum;
  });

  return { groups, clientToGroupId };
}

export interface RmPortfolioSummary {
  employeeId: string;
  employeeName: string;
  role: string;
  color: string;
  isActive: boolean;
  assignedClientsCount: number;
  totalManagedAum: number;
  totalInvested: number;
  pendingReviewsCount: number;
  pendingFollowUpsCount: number;
}

export function computeRmSummaries(
  employees: Employee[],
  clients: Client[],
  tasks: TaskItem[],
  metricsMap: Map<string, ClientAumMetrics>,
  settings?: OrganizationSettings
): RmPortfolioSummary[] {
  const activeClients = clients.filter((c) => !c.isArchived);
  const clientSet = new Set(activeClients.map((c) => c.id));

  const buildRow = (empId: string, name: string, role: string, isActive: boolean): RmPortfolioSummary => {
    const rmClients = activeClients.filter((c) => (c.assignments.primaryRmId || '') === empId);
    const totalManagedAum = rmClients.reduce((s, c) => s + (metricsMap.get(c.id)?.currentAum ?? 0), 0);
    const totalInvested = rmClients.reduce((s, c) => s + (metricsMap.get(c.id)?.investedAmount ?? 0), 0);
    const pendingReviewsCount = rmClients.filter((c) => metricsMap.get(c.id)?.isDueForReview).length;
    const pendingFollowUpsCount = tasks.filter(
      (t) =>
        t.status !== 'Completed' &&
        t.status !== 'Cancelled' &&
        t.relatedType === 'Client' &&
        clientSet.has(t.relatedId) &&
        (t.assignedToId === empId ||
          rmClients.some((c) => c.id === t.relatedId && (t.assignedToId || '') === empId))
    ).length;

    return {
      employeeId: empId,
      employeeName: name,
      role,
      color: getRmColor(empId, settings),
      isActive,
      assignedClientsCount: rmClients.length,
      totalManagedAum,
      totalInvested,
      pendingReviewsCount,
      pendingFollowUpsCount,
    };
  };

  const rows = employees.map((e) => buildRow(e.id, e.name, e.role, e.isActive));
  const unassigned = buildRow('', 'Unassigned Clients', 'Needs RM Assignment', true);
  if (unassigned.assignedClientsCount > 0) {
    rows.push(unassigned);
  }
  return rows.sort((a, b) => b.totalManagedAum - a.totalManagedAum);
}

export interface ClientMasterSummaryStats {
  totalClients: number;
  activeClients: number;
  inactiveClients: number;
  totalAum: number;
  totalInvested: number;
  totalGainLoss: number;
  clientsWithoutInvestments: number;
  clientsDueForReview: number;
}

export function computeClientMasterSummary(
  clients: Client[],
  metricsMap: Map<string, ClientAumMetrics>
): ClientMasterSummaryStats {
  const nonArchived = clients.filter((c) => !c.isArchived);
  let activeClients = 0;
  let inactiveClients = 0;
  let totalAum = 0;
  let totalInvested = 0;
  let clientsWithoutInvestments = 0;
  let clientsDueForReview = 0;

  for (const c of nonArchived) {
    if (c.clientStatus === 'Inactive') inactiveClients += 1;
    else activeClients += 1;

    const m = metricsMap.get(c.id);
    if (!m) continue;
    if (m.currentAum !== null) totalAum += m.currentAum;
    totalInvested += m.investedAmount;
    if (m.hasNoInvestments) clientsWithoutInvestments += 1;
    if (m.isDueForReview) clientsDueForReview += 1;
  }

  return {
    totalClients: nonArchived.length,
    activeClients,
    inactiveClients,
    totalAum,
    totalInvested,
    totalGainLoss: totalAum - totalInvested,
    clientsWithoutInvestments,
    clientsDueForReview,
  };
}

export interface FilteredPortfolioSummary {
  matchingCount: number;
  combinedAum: number;
  combinedInvested: number;
  combinedGainLoss: number;
  averageAumPerClient: number;
  shareOfCompanyAumPct: number;
}

export function computeFilteredPortfolioSummary(
  filteredClients: Client[],
  metricsMap: Map<string, ClientAumMetrics>,
  companyTotalAum: number
): FilteredPortfolioSummary {
  const matchingCount = filteredClients.length;
  let combinedAum = 0;
  let combinedInvested = 0;

  for (const c of filteredClients) {
    const m = metricsMap.get(c.id);
    if (!m) continue;
    if (m.currentAum !== null) combinedAum += m.currentAum;
    combinedInvested += m.investedAmount;
  }

  const combinedGainLoss = combinedAum - combinedInvested;
  const averageAumPerClient = matchingCount > 0 ? combinedAum / matchingCount : 0;
  const shareOfCompanyAumPct = companyTotalAum > 0 ? (combinedAum / companyTotalAum) * 100 : 0;

  return {
    matchingCount,
    combinedAum,
    combinedInvested,
    combinedGainLoss,
    averageAumPerClient,
    shareOfCompanyAumPct,
  };
}

export function filterAndSortClients(
  clients: Client[],
  filters: ClientAdvancedFilters,
  sortBy: ClientSortOption,
  metricsMap: Map<string, ClientAumMetrics>,
  clientToGroupId: Map<string, string>,
  settings: OrganizationSettings
): Client[] {
  const ranges = settings.aumRanges && settings.aumRanges.length > 0 ? settings.aumRanges : DEFAULT_AUM_RANGES;
  const q = filters.search.trim().toLowerCase();
  const qName = filters.clientName.trim().toLowerCase();
  const qId = filters.clientId.trim().toLowerCase();
  const qMobile = filters.mobile.replace(/\D/g, '');
  const qMobileRaw = filters.mobile.trim().toLowerCase();
  const qEmail = filters.email.trim().toLowerCase();

  const invMin = filters.investedMin.trim() !== '' ? Number(filters.investedMin) : null;
  const invMax = filters.investedMax.trim() !== '' ? Number(filters.investedMax) : null;
  const roiMin = filters.roiMin.trim() !== '' ? Number(filters.roiMin) : null;
  const roiMax = filters.roiMax.trim() !== '' ? Number(filters.roiMax) : null;
  const ageMin = filters.ageMin.trim() !== '' ? Number(filters.ageMin) : null;
  const ageMax = filters.ageMax.trim() !== '' ? Number(filters.ageMax) : null;
  const hniThreshold = settings.classificationThresholds?.hniMinAum ?? 2500000;

  let matched = clients.filter((c) => {
    if (!filters.showArchived && c.isArchived) return false;
    const m = metricsMap.get(c.id);
    if (!m) return false;

    if (q) {
      const hay = `${c.id} ${c.fullName} ${c.mobile} ${c.email} ${c.city} ${c.clientType} ${
        c.kycDetails.kycStatus
      } ${clientToGroupId.get(c.id) || ''} ${c.familyMembers.map((f) => f.fullName).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (qName && !c.fullName.toLowerCase().includes(qName)) return false;
    if (qId && !c.id.toLowerCase().includes(qId)) return false;
    if (qMobileRaw) {
      const clientDigits = (c.contact?.primaryMobile || c.mobile || '').replace(/\D/g, '');
      const rawMatch = (c.mobile || '').toLowerCase().includes(qMobileRaw);
      const digitMatch = qMobile ? clientDigits.includes(qMobile) : false;
      if (!rawMatch && !digitMatch) return false;
    }
    if (qEmail && !(c.contact?.email || c.email || '').toLowerCase().includes(qEmail)) return false;

    if (!matchesAumRange(m, filters.aumRangeId, ranges, filters.customAumMin, filters.customAumMax)) {
      return false;
    }

    if (invMin !== null && Number.isFinite(invMin) && m.investedAmount < invMin) return false;
    if (invMax !== null && Number.isFinite(invMax) && m.investedAmount > invMax) return false;

    if (roiMin !== null && Number.isFinite(roiMin)) {
      if (m.displayRoiPct === null || m.displayRoiPct < roiMin) return false;
    }
    if (roiMax !== null && Number.isFinite(roiMax)) {
      if (m.displayRoiPct === null || m.displayRoiPct > roiMax) return false;
    }

    if (ageMin !== null && Number.isFinite(ageMin)) {
      if (m.age === null || m.age < ageMin) return false;
    }
    if (ageMax !== null && Number.isFinite(ageMax)) {
      if (m.age === null || m.age > ageMax) return false;
    }

    if (filters.rmId !== 'ALL') {
      const assignedRm = c.assignments?.primaryRmId || '';
      if (assignedRm !== filters.rmId) return false;
    }

    if (filters.segment !== 'ALL' && c.segment !== filters.segment) return false;
    if (filters.activeBand === 'ACTIVE_ONLY' && c.clientStatus === 'Inactive') return false;
    if (filters.activeBand === 'INACTIVE_ONLY' && c.clientStatus !== 'Inactive') return false;
    if (filters.clientStatus !== 'ALL' && c.clientStatus !== filters.clientStatus) return false;
    if (
      filters.productCategory !== 'ALL' &&
      !m.productCategories.includes(filters.productCategory as ProductCategory)
    ) {
      return false;
    }
    if (filters.kycStatus !== 'ALL' && c.kycDetails.kycStatus !== filters.kycStatus) return false;
    if (
      filters.accountOpeningStatus !== 'ALL' &&
      c.kycDetails.accountOpeningStatus !== filters.accountOpeningStatus
    ) {
      return false;
    }
    if (filters.clientType !== 'ALL' && c.clientType !== filters.clientType) return false;
    if (filters.nomineeStatus !== 'ALL' && c.nomineeStatus !== filters.nomineeStatus) return false;

    if (filters.familyGroupId !== 'ALL') {
      const grp = clientToGroupId.get(c.id) || '';
      if (grp !== filters.familyGroupId) return false;
    }

    const joinDate = c.clientSince || c.onboardedDate || '';
    if (filters.joiningDateFrom && (!joinDate || joinDate < filters.joiningDateFrom)) return false;
    if (filters.joiningDateTo && (!joinDate || joinDate > filters.joiningDateTo)) return false;

    if (filters.lastInteractionFrom && (!m.lastInteractionDate || m.lastInteractionDate < filters.lastInteractionFrom)) {
      return false;
    }
    if (filters.lastInteractionTo && (!m.lastInteractionDate || m.lastInteractionDate > filters.lastInteractionTo)) {
      return false;
    }

    if (filters.nextReviewFrom && (!c.nextClientReview || c.nextClientReview < filters.nextReviewFrom)) return false;
    if (filters.nextReviewTo && (!c.nextClientReview || c.nextClientReview > filters.nextReviewTo)) return false;

    // Quick Filters
    if (filters.quickFilter === 'NEGATIVE_RETURNS') {
      if (m.absoluteGainLoss === null || m.absoluteGainLoss >= 0) return false;
    } else if (filters.quickFilter === 'NO_INVESTMENTS') {
      if (!m.hasNoInvestments) return false;
    } else if (filters.quickFilter === 'HIGH_VALUE') {
      const isHigh = c.segment === 'HNI' || c.segment === 'Ultra HNI' || (m.currentAum ?? 0) >= hniThreshold;
      if (!isHigh) return false;
    } else if (filters.quickFilter === 'DUE_FOR_REVIEW') {
      if (!m.isDueForReview) return false;
    }

    return true;
  });

  // Top-N dynamic AUM ranking quick filters
  if (
    filters.quickFilter === 'TOP_10_AUM' ||
    filters.quickFilter === 'TOP_25_AUM' ||
    filters.quickFilter === 'TOP_50_AUM'
  ) {
    const limit =
      filters.quickFilter === 'TOP_10_AUM' ? 10 : filters.quickFilter === 'TOP_25_AUM' ? 25 : 50;
    matched = [...matched]
      .filter((c) => {
        const aum = metricsMap.get(c.id)?.currentAum;
        return aum !== null && aum !== undefined && aum > 0;
      })
      .sort((a, b) => {
        const aumA = metricsMap.get(a.id)?.currentAum ?? -1;
        const aumB = metricsMap.get(b.id)?.currentAum ?? -1;
        return aumB - aumA || a.id.localeCompare(b.id);
      })
      .slice(0, limit);
  }

  return [...matched].sort((a, b) => {
    const mA = metricsMap.get(a.id)!;
    const mB = metricsMap.get(b.id)!;
    const aumA = mA.currentAum;
    const aumB = mB.currentAum;

    switch (sortBy) {
      case 'aum_desc':
        return (aumB ?? -1) - (aumA ?? -1) || a.id.localeCompare(b.id);
      case 'aum_asc':
        return (aumA ?? Number.MAX_SAFE_INTEGER) - (aumB ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id);
      case 'invested_desc':
        return mB.investedAmount - mA.investedAmount || a.id.localeCompare(b.id);
      case 'gain_desc':
        return (
          (mB.absoluteGainLoss ?? Number.NEGATIVE_INFINITY) -
            (mA.absoluteGainLoss ?? Number.NEGATIVE_INFINITY) || a.id.localeCompare(b.id)
        );
      case 'loss_desc':
        return (
          (mA.absoluteGainLoss ?? Number.POSITIVE_INFINITY) -
            (mB.absoluteGainLoss ?? Number.POSITIVE_INFINITY) || a.id.localeCompare(b.id)
        );
      case 'roi_desc':
        return (
          (mB.displayRoiPct ?? Number.NEGATIVE_INFINITY) -
            (mA.displayRoiPct ?? Number.NEGATIVE_INFINITY) || a.id.localeCompare(b.id)
        );
      case 'recent_desc': {
        const dA = a.clientSince || a.onboardedDate || '';
        const dB = b.clientSince || b.onboardedDate || '';
        return dB.localeCompare(dA) || b.id.localeCompare(a.id);
      }
      case 'review_asc': {
        const rA = a.nextClientReview || '9999-12-31';
        const rB = b.nextClientReview || '9999-12-31';
        return rA.localeCompare(rB) || a.id.localeCompare(b.id);
      }
      case 'name_asc':
        return a.fullName.localeCompare(b.fullName);
      case 'id_asc':
      default:
        return a.id.localeCompare(b.id);
    }
  });
}
