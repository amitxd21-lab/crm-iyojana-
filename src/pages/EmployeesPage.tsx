import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  ProgressBar,
  SemanticStatus,
  Textarea,
} from '@/src/components/ui/primitives';
import { formatDateIN, formatINR, formatINRCompact, getTodayISO_IST } from '@/src/lib/formatters';
import {
  classifyTargetStatus,
  computeEmployeePeriodMetrics,
  getMonthLastDay,
} from '@/src/lib/employeePerformance';
import type {
  EmployeeTargetRecord,
  TargetKpiCategory,
  TargetPeriodType,
  TargetStatusLabel,
} from '@/src/types/crm';

function targetStatusTone(status: TargetStatusLabel) {
  if (status === 'Exceeded' || status === 'Achieved') return 'green' as const;
  if (status === 'Near Target') return 'blue' as const;
  if (status === 'In Progress') return 'amber' as const;
  if (status === 'Needs Attention') return 'red' as const;
  return 'neutral' as const;
}

function getActualValueForTarget(
  target: EmployeeTargetRecord,
  metrics: ReturnType<typeof computeEmployeePeriodMetrics>
): number {
  const name = target.kpiName.toLowerCase();
  if (target.kpiCategory === 'Lead Management') {
    if (name.includes('convert')) return metrics.leadsConverted;
    if (name.includes('qualif')) return metrics.leadsQualified;
    if (name.includes('contact')) return metrics.leadsContacted;
    return metrics.leadsGenerated;
  }
  if (target.kpiCategory === 'Client Management') {
    if (name.includes('review') || name.includes('meeting')) {
      return metrics.clientReviewsCompleted + metrics.meetingsConducted;
    }
    if (name.includes('kyc')) return metrics.kycCompleted;
    if (name.includes('active')) return metrics.activeClientsManaged;
    return metrics.newClientsOnboarded;
  }
  if (target.kpiCategory === 'Investment Business') {
    if (name.includes('sip')) return metrics.monthlySipCommitmentAmount;
    if (name.includes('aum')) return metrics.totalAumManaged;
    if (name.includes('mutual') || name.includes('count')) return metrics.activeMutualFundCount;
    if (name.includes('fresh')) return metrics.freshInvestmentAmount;
    if (name.includes('additional')) return metrics.existingClientAdditionalInvestment;
    return metrics.freshInvestmentAmount + metrics.existingClientAdditionalInvestment;
  }
  if (target.kpiCategory === 'Insurance Business') {
    if (name.includes('count') || name.includes('polic')) return metrics.newInsurancePoliciesCount;
    return metrics.insurancePremiumMobilized;
  }
  if (target.kpiCategory === 'Operations') {
    if (name.includes('rate') || name.includes('follow')) return metrics.followUpCompletionRatePct;
    return metrics.tasksCompleted;
  }
  return metrics.recognizedRevenue;
}

export default function EmployeesPage() {
  const {
    state,
    activeActor,
    getClientPortfolioSummary,
    getEmployeeName,
    upsertEmployeeTarget,
    deleteEmployeeTarget,
  } = useCRM();
  const today = getTodayISO_IST();
  const currentMonth = today.slice(0, 7);
  const monthStart = `${currentMonth}-01`;
  const monthEnd = `${currentMonth}-${String(getMonthLastDay(currentMonth)).padStart(2, '0')}`;
  const canManageTargets =
    activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager';

  const [targetFilterEmp, setTargetFilterEmp] = useState<string>('ALL');
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);

  // Target Form State
  const [editTargetId, setEditTargetId] = useState<string | undefined>(undefined);
  const [tEmpId, setTEmpId] = useState<string>(state.employees[0]?.id || 'EMP-07');
  const [tPeriodType, setTPeriodType] = useState<TargetPeriodType>('Monthly');
  const [tPeriodKey, setTPeriodKey] = useState<string>(currentMonth);
  const [tPeriodStart, setTPeriodStart] = useState<string>(monthStart);
  const [tPeriodEnd, setTPeriodEnd] = useState<string>(monthEnd);
  const [tKpiCategory, setTKpiCategory] = useState<TargetKpiCategory>('Investment Business');
  const [tKpiName, setTKpiName] = useState<string>('Fresh + Additional Investment Inflows');
  const [tUnit, setTUnit] = useState<'Count' | 'INR' | 'Percent'>('INR');
  const [tValue, setTValue] = useState<string>('2500000');
  const [tAttributionPct, setTAttributionPct] = useState<string>('100');
  const [tRemarks, setTRemarks] = useState<string>('');

  const scorecards = useMemo(() => {
    const activeClients = state.clients.filter((c) => !c.isArchived);
    return state.employees.map((emp) => {
      const assignedLeads = state.leads.filter((l) => l.leadOwnerId === emp.id);
      const convertedLeads = assignedLeads.filter((l) => l.closureOutcome === 'Converted').length;
      const conversionRate = assignedLeads.length > 0 ? Math.round((convertedLeads / assignedLeads.length) * 100) : 0;

      const managedClients = activeClients.filter((c) => {
        const primaryRm = c.assignments?.primaryRmId ?? c.relationshipManagerId;
        const reportingMgr = c.assignments?.reportingManagerId || c.investmentHeadId;
        return primaryRm === emp.id || reportingMgr === emp.id || c.assignments?.secondaryAdvisorId === emp.id;
      });
      const aumManaged = activeClients
        .filter((c) => (c.assignments?.primaryRmId ?? c.relationshipManagerId) === emp.id)
        .reduce((sum, c) => sum + getClientPortfolioSummary(c.id).currentValue, 0);

      const revenueGenerated = state.revenues
        .filter((r) => r.employeeId === emp.id && r.revenueStatus !== 'Cancelled')
        .reduce((sum, r) => sum + r.recognizedRevenue, 0);

      const hasTarget = emp.monthlyRevenueTarget > 0;
      const revPct = hasTarget
        ? Math.min(100, Math.round((revenueGenerated / emp.monthlyRevenueTarget) * 100))
        : null;

      const tasks = state.tasks.filter((t) => t.assignedToId === emp.id);
      const overdueTasks = tasks.filter(
        (t) => t.status !== 'Completed' && t.status !== 'Cancelled' && (t.status === 'Overdue' || t.dueDate < today)
      ).length;

      const periodMetrics = computeEmployeePeriodMetrics({
        state,
        employeeId: emp.id,
        periodStart: monthStart,
        periodEnd: monthEnd,
        todayISO: today,
      });

      return {
        emp,
        leadsCount: assignedLeads.length,
        convertedLeads,
        conversionRate,
        clientsCount: managedClients.length,
        aumManaged,
        revenueGenerated,
        revPct,
        overdueTasks,
        periodMetrics,
      };
    });
  }, [state, getClientPortfolioSummary, today, monthStart, monthEnd]);

  const evaluatedTargets = useMemo(() => {
    return (state.employeeTargets || [])
      .filter((t) => (targetFilterEmp === 'ALL' ? true : t.employeeId === targetFilterEmp))
      .map((t) => {
        const metrics = computeEmployeePeriodMetrics({
          state,
          employeeId: t.employeeId,
          periodStart: t.periodStart,
          periodEnd: t.periodEnd,
          todayISO: today,
          attributionPct: t.attributionPct,
        });
        const actual = getActualValueForTarget(t, metrics);
        const achievementPct =
          t.targetValue > 0 ? Math.round((actual / t.targetValue) * 1000) / 10 : null;
        const status = classifyTargetStatus(
          achievementPct,
          actual,
          state.settings.targetThresholds
        );
        return { target: t, actual, achievementPct, status };
      });
  }, [state, targetFilterEmp, today]);

  const chartData = scorecards.map((s) => ({
    name: s.emp.name.split(' ')[0],
    recognized: s.revenueGenerated,
    target: s.emp.monthlyRevenueTarget,
  }));

  const openNewTargetModal = () => {
    setEditTargetId(undefined);
    setTEmpId(state.employees[0]?.id || 'EMP-07');
    setTPeriodType('Monthly');
    setTPeriodKey(currentMonth);
    setTPeriodStart(monthStart);
    setTPeriodEnd(monthEnd);
    setTKpiCategory('Investment Business');
    setTKpiName('Fresh + Additional Investment Inflows');
    setTUnit('INR');
    setTValue('2500000');
    setTAttributionPct('100');
    setTRemarks('');
    setTargetModalOpen(true);
  };

  const openEditTargetModal = (t: EmployeeTargetRecord) => {
    setEditTargetId(t.id);
    setTEmpId(t.employeeId);
    setTPeriodType(t.periodType);
    setTPeriodKey(t.periodKey);
    setTPeriodStart(t.periodStart);
    setTPeriodEnd(t.periodEnd);
    setTKpiCategory(t.kpiCategory);
    setTKpiName(t.kpiName);
    setTUnit(t.unit);
    setTValue(String(t.targetValue));
    setTAttributionPct(String(t.attributionPct));
    setTRemarks(t.managementRemarks || '');
    setTargetModalOpen(true);
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tKpiName.trim()) {
      toast.error('Please enter a KPI name.');
      return;
    }
    setSavingTarget(true);
    try {
      await upsertEmployeeTarget({
        id: editTargetId,
        employeeId: tEmpId,
        periodType: tPeriodType,
        periodKey: tPeriodKey.trim() || currentMonth,
        periodStart: tPeriodStart,
        periodEnd: tPeriodEnd,
        kpiCategory: tKpiCategory,
        kpiName: tKpiName.trim(),
        unit: tUnit,
        targetValue: Math.max(0, Number(tValue) || 0),
        attributionPct: Math.max(0, Math.min(100, Number(tAttributionPct) || 100)),
        managementRemarks: tRemarks.trim() || undefined,
      });
      toast.success(editTargetId ? 'Updated employee target.' : 'Assigned new employee target.');
      setTargetModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save target.');
    } finally {
      setSavingTarget(false);
    }
  };

  const formatTargetValue = (val: number, unit: 'Count' | 'INR' | 'Percent') => {
    if (unit === 'INR') return formatINR(val);
    if (unit === 'Percent') return `${val}%`;
    return String(val);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employee Performance & Targets"
        subtitle="Advisory team scorecards with strictly separated Investment Inflows, SIPs, Insurance Premiums, AUM, and Recognized Revenue."
        actions={
          canManageTargets ? (
            <Button variant="accent" size="sm" onClick={openNewTargetModal}>
              <Plus className="w-3.5 h-3.5" />
              Assign Employee Target
            </Button>
          ) : undefined
        }
      />

      <Card className="p-5">
        <h2 className="text-sm font-semibold font-display mb-3">
          Advisor Revenue Achievement vs Monthly Target (INR)
        </h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} width={64} />
              <Tooltip formatter={(v) => formatINR(Number(v))} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="recognized" name="Recognized Revenue" fill="#12A89D" radius={[4, 4, 0, 0]} />
              <Bar dataKey="target" name="Monthly Target" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Strictly Separated Current-Month Business Metrics Table */}
      <Card className="p-5 overflow-x-auto space-y-3">
        <div>
          <h2 className="text-sm font-semibold font-display text-[#14243A] dark:text-white">
            Separated Current-Month Business Breakdown ({formatDateIN(monthStart)} – {formatDateIN(monthEnd)})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Investment mobilization, Monthly SIP commitments, Insurance premiums, Total AUM, and Recognized Revenue are tracked in separate columns and never blended.
          </p>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
              <th className="py-2 px-3">Advisor</th>
              <th className="py-2 px-3 text-right">Leads (Conv)</th>
              <th className="py-2 px-3 text-right">Investment Inflows</th>
              <th className="py-2 px-3 text-right">Monthly SIP Added</th>
              <th className="py-2 px-3 text-right">Insurance Premium</th>
              <th className="py-2 px-3 text-right">AUM Managed</th>
              <th className="py-2 px-3 text-right">Recognized Revenue</th>
              <th className="py-2 px-3 text-right">Tasks Done</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {scorecards.map((s) => {
              const m = s.periodMetrics;
              const inflows = m.freshInvestmentAmount + m.existingClientAdditionalInvestment;
              return (
                <tr key={s.emp.id}>
                  <td className="py-2.5 px-3 font-semibold text-[#14243A] dark:text-white">
                    {s.emp.name}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num">
                    {m.leadsGenerated} ({m.leadsConverted})
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num">
                    {formatINR(inflows)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num">
                    {formatINR(m.monthlySipCommitmentAmount)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num">
                    {formatINR(m.insurancePremiumMobilized)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                    {formatINRCompact(m.totalAumManaged)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[#12A89D]">
                    {formatINR(m.recognizedRevenue)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num">
                    {m.tasksCompleted} ({m.followUpCompletionRatePct}%)
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {/* Scorecards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {scorecards.map((s) => (
          <Card key={s.emp.id} className="p-5 space-y-4">
            <div className="flex items-center gap-3.5">
              <img
                src={s.emp.avatarUrl}
                alt={s.emp.name}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
              <div className="min-w-0 flex-1">
                <div className="text-base font-semibold text-[#14243A] dark:text-white font-display truncate">
                  {s.emp.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {s.emp.role} · {s.emp.branch}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500">Target Achievement</div>
                <div className="text-base font-bold font-mono-num text-[#12A89D]">
                  {s.revPct !== null ? `${s.revPct}%` : 'N/A'}
                </div>
              </div>
            </div>

            <ProgressBar value={s.revPct ?? 0} tone={(s.revPct ?? 0) >= 85 ? 'green' : 'teal'} />

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div>
                <div className="text-slate-500">Leads Handled</div>
                <div className="font-mono-num font-semibold mt-0.5">
                  {s.leadsCount} ({s.conversionRate}% conv)
                </div>
              </div>
              <div>
                <div className="text-slate-500">Clients</div>
                <div className="font-mono-num font-semibold mt-0.5">{s.clientsCount}</div>
              </div>
              <div>
                <div className="text-slate-500">AUM Managed</div>
                <div className="font-mono-num font-semibold mt-0.5">{formatINRCompact(s.aumManaged)}</div>
              </div>
              <div>
                <div className="text-slate-500">Revenue</div>
                <div className="font-mono-num font-semibold text-[#12A89D] mt-0.5">
                  {formatINRCompact(s.revenueGenerated)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Overdue Tasks</div>
                <div className={`font-mono-num font-semibold mt-0.5 ${s.overdueTasks > 0 ? 'text-[#DC2626] dark:text-red-400' : 'text-slate-600 dark:text-slate-300'}`}>
                  {s.overdueTasks}
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Employee Target Management */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold font-display text-[#14243A] dark:text-white">
              Employee KPI Target Management ({evaluatedTargets.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Fortnightly, Monthly, Quarterly, and Annual KPI targets with configurable attribution % and threshold status.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <NativeSelect
              aria-label="Filter targets by employee"
              value={targetFilterEmp}
              onChange={(e) => setTargetFilterEmp(e.target.value)}
              className="h-8 w-44 text-xs"
            >
              <option value="ALL">All Employees</option>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </NativeSelect>
            {canManageTargets && (
              <Button variant="outline" size="sm" onClick={openNewTargetModal}>
                <Plus className="w-3.5 h-3.5" />
                Add Target
              </Button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          {evaluatedTargets.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              No KPI targets assigned for the selected filter.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                  <th className="py-2 px-3">Employee</th>
                  <th className="py-2 px-3">Period</th>
                  <th className="py-2 px-3">KPI Category / Name</th>
                  <th className="py-2 px-3 text-right">Attr %</th>
                  <th className="py-2 px-3 text-right">Target</th>
                  <th className="py-2 px-3 text-right">Actual</th>
                  <th className="py-2 px-3 text-right">Ach %</th>
                  <th className="py-2 px-3">Status</th>
                  {canManageTargets && <th className="py-2 px-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {evaluatedTargets.map(({ target: t, actual, achievementPct, status }) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-3 font-medium text-[#14243A] dark:text-white whitespace-nowrap">
                      {getEmployeeName(t.employeeId)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div>{t.periodType} · {t.periodKey}</div>
                      <div className="text-[10px] text-slate-400 font-mono-num">
                        {formatDateIN(t.periodStart)} – {formatDateIN(t.periodEnd)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#14243A] dark:text-white">{t.kpiName}</div>
                      <div className="text-[10px] text-slate-500">
                        {t.kpiCategory}
                        {t.managementRemarks ? ` · "${t.managementRemarks}"` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{t.attributionPct}%</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      {formatTargetValue(t.targetValue, t.unit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                      {formatTargetValue(actual, t.unit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      {achievementPct !== null ? `${achievementPct}%` : 'N/A'}
                    </td>
                    <td className="py-2.5 px-3">
                      <SemanticStatus label={status} tone={targetStatusTone(status)} />
                    </td>
                    {canManageTargets && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditTargetModal(t)}
                          title="Edit Target"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            try {
                              await deleteEmployeeTarget(t.id);
                              toast.success('Deleted employee target.');
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : 'Unable to delete.');
                            }
                          }}
                          title="Delete Target"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Assign / Edit Target Modal */}
      <ModalDialog
        open={targetModalOpen}
        onOpenChange={setTargetModalOpen}
        title={editTargetId ? 'Edit Employee KPI Target' : 'Assign Employee KPI Target'}
        description="Configure target metrics, date range, attribution %, and management remarks."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setTargetModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="accent"
              size="sm"
              disabled={savingTarget}
              onClick={handleSaveTarget}
            >
              {savingTarget ? 'Saving...' : 'Save Target'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveTarget} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <FieldLabel required>Employee</FieldLabel>
            <NativeSelect value={tEmpId} onChange={(e) => setTEmpId(e.target.value)}>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.accessRole})
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel required>Period Type</FieldLabel>
            <NativeSelect
              value={tPeriodType}
              onChange={(e) => setTPeriodType(e.target.value as TargetPeriodType)}
            >
              <option value="Fortnightly">Fortnightly</option>
              <option value="Monthly">Monthly</option>
              <option value="Quarterly">Quarterly</option>
              <option value="Annual">Annual</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel required>Period Key (e.g., 2026-12 or 2026-12-F1)</FieldLabel>
            <Input value={tPeriodKey} onChange={(e) => setTPeriodKey(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Attribution % (0–100)</FieldLabel>
            <Input
              type="number"
              min={0}
              max={100}
              value={tAttributionPct}
              onChange={(e) => setTAttributionPct(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel required>Period Start Date</FieldLabel>
            <Input type="date" value={tPeriodStart} onChange={(e) => setTPeriodStart(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Period End Date</FieldLabel>
            <Input type="date" value={tPeriodEnd} onChange={(e) => setTPeriodEnd(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>KPI Category</FieldLabel>
            <NativeSelect
              value={tKpiCategory}
              onChange={(e) => setTKpiCategory(e.target.value as TargetKpiCategory)}
            >
              <option value="Lead Management">Lead Management</option>
              <option value="Client Management">Client Management</option>
              <option value="Investment Business">Investment Business</option>
              <option value="Insurance Business">Insurance Business</option>
              <option value="Operations">Operations</option>
              <option value="Revenue">Revenue</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel required>Unit</FieldLabel>
            <NativeSelect
              value={tUnit}
              onChange={(e) => setTUnit(e.target.value as 'Count' | 'INR' | 'Percent')}
            >
              <option value="INR">INR (₹)</option>
              <option value="Count">Count</option>
              <option value="Percent">Percent (%)</option>
            </NativeSelect>
          </div>
          <div className="sm:col-span-2">
            <FieldLabel required>KPI Name</FieldLabel>
            <Input
              value={tKpiName}
              onChange={(e) => setTKpiName(e.target.value)}
              placeholder="e.g., Fresh + Additional Investment Inflows or Recognized Revenue"
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel required>Target Value</FieldLabel>
            <Input type="number" min={0} value={tValue} onChange={(e) => setTValue(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Management Remarks</FieldLabel>
            <Textarea
              rows={2}
              value={tRemarks}
              onChange={(e) => setTRemarks(e.target.value)}
              placeholder="Optional target review notes or instructions..."
            />
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

