import type {
  BusinessGoal,
  CRMState,
  Client,
  ConsolidatedOverdueActivity,
  Employee,
  Investment,
  OrganizationSettings,
  Priority,
  RevenueRecord,
} from '../types/crm.ts';
import { isAccountOpenedStatus, isKycVerifiedStatus } from './validators.ts';

export interface MonthlyRevenueMetrics {
  monthYYYYMM: string;
  target: number;
  achieved: number;
  pct: number;
  isZeroTarget: boolean;
  isExceeded: boolean;
  targetSourceLabel: string;
}

export function formatMonthLabel(monthYYYYMM: string): string {
  const [yStr, mStr] = monthYYYYMM.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return monthYYYYMM;
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(dt);
}

function matchesBusinessGoalMonth(goalPeriod: string, monthYYYYMM: string): boolean {
  const normalized = goalPeriod.trim().toLowerCase();
  if (normalized === monthYYYYMM.toLowerCase()) return true;
  const label = formatMonthLabel(monthYYYYMM).toLowerCase();
  return normalized === label;
}

export function computeMonthlyRevenueMetrics(
  revenues: RevenueRecord[],
  businessGoals: BusinessGoal[],
  settings: OrganizationSettings,
  monthYYYYMM: string
): MonthlyRevenueMetrics {
  const matchingGoal = businessGoals.find(
    (g) => g.kpiType === 'Revenue' && g.unit === 'INR' && matchesBusinessGoalMonth(g.period, monthYYYYMM)
  );
  const target = Math.max(
    0,
    matchingGoal ? matchingGoal.targetValue : Number(settings.monthlyCompanyRevenueTarget || 0)
  );
  const achieved = revenues
    .filter(
      (r) =>
        r.revenueStatus !== 'Cancelled' &&
        typeof r.revenueDate === 'string' &&
        r.revenueDate.startsWith(monthYYYYMM)
    )
    .reduce((sum, r) => sum + (Number(r.recognizedRevenue) || 0), 0);

  const isZeroTarget = target <= 0;
  const pct = isZeroTarget ? 0 : (achieved / target) * 100;

  return {
    monthYYYYMM,
    target,
    achieved,
    pct,
    isZeroTarget,
    isExceeded: !isZeroTarget && pct > 100,
    targetSourceLabel: matchingGoal
      ? `Business Goal (${matchingGoal.id})`
      : 'Revenue Settings Benchmark',
  };
}

export interface AdvisorInvestmentSliceConfig {
  employeeId: string;
  displayName: string;
  color: string;
}

export const CORE_ADVISOR_SLICES: AdvisorInvestmentSliceConfig[] = [
  { employeeId: 'EMP-08', displayName: 'Amit Sir', color: '#0F766E' },
  { employeeId: 'EMP-03', displayName: "Supriya Ma'am", color: '#2563EB' },
  { employeeId: 'EMP-04', displayName: "Devashree Ma'am", color: '#8B5CF6' },
  { employeeId: 'EMP-07', displayName: 'Aditya Sir', color: '#16A34A' },
];

export type ReportingPeriodMode = 'current_month' | 'last_3_months' | 'all_time' | 'custom_month';

export interface InvestmentPeriodFilter {
  mode: ReportingPeriodMode;
  customMonthYYYYMM?: string;
}

export interface EmployeeInvestmentContributionSegment {
  employeeId: string;
  employeeName: string;
  displayName: string;
  color: string;
  amount: number;
  rawPct: number;
  roundedPct: number;
  count: number;
}

export interface EmployeeInvestmentSplitResult {
  segments: EmployeeInvestmentContributionSegment[];
  combinedTotal: number;
  unassignedAmount: number;
  unassignedCount: number;
  otherEmployeeAmount: number;
  periodLabel: string;
}

function addMonthsISO(monthYYYYMM: string, deltaMonths: number): string {
  const [y, m] = monthYYYYMM.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function isDateInPeriod(
  dateISO: string | undefined,
  period: InvestmentPeriodFilter,
  referenceDateISO: string
): boolean {
  if (period.mode === 'all_time') return true;
  if (!dateISO || dateISO.length < 7) return false;
  const currentMonth = referenceDateISO.slice(0, 7);
  if (period.mode === 'current_month') {
    return dateISO.slice(0, 7) === currentMonth;
  }
  if (period.mode === 'custom_month') {
    const target = period.customMonthYYYYMM || currentMonth;
    return dateISO.slice(0, 7) === target;
  }
  if (period.mode === 'last_3_months') {
    const startMonth = addMonthsISO(currentMonth, -2);
    const invMonth = dateISO.slice(0, 7);
    return invMonth >= startMonth && invMonth <= currentMonth;
  }
  return true;
}

export function roundPercentagesTo100(values: number[]): number[] {
  const total = values.reduce((s, v) => s + v, 0);
  if (total <= 0) return values.map(() => 0);

  const exact = values.map((v) => (v / total) * 100);
  const floored = exact.map((e) => Math.floor(e));
  let remainder = 100 - floored.reduce((s, v) => s + v, 0);

  const order = exact
    .map((e, idx) => ({ idx, frac: e - floored[idx], val: values[idx] }))
    .sort((a, b) => b.frac - a.frac || b.val - a.val);

  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    if (order[i].val > 0) {
      floored[order[i].idx] += 1;
      remainder -= 1;
    }
  }
  return floored;
}

/**
 * Aggregates ONLY active actual Investment.investedAmount records (never Lead.expectedInvestment,
 * never Investment.currentValue, never RevenueRecord) for the 3 core advisors resolved by Employee ID.
 */
export function computeEmployeeInvestmentSplit(
  investments: Investment[],
  clients: Client[],
  employees: Employee[],
  period: InvestmentPeriodFilter,
  referenceDateISO: string
): EmployeeInvestmentSplitResult {
  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const coreIds = new Set(CORE_ADVISOR_SLICES.map((s) => s.employeeId));

  const totals = new Map<string, { amount: number; count: number }>();
  for (const s of CORE_ADVISOR_SLICES) {
    totals.set(s.employeeId, { amount: 0, count: 0 });
  }

  let unassignedAmount = 0;
  let unassignedCount = 0;
  let otherEmployeeAmount = 0;

  for (const inv of investments) {
    if (inv.transactionStatus === 'Cancelled' || inv.transactionStatus === 'Rejected') continue;
    const client = clientMap.get(inv.clientId);
    if (!client || client.isArchived) continue;
    if (!isDateInPeriod(inv.investmentDate, period, referenceDateISO)) continue;

    const amount = Math.max(0, Number(inv.investedAmount) || 0);
    if (amount <= 0) continue;

    const attrEmpId =
      (inv.broughtByEmployeeId !== undefined
        ? inv.broughtByEmployeeId
        : client.assignments?.primaryRmId ?? client.relationshipManagerId) || '';

    if (!attrEmpId) {
      unassignedAmount += amount;
      unassignedCount += 1;
      continue;
    }

    if (coreIds.has(attrEmpId)) {
      const bucket = totals.get(attrEmpId)!;
      bucket.amount += amount;
      bucket.count += 1;
    } else {
      otherEmployeeAmount += amount;
    }
  }

  const amounts = CORE_ADVISOR_SLICES.map((s) => totals.get(s.employeeId)?.amount ?? 0);
  const combinedTotal = amounts.reduce((s, a) => s + a, 0);
  const roundedPcts = roundPercentagesTo100(amounts);

  const segments: EmployeeInvestmentContributionSegment[] = CORE_ADVISOR_SLICES.map((cfg, idx) => {
    const amount = amounts[idx];
    const count = totals.get(cfg.employeeId)?.count ?? 0;
    const emp = empMap.get(cfg.employeeId);
    return {
      employeeId: cfg.employeeId,
      employeeName: emp?.name || cfg.displayName,
      displayName: cfg.displayName,
      color: cfg.color,
      amount,
      rawPct: combinedTotal > 0 ? (amount / combinedTotal) * 100 : 0,
      roundedPct: roundedPcts[idx],
      count,
    };
  });

  const currentMonth = referenceDateISO.slice(0, 7);
  const periodLabel =
    period.mode === 'all_time'
      ? 'All Periods'
      : period.mode === 'last_3_months'
      ? 'Last 3 Months'
      : period.mode === 'custom_month'
      ? formatMonthLabel(period.customMonthYYYYMM || currentMonth)
      : formatMonthLabel(currentMonth);

  return {
    segments,
    combinedTotal,
    unassignedAmount,
    unassignedCount,
    otherEmployeeAmount,
    periodLabel,
  };
}

export function diffDaysISO(earlierISO: string, laterISO: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(earlierISO) || !/^\d{4}-\d{2}-\d{2}$/.test(laterISO)) return 0;
  const [ey, em, ed] = earlierISO.split('-').map(Number);
  const [ly, lm, ld] = laterISO.split('-').map(Number);
  const ms = Date.UTC(ly, lm - 1, ld) - Date.UTC(ey, em - 1, ed);
  return Math.max(0, Math.round(ms / 86_400_000));
}

const PRIORITY_WEIGHT: Record<Priority, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

/**
 * Consolidates all overdue items from Tasks, Follow-ups, Scheduled Client Reviews,
 * and Client KYC/Review servicing queues with strict deduplication and valid dueDate < today checks.
 */
export function buildConsolidatedOverdueActivities(
  state: Pick<CRMState, 'tasks' | 'reviews' | 'clients' | 'leads'>,
  todayISO: string
): ConsolidatedOverdueActivity[] {
  const clientMap = new Map(state.clients.filter((c) => !c.isArchived).map((c) => [c.id, c]));
  const leadMap = new Map(state.leads.map((l) => [l.id, l]));

  const results: ConsolidatedOverdueActivity[] = [];
  const coveredClientKeys = new Set<string>();

  // 1. Overdue Tasks / Follow-ups / Meetings / KYC / Account Opening tasks
  for (const task of state.tasks) {
    if (task.status === 'Completed' || task.status === 'Cancelled') continue;
    if (!task.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)) continue;
    const isPastDue = task.dueDate < todayISO;
    if (!isPastDue && task.status !== 'Overdue') continue;

    if (task.relatedType === 'Client' && !clientMap.has(task.relatedId)) continue;
    if (task.relatedType === 'Lead' && !leadMap.has(task.relatedId)) continue;

    const relatedName =
      task.relatedType === 'Client'
        ? clientMap.get(task.relatedId)?.fullName || task.relatedId
        : leadMap.get(task.relatedId)?.fullName || task.relatedId;

    const overdueDays = Math.max(1, diffDaysISO(task.dueDate, todayISO));
    results.push({
      key: `task:${task.id}`,
      sourceKind: 'task',
      sourceId: task.id,
      title: task.title,
      relatedType: task.relatedType,
      relatedId: task.relatedId,
      relatedName,
      assignedToId: task.assignedToId || '',
      activityType: task.type,
      priority: task.priority,
      dueDate: task.dueDate,
      overdueDays,
      statusLabel: 'Overdue',
    });

    if (task.relatedType === 'Client') {
      if (task.type === 'Client Review') coveredClientKeys.add(`review:${task.relatedId}`);
      if (task.type === 'KYC') coveredClientKeys.add(`kyc:${task.relatedId}`);
    }
  }

  // 2. Overdue Scheduled / Rescheduled Client Reviews (not already represented by an open Client Review task)
  for (const rev of state.reviews) {
    if (rev.status === 'Completed') continue;
    if (!rev.reviewDate || !/^\d{4}-\d{2}-\d{2}$/.test(rev.reviewDate)) continue;
    if (rev.reviewDate >= todayISO) continue;
    const client = clientMap.get(rev.clientId);
    if (!client) continue;
    if (coveredClientKeys.has(`review:${rev.clientId}`)) continue;

    coveredClientKeys.add(`review:${rev.clientId}`);
    const overdueDays = Math.max(1, diffDaysISO(rev.reviewDate, todayISO));
    results.push({
      key: `review:${rev.id}`,
      sourceKind: 'review',
      sourceId: rev.id,
      title: `${rev.reviewType} — ${client.fullName}`,
      relatedType: 'Client',
      relatedId: client.id,
      relatedName: client.fullName,
      assignedToId: rev.advisorId || client.assignments?.primaryRmId || '',
      activityType: 'Client Review',
      priority: client.segment === 'Ultra HNI' || overdueDays >= 7 ? 'High' : 'Medium',
      dueDate: rev.reviewDate,
      overdueDays,
      statusLabel: rev.status === 'Rescheduled' ? 'Rescheduled (Overdue)' : 'Overdue',
    });
  }

  // 3. Client KYC Reverification / Overdue Next Review dates not yet captured in tasks/reviews
  for (const client of clientMap.values()) {
    const revDue = client.kycDetails?.reverificationDueDate;
    if (
      revDue &&
      /^\d{4}-\d{2}-\d{2}$/.test(revDue) &&
      revDue < todayISO &&
      !isKycVerifiedStatus(client.kycDetails?.kycStatus) &&
      !coveredClientKeys.has(`kyc:${client.id}`)
    ) {
      coveredClientKeys.add(`kyc:${client.id}`);
      results.push({
        key: `kyc:${client.id}`,
        sourceKind: 'kyc',
        sourceId: client.id,
        title: `KYC Reverification (${client.kycDetails.kycStatus}) — ${client.fullName}`,
        relatedType: 'Client',
        relatedId: client.id,
        relatedName: client.fullName,
        assignedToId: client.assignments?.kycReviewerId || client.assignments?.primaryRmId || '',
        activityType: 'KYC Verification',
        priority: 'High',
        dueDate: revDue,
        overdueDays: Math.max(1, diffDaysISO(revDue, todayISO)),
        statusLabel: 'Overdue',
      });
    }

    if (
      client.nextClientReview &&
      /^\d{4}-\d{2}-\d{2}$/.test(client.nextClientReview) &&
      client.nextClientReview < todayISO &&
      client.clientStatus !== 'Inactive' &&
      isAccountOpenedStatus(client.kycDetails?.accountOpeningStatus) &&
      !coveredClientKeys.has(`review:${client.id}`)
    ) {
      coveredClientKeys.add(`review:${client.id}`);
      const overdueDays = Math.max(1, diffDaysISO(client.nextClientReview, todayISO));
      results.push({
        key: `client_review_due:${client.id}`,
        sourceKind: 'client_review_due',
        sourceId: client.id,
        title: `Portfolio Review Overdue — ${client.fullName}`,
        relatedType: 'Client',
        relatedId: client.id,
        relatedName: client.fullName,
        assignedToId: client.assignments?.primaryRmId || '',
        activityType: 'Client Review',
        priority: overdueDays >= 10 || client.segment === 'Ultra HNI' ? 'High' : 'Medium',
        dueDate: client.nextClientReview,
        overdueDays,
        statusLabel: 'Overdue',
      });
    }
  }

  // Sort strictly by Priority (High -> Medium -> Low), then overdueDays descending (most overdue first)
  return results.sort((a, b) => {
    const pDiff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
    if (pDiff !== 0) return pDiff;
    if (b.overdueDays !== a.overdueDays) return b.overdueDays - a.overdueDays;
    return a.key.localeCompare(b.key);
  });
}
