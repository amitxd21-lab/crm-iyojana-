import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, FileText, Printer, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  NativeSelect,
  PageHeader,
  SemanticStatus,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/src/components/ui/primitives';
import {
  computeMonthlyRevenueMetrics,
  formatMonthLabel,
  isDateInPeriod,
  type ReportingPeriodMode,
} from '@/src/lib/analytics';
import {
  exportToCSV,
  formatDateIN,
  formatINR,
  formatINRCompact,
  formatPercent,
  getTodayISO_IST,
} from '@/src/lib/formatters';
import {
  exportFortnightlyReportExcel,
  generateFortnightlyReport,
  type FortnightMode,
} from '@/src/lib/employeePerformance';
import { downloadFortnightlyReportPdf } from '@/src/lib/fortnightlyReportPdf';
import type { TargetStatusLabel } from '@/src/types/crm';

const CHART_COLORS = ['#14243A', '#12A89D', '#2563EB', '#D97706', '#16A34A', '#64748B'];

function ChartTooltip({
  active,
  payload,
  label,
  isCurrency = false,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
  isCurrency?: boolean;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 px-3 py-2 shadow-md text-xs">
      {label && <div className="font-semibold text-[#14243A] dark:text-white mb-1">{label}</div>}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 py-0.5">
          <span className="text-slate-600 dark:text-slate-300">{entry.name}:</span>
          <span className="font-mono-num font-semibold text-[#14243A] dark:text-white">
            {isCurrency ? formatINRCompact(Number(entry.value ?? 0)) : entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function getTrailingSixMonths(currentYYYYMM: string): string[] {
  const [y, m] = currentYYYYMM.split('-').map(Number);
  const out: string[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

export default function ReportsPage() {
  const {
    state,
    activeActor,
    integrationsStatus,
    generateFortnightlyReportSnapshot,
    getClientName,
    getEmployeeName,
  } = useCRM();
  const today = getTodayISO_IST();
  const currentMonthYYYYMM = today.slice(0, 7);
  const canManageConsolidated =
    activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager';

  const [periodMode, setPeriodMode] = useState<ReportingPeriodMode>('all_time');
  const [employeeFilter, setEmployeeFilter] = useState<string>('ALL');

  // Fortnightly Performance Reports state
  const [fnEmployeeId, setFnEmployeeId] = useState<string>(
    canManageConsolidated ? 'ALL' : activeActor.employeeId
  );
  const [fnMode, setFnMode] = useState<FortnightMode>(
    Number(today.slice(8, 10)) <= 15 ? 'first_half' : 'second_half'
  );
  const [fnMonth, setFnMonth] = useState<string>(currentMonthYYYYMM);
  const [fnCustomStart, setFnCustomStart] = useState<string>(today);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);
  const [generatingSnapshot, setGeneratingSnapshot] = useState(false);

  const effectiveFnEmployeeId = canManageConsolidated ? fnEmployeeId : activeActor.employeeId;

  const clientMap = useMemo(() => new Map(state.clients.map((c) => [c.id, c])), [state.clients]);

  // Filtered datasets for the 8 relocated charts
  const filteredLeads = useMemo(() => {
    return state.leads.filter((l) => {
      if (employeeFilter !== 'ALL' && l.leadOwnerId !== employeeFilter) return false;
      if (!isDateInPeriod(l.createdAt, { mode: periodMode }, today)) return false;
      return true;
    });
  }, [state.leads, employeeFilter, periodMode, today]);

  const filteredInvestments = useMemo(() => {
    return state.investments.filter((inv) => {
      if (inv.transactionStatus === 'Cancelled' || inv.transactionStatus === 'Rejected') return false;
      const client = clientMap.get(inv.clientId);
      if (!client || client.isArchived) return false;
      const attrEmp =
        (inv.broughtByEmployeeId !== undefined
          ? inv.broughtByEmployeeId
          : client.assignments?.primaryRmId ?? client.relationshipManagerId) || '';
      if (employeeFilter !== 'ALL' && attrEmp !== employeeFilter) return false;
      if (!isDateInPeriod(inv.investmentDate, { mode: periodMode }, today)) return false;
      return true;
    });
  }, [state.investments, clientMap, employeeFilter, periodMode, today]);

  const filteredRevenues = useMemo(() => {
    return state.revenues.filter((r) => {
      if (r.revenueStatus === 'Cancelled') return false;
      if (employeeFilter !== 'ALL' && r.employeeId !== employeeFilter) return false;
      if (!isDateInPeriod(r.revenueDate, { mode: periodMode }, today)) return false;
      return true;
    });
  }, [state.revenues, employeeFilter, periodMode, today]);

  // 8 Chart Datasets (relocated from main dashboard)
  const leadsByStatusData = useMemo(() => {
    return [
      { name: 'OPEN', count: filteredLeads.filter((l) => l.leadStatus === 'OPEN').length },
      { name: 'WORKING', count: filteredLeads.filter((l) => l.leadStatus === 'WORKING').length },
      { name: 'CLOSED', count: filteredLeads.filter((l) => l.leadStatus === 'CLOSED').length },
    ];
  }, [filteredLeads]);

  const leadsBySourceData = useMemo(() => {
    const map = new Map<string, number>();
    filteredLeads.forEach((l) => {
      map.set(l.leadSource, (map.get(l.leadSource) || 0) + 1);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredLeads]);

  const segmentDistributionData = useMemo(() => {
    const counts: Record<'HNI' | 'Ultra HNI' | 'Retail', number> = { HNI: 0, 'Ultra HNI': 0, Retail: 0 };
    state.clients
      .filter((c) => !c.isArchived && (employeeFilter === 'ALL' || c.assignments.primaryRmId === employeeFilter))
      .forEach((c) => {
        counts[c.segment] += 1;
      });
    filteredLeads
      .filter((l) => l.leadStatus !== 'CLOSED')
      .forEach((l) => {
        counts[l.segment] += 1;
      });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [state.clients, filteredLeads, employeeFilter]);

  const productWiseInvestmentData = useMemo(() => {
    const map = new Map<string, number>();
    filteredInvestments.forEach((i) => {
      if (i.valuationStatus === 'Missing') return;
      map.set(i.productCategory, (map.get(i.productCategory) || 0) + i.currentValue);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredInvestments]);

  const revenueByProductData = useMemo(() => {
    const map = new Map<string, number>();
    filteredRevenues.forEach((r) => {
      map.set(r.productCategory, (map.get(r.productCategory) || 0) + r.recognizedRevenue);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [filteredRevenues]);

  // Dynamically computed trailing 6-month trend from state.revenues + BusinessGoal / settings targets
  const monthlyRevenueTrendData = useMemo(() => {
    const months = getTrailingSixMonths(currentMonthYYYYMM);
    const revScope =
      employeeFilter === 'ALL'
        ? state.revenues
        : state.revenues.filter((r) => r.employeeId === employeeFilter);
    return months.map((m) => {
      const mMetrics = computeMonthlyRevenueMetrics(revScope, state.businessGoals, state.settings, m);
      return {
        month: formatMonthLabel(m),
        revenue: mMetrics.achieved,
        target: mMetrics.target,
      };
    });
  }, [currentMonthYYYYMM, employeeFilter, state.revenues, state.businessGoals, state.settings]);

  const companyTargetVsAchievementData = useMemo(() => {
    return state.businessGoals.slice(0, 6).map((g) => ({
      name: g.kpiType.length > 14 ? `${g.kpiType.slice(0, 14)}…` : g.kpiType,
      pct: g.targetValue > 0 ? Math.min(120, Math.round((g.achievedValue / g.targetValue) * 100)) : 0,
    }));
  }, [state.businessGoals]);

  const employeePerformanceData = useMemo(() => {
    const emps =
      employeeFilter === 'ALL'
        ? state.employees
        : state.employees.filter((e) => e.id === employeeFilter);
    return emps.map((emp) => {
      const rev = filteredRevenues
        .filter((r) => r.employeeId === emp.id)
        .reduce((s, r) => s + r.recognizedRevenue, 0);
      return {
        name: emp.name.split(' ')[0],
        revenue: rev,
        target: emp.monthlyRevenueTarget,
      };
    });
  }, [state.employees, employeeFilter, filteredRevenues]);

  const segmentSummary = useMemo(() => {
    const segments = ['Ultra HNI', 'HNI', 'Retail'] as const;
    return segments.map((seg) => {
      const segClients = state.clients.filter((c) => !c.isArchived && c.segment === seg);
      const clientIds = new Set(segClients.map((c) => c.id));
      const aum = state.investments
        .filter(
          (i) =>
            clientIds.has(i.clientId) &&
            i.transactionStatus !== 'Cancelled' &&
            i.transactionStatus !== 'Rejected' &&
            i.valuationStatus !== 'Missing'
        )
        .reduce((s, i) => s + i.currentValue, 0);
      const revenue = state.revenues
        .filter((r) => clientIds.has(r.clientId) && r.revenueStatus !== 'Cancelled')
        .reduce((s, r) => s + r.recognizedRevenue, 0);
      const pipeline = state.leads
        .filter((l) => l.segment === seg && l.leadStatus !== 'CLOSED')
        .reduce((s, l) => s + l.expectedInvestment, 0);
      return { segment: seg, clients: segClients.length, aum, revenue, pipeline };
    });
  }, [state]);

  const visibleSnapshots = useMemo(() => {
    return (state.fortnightlyReports || []).filter((r) =>
      canManageConsolidated ? true : r.employeeId === activeActor.employeeId
    );
  }, [state.fortnightlyReports, canManageConsolidated, activeActor.employeeId]);

  const liveFortnightlyReport = useMemo(
    () =>
      generateFortnightlyReport({
        state,
        employeeId: effectiveFnEmployeeId,
        mode: fnMode,
        monthYYYYMM: fnMonth,
        customStartISO: fnCustomStart,
        todayISO: today,
        generatedById: activeActor.employeeId,
        generationMode: 'Manual',
      }),
    [state, effectiveFnEmployeeId, fnMode, fnMonth, fnCustomStart, today, activeActor.employeeId]
  );

  const activeFortnightlyReport = useMemo(() => {
    if (!selectedSnapshotId) return liveFortnightlyReport;
    return visibleSnapshots.find((s) => s.id === selectedSnapshotId) || liveFortnightlyReport;
  }, [selectedSnapshotId, visibleSnapshots, liveFortnightlyReport]);

  const handleGenerateFortnightlySnapshot = async () => {
    setGeneratingSnapshot(true);
    try {
      const snap = await generateFortnightlyReportSnapshot({
        employeeId: effectiveFnEmployeeId,
        mode: fnMode,
        monthYYYYMM: fnMonth,
        customStartISO: fnMode === 'custom_14_day' ? fnCustomStart : undefined,
        generationMode: 'Manual',
      });
      setSelectedSnapshotId(snap.id);
      toast.success(`Saved fortnightly snapshot ${snap.id} (${snap.periodLabel}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to generate snapshot.');
    } finally {
      setGeneratingSnapshot(false);
    }
  };

  const formatMetricVal = (val: number, unit: 'Count' | 'INR' | 'Percent') => {
    if (unit === 'INR') return formatINR(val);
    if (unit === 'Percent') return `${val}%`;
    return String(val);
  };

  const targetStatusTone = (status: TargetStatusLabel) => {
    if (status === 'Exceeded' || status === 'Achieved') return 'green' as const;
    if (status === 'Near Target') return 'blue' as const;
    if (status === 'In Progress') return 'amber' as const;
    if (status === 'Needs Attention') return 'red' as const;
    return 'neutral' as const;
  };

  const exportFortnightlyCsv = () => {
    exportToCSV(
      `iyojana_fortnightly_report_${activeFortnightlyReport.employeeId}_${activeFortnightlyReport.periodStart}.csv`,
      activeFortnightlyReport.rows.map((r) => ({
        category: r.category,
        parameter: r.parameter,
        target: formatMetricVal(r.targetValue, r.unit),
        previous: formatMetricVal(r.previousValue, r.unit),
        current: formatMetricVal(r.currentValue, r.unit),
        achievementPct: r.achievementPct !== null ? `${r.achievementPct}%` : 'N/A',
        change: r.changeLabel,
        status: r.status,
      })),
      [
        { key: 'category', label: 'Category' },
        { key: 'parameter', label: 'Parameter' },
        { key: 'target', label: 'Target' },
        { key: 'previous', label: 'Previous Fortnight' },
        { key: 'current', label: 'Current Fortnight' },
        { key: 'achievementPct', label: 'Achievement %' },
        { key: 'change', label: 'Change %' },
        { key: 'status', label: 'Status' },
      ]
    );
    toast.success('Exported Fortnightly Performance Report CSV.');
  };

  const exportLeadsPack = () => {
    exportToCSV(
      `iyojana_leads_report_${getTodayISO_IST()}.csv`,
      state.leads.map((l) => ({
        id: l.id,
        name: l.fullName,
        segment: l.segment,
        product: l.productInterest,
        expected: formatINR(l.expectedInvestment),
        status: l.leadStatus,
        stage: l.workingStage,
        owner: getEmployeeName(l.leadOwnerId),
      })),
      [
        { key: 'id', label: 'Lead ID' },
        { key: 'name', label: 'Full Name' },
        { key: 'segment', label: 'Segment' },
        { key: 'product', label: 'Product' },
        { key: 'expected', label: 'Expected Investment' },
        { key: 'status', label: 'Status' },
        { key: 'stage', label: 'Stage' },
        { key: 'owner', label: 'Owner' },
      ]
    );
    toast.success('Exported Leads Report CSV.');
  };

  const exportInvestmentsPack = () => {
    exportToCSV(
      `iyojana_aum_report_${getTodayISO_IST()}.csv`,
      state.investments
        .filter((i) => i.transactionStatus !== 'Cancelled' && i.transactionStatus !== 'Rejected')
        .map((i) => {
          const isMissing = i.valuationStatus === 'Missing';
          const gl = isMissing ? null : i.currentValue - i.investedAmount;
          const pct = !isMissing && i.investedAmount > 0 && gl !== null ? (gl / i.investedAmount) * 100 : null;
          return {
            id: i.id,
            client: getClientName(i.clientId),
            category: i.productCategory,
            product: i.productName,
            date: formatDateIN(i.investmentDate),
            invested: formatINR(i.investedAmount),
            current: isMissing ? 'N/A' : formatINR(i.currentValue),
            gainLoss: gl !== null ? formatINR(gl, true) : 'N/A',
            returnPct: pct !== null ? formatPercent(pct, true) : 'N/A',
          };
        }),
      [
        { key: 'id', label: 'Investment ID' },
        { key: 'client', label: 'Client' },
        { key: 'category', label: 'Category' },
        { key: 'product', label: 'Product' },
        { key: 'date', label: 'Date' },
        { key: 'invested', label: 'Invested' },
        { key: 'current', label: 'Current Value' },
        { key: 'gainLoss', label: 'Gain/Loss' },
        { key: 'returnPct', label: 'Return %' },
      ]
    );
    toast.success('Exported AUM Holdings Report CSV.');
  };

  const exportRevenuePack = () => {
    exportToCSV(
      `iyojana_revenue_report_${getTodayISO_IST()}.csv`,
      state.revenues.map((r) => ({
        id: r.id,
        date: formatDateIN(r.revenueDate),
        client: getClientName(r.clientId),
        product: r.productName,
        type: r.revenueType,
        recognized: formatINR(r.recognizedRevenue),
        received: formatINR(r.amountReceived),
        employee: getEmployeeName(r.employeeId),
      })),
      [
        { key: 'id', label: 'Revenue ID' },
        { key: 'date', label: 'Date' },
        { key: 'client', label: 'Client' },
        { key: 'product', label: 'Product' },
        { key: 'type', label: 'Revenue Type' },
        { key: 'recognized', label: 'Recognized Revenue' },
        { key: 'received', label: 'Amount Received' },
        { key: 'employee', label: 'Employee' },
      ]
    );
    toast.success('Exported Revenue Report CSV.');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Executive Analytics Dashboard, dynamic Monthly Revenue Trend, Segment AUM Profitability, and instant CSV exports."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportLeadsPack}>
              <Download className="w-3.5 h-3.5" />
              Leads CSV
            </Button>
            <Button variant="outline" size="sm" onClick={exportInvestmentsPack}>
              <Download className="w-3.5 h-3.5" />
              AUM CSV
            </Button>
            <Button variant="accent" size="sm" onClick={exportRevenuePack}>
              <Download className="w-3.5 h-3.5" />
              Revenue CSV
            </Button>
          </>
        }
      />

      <Tabs defaultValue="dashboard" className="space-y-4">
        <TabsList>
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="segments">Segment AUM &amp; Exports</TabsTrigger>
          <TabsTrigger value="fortnightly">Fortnightly Performance Reports</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="space-y-4">
          {/* Analytics Filter Bar */}
          <Card className="p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Showing <strong className="font-mono-num">{filteredLeads.length}</strong> leads,{' '}
              <strong className="font-mono-num">{filteredInvestments.length}</strong> active investments, and{' '}
              <strong className="font-mono-num">{filteredRevenues.length}</strong> revenue records.
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <NativeSelect
                aria-label="Analytics period filter"
                value={periodMode}
                onChange={(e) => setPeriodMode(e.target.value as ReportingPeriodMode)}
                className="h-8 w-40 text-xs"
              >
                <option value="all_time">All Periods</option>
                <option value="current_month">Current Month</option>
                <option value="last_3_months">Last 3 Months</option>
              </NativeSelect>
              <NativeSelect
                aria-label="Analytics employee filter"
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="h-8 w-48 text-xs"
              >
                <option value="ALL">All Team Members</option>
                {state.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </Card>

          {/* 8 Interactive Charts Relocated from Main Dashboard */}
          <section
            aria-label="Executive Analytics Charts"
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"
          >
            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  Leads by Status
                </h2>
                <span className="text-[11px] text-slate-400 font-mono-num">
                  {filteredLeads.length} total
                </span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={leadsByStatusData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="count" name="Leads" fill="#14243A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  Leads by Source
                </h2>
                <span className="text-[11px] text-slate-400">Channel mix</span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={leadsBySourceData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={66}
                      paddingAngle={2}
                    >
                      {leadsBySourceData.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '10px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  HNI / Ultra HNI / Retail
                </h2>
                <span className="text-[11px] text-slate-400">Active base</span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={segmentDistributionData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={66}
                    >
                      {segmentDistributionData.map((_, idx) => (
                        <Cell key={idx} fill={['#12A89D', '#14243A', '#2563EB'][idx % 3]} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  Product-wise Investment
                </h2>
                <span className="text-[11px] text-slate-400">AUM (₹)</span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={productWiseInvestmentData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10 }} width={56} />
                    <Tooltip content={<ChartTooltip isCurrency />} />
                    <Bar dataKey="value" name="Portfolio Value" fill="#12A89D" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  Revenue by Product
                </h2>
                <span className="text-[11px] text-slate-400">Recognized (₹)</span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueByProductData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10 }} width={54} />
                    <Tooltip content={<ChartTooltip isCurrency />} />
                    <Bar dataKey="value" name="Revenue" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  Monthly Revenue Trend
                </h2>
                <span className="text-[11px] text-slate-400">Dynamic 6-month trajectory</span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyRevenueTrendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10 }} width={54} />
                    <Tooltip content={<ChartTooltip isCurrency />} />
                    <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#12A89D" strokeWidth={2.5} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="target" name="Target" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  Company Target vs Achievement
                </h2>
                <span className="text-[11px] text-slate-400">% achieved</span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={companyTargetVsAchievementData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis type="number" domain={[0, 120]} tick={{ fontSize: 10 }} unit="%" />
                    <YAxis type="category" dataKey="name" width={85} tick={{ fontSize: 10 }} />
                    <Tooltip content={<ChartTooltip />} />
                    <Bar dataKey="pct" name="Achievement %" fill="#16A34A" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  Employee Performance
                </h2>
                <span className="text-[11px] text-slate-400">Revenue vs Target</span>
              </div>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={employeePerformanceData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10 }} width={52} />
                    <Tooltip content={<ChartTooltip isCurrency />} />
                    <Bar dataKey="revenue" name="Revenue" fill="#12A89D" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="target" name="Target" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </section>
        </TabsContent>

        <TabsContent value="segments">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5">
              <h2 className="text-sm font-semibold font-display mb-3">
                Segment AUM vs Open Pipeline (INR)
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={segmentSummary}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="segment" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 11 }} width={64} />
                    <Tooltip formatter={(v) => formatINR(Number(v))} />
                    <Bar dataKey="aum" name="Active AUM" fill="#12A89D" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="pipeline" name="Expected Pipeline" fill="#14243A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5 overflow-x-auto">
              <h2 className="text-sm font-semibold font-display mb-3">
                Segment Profitability &amp; Yield Matrix
              </h2>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-2.5 px-3">Segment</th>
                    <th className="py-2.5 px-3 text-right">Clients</th>
                    <th className="py-2.5 px-3 text-right">Active AUM</th>
                    <th className="py-2.5 px-3 text-right">Pipeline</th>
                    <th className="py-2.5 px-3 text-right">Recognized Rev</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {segmentSummary.map((row) => (
                    <tr key={row.segment}>
                      <td className="py-3 px-3 font-semibold">{row.segment}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{row.clients}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{formatINR(row.aum)}</td>
                      <td className="py-3 px-3 text-right font-mono-num">{formatINR(row.pipeline)}</td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#12A89D]">
                        {formatINR(row.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="fortnightly" className="space-y-4">
          {/* Controls Card */}
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  Automated Fortnightly Performance Comparison
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Strictly separated Investment Inflows, Monthly SIPs, Insurance Premiums, Operations KPIs, and Recognized Revenue. Scheduler mode:{' '}
                  <span className="font-medium text-[#14243A] dark:text-slate-200">
                    {integrationsStatus.schedulerMode}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedSnapshotId && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedSnapshotId(null)}
                  >
                    Back to Live View
                  </Button>
                )}
                <Button
                  variant="accent"
                  size="sm"
                  disabled={generatingSnapshot}
                  onClick={() => void handleGenerateFortnightlySnapshot()}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {generatingSnapshot ? 'Generating...' : 'Generate & Save Snapshot'}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <FieldLabel>Scope (Employee / Consolidated)</FieldLabel>
                <NativeSelect
                  aria-label="Fortnightly report employee scope"
                  value={effectiveFnEmployeeId}
                  disabled={!canManageConsolidated}
                  onChange={(e) => {
                    setFnEmployeeId(e.target.value);
                    setSelectedSnapshotId(null);
                  }}
                >
                  {canManageConsolidated && (
                    <option value="ALL">Consolidated Management (All Members)</option>
                  )}
                  {(canManageConsolidated
                    ? state.employees
                    : state.employees.filter((e) => e.id === activeActor.employeeId)
                  ).map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.accessRole})
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div>
                <FieldLabel>Fortnight Period Mode</FieldLabel>
                <NativeSelect
                  aria-label="Fortnight period mode"
                  value={fnMode}
                  onChange={(e) => {
                    setFnMode(e.target.value as FortnightMode);
                    setSelectedSnapshotId(null);
                  }}
                >
                  <option value="first_half">First Fortnight (1st–15th)</option>
                  <option value="second_half">Second Fortnight (16th–End)</option>
                  <option value="custom_14_day">Custom 14-Day Window</option>
                </NativeSelect>
              </div>

              {fnMode === 'custom_14_day' ? (
                <div>
                  <FieldLabel>Custom 14-Day Start Date</FieldLabel>
                  <Input
                    type="date"
                    value={fnCustomStart}
                    onChange={(e) => {
                      setFnCustomStart(e.target.value);
                      setSelectedSnapshotId(null);
                    }}
                  />
                </div>
              ) : (
                <div>
                  <FieldLabel>Reporting Month</FieldLabel>
                  <Input
                    type="month"
                    value={fnMonth}
                    onChange={(e) => {
                      setFnMonth(e.target.value);
                      setSelectedSnapshotId(null);
                    }}
                  />
                </div>
              )}
            </div>
          </Card>

          {/* Active Report Header + Export Actions */}
          <Card className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                  {activeFortnightlyReport.employeeName} · {activeFortnightlyReport.periodType}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                  Current: {activeFortnightlyReport.periodLabel} · Prior: {formatDateIN(activeFortnightlyReport.previousPeriodStart)} – {formatDateIN(activeFortnightlyReport.previousPeriodEnd)}
                </div>
                {activeFortnightlyReport.normalizedNote && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                    {activeFortnightlyReport.normalizedNote}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    downloadFortnightlyReportPdf(activeFortnightlyReport);
                    toast.success('Downloaded Fortnightly Report PDF.');
                  }}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Export PDF
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    exportFortnightlyReportExcel(activeFortnightlyReport);
                    toast.success('Downloaded Fortnightly Report Excel (.xlsx).');
                  }}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Excel (.xlsx)
                </Button>
                <Button variant="outline" size="sm" onClick={exportFortnightlyCsv}>
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </Button>
              </div>
            </div>

            {/* Comparison Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Parameter</th>
                    <th className="py-2.5 px-3 text-right">Target</th>
                    <th className="py-2.5 px-3 text-right">Previous Fortnight</th>
                    <th className="py-2.5 px-3 text-right">Current Fortnight</th>
                    <th className="py-2.5 px-3 text-right">Achievement %</th>
                    <th className="py-2.5 px-3 text-right">Change %</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeFortnightlyReport.rows.map((row, idx) => (
                    <tr key={`${row.category}-${row.parameter}-${idx}`}>
                      <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#14243A] dark:text-white">
                        {row.parameter}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatMetricVal(row.targetValue, row.unit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-600 dark:text-slate-300">
                        {formatMetricVal(row.previousValue, row.unit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[#14243A] dark:text-white">
                        {formatMetricVal(row.currentValue, row.unit)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {row.achievementPct !== null ? `${row.achievementPct}%` : 'N/A'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        <span
                          className={
                            row.changeLabel === 'New Activity'
                              ? 'text-[#12A89D] font-semibold'
                              : row.changePct !== null && row.changePct > 0
                              ? 'text-[#16A34A] dark:text-emerald-400 font-semibold'
                              : row.changePct !== null && row.changePct < 0
                              ? 'text-[#DC2626] dark:text-red-400 font-semibold'
                              : 'text-slate-500'
                          }
                        >
                          {row.changeLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <SemanticStatus label={row.status} tone={targetStatusTone(row.status)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Grounded AI Analysis Card */}
          <Card className="p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#12A89D]" />
              <h3 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                Grounded AI Performance Analysis
              </h3>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#0F1929] p-3 rounded-lg border border-slate-200/80 dark:border-slate-800">
              {activeFortnightlyReport.aiAnalysis.summaryText}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                <div className="font-semibold text-[#15803D] dark:text-emerald-400">Highlights</div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {activeFortnightlyReport.aiAnalysis.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
              <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                <div className="font-semibold text-[#B91C1C] dark:text-red-400">Missed Targets</div>
                {activeFortnightlyReport.aiAnalysis.missedTargets.length === 0 ? (
                  <div className="text-slate-500">None in this period.</div>
                ) : (
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                    {activeFortnightlyReport.aiAnalysis.missedTargets.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                <div className="font-semibold text-[#B45309] dark:text-amber-400">
                  Needs Attention &amp; Pending Impact
                </div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {[
                    ...activeFortnightlyReport.aiAnalysis.needsAttention,
                    ...activeFortnightlyReport.aiAnalysis.pendingWorkImpact,
                  ].map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                <div className="font-semibold text-[#1D4ED8] dark:text-blue-400">Recommendations</div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {activeFortnightlyReport.aiAnalysis.recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          {/* Saved Historical Snapshots */}
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                Persisted Fortnightly Snapshots ({visibleSnapshots.length})
              </h3>
              <span className="text-[11px] text-slate-500">
                Historical snapshots are preserved immutably in SQLite
              </span>
            </div>
            {visibleSnapshots.length === 0 ? (
              <div className="text-xs text-slate-500 py-3">
                No fortnightly snapshots generated yet. Click &ldquo;Generate &amp; Save Snapshot&rdquo; above to archive the current period.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {visibleSnapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-[#14243A] dark:text-white">
                        {snap.employeeName}{' '}
                        <span className="font-normal text-slate-500">
                          · {snap.periodType} ({snap.periodLabel})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-num">
                        {snap.id} · Mode: {snap.generationMode} · Generated {formatDateIN(snap.createdAt.slice(0, 10))} by {getEmployeeName(snap.generatedById)}
                      </div>
                    </div>
                    <Button
                      variant={selectedSnapshotId === snap.id ? 'accent' : 'outline'}
                      size="sm"
                      onClick={() => setSelectedSnapshotId(snap.id)}
                    >
                      {selectedSnapshotId === snap.id ? 'Viewing Snapshot' : 'View Snapshot'}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
