import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { Plus, Info, Download, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import { PRODUCT_CATEGORIES, ProductCategory, RevenueRecord, RevenueStatus, RevenueType } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  SemanticStatus,
  Textarea,
} from '@/src/components/ui/primitives';
import { exportToCSV, formatDateIN, formatINR, formatINRCompact, getTodayISO_IST } from '@/src/lib/formatters';

const REVENUE_TYPES: RevenueType[] = [
  'Commission',
  'Advisory Fee',
  'Management Fee',
  'Renewal Income',
  'Other',
];

export default function RevenuePage() {
  const { state, activeActor, getClientName, getEmployeeName, addRevenue, updateRevenue } = useCRM();
  const isReviewer = activeActor.accessRole === 'Reviewer';

  const [typeFilter, setTypeFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState('ALL');
  const [employeeFilter, setEmployeeFilter] = useState('ALL');
  const [originFilter, setOriginFilter] = useState('ALL');
  const [addOpen, setAddOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<RevenueRecord | null>(null);
  const [reversalReason, setReversalReason] = useState('');

  const [clientId, setClientId] = useState(state.clients[0]?.id || '');
  const [clientOrigin, setClientOrigin] = useState<'New Client' | 'Existing Client'>('Existing Client');
  const [productCategory, setProductCategory] = useState<ProductCategory>('Mutual Funds');
  const [productName, setProductName] = useState('');
  const [revenueType, setRevenueType] = useState<RevenueType>('Management Fee');
  const [expectedRevenue, setExpectedRevenue] = useState('');
  const [recognizedRevenue, setRecognizedRevenue] = useState('');
  const [amountReceived, setAmountReceived] = useState('');
  const [employeeId, setEmployeeId] = useState(state.employees[0]?.id || 'EMP-03');
  const [revenueDate, setRevenueDate] = useState(getTodayISO_IST());

  const filtered = useMemo(() => {
    return state.revenues.filter((r) => {
      if (typeFilter !== 'ALL' && r.revenueType !== typeFilter) return false;
      if (productFilter !== 'ALL' && r.productCategory !== productFilter) return false;
      if (employeeFilter !== 'ALL' && r.employeeId !== employeeFilter) return false;
      if (originFilter !== 'ALL' && r.clientOrigin !== originFilter) return false;
      return true;
    });
  }, [state.revenues, typeFilter, productFilter, employeeFilter, originFilter]);

  const activeFiltered = useMemo(
    () => filtered.filter((r) => r.revenueStatus !== 'Cancelled'),
    [filtered]
  );

  const kpis = useMemo(() => {
    const recognized = activeFiltered.reduce((s, r) => s + r.recognizedRevenue, 0);
    const received = activeFiltered.reduce((s, r) => s + r.amountReceived, 0);
    const expected = activeFiltered.reduce((s, r) => s + r.expectedRevenue, 0);
    const outstanding = Math.max(0, recognized - received);
    const target = Number(state.settings.monthlyCompanyRevenueTarget || 0);
    const achievementPct = target > 0 ? (recognized / target) * 100 : null;
    return { recognized, received, expected, outstanding, target, achievementPct };
  }, [activeFiltered, state.settings.monthlyCompanyRevenueTarget]);

  const productChart = useMemo(() => {
    const map = new Map<string, number>();
    activeFiltered.forEach((r) => map.set(r.productCategory, (map.get(r.productCategory) || 0) + r.recognizedRevenue));
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [activeFiltered]);

  const clientChart = useMemo(() => {
    const map = new Map<string, number>();
    activeFiltered.forEach((r) => {
      const cname = getClientName(r.clientId).split(' ')[0];
      map.set(cname, (map.get(cname) || 0) + r.recognizedRevenue);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [activeFiltered, getClientName]);

  const originChart = useMemo(() => {
    const map = new Map<string, number>([
      ['New Client', 0],
      ['Existing Client', 0],
    ]);
    activeFiltered.forEach((r) => map.set(r.clientOrigin, (map.get(r.clientOrigin) || 0) + r.recognizedRevenue));
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [activeFiltered]);

  const employeeChart = useMemo(() => {
    const map = new Map<string, number>();
    activeFiltered.forEach((r) => {
      const ename = getEmployeeName(r.employeeId).split(' ')[0];
      map.set(ename, (map.get(ename) || 0) + r.recognizedRevenue);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [activeFiltered, getEmployeeName]);

  const handleMarkReceived = (r: RevenueRecord) => {
    if (isReviewer || r.revenueStatus === 'Cancelled') return;
    const targetAmt = r.recognizedRevenue > 0 ? r.recognizedRevenue : r.expectedRevenue;
    updateRevenue({
      ...r,
      recognizedRevenue: targetAmt,
      amountReceived: targetAmt,
      revenueStatus: 'Received',
    });
    toast.success(`Marked ${r.id} as fully received (${formatINR(targetAmt)}).`);
  };

  const handleConfirmCancel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (!reversalReason.trim()) {
      toast.error('A reversal / cancellation reason is required.');
      return;
    }
    updateRevenue({
      ...cancelTarget,
      revenueStatus: 'Cancelled',
      reversalReason: reversalReason.trim(),
    });
    toast.success(`Cancelled revenue record ${cancelTarget.id}.`);
    setCancelTarget(null);
    setReversalReason('');
  };

  const handleAddRevenue = (e: React.FormEvent) => {
    e.preventDefault();
    const exp = Math.max(0, Number(expectedRevenue) || 0);
    const rec = Math.max(0, Number(recognizedRevenue) || 0);
    const rcvd = Math.max(0, Number(amountReceived) || 0);
    let status: RevenueStatus = 'Expected';
    if (rcvd >= rec && rec > 0) status = 'Received';
    else if (rcvd > 0) status = 'Partially Received';
    else if (rec > 0) status = 'Recognized';

    const created = addRevenue({
      revenueDate,
      clientId,
      clientOrigin,
      productCategory,
      productName: productName.trim() || `${productCategory} Mandate`,
      revenueType,
      expectedRevenue: exp,
      recognizedRevenue: rec,
      amountReceived: rcvd,
      employeeId,
      revenueStatus: status,
      invoiceRef: `INV-IYJ-${Date.now().toString().slice(-5)}`,
    });
    setAddOpen(false);
    toast.success(`Recorded revenue entry ${created.id}.`);
  };

  const handleExport = () => {
    exportToCSV(
      `iyojana_demo_revenue_${getTodayISO_IST()}.csv`,
      filtered.map((r) => ({
        id: r.id,
        date: formatDateIN(r.revenueDate),
        client: getClientName(r.clientId),
        product: r.productName,
        type: r.revenueType,
        expected: formatINR(r.expectedRevenue),
        recognized: formatINR(r.recognizedRevenue),
        received: formatINR(r.amountReceived),
        outstanding: formatINR(Math.max(0, r.recognizedRevenue - r.amountReceived)),
        employee: getEmployeeName(r.employeeId),
        status: r.revenueStatus,
      })),
      [
        { key: 'id', label: 'Revenue ID' },
        { key: 'date', label: 'Revenue Date' },
        { key: 'client', label: 'Client' },
        { key: 'product', label: 'Product' },
        { key: 'type', label: 'Revenue Type' },
        { key: 'expected', label: 'Expected Revenue' },
        { key: 'recognized', label: 'Recognized Revenue' },
        { key: 'received', label: 'Amount Received' },
        { key: 'outstanding', label: 'Outstanding Amount' },
        { key: 'employee', label: 'Employee' },
        { key: 'status', label: 'Revenue Status' },
      ]
    );
    toast.success(`Exported ${filtered.length} revenue records.`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Revenue Master"
        subtitle="Track iYojana company advisory fees, commissions, and renewal income separately from Client investment capital."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            {!isReviewer && (
              <Button variant="accent" size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                Add Revenue Entry
              </Button>
            )}
          </>
        }
      />

      {/* Accounting Separation Notice */}
      <Card className="p-3.5 bg-slate-50/70 dark:bg-[#0F1929] flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
        <Info className="w-4 h-4 text-[#12A89D] shrink-0 mt-0.5" />
        <div>
          <strong>AUM vs. Company Revenue Separation:</strong> Figures below represent <em>iYojana&apos;s earned advisory fees, trail commissions, and renewal income</em>—strictly distinct from client invested capital tracked in Investment Master.
        </div>
      </Card>

      {/* Revenue KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">Monthly Recognized Revenue</div>
          <div className="text-xl font-bold font-mono-num text-[#14243A] dark:text-white mt-1">
            {formatINR(kpis.recognized)}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">Monthly Revenue Target</div>
          <div className="text-xl font-bold font-mono-num mt-1">
            {kpis.target > 0 ? formatINR(kpis.target) : 'Not Set'}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">Revenue Achievement %</div>
          <div className="text-xl font-bold font-mono-num text-[#12A89D] mt-1">
            {kpis.achievementPct !== null ? `${kpis.achievementPct.toFixed(1)}%` : 'N/A'}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">Outstanding Revenue (Receivable)</div>
          <div className="text-xl font-bold font-mono-num text-[#D97706] mt-1">
            {formatINR(kpis.outstanding)}
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <NativeSelect value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="ALL">All Revenue Types</option>
            {REVENUE_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </NativeSelect>
          <NativeSelect value={productFilter} onChange={(e) => setProductFilter(e.target.value)}>
            <option value="ALL">All Product Categories</option>
            {PRODUCT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </NativeSelect>
          <NativeSelect value={originFilter} onChange={(e) => setOriginFilter(e.target.value)}>
            <option value="ALL">New &amp; Existing Clients</option>
            <option value="New Client">New Client Revenue</option>
            <option value="Existing Client">Existing Client Revenue</option>
          </NativeSelect>
          <NativeSelect value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)}>
            <option value="ALL">All Employees</option>
            {state.employees.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </NativeSelect>
        </div>
      </Card>

      {/* 4 Revenue Analytics Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-4">
          <h2 className="text-sm font-semibold font-display mb-3">Product-wise Revenue</h2>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={productChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10 }} width={52} />
                <Tooltip formatter={(v) => formatINR(Number(v))} />
                <Bar dataKey="value" name="Recognized" fill="#12A89D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="text-sm font-semibold font-display mb-3">Client-wise Revenue</h2>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clientChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10 }} width={52} />
                <Tooltip formatter={(v) => formatINR(Number(v))} />
                <Bar dataKey="value" name="Recognized" fill="#14243A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="text-sm font-semibold font-display mb-3">New vs Existing Client</h2>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={originChart} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={35} outerRadius={60}>
                  <Cell fill="#12A89D" />
                  <Cell fill="#14243A" />
                </Pie>
                <Tooltip formatter={(v) => formatINR(Number(v))} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="text-sm font-semibold font-display mb-3">Employee-wise Revenue</h2>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={employeeChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => formatINRCompact(v)} tick={{ fontSize: 10 }} width={52} />
                <Tooltip formatter={(v) => formatINR(Number(v))} />
                <Bar dataKey="value" name="Recognized" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Revenue Ledger Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F1929] text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-3.5 whitespace-nowrap">Revenue ID</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Date</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Client</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Product</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Revenue Type</th>
                <th className="py-3 px-3.5 whitespace-nowrap text-right">Expected</th>
                <th className="py-3 px-3.5 whitespace-nowrap text-right">Recognized</th>
                <th className="py-3 px-3.5 whitespace-nowrap text-right">Received</th>
                <th className="py-3 px-3.5 whitespace-nowrap text-right">Outstanding</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Employee</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Status</th>
                <th className="py-3 px-3.5 whitespace-nowrap text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((r) => {
                const isCancelled = r.revenueStatus === 'Cancelled';
                const outstanding = isCancelled ? 0 : Math.max(0, r.recognizedRevenue - r.amountReceived);
                const tone =
                  isCancelled
                    ? 'red'
                    : r.revenueStatus === 'Received'
                    ? 'green'
                    : r.revenueStatus === 'Partially Received'
                    ? 'amber'
                    : 'blue';
                return (
                  <tr
                    key={r.id}
                    className={
                      isCancelled
                        ? 'opacity-65 bg-slate-50/50 dark:bg-slate-900/30'
                        : 'hover:bg-slate-50/90 dark:hover:bg-[#1A2B44]/60'
                    }
                  >
                    <td className="py-3 px-3.5 font-mono-num text-[#12A89D] font-medium whitespace-nowrap">
                      {r.id}
                    </td>
                    <td className="py-3 px-3.5 font-mono-num whitespace-nowrap">
                      {formatDateIN(r.revenueDate)}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <div className="font-medium text-[#14243A] dark:text-white">{getClientName(r.clientId)}</div>
                      <div className="text-[10px] text-slate-400">{r.clientOrigin}</div>
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <div>{r.productName} ({r.productCategory})</div>
                      {r.reversalReason && (
                        <div className="text-[10px] text-[#DC2626] dark:text-red-400">
                          Reversed: {r.reversalReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">{r.revenueType}</td>
                    <td className="py-3 px-3.5 text-right font-mono-num whitespace-nowrap">
                      {formatINR(r.expectedRevenue)}
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono-num font-semibold whitespace-nowrap">
                      {formatINR(r.recognizedRevenue)}
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono-num text-[#16A34A] whitespace-nowrap">
                      {formatINR(r.amountReceived)}
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono-num text-[#D97706] whitespace-nowrap">
                      {formatINR(outstanding)}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">{getEmployeeName(r.employeeId)}</td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <SemanticStatus label={r.revenueStatus} tone={tone} />
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      {!isReviewer && !isCancelled && (
                        <div className="inline-flex items-center gap-1">
                          {r.revenueStatus !== 'Received' && (
                            <Button variant="ghost" size="sm" onClick={() => handleMarkReceived(r)}>
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                              Mark Received
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setCancelTarget(r);
                              setReversalReason('');
                            }}
                            title="Cancel / Reverse Entry"
                            className="text-slate-500 hover:text-[#DC2626]"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Cancel
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add Revenue Modal */}
      <ModalDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add Demo Revenue Entry"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleAddRevenue}>Save Revenue</Button>
          </>
        }
      >
        <form onSubmit={handleAddRevenue} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel>Client</FieldLabel>
            <NativeSelect value={clientId} onChange={(e) => setClientId(e.target.value)}>
              {state.clients.map((c) => (
                <option key={c.id} value={c.id}>{c.fullName}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Client Classification</FieldLabel>
            <NativeSelect
              value={clientOrigin}
              onChange={(e) => setClientOrigin(e.target.value as 'New Client' | 'Existing Client')}
            >
              <option value="New Client">New Client</option>
              <option value="Existing Client">Existing Client</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Product Category</FieldLabel>
            <NativeSelect value={productCategory} onChange={(e) => setProductCategory(e.target.value as ProductCategory)}>
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Product Name</FieldLabel>
            <Input value={productName} onChange={(e) => setProductName(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Revenue Type</FieldLabel>
            <NativeSelect value={revenueType} onChange={(e) => setRevenueType(e.target.value as RevenueType)}>
              {REVENUE_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Employee</FieldLabel>
            <NativeSelect value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              {state.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>{emp.name}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Expected Revenue (₹)</FieldLabel>
            <Input type="number" min={0} value={expectedRevenue} onChange={(e) => setExpectedRevenue(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Recognized Revenue (₹)</FieldLabel>
            <Input type="number" min={0} value={recognizedRevenue} onChange={(e) => setRecognizedRevenue(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Amount Received (₹)</FieldLabel>
            <Input type="number" min={0} value={amountReceived} onChange={(e) => setAmountReceived(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Revenue Date</FieldLabel>
            <Input type="date" value={revenueDate} onChange={(e) => setRevenueDate(e.target.value)} />
          </div>
        </form>
      </ModalDialog>

      {/* Cancel / Reverse Revenue Modal */}
      <ModalDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(o) => !o && setCancelTarget(null)}
        title={cancelTarget ? `Cancel / Reverse Revenue · ${cancelTarget.id}` : 'Cancel Revenue'}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setCancelTarget(null)}>Keep Entry</Button>
            <Button variant="danger" size="sm" onClick={handleConfirmCancel}>Confirm Reversal</Button>
          </>
        }
      >
        <form onSubmit={handleConfirmCancel} className="space-y-3">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Reversing <strong>{cancelTarget?.productName}</strong> ({formatINR(cancelTarget?.recognizedRevenue ?? 0)}) removes it from Recognized Revenue KPIs &amp; charts while retaining the audit entry.
          </p>
          <div>
            <FieldLabel required>Reversal / Cancellation Reason</FieldLabel>
            <Textarea
              rows={2}
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              placeholder="e.g. Cheque bounced, mandate cancelled before settlement, or duplicate entry"
            />
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
