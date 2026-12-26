import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Cake,
  CalendarClock,
  CheckCircle2,
  Eye,
  TrendingUp,
  UserCheck,
  Sparkles,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { ConsolidatedOverdueActivity, Priority } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
} from '@/src/components/ui/primitives';
import {
  buildConsolidatedOverdueActivities,
  computeEmployeeInvestmentSplit,
  computeMonthlyRevenueMetrics,
  formatMonthLabel,
  type InvestmentPeriodFilter,
  type ReportingPeriodMode,
} from '@/src/lib/analytics';
import {
  addDaysIST,
  formatDateIN,
  formatINR,
  formatINRCompact,
  getTodayISO_IST,
} from '@/src/lib/formatters';
import { buildUpcomingCelebrations } from '@/src/lib/familyCelebrations';
import { cn } from '@/src/lib/utils';

function getRecentMonthsList(currentYYYYMM: string, count = 6): string[] {
  const [y, m] = currentYYYYMM.split('-').map(Number);
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function getDaysUntilNextBirthday(dobISO: string, todayISO: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobISO) || !/^\d{4}-\d{2}-\d{2}$/.test(todayISO)) return null;
  const [ty, tm, td] = todayISO.split('-').map(Number);
  const todayUTC = Date.UTC(ty, tm - 1, td);
  const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const [, dm, ddRaw] = dobISO.split('-').map(Number);
  const ddThisYear = dm === 2 && ddRaw === 29 && !isLeap(ty) ? 28 : ddRaw;
  let nextBdayUTC = Date.UTC(ty, dm - 1, ddThisYear);
  if (nextBdayUTC < todayUTC) {
    const ddNextYear = dm === 2 && ddRaw === 29 && !isLeap(ty + 1) ? 28 : ddRaw;
    nextBdayUTC = Date.UTC(ty + 1, dm - 1, ddNextYear);
  }
  return Math.round((nextBdayUTC - todayUTC) / 86_400_000);
}

function priorityStyle(priority: Priority) {
  if (priority === 'High') {
    return {
      text: 'text-[#DC2626] dark:text-red-400 font-bold',
      surface: 'bg-red-50/70 dark:bg-red-950/25 border-red-200/80 dark:border-red-900/50',
      badge: 'bg-[#DC2626] text-white',
    };
  }
  if (priority === 'Medium') {
    return {
      text: 'text-[#D97706] dark:text-amber-400 font-semibold',
      surface: 'bg-white dark:bg-[#121E31] border-slate-200/80 dark:border-slate-800',
      badge: 'bg-amber-100 text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300',
    };
  }
  return {
    text: 'text-[#16A34A] dark:text-emerald-400 font-medium',
    surface: 'bg-white dark:bg-[#121E31] border-slate-200/80 dark:border-slate-800',
    badge: 'bg-emerald-100 text-[#15803D] dark:bg-emerald-950/60 dark:text-emerald-300',
  };
}

export default function DashboardPage() {
  const {
    state,
    activeActor,
    getClientName,
    getEmployeeName,
    completeOverdueActivity,
    rescheduleOverdueActivity,
    reassignOverdueActivity,
  } = useCRM();
  const navigate = useNavigate();

  const today = getTodayISO_IST();
  const currentMonthYYYYMM = today.slice(0, 7);
  const monthOptions = useMemo(() => getRecentMonthsList(currentMonthYYYYMM, 6), [currentMonthYYYYMM]);

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthYYYYMM);
  const [investmentPeriodMode, setInvestmentPeriodMode] = useState<ReportingPeriodMode>('current_month');
  const [hoveredAdvisorId, setHoveredAdvisorId] = useState<string | null>(null);

  // Overdue activity modals
  const [rescheduleTarget, setRescheduleTarget] = useState<ConsolidatedOverdueActivity | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<string>(today);
  const [reassignTarget, setReassignTarget] = useState<ConsolidatedOverdueActivity | null>(null);
  const [reassignEmpId, setReassignEmpId] = useState<string>('');
  const [lookupScope, setLookupScope] = useState<'CLIENTS' | 'LEADS' | 'PRODUCTS' | 'CONTACTS'>('CLIENTS');
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupOpen, setLookupOpen] = useState(false);

  const canReassign = activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager';

  // 1. Dynamic Monthly Target & Achieved Target metrics
  const monthlyMetrics = useMemo(
    () =>
      computeMonthlyRevenueMetrics(
        state.revenues,
        state.businessGoals,
        state.settings,
        selectedMonth
      ),
    [state.revenues, state.businessGoals, state.settings, selectedMonth]
  );

  // 2. Investment Brought In — Employee Contribution segmented bar
  const investmentFilter: InvestmentPeriodFilter = useMemo(
    () => ({ mode: investmentPeriodMode }),
    [investmentPeriodMode]
  );

  const investmentSplit = useMemo(
    () =>
      computeEmployeeInvestmentSplit(
        state.investments,
        state.clients,
        state.employees,
        investmentFilter,
        today
      ),
    [state.investments, state.clients, state.employees, investmentFilter, today]
  );

  const activeTooltipSeg = useMemo(
    () => investmentSplit.segments.find((s) => s.employeeId === hoveredAdvisorId) || null,
    [investmentSplit.segments, hoveredAdvisorId]
  );

  // 3. Consolidated Client Overdue Activities (Client Reviews & KYC Servicing — separate from Task Queue)
  const overdueActivities = useMemo(
    () =>
      buildConsolidatedOverdueActivities(state, today).filter(
        (item) => item.sourceKind !== 'task'
      ),
    [state, today]
  );

  // 4. Upcoming Client Birthdays (sorted chronologically from today, wrapping across year-end)
  const upcomingBirthdays = useMemo(() => {
    return state.clients
      .filter((c) => !c.isArchived && c.clientStatus !== 'Inactive')
      .map((client) => ({
        client,
        daysUntil: getDaysUntilNextBirthday(client.dob, today),
      }))
      .filter((entry): entry is { client: (typeof state.clients)[number]; daysUntil: number } => entry.daysUntil !== null)
      .sort((a, b) => a.daysUntil - b.daysUntil || a.client.fullName.localeCompare(b.client.fullName));
  }, [state.clients, today]);

  const meetingsAtRisk = useMemo(() => {
    return (state.meetings || []).filter(
      (m) => m.status === 'At Risk' || m.status === 'Rescheduling Requested' || m.riskFlagged
    );
  }, [state.meetings]);

  const upcomingFamilyMilestones = useMemo(() => {
    return buildUpcomingCelebrations({
      clients: state.clients,
      employees: state.employees,
      communicationLogs: state.communicationLogs || [],
      todayISO: today,
      windowDays: state.settings.celebrationConfig?.upcomingWindowDays || 30,
    });
  }, [state.clients, state.employees, state.communicationLogs, today, state.settings.celebrationConfig]);

  const goalsRequiringReview = useMemo(() => {
    const flaggedGoals = state.goals
      .filter((g) => g.goalStatus === 'At Risk' || g.goalStatus === 'Behind')
      .map((g) => ({
        id: g.id,
        title: g.goalName,
        clientName: getClientName(g.linkedId),
        tag: g.goalStatus,
        route: g.linkedType === 'Client' ? `/clients/${g.linkedId}` : '/ai-goal-planner',
      }));
    const pendingAiPlans = (state.aiGoalPlans || [])
      .filter((p) => !p.advisorApproved)
      .map((p) => ({
        id: p.id,
        title: `${p.goalName} (AI Plan)`,
        clientName: getClientName(p.clientId),
        tag: 'Pending Approval',
        route: `/ai-goal-planner?clientId=${p.clientId}`,
      }));
    return [...flaggedGoals, ...pendingAiPlans];
  }, [state.goals, state.aiGoalPlans, getClientName]);

  const handleOpenReschedule = (item: ConsolidatedOverdueActivity) => {
    setRescheduleTarget(item);
    setRescheduleDate(today);
  };

  const handleConfirmReschedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleDate) return;
    rescheduleOverdueActivity(rescheduleTarget, rescheduleDate);
    toast.success(`Rescheduled "${rescheduleTarget.title}" to ${formatDateIN(rescheduleDate)}.`);
    setRescheduleTarget(null);
  };

  const handleOpenReassign = (item: ConsolidatedOverdueActivity) => {
    setReassignTarget(item);
    setReassignEmpId(item.assignedToId || state.employees[0]?.id || 'EMP-03');
  };

  const handleConfirmReassign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignTarget || !reassignEmpId) return;
    reassignOverdueActivity(reassignTarget, reassignEmpId);
    toast.success(`Reassigned "${reassignTarget.title}" to ${getEmployeeName(reassignEmpId)}.`);
    setReassignTarget(null);
  };

  const handleNavigateActivity = (item: ConsolidatedOverdueActivity) => {
    if (item.sourceKind === 'review') {
      navigate('/reviews');
      return;
    }
    if (item.relatedType === 'Client') {
      navigate(`/clients/${item.relatedId}`);
    } else {
      navigate(`/leads?highlight=${item.relatedId}`);
    }
  };

  const achievedFillPct = monthlyMetrics.isZeroTarget
    ? monthlyMetrics.achieved > 0
      ? 100
      : 0
    : Math.min(100, Math.max(0, monthlyMetrics.pct));

  const commandCentre = useMemo(() => {
    const tomorrow = addDaysIST(today, 1);
    const openLeads = state.leads.filter(
      (l) => !l.isArchived && l.leadStatus !== 'CLOSED' && !l.convertedClientId && l.closureOutcome !== 'Converted'
    );
    const pendingTasks = state.tasks.filter(
      (t) => t.status !== 'Completed' && t.status !== 'Cancelled'
    );
    const todayTasks = pendingTasks.filter((t) => t.dueDate === today).length;
    const tomorrowTasks = pendingTasks.filter((t) => t.dueDate === tomorrow).length;
    const overdueTasks = pendingTasks.filter((t) => t.dueDate < today).length;
    const uncontactedLeads = openLeads.filter(
      (l) => l.workingStage === 'Initial Contact' || l.workingStage === 'New Lead' || !l.nextFollowUpDate
    ).length;
    const pendingPartnerItems =
      (state.partnerOnboardings || []).filter((p) => p.overallStatus !== 'Activated').length +
      (state.approvedBaskets || []).filter((b) => b.status !== 'Executed').length;
    const incompleteKyc = state.clients.filter(
      (c) => !c.isArchived && c.kycDetails.kycStatus !== 'Verified'
    ).length;
    return {
      todayTasks,
      tomorrowTasks,
      overdueTasks,
      uncontactedLeads,
      pendingPartnerItems,
      incompleteKyc,
    };
  }, [state.leads, state.tasks, state.partnerOnboardings, state.approvedBaskets, state.clients, today]);

  const quickLookupHits = useMemo(() => {
    const q = lookupQuery.trim().toLowerCase();
    if (lookupScope === 'CLIENTS') {
      return state.clients
        .filter(
          (c) =>
            !c.isArchived &&
            (!q || c.fullName.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || c.mobile.includes(q))
        )
        .slice(0, 6)
        .map((c) => ({
          id: c.id,
          label: c.fullName,
          meta: `${c.id} · ${c.segment} · ${c.mobile}`,
          route: `/clients/${c.id}`,
        }));
    }
    if (lookupScope === 'LEADS') {
      return state.leads
        .filter(
          (l) =>
            !l.isArchived &&
            !l.convertedClientId &&
            l.leadStatus !== 'CLOSED' &&
            (!q || l.fullName.toLowerCase().includes(q) || l.id.toLowerCase().includes(q) || l.mobile.includes(q))
        )
        .slice(0, 6)
        .map((l) => ({
          id: l.id,
          label: l.fullName,
          meta: `${l.productInterest} · ${l.workingStage}`,
          route: `/leads?lead=${l.id}`,
        }));
    }
    if (lookupScope === 'PRODUCTS') {
      return state.products
        .filter((p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
        .slice(0, 6)
        .map((p) => ({
          id: p.id,
          label: p.name,
          meta: `${p.category} · ${p.provider}`,
          route: '/products',
        }));
    }
    return (state.contacts || [])
      .filter(
        (cnt) =>
          !q ||
          cnt.fullName.toLowerCase().includes(q) ||
          cnt.mobile.includes(q) ||
          (cnt.clientNeed || '').toLowerCase().includes(q)
      )
      .slice(0, 6)
      .map((cnt) => ({
        id: cnt.id,
        label: cnt.fullName,
        meta: cnt.clientNeed || cnt.mobile,
        route: '/contacts',
      }));
  }, [lookupScope, lookupQuery, state.clients, state.leads, state.products, state.contacts]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Executive Dashboard"
        subtitle="Operational focus across monthly revenue targets, advisor investment inflows, overdue client activities, and upcoming birthdays"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate('/ai-assistant')}>
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              AI Briefing
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate('/investments')}>
              Investment Lineage
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate('/reports')}>
              Reports Dashboard
            </Button>
            <Button variant="accent" size="sm" onClick={() => navigate('/leads?new=1')}>
              + New Lead
            </Button>
          </>
        }
      />

      {/* Employee Daily Command Centre Strip */}
      <Card className="p-3 bg-gradient-to-r from-slate-50 via-white to-amber-50/40 dark:from-[#0F1929] dark:via-[#121E31] dark:to-amber-950/20">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="text-xs font-semibold text-[#14243A] dark:text-white">
            Daily Command Centre · {activeActor.name} ({formatDateIN(today)})
          </div>
          <div className="relative flex items-center h-8 rounded-lg bg-white dark:bg-[#0F1929] border border-slate-200 dark:border-slate-700 w-full sm:w-80">
            <select
              aria-label="Quick lookup category"
              value={lookupScope}
              onChange={(e) => {
                setLookupScope(e.target.value as typeof lookupScope);
                setLookupOpen(true);
              }}
              className="h-full pl-2 pr-1 text-[11px] font-medium bg-transparent border-r border-slate-200 dark:border-slate-700 text-[#14243A] dark:text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="CLIENTS" className="bg-white dark:bg-[#121E31]">Clients</option>
              <option value="LEADS" className="bg-white dark:bg-[#121E31]">Leads</option>
              <option value="PRODUCTS" className="bg-white dark:bg-[#121E31]">Products</option>
              <option value="CONTACTS" className="bg-white dark:bg-[#121E31]">Contacts</option>
            </select>
            <Search className="w-3.5 h-3.5 text-slate-400 ml-2 shrink-0 pointer-events-none" />
            <input
              type="text"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              onFocus={() => setLookupOpen(true)}
              onBlur={() => setTimeout(() => setLookupOpen(false), 180)}
              placeholder={`Quick jump ${lookupScope.toLowerCase()}...`}
              className="w-full h-full px-2 bg-transparent text-xs text-[#14243A] dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
            {lookupOpen && quickLookupHits.length > 0 && (
              <div className="absolute left-0 right-0 top-9 rounded-lg bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 shadow-lg z-30 divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                {quickLookupHits.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    onMouseDown={() => {
                      navigate(hit.route);
                      setLookupQuery('');
                      setLookupOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1A2B44] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#14243A] dark:text-white truncate">{hit.label}</div>
                      <div className="text-[10px] text-slate-500 truncate">{hit.meta}</div>
                    </div>
                    <ArrowRight className="w-3 h-3 text-[#12A89D] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          <button
            type="button"
            onClick={() => navigate('/tasks')}
            className="text-left p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1929] hover:border-[#12A89D] transition-colors cursor-pointer"
          >
            <div className="text-[10px] text-slate-500">Due Today</div>
            <div className="text-sm font-bold font-mono-num text-[#12A89D]">{commandCentre.todayTasks}</div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/tasks')}
            className="text-left p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1929] hover:border-red-400 transition-colors cursor-pointer"
          >
            <div className="text-[10px] text-slate-500">Overdue Tasks</div>
            <div className="text-sm font-bold font-mono-num text-red-600 dark:text-red-400">{commandCentre.overdueTasks}</div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/calendar')}
            className="text-left p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1929] hover:border-[#12A89D] transition-colors cursor-pointer"
          >
            <div className="text-[10px] text-slate-500">Tomorrow Queue</div>
            <div className="text-sm font-bold font-mono-num text-[#14243A] dark:text-white">{commandCentre.tomorrowTasks}</div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/leads')}
            className="text-left p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1929] hover:border-amber-400 transition-colors cursor-pointer"
          >
            <div className="text-[10px] text-slate-500">Uncontacted / No Date</div>
            <div className="text-sm font-bold font-mono-num text-amber-600 dark:text-amber-400">{commandCentre.uncontactedLeads}</div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/clients')}
            className="text-left p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1929] hover:border-[#12A89D] transition-colors cursor-pointer"
          >
            <div className="text-[10px] text-slate-500">KYC Pending</div>
            <div className="text-sm font-bold font-mono-num text-[#14243A] dark:text-white">{commandCentre.incompleteKyc}</div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/partners')}
            className="text-left p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1929] hover:border-[#12A89D] transition-colors cursor-pointer"
          >
            <div className="text-[10px] text-slate-500">Partners &amp; Baskets</div>
            <div className="text-sm font-bold font-mono-num text-[#14243A] dark:text-white">{commandCentre.pendingPartnerItems}</div>
          </button>
        </div>
      </Card>

      {/* Section 1: Monthly Target & Achieved Target (Two Separate Compact Horizontal Bars) */}
      <section aria-label="Monthly Revenue Target and Achievement" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#12A89D]" />
            <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
              Monthly Revenue Performance
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Source: {monthlyMetrics.targetSourceLabel}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Reporting Month:</span>
            <NativeSelect
              aria-label="Reporting Month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="h-7 w-32 text-xs"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Bar 1: Monthly Target */}
          <Card className="p-3.5 space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                  Monthly Target
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Assigned target for {formatMonthLabel(selectedMonth)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold font-mono-num text-[#14243A] dark:text-white">
                  {formatINR(monthlyMetrics.target)}
                </div>
                <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                  {formatINRCompact(monthlyMetrics.target)}
                </div>
              </div>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  monthlyMetrics.isZeroTarget ? 'bg-slate-300 dark:bg-slate-600' : 'bg-[#14243A] dark:bg-slate-300'
                )}
                style={{ width: monthlyMetrics.isZeroTarget ? '0%' : '100%' }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>{monthlyMetrics.isZeroTarget ? 'Zero target configured for this period' : 'Baseline: 100%'}</span>
              <span className="font-mono-num">{monthlyMetrics.targetSourceLabel}</span>
            </div>
          </Card>

          {/* Bar 2: Achieved Target */}
          <Card className="p-3.5 space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#14243A] dark:text-white">
                    Achieved Target
                  </span>
                  {!monthlyMetrics.isZeroTarget && (
                    <span
                      className={cn(
                        'font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded',
                        monthlyMetrics.isExceeded
                          ? 'bg-emerald-100 text-[#15803D] dark:bg-emerald-950/60 dark:text-emerald-300'
                          : monthlyMetrics.pct >= 80
                          ? 'bg-teal-50 text-[#0F766E] dark:bg-teal-950/50 dark:text-teal-300'
                          : 'bg-amber-50 text-[#B45309] dark:bg-amber-950/50 dark:text-amber-300'
                      )}
                    >
                      {monthlyMetrics.pct.toFixed(1)}%
                      {monthlyMetrics.isExceeded ? ' · Target Exceeded' : ''}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Recognized revenue in {formatMonthLabel(selectedMonth)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold font-mono-num text-[#12A89D]">
                  {formatINR(monthlyMetrics.achieved)}
                </div>
                <div className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                  {formatINRCompact(monthlyMetrics.achieved)}
                </div>
              </div>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  monthlyMetrics.isExceeded
                    ? 'bg-[#16A34A]'
                    : monthlyMetrics.pct >= 80
                    ? 'bg-[#12A89D]'
                    : 'bg-[#D97706]'
                )}
                style={{ width: `${achievedFillPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {monthlyMetrics.isZeroTarget
                  ? 'Achievement % unavailable (target is ₹0)'
                  : monthlyMetrics.isExceeded
                  ? `Surplus: +${formatINR(monthlyMetrics.achieved - monthlyMetrics.target)}`
                  : `Remaining: ${formatINR(Math.max(0, monthlyMetrics.target - monthlyMetrics.achieved))}`}
              </span>
              <button
                type="button"
                onClick={() => navigate('/revenue')}
                className="text-[#12A89D] hover:underline font-medium cursor-pointer"
              >
                Open Revenue Master →
              </button>
            </div>
          </Card>
        </div>
      </section>

      {/* Section 2: Investment Brought In — Employee Contribution Segmented Horizontal Bar */}
      <Card className="p-4 space-y-3" aria-label="Investment Brought In by Advisor">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
              Investment Brought In
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Active deployed client investments by relationship advisor ({investmentSplit.periodLabel})
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wide text-slate-400">
                Combined Advisor Total
              </div>
              <div className="text-base font-bold font-mono-num text-[#14243A] dark:text-white">
                {formatINR(investmentSplit.combinedTotal)}{' '}
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  ({formatINRCompact(investmentSplit.combinedTotal)})
                </span>
              </div>
            </div>
            <NativeSelect
              aria-label="Investment period filter"
              value={investmentPeriodMode}
              onChange={(e) => setInvestmentPeriodMode(e.target.value as ReportingPeriodMode)}
              className="h-8 w-36 text-xs"
            >
              <option value="current_month">Current Month</option>
              <option value="last_3_months">Last 3 Months</option>
              <option value="all_time">All Periods</option>
            </NativeSelect>
          </div>
        </div>

        {/* Single Horizontal Rounded Segmented Rectangle (Zero axes, zero Recharts) */}
        <div className="relative">
          {investmentSplit.combinedTotal <= 0 ? (
            <div
              role="status"
              className="h-9 w-full rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              No Investments Recorded
            </div>
          ) : (
            <div
              role="img"
              aria-label="Investment brought in employee contribution segmented bar"
              className="h-9 w-full rounded-lg overflow-hidden flex border border-slate-200/80 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-800"
            >
              {investmentSplit.segments
                .filter((seg) => seg.amount > 0)
                .map((seg) => (
                  <div
                    key={seg.employeeId}
                    tabIndex={0}
                    onMouseEnter={() => setHoveredAdvisorId(seg.employeeId)}
                    onMouseLeave={() => setHoveredAdvisorId((curr) => (curr === seg.employeeId ? null : curr))}
                    onFocus={() => setHoveredAdvisorId(seg.employeeId)}
                    onBlur={() => setHoveredAdvisorId((curr) => (curr === seg.employeeId ? null : curr))}
                    style={{
                      width: `${seg.rawPct}%`,
                      backgroundColor: seg.color,
                    }}
                    className="h-full flex items-center justify-center text-white text-xs font-bold font-mono-num transition-opacity duration-150 hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-white/80 border-r border-white/25 last:border-r-0 cursor-pointer select-none"
                    title={`${seg.displayName}: ${formatINR(seg.amount)} (${seg.roundedPct}%)`}
                  >
                    {seg.rawPct >= 10 ? `${seg.roundedPct}%` : ''}
                  </div>
                ))}
            </div>
          )}

          {/* Hover / Keyboard Focus Floating Tooltip */}
          {activeTooltipSeg && (
            <div className="mt-2 inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#14243A] text-white text-xs shadow-md">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: activeTooltipSeg.color }}
              />
              <span className="font-semibold">{activeTooltipSeg.displayName}</span>
              <span className="text-slate-300">({activeTooltipSeg.employeeName})</span>
              <span className="font-mono-num font-bold text-[#4ADE80]">
                {formatINR(activeTooltipSeg.amount)}
              </span>
              <span className="font-mono-num text-slate-200">
                · {activeTooltipSeg.roundedPct}% · {activeTooltipSeg.count} holding{activeTooltipSeg.count === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </div>

        {/* Compact Legend + Unassigned Transparency Note */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            {investmentSplit.segments.map((seg) => (
              <div
                key={seg.employeeId}
                onMouseEnter={() => setHoveredAdvisorId(seg.employeeId)}
                onMouseLeave={() => setHoveredAdvisorId((curr) => (curr === seg.employeeId ? null : curr))}
                className="inline-flex items-center gap-2 cursor-default"
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="font-medium text-[#14243A] dark:text-white">{seg.displayName}</span>
                <span className="font-mono-num text-slate-600 dark:text-slate-300">
                  {formatINRCompact(seg.amount)} ({seg.roundedPct}%)
                </span>
              </div>
            ))}
          </div>

          {investmentSplit.unassignedCount > 0 && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
              Excludes {investmentSplit.unassignedCount} unassigned holding ({formatINRCompact(investmentSplit.unassignedAmount)})
            </span>
          )}
        </div>
      </Card>

      {/* Section 3: Unified Operational Block — Overdue Activities (50%) & Upcoming Birthdays (50%) */}
      <section>
        <Card className="p-0 overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
            {/* Left Half: Client Overdue Activities (Reviews & KYC Servicing) */}
            <div className="p-4 flex flex-col min-w-0">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display truncate">
                      Overdue Activities ({overdueActivities.length})
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Client reviews &amp; KYC reverifications past due
                    </p>
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => navigate('/reviews')}>
                  Reviews
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>

              <div className="space-y-1.5 mt-2.5 flex-1">
                {overdueActivities.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    No overdue client reviews or KYC reverifications.
                  </div>
                ) : (
                  overdueActivities.slice(0, 5).map((item) => {
                    const pStyle = priorityStyle(item.priority);
                    return (
                      <div
                        key={item.key}
                        className={cn(
                          'px-2.5 py-2 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors',
                          pStyle.surface
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-xs">
                            <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0', pStyle.badge)}>
                              {item.priority}
                            </span>
                            <span className="font-semibold text-[#14243A] dark:text-white truncate">
                              {item.title}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-300 truncate max-w-[160px]">
                              {item.relatedName}
                            </span>
                            <span>·</span>
                            <span>{getEmployeeName(item.assignedToId)}</span>
                            <span>·</span>
                            <span className="font-mono-num font-semibold text-[#DC2626] dark:text-red-400">
                              {formatDateIN(item.dueDate)} ({item.overdueDays}d overdue)
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleNavigateActivity(item)}
                            className="h-7 px-1.5 text-[11px]"
                            title="Open Record"
                          >
                            <Eye className="w-3 h-3" />
                            <span className="sr-only sm:not-sr-only">View</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              completeOverdueActivity(item);
                              toast.success(`Marked "${item.title}" completed.`);
                            }}
                            className="h-7 px-1.5 text-[11px] text-[#16A34A] hover:text-[#15803D]"
                            title="Mark Complete"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span className="sr-only sm:not-sr-only">Done</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenReschedule(item)}
                            className="h-7 px-1.5 text-[11px]"
                            title="Reschedule Due Date"
                          >
                            <CalendarClock className="w-3 h-3" />
                          </Button>
                          {canReassign && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenReassign(item)}
                              className="h-7 px-1.5 text-[11px]"
                              title="Reassign Owner (Admin/Manager)"
                            >
                              <UserCheck className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Half: Upcoming Birthdays */}
            <div className="p-4 flex flex-col min-w-0">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <Cake className="w-4 h-4 text-[#2563EB] shrink-0" />
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display truncate">
                      Upcoming Birthdays ({upcomingBirthdays.length})
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Active clients sorted by nearest celebration date
                    </p>
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => navigate('/calendar')}>
                  Calendar
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>

              <div className="space-y-1.5 mt-2.5 flex-1">
                {upcomingBirthdays.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    No client birthdays recorded.
                  </div>
                ) : (
                  upcomingBirthdays.slice(0, 5).map(({ client, daysUntil }) => (
                    <button
                      key={client.id}
                      type="button"
                      onClick={() => navigate(`/clients/${client.id}`)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#121E31] hover:border-[#12A89D] flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-[#14243A] dark:text-white truncate">
                            {client.fullName}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                            · {client.segment}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono-num">{formatDateIN(client.dob)}</span>
                          <span>·</span>
                          <span>RM: {getEmployeeName(client.assignments?.primaryRmId ?? client.relationshipManagerId)}</span>
                        </div>
                      </div>
                      <span
                        className={cn(
                          'font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded shrink-0',
                          daysUntil === 0
                            ? 'bg-[#12A89D] text-white'
                            : daysUntil <= 14
                            ? 'bg-blue-50 text-[#1D4ED8] dark:bg-blue-950/50 dark:text-blue-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        )}
                      >
                        {daysUntil === 0 ? 'Today' : `In ${daysUntil}d`}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </Card>
      </section>

      {/* Section 4: Compact Advisory Visibility Row (Meetings, Family Milestones, Goals Requiring Review) */}
      <section aria-label="Operational Advisory Alerts" className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card className="p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#14243A] dark:text-white font-display">
                Meetings Requiring Rescheduling
              </h3>
              <span className="font-mono-num text-sm font-bold text-[#DC2626] dark:text-red-400">
                {meetingsAtRisk.length}
              </span>
            </div>
            <div className="mt-2 space-y-1.5 text-xs">
              {meetingsAtRisk.length === 0 ? (
                <div className="text-slate-500">All scheduled meetings are clear of overlaps.</div>
              ) : (
                meetingsAtRisk.slice(0, 3).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => navigate('/calendar')}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:border-[#12A89D] transition-colors cursor-pointer"
                  >
                    <div className="font-medium text-[#14243A] dark:text-white truncate">{m.title}</div>
                    <div className="text-[11px] text-slate-500 font-mono-num">
                      {getClientName(m.clientId)} · {formatDateIN(m.meetingDate)} {m.startTime} · {m.status}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/calendar')}
            className="text-left text-[11px] font-medium text-[#12A89D] hover:underline cursor-pointer"
          >
            Open Calendar &amp; Rescheduling →
          </button>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#14243A] dark:text-white font-display">
                Upcoming Client &amp; Family Milestones (30d)
              </h3>
              <span className="font-mono-num text-sm font-bold text-[#2563EB] dark:text-blue-400">
                {upcomingFamilyMilestones.length}
              </span>
            </div>
            <div className="mt-2 space-y-1.5 text-xs">
              {upcomingFamilyMilestones.length === 0 ? (
                <div className="text-slate-500">No birthdays or anniversaries in the next 30 days.</div>
              ) : (
                upcomingFamilyMilestones.slice(0, 3).map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => navigate(`/clients/${ev.clientId}`)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:border-[#12A89D] transition-colors cursor-pointer"
                  >
                    <div className="font-medium text-[#14243A] dark:text-white truncate">
                      {ev.personName} ({ev.occasion})
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-num">
                      {ev.relationship} · {ev.daysUntil === 0 ? 'Today' : `In ${ev.daysUntil}d`} ({formatDateIN(ev.occurrenceDate)})
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/calendar')}
            className="text-left text-[11px] font-medium text-[#12A89D] hover:underline cursor-pointer"
          >
            Open Celebrations &amp; Greetings →
          </button>
        </Card>

        <Card className="p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#14243A] dark:text-white font-display">
                Goals &amp; AI Plans Requiring Review
              </h3>
              <span className="font-mono-num text-sm font-bold text-[#D97706] dark:text-amber-400">
                {goalsRequiringReview.length}
              </span>
            </div>
            <div className="mt-2 space-y-1.5 text-xs">
              {goalsRequiringReview.length === 0 ? (
                <div className="text-slate-500">All financial goals and AI plans are on track.</div>
              ) : (
                goalsRequiringReview.slice(0, 3).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => navigate(g.route)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-800 hover:border-[#12A89D] transition-colors cursor-pointer"
                  >
                    <div className="font-medium text-[#14243A] dark:text-white truncate">{g.title}</div>
                    <div className="text-[11px] text-slate-500">
                      {g.clientName} · {g.tag}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/ai-goal-planner')}
            className="text-left text-[11px] font-medium text-[#12A89D] hover:underline cursor-pointer"
          >
            Open AI Goal Planner →
          </button>
        </Card>
      </section>

      {/* Reschedule Overdue Activity Modal */}
      <ModalDialog
        open={Boolean(rescheduleTarget)}
        onOpenChange={(open) => {
          if (!open) setRescheduleTarget(null);
        }}
        title="Reschedule Overdue Activity"
        description={rescheduleTarget?.title}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" onClick={handleConfirmReschedule}>
              Save New Date
            </Button>
          </>
        }
      >
        <form onSubmit={handleConfirmReschedule} className="space-y-3">
          <div>
            <FieldLabel required>New Target Date (DD/MM/YYYY)</FieldLabel>
            <Input
              type="date"
              value={rescheduleDate}
              min={today}
              onChange={(e) => setRescheduleDate(e.target.value)}
            />
          </div>
        </form>
      </ModalDialog>

      {/* Reassign Overdue Activity Modal (Admin / Manager) */}
      <ModalDialog
        open={Boolean(reassignTarget)}
        onOpenChange={(open) => {
          if (!open) setReassignTarget(null);
        }}
        title="Reassign Activity Owner"
        description={reassignTarget?.title}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setReassignTarget(null)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" onClick={handleConfirmReassign}>
              Confirm Reassignment
            </Button>
          </>
        }
      >
        <form onSubmit={handleConfirmReassign} className="space-y-3">
          <div>
            <FieldLabel required>Assign To Employee</FieldLabel>
            <NativeSelect
              value={reassignEmpId}
              onChange={(e) => setReassignEmpId(e.target.value)}
            >
              {state.employees
                .filter((emp) => emp.isActive !== false)
                .map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.role})
                  </option>
                ))}
            </NativeSelect>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
