import * as XLSX from 'xlsx';
import type {
  CRMState,
  EmployeeTargetRecord,
  FortnightlyComparisonRow,
  FortnightlyReportSnapshot,
  TargetKpiCategory,
  TargetStatusLabel,
  TargetStatusThresholds,
} from '../types/crm.ts';
import { addDaysIST, formatDateIN, formatINR } from './formatters.ts';

export type FortnightMode = 'first_half' | 'second_half' | 'custom_14_day';

export interface FortnightWindow {
  periodType: FortnightlyReportSnapshot['periodType'];
  periodLabel: string;
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  previousPeriodStart: string;
  previousPeriodEnd: string;
  normalizedNote?: string;
}

export function getMonthLastDay(monthYYYYMM: string): number {
  const [y, m] = monthYYYYMM.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function shiftMonthYYYYMM(monthYYYYMM: string, deltaMonths: number): string {
  const [y, m] = monthYYYYMM.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function daysInRangeInclusive(startISO: string, endISO: string): number {
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  return Math.max(1, Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86_400_000) + 1);
}

export function buildFortnightWindow(params: {
  mode: FortnightMode;
  monthYYYYMM?: string;
  customStartISO?: string;
  todayISO: string;
}): FortnightWindow {
  const month = params.monthYYYYMM || params.todayISO.slice(0, 7);

  if (params.mode === 'first_half') {
    const prevMonth = shiftMonthYYYYMM(month, -1);
    const prevLast = getMonthLastDay(prevMonth);
    const pStart = `${month}-01`;
    const pEnd = `${month}-15`;
    const prevStart = `${prevMonth}-16`;
    const prevEnd = `${prevMonth}-${String(prevLast).padStart(2, '0')}`;
    const curDays = daysInRangeInclusive(pStart, pEnd);
    const prevDays = daysInRangeInclusive(prevStart, prevEnd);
    return {
      periodType: 'First Fortnight (1-15)',
      periodLabel: `${formatDateIN(pStart)} – ${formatDateIN(pEnd)}`,
      periodKey: `${month}-F1`,
      periodStart: pStart,
      periodEnd: pEnd,
      previousPeriodStart: prevStart,
      previousPeriodEnd: prevEnd,
      normalizedNote:
        curDays !== prevDays
          ? `Normalized per-day comparison applied (${curDays}d vs ${prevDays}d in prior half-month).`
          : undefined,
    };
  }

  if (params.mode === 'second_half') {
    const lastDay = getMonthLastDay(month);
    const pStart = `${month}-16`;
    const pEnd = `${month}-${String(lastDay).padStart(2, '0')}`;
    const prevStart = `${month}-01`;
    const prevEnd = `${month}-15`;
    const curDays = daysInRangeInclusive(pStart, pEnd);
    const prevDays = daysInRangeInclusive(prevStart, prevEnd);
    return {
      periodType: 'Second Fortnight (16-End)',
      periodLabel: `${formatDateIN(pStart)} – ${formatDateIN(pEnd)}`,
      periodKey: `${month}-F2`,
      periodStart: pStart,
      periodEnd: pEnd,
      previousPeriodStart: prevStart,
      previousPeriodEnd: prevEnd,
      normalizedNote:
        curDays !== prevDays
          ? `Normalized per-day comparison applied (${curDays}d vs ${prevDays}d in prior half-month).`
          : undefined,
    };
  }

  const start = params.customStartISO || addDaysIST(params.todayISO, -13);
  const end = addDaysIST(start, 13);
  const prevEnd = addDaysIST(start, -1);
  const prevStart = addDaysIST(prevEnd, -13);
  return {
    periodType: 'Custom 14-Day',
    periodLabel: `${formatDateIN(start)} – ${formatDateIN(end)} (14d)`,
    periodKey: `CUSTOM-${start}`,
    periodStart: start,
    periodEnd: end,
    previousPeriodStart: prevStart,
    previousPeriodEnd: prevEnd,
  };
}

export function classifyTargetStatus(
  achievementPct: number | null,
  actualValue: number,
  thresholds?: TargetStatusThresholds
): TargetStatusLabel {
  const th = thresholds || {
    needsAttentionMaxPct: 50,
    inProgressMaxPct: 80,
    nearTargetMaxPct: 100,
    achievedPct: 100,
  };

  if (actualValue <= 0 || achievementPct === null || achievementPct <= 0) return 'Not Started';
  if (achievementPct < th.needsAttentionMaxPct) return 'Needs Attention';
  if (achievementPct < th.inProgressMaxPct) return 'In Progress';
  if (achievementPct < th.nearTargetMaxPct) return 'Near Target';
  if (achievementPct === th.achievedPct || (achievementPct >= th.nearTargetMaxPct && achievementPct <= th.achievedPct + 0.05)) {
    return 'Achieved';
  }
  return 'Exceeded';
}

export interface EmployeeBusinessMetricsBreakdown {
  employeeId: string;
  employeeName: string;
  // 1. Lead Management
  leadsGenerated: number;
  leadsContacted: number;
  leadsQualified: number;
  leadsConverted: number;
  // 2. Client Management
  newClientsOnboarded: number;
  activeClientsManaged: number;
  clientReviewsCompleted: number;
  meetingsConducted: number;
  kycCompleted: number;
  // 3. Investment Business (strictly separated metrics — NEVER combined)
  freshInvestmentAmount: number;
  existingClientAdditionalInvestment: number;
  monthlySipCommitmentAmount: number;
  activeMutualFundCount: number;
  totalAumManaged: number;
  // 4. Insurance Business (separate from Investment Amount & Revenue)
  newInsurancePoliciesCount: number;
  insurancePremiumMobilized: number;
  // 5. Operations
  tasksCompleted: number;
  overdueActivitiesCount: number;
  followUpCompletionRatePct: number;
  // 6. Revenue (strictly recognized company revenue, separate from Investment AUM)
  recognizedRevenue: number;
}

function inDateRange(dateISO: string | undefined, startISO: string, endISO: string): boolean {
  if (!dateISO || dateISO.length < 10) return false;
  const d = dateISO.slice(0, 10);
  return d >= startISO && d <= endISO;
}

/**
 * Computes strictly separated metrics per employee (or firm-wide when employeeId === 'ALL')
 * for a given date window, applying target attribution % cleanly without double counting.
 */
export function computeEmployeePeriodMetrics(params: {
  state: CRMState;
  employeeId: string; // 'ALL' or EMP-XX
  periodStart: string;
  periodEnd: string;
  todayISO: string;
  attributionPct?: number;
}): EmployeeBusinessMetricsBreakdown {
  const { state, employeeId, periodStart, periodEnd, todayISO, attributionPct = 100 } = params;
  const isAll = employeeId === 'ALL';
  const emp = state.employees.find((e) => e.id === employeeId);
  const attrFactor = isAll ? 1 : Math.max(0, Math.min(100, attributionPct)) / 100;

  const matchesEmp = (id?: string) => (isAll ? true : id === employeeId);

  const clientMap = new Map(state.clients.filter((c) => !c.isArchived).map((c) => [c.id, c]));

  // Leads in range
  const periodLeads = state.leads.filter(
    (l) => !l.isArchived && matchesEmp(l.leadOwnerId) && inDateRange(l.createdAt, periodStart, periodEnd)
  );
  const leadsGenerated = periodLeads.length;
  const leadsContacted = periodLeads.filter((l) => Boolean(l.lastContactedDate) || l.workingStage !== 'Initial Contact').length;
  const leadsQualified = periodLeads.filter(
    (l) => l.workingStage !== 'Initial Contact' && l.closureOutcome !== 'Lost'
  ).length;
  const leadsConverted = state.leads.filter(
    (l) =>
      matchesEmp(l.leadOwnerId) &&
      l.closureOutcome === 'Converted' &&
      inDateRange(l.conversionDate || l.createdAt, periodStart, periodEnd)
  ).length;

  // Clients
  const managedClients = Array.from(clientMap.values()).filter((c) =>
    matchesEmp(c.assignments?.primaryRmId ?? c.relationshipManagerId)
  );
  const newClientsOnboarded = managedClients.filter((c) =>
    inDateRange(c.onboardedDate || c.clientSince, periodStart, periodEnd)
  ).length;
  const activeClientsManaged = managedClients.filter((c) => c.clientStatus !== 'Inactive').length;
  const kycCompleted = managedClients.filter(
    (c) =>
      c.kycDetails?.kycStatus === 'Verified' &&
      inDateRange(c.kycDetails?.verifiedDate || c.onboardedDate, periodStart, periodEnd)
  ).length;

  const clientReviewsCompleted = state.reviews.filter(
    (r) =>
      r.status === 'Completed' &&
      matchesEmp(r.advisorId) &&
      inDateRange(r.reviewDate, periodStart, periodEnd)
  ).length;

  const meetingsConducted = (state.meetings || []).filter(
    (m) =>
      m.status === 'Completed' &&
      matchesEmp(m.advisorId) &&
      inDateRange(m.meetingDate, periodStart, periodEnd)
  ).length;

  // Investments (attributed to broughtByEmployeeId or primaryRmId)
  const validInvestments = state.investments.filter((inv) => {
    if (inv.transactionStatus === 'Cancelled' || inv.transactionStatus === 'Rejected') return false;
    const c = clientMap.get(inv.clientId);
    if (!c) return false;
    const ownerId =
      inv.broughtByEmployeeId !== undefined
        ? inv.broughtByEmployeeId
        : c.assignments?.primaryRmId ?? c.relationshipManagerId;
    return matchesEmp(ownerId);
  });

  const periodInvestments = validInvestments.filter((inv) =>
    inDateRange(inv.investmentDate, periodStart, periodEnd)
  );

  let freshInvestmentAmount = 0;
  let existingClientAdditionalInvestment = 0;
  let monthlySipCommitmentAmount = 0;
  let activeMutualFundCount = 0;
  let newInsurancePoliciesCount = 0;
  let insurancePremiumMobilized = 0;

  for (const inv of periodInvestments) {
    const client = clientMap.get(inv.clientId);
    const isInsurance =
      inv.productCategory === 'LIC' ||
      inv.productCategory === 'Life Insurance' ||
      inv.productCategory === 'Health Insurance' ||
      inv.productCategory === 'Insurance';

    if (isInsurance) {
      newInsurancePoliciesCount += 1;
      insurancePremiumMobilized += Math.round((Number(inv.investedAmount) || 0) * attrFactor);
    } else {
      const amt = Math.round((Number(inv.investedAmount) || 0) * attrFactor);
      const clientOnboard = client?.onboardedDate || client?.clientSince || '';
      if (inDateRange(clientOnboard, periodStart, periodEnd)) {
        freshInvestmentAmount += amt;
      } else {
        existingClientAdditionalInvestment += amt;
      }
      if (inv.productCategory === 'Mutual Funds') {
        activeMutualFundCount += 1;
      }
      if (inv.sipAmount && inv.sipAmount > 0) {
        monthlySipCommitmentAmount += Math.round(Number(inv.sipAmount) * attrFactor);
      }
    }
  }

  const totalAumManaged = validInvestments.reduce(
    (sum, inv) => sum + (inv.valuationStatus === 'Missing' ? 0 : Number(inv.currentValue) || 0),
    0
  );

  // Operations
  const empTasks = state.tasks.filter((t) => matchesEmp(t.assignedToId));
  const periodTasks = empTasks.filter((t) => inDateRange(t.dueDate, periodStart, periodEnd));
  const tasksCompleted = empTasks.filter(
    (t) => t.status === 'Completed' && inDateRange(t.completionDate || t.dueDate, periodStart, periodEnd)
  ).length;
  const overdueActivitiesCount = empTasks.filter(
    (t) => t.status !== 'Completed' && t.status !== 'Cancelled' && (t.dueDate < todayISO || t.status === 'Overdue')
  ).length;
  const followUpCompletionRatePct =
    periodTasks.length > 0
      ? Math.round((periodTasks.filter((t) => t.status === 'Completed').length / periodTasks.length) * 100)
      : tasksCompleted > 0
      ? 100
      : 0;

  // Revenue (strictly recognized revenue, separate from AUM/Investment Amount)
  const recognizedRevenue = state.revenues
    .filter(
      (r) =>
        r.revenueStatus !== 'Cancelled' &&
        matchesEmp(r.employeeId) &&
        inDateRange(r.revenueDate, periodStart, periodEnd)
    )
    .reduce((sum, r) => sum + Math.round((Number(r.recognizedRevenue) || 0) * attrFactor), 0);

  return {
    employeeId,
    employeeName: isAll ? 'Consolidated Office (All Members)' : emp?.name || employeeId,
    leadsGenerated,
    leadsContacted,
    leadsQualified,
    leadsConverted,
    newClientsOnboarded,
    activeClientsManaged,
    clientReviewsCompleted,
    meetingsConducted,
    kycCompleted,
    freshInvestmentAmount,
    existingClientAdditionalInvestment,
    monthlySipCommitmentAmount,
    activeMutualFundCount,
    totalAumManaged,
    newInsurancePoliciesCount,
    insurancePremiumMobilized,
    tasksCompleted,
    overdueActivitiesCount,
    followUpCompletionRatePct,
    recognizedRevenue,
  };
}

function buildChangeMeta(
  prevVal: number,
  currVal: number,
  normalizeFactor = 1
): { changePct: number | null; changeLabel: string } {
  const adjPrev = prevVal * normalizeFactor;
  if (adjPrev <= 0 && currVal > 0) {
    return { changePct: null, changeLabel: 'New Activity' };
  }
  if (adjPrev <= 0 && currVal <= 0) {
    return { changePct: 0, changeLabel: '0.0%' };
  }
  const pct = ((currVal - adjPrev) / adjPrev) * 100;
  const rounded = Math.round(pct * 10) / 10;
  return {
    changePct: rounded,
    changeLabel: `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}%`,
  };
}

export function generateFortnightlyReport(params: {
  state: CRMState;
  employeeId: string; // 'ALL' or EMP-XX
  mode: FortnightMode;
  monthYYYYMM?: string;
  customStartISO?: string;
  todayISO: string;
  generatedById: string;
  generationMode?: 'Manual' | 'Scheduled';
}): FortnightlyReportSnapshot {
  const {
    state,
    employeeId,
    mode,
    monthYYYYMM,
    customStartISO,
    todayISO,
    generatedById,
    generationMode = 'Manual',
  } = params;

  const window = buildFortnightWindow({ mode, monthYYYYMM, customStartISO, todayISO });
  const thresholds = state.settings.targetThresholds;

  const current = computeEmployeePeriodMetrics({
    state,
    employeeId,
    periodStart: window.periodStart,
    periodEnd: window.periodEnd,
    todayISO,
  });

  const previous = computeEmployeePeriodMetrics({
    state,
    employeeId,
    periodStart: window.previousPeriodStart,
    periodEnd: window.previousPeriodEnd,
    todayISO,
  });

  const curDays = daysInRangeInclusive(window.periodStart, window.periodEnd);
  const prevDays = daysInRangeInclusive(window.previousPeriodStart, window.previousPeriodEnd);
  const normFactor = curDays / prevDays;

  const empTargets = (state.employeeTargets || []).filter(
    (t) => (employeeId === 'ALL' || t.employeeId === employeeId) && t.periodType === 'Fortnightly'
  );
  const sumTarget = (cat: TargetKpiCategory, fallback: number): number => {
    const matched = empTargets.filter((t) => t.kpiCategory === cat);
    if (matched.length === 0) return fallback;
    return matched.reduce((s, t) => s + t.targetValue, 0);
  };

  const isAll = employeeId === 'ALL';
  const emp = state.employees.find((e) => e.id === employeeId);
  const defaultInvTarget = isAll
    ? 5500000
    : emp?.monthlyAumTarget
    ? Math.round(emp.monthlyAumTarget / 2)
    : 1500000;
  const defaultRevTarget = isAll
    ? Math.round((state.settings.monthlyCompanyRevenueTarget || 1850000) / 2)
    : emp?.monthlyRevenueTarget
    ? Math.round(emp.monthlyRevenueTarget / 2)
    : 250000;

  const rawRows: Array<{
    category: TargetKpiCategory;
    parameter: string;
    unit: 'Count' | 'INR' | 'Percent';
    target: number;
    prev: number;
    curr: number;
    applyNorm?: boolean;
  }> = [
    {
      category: 'Lead Management',
      parameter: 'New Leads Generated',
      unit: 'Count',
      target: sumTarget('Lead Management', isAll ? 20 : 8),
      prev: previous.leadsGenerated,
      curr: current.leadsGenerated,
      applyNorm: true,
    },
    {
      category: 'Lead Management',
      parameter: 'Leads Converted',
      unit: 'Count',
      target: isAll ? 6 : 2,
      prev: previous.leadsConverted,
      curr: current.leadsConverted,
      applyNorm: true,
    },
    {
      category: 'Client Management',
      parameter: 'New Clients Onboarded',
      unit: 'Count',
      target: sumTarget('Client Management', isAll ? 6 : 2),
      prev: previous.newClientsOnboarded,
      curr: current.newClientsOnboarded,
      applyNorm: true,
    },
    {
      category: 'Client Management',
      parameter: 'Client Reviews & Meetings Conducted',
      unit: 'Count',
      target: isAll ? 12 : 4,
      prev: previous.clientReviewsCompleted + previous.meetingsConducted,
      curr: current.clientReviewsCompleted + current.meetingsConducted,
      applyNorm: true,
    },
    {
      category: 'Investment Business',
      parameter: 'Fresh + Additional Investment Mobilized',
      unit: 'INR',
      target: sumTarget('Investment Business', defaultInvTarget),
      prev: previous.freshInvestmentAmount + previous.existingClientAdditionalInvestment,
      curr: current.freshInvestmentAmount + current.existingClientAdditionalInvestment,
      applyNorm: true,
    },
    {
      category: 'Investment Business',
      parameter: 'Monthly SIP Commitments Added',
      unit: 'INR',
      target: isAll ? 150000 : 50000,
      prev: previous.monthlySipCommitmentAmount,
      curr: current.monthlySipCommitmentAmount,
      applyNorm: true,
    },
    {
      category: 'Insurance Business',
      parameter: 'Insurance Premium Mobilized',
      unit: 'INR',
      target: sumTarget('Insurance Business', isAll ? 400000 : 150000),
      prev: previous.insurancePremiumMobilized,
      curr: current.insurancePremiumMobilized,
      applyNorm: true,
    },
    {
      category: 'Operations',
      parameter: 'Tasks Completed',
      unit: 'Count',
      target: sumTarget('Operations', isAll ? 18 : 6),
      prev: previous.tasksCompleted,
      curr: current.tasksCompleted,
      applyNorm: true,
    },
    {
      category: 'Operations',
      parameter: 'Follow-up Completion Rate',
      unit: 'Percent',
      target: 85,
      prev: previous.followUpCompletionRatePct,
      curr: current.followUpCompletionRatePct,
      applyNorm: false,
    },
    {
      category: 'Revenue',
      parameter: 'Recognized Company Revenue',
      unit: 'INR',
      target: sumTarget('Revenue', defaultRevTarget),
      prev: previous.recognizedRevenue,
      curr: current.recognizedRevenue,
      applyNorm: true,
    },
  ];

  const rows: FortnightlyComparisonRow[] = rawRows.map((item) => {
    const achievementPct =
      item.target > 0 ? Math.round((item.curr / item.target) * 1000) / 10 : null;
    const { changePct, changeLabel } = buildChangeMeta(
      item.prev,
      item.curr,
      item.applyNorm ? normFactor : 1
    );
    const status = classifyTargetStatus(achievementPct, item.curr, thresholds);
    return {
      category: item.category,
      parameter: item.parameter,
      unit: item.unit,
      targetValue: item.target,
      previousValue: item.prev,
      currentValue: item.curr,
      achievementPct,
      changePct,
      changeLabel,
      status,
    };
  });

  // Grounded AI Performance Analysis (strictly factual, derived from actual CRM numbers)
  const highlights = rows
    .filter((r) => (r.achievementPct ?? 0) >= 80 || r.changeLabel === 'New Activity')
    .map((r) => {
      const valStr = r.unit === 'INR' ? formatINR(r.currentValue) : r.unit === 'Percent' ? `${r.currentValue}%` : `${r.currentValue}`;
      return `${r.parameter}: ${valStr} (${r.achievementPct ?? 0}% of target, ${r.changeLabel} vs prior fortnight).`;
    });

  const missedTargets = rows
    .filter((r) => r.status === 'Not Started' || r.status === 'Needs Attention')
    .map((r) => `${r.parameter} (${r.status}: ${r.achievementPct ?? 0}% achieved vs target).`);

  const needsAttention = rows
    .filter((r) => r.status === 'In Progress' || (r.changePct !== null && r.changePct < 0))
    .map((r) => `${r.parameter}: ${r.changeLabel} period-over-period.`);

  const pendingWorkImpact: string[] = [];
  if (current.overdueActivitiesCount > 0) {
    pendingWorkImpact.push(
      `${current.overdueActivitiesCount} overdue follow-up/task(s) remain open, slowing pipeline conversion and review completion.`
    );
  }
  const atRiskMeetings = (state.meetings || []).filter(
    (m) => (employeeId === 'ALL' || m.advisorId === employeeId) && (m.status === 'At Risk' || m.riskFlagged)
  ).length;
  if (atRiskMeetings > 0) {
    pendingWorkImpact.push(
      `${atRiskMeetings} meeting(s) flagged At Risk require rescheduling links or confirmation.`
    );
  }

  const recommendations: string[] = [];
  if (missedTargets.length > 0) {
    recommendations.push(
      `Prioritize closed-loop follow-up on ${rows
        .filter((r) => r.status === 'Not Started' || r.status === 'Needs Attention')
        .slice(0, 2)
        .map((r) => r.parameter)
        .join(' and ')} during the next 7 days.`
    );
  }
  if (current.overdueActivitiesCount > 0) {
    recommendations.push('Clear overdue tasks and send one-click reschedule slots to pending review clients.');
  }
  if (recommendations.length === 0) {
    recommendations.push('Maintain current cadence on client portfolio reviews, SIP top-ups, and timely KYC closures.');
  }

  const summaryText = `${current.employeeName} (${window.periodLabel}): Achieved ${formatINR(
    current.freshInvestmentAmount + current.existingClientAdditionalInvestment
  )} in investment inflows, ${formatINR(current.insurancePremiumMobilized)} in insurance premium, and ${formatINR(
    current.recognizedRevenue
  )} in recognized revenue across ${current.tasksCompleted} completed operations task(s).`;

  return {
    id: `FNR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    employeeId,
    employeeName: current.employeeName,
    periodLabel: window.periodLabel,
    periodType: window.periodType,
    periodStart: window.periodStart,
    periodEnd: window.periodEnd,
    previousPeriodStart: window.previousPeriodStart,
    previousPeriodEnd: window.previousPeriodEnd,
    normalizedNote: window.normalizedNote,
    rows,
    aiAnalysis: {
      highlights: highlights.length > 0 ? highlights : ['Baseline operational activity recorded for this period.'],
      missedTargets,
      needsAttention,
      pendingWorkImpact:
        pendingWorkImpact.length > 0 ? pendingWorkImpact : ['No critical overdue bottlenecks flagged.'],
      recommendations,
      summaryText,
    },
    generatedById,
    generationMode,
    createdAt: new Date().toISOString(),
  };
}

export function exportFortnightlyReportExcel(report: FortnightlyReportSnapshot): void {
  const rowsData = report.rows.map((r) => ({
    Category: r.category,
    Parameter: r.parameter,
    Unit: r.unit,
    Target: r.targetValue,
    'Previous Fortnight': r.previousValue,
    'Current Fortnight': r.currentValue,
    'Achievement %': r.achievementPct !== null ? `${r.achievementPct}%` : 'N/A',
    'Change %': r.changeLabel,
    Status: r.status,
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rowsData);
  XLSX.utils.book_append_sheet(wb, ws, 'Fortnightly Performance');

  const analysisRows = [
    { Section: 'Summary', Details: report.aiAnalysis.summaryText },
    ...report.aiAnalysis.highlights.map((h) => ({ Section: 'Highlight', Details: h })),
    ...report.aiAnalysis.missedTargets.map((m) => ({ Section: 'Missed Target', Details: m })),
    ...report.aiAnalysis.pendingWorkImpact.map((p) => ({ Section: 'Pending Work Impact', Details: p })),
    ...report.aiAnalysis.recommendations.map((rec) => ({ Section: 'Recommendation', Details: rec })),
  ];
  const wsAnalysis = XLSX.utils.json_to_sheet(analysisRows);
  XLSX.utils.book_append_sheet(wb, wsAnalysis, 'AI Analysis');

  const safeName = report.employeeName.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase();
  XLSX.writeFile(wb, `iyojana_fortnightly_report_${safeName}_${report.periodStart}.xlsx`);
}
