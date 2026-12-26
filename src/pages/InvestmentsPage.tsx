import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Pencil,
  Trash2,
  Info,
  Download,
  Layers,
  TableProperties,
  ArrowRight,
  ArrowUpRight,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import { Investment, PRODUCT_CATEGORIES, ProductCategory } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
} from '@/src/components/ui/primitives';
import { ExcelImportModal } from '@/src/components/import/ExcelImportModal';
import {
  exportToCSV,
  formatDateIN,
  formatINR,
  formatINRCompact,
  formatPercent,
  getTodayISO_IST,
} from '@/src/lib/formatters';
import { cn } from '@/src/lib/utils';
import {
  CUSTOM_SCHEME_VALUE,
  getAvailableSchemesForCategory,
} from '@/src/lib/investmentCatalog';

const CAT_COLORS: Record<ProductCategory, string> = {
  'Mutual Funds': '#0EA5E9',
  SIP: '#06B6D4',
  PMS: '#14243A',
  SIF: '#12A89D',
  NIF: '#2563EB',
  AIF: '#7C3AED',
  LIC: '#B45309',
  'Life Insurance': '#D97706',
  'Health Insurance': '#EA580C',
  Insurance: '#F59E0B',
  'Fixed Deposits': '#16A34A',
  Bonds: '#0D9488',
  NPS: '#4F46E5',
  'Financial Planning': '#0284C7',
  'Retirement Planning': '#6366F1',
  'Estate Planning': '#8B5CF6',
  'Contingency Planning': '#10B981',
  Other: '#64748B',
};

export default function InvestmentsPage() {
  const {
    state,
    activeActor,
    mfSchemes,
    insuranceConfig,
    getClientName,
    getEmployeeName,
    addInvestment,
    updateInvestment,
    deleteInvestment,
  } = useCRM();
  const navigate = useNavigate();
  const isReviewer = activeActor.accessRole === 'Reviewer';

  const [viewMode, setViewMode] = useState<'grouped' | 'table'>('grouped');
  const [clientFilter, setClientFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [returnFilter, setReturnFilter] = useState<'ALL' | 'GAIN' | 'LOSS'>('ALL');

  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [inlineInvested, setInlineInvested] = useState('');
  const [inlineCurrent, setInlineCurrent] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [clientId, setClientId] = useState(state.clients[0]?.id || '');
  const [productCategory, setProductCategory] = useState<ProductCategory>('Mutual Funds');
  const [selectedSchemeId, setSelectedSchemeId] = useState('');
  const [productName, setProductName] = useState('');
  const [provider, setProvider] = useState('');
  const [productId, setProductId] = useState<string | undefined>(undefined);
  const [investmentDate, setInvestmentDate] = useState(getTodayISO_IST());
  const [investedAmount, setInvestedAmount] = useState('');
  const [currentValue, setCurrentValue] = useState('');
  const [valuationMissing, setValuationMissing] = useState(false);
  const [folioOrPolicyNo, setFolioOrPolicyNo] = useState('');
  const [hasMultipleTransactions, setHasMultipleTransactions] = useState(false);
  const [sipAmount, setSipAmount] = useState('25000');
  const [renewalDate, setRenewalDate] = useState('');
  const [maturityDate, setMaturityDate] = useState('');
  const [sumAssured, setSumAssured] = useState('');
  const [interestRatePct, setInterestRatePct] = useState('');
  const [pranNumber, setPranNumber] = useState('');

  // Cash flow (Add Contribution / Withdrawal) modal
  const [cashFlowInv, setCashFlowInv] = useState<Investment | null>(null);
  const [cashFlowType, setCashFlowType] = useState<'CONTRIBUTION' | 'WITHDRAWAL'>('CONTRIBUTION');
  const [cashFlowAmount, setCashFlowAmount] = useState('50000');
  const [cashFlowDate, setCashFlowDate] = useState(getTodayISO_IST());

  const availableSchemes = useMemo(
    () => getAvailableSchemesForCategory(productCategory, state.products, mfSchemes, insuranceConfig),
    [productCategory, state.products, mfSchemes, insuranceConfig]
  );

  const openAddInvestmentModal = () => {
    const defaultCat: ProductCategory = 'Mutual Funds';
    const opts = getAvailableSchemesForCategory(defaultCat, state.products, mfSchemes, insuranceConfig);
    setProductCategory(defaultCat);
    if (opts.length > 0) {
      setSelectedSchemeId(opts[0].id);
      setProductName(opts[0].schemeName);
      setProvider(opts[0].provider);
      setProductId(opts[0].productId);
    } else {
      setSelectedSchemeId(CUSTOM_SCHEME_VALUE);
      setProductName('');
      setProvider('');
      setProductId(undefined);
    }
    setValuationMissing(false);
    setAddOpen(true);
  };

  const handleCategoryChange = (nextCategory: ProductCategory) => {
    setProductCategory(nextCategory);
    const opts = getAvailableSchemesForCategory(nextCategory, state.products, mfSchemes, insuranceConfig);
    if (opts.length > 0) {
      setSelectedSchemeId(opts[0].id);
      setProductName(opts[0].schemeName);
      setProvider(opts[0].provider);
      setProductId(opts[0].productId);
    } else {
      setSelectedSchemeId(CUSTOM_SCHEME_VALUE);
      setProductName('');
      setProvider('');
      setProductId(undefined);
    }
  };

  const handleSchemeSelect = (schemeId: string) => {
    setSelectedSchemeId(schemeId);
    if (schemeId === CUSTOM_SCHEME_VALUE) {
      setProductName('');
      setProductId(undefined);
      return;
    }
    const found = availableSchemes.find((s) => s.id === schemeId);
    if (found) {
      setProductName(found.schemeName);
      setProvider(found.provider);
      setProductId(found.productId);
    }
  };

  const clientMap = useMemo(() => new Map(state.clients.map((c) => [c.id, c])), [state.clients]);
  const leadMap = useMemo(() => new Map(state.leads.map((l) => [l.id, l])), [state.leads]);

  const filtered = useMemo(() => {
    return state.investments.filter((inv) => {
      if (inv.transactionStatus === 'Cancelled' || inv.transactionStatus === 'Rejected') return false;
      if (clientFilter !== 'ALL' && inv.clientId !== clientFilter) return false;
      if (catFilter !== 'ALL' && inv.productCategory !== catFilter) return false;
      if (inv.valuationStatus === 'Missing') return returnFilter === 'ALL';
      const gl = inv.currentValue - inv.investedAmount;
      if (returnFilter === 'GAIN' && gl <= 0) return false;
      if (returnFilter === 'LOSS' && gl >= 0) return false;
      return true;
    });
  }, [state.investments, clientFilter, catFilter, returnFilter]);

  const totals = useMemo(() => {
    const invested = filtered.reduce((s, i) => s + i.investedAmount, 0);
    const valued = filtered.filter((i) => i.valuationStatus !== 'Missing');
    const current = valued.reduce((s, i) => s + i.currentValue, 0);
    const valuedInvested = valued.reduce((s, i) => s + i.investedAmount, 0);
    const gl = current - valuedInvested;
    const pct = valuedInvested > 0 ? (gl / valuedInvested) * 100 : 0;
    return { invested, current, gl, pct, hasMissing: valued.length < filtered.length };
  }, [filtered]);

  // Group filtered investments by Client + Originating Lead Lineage
  const groupedByClient = useMemo(() => {
    const groups = new Map<
      string,
      {
        client: (typeof state.clients)[number];
        sourceLead?: (typeof state.leads)[number];
        holdings: Investment[];
        invested: number;
        current: number;
      }
    >();

    filtered.forEach((inv) => {
      const client = clientMap.get(inv.clientId);
      if (!client) return;
      const existing = groups.get(client.id);
      if (existing) {
        existing.holdings.push(inv);
        existing.invested += inv.investedAmount;
        existing.current += inv.currentValue;
      } else {
        groups.set(client.id, {
          client,
          sourceLead: client.sourceLeadId ? leadMap.get(client.sourceLeadId) : undefined,
          holdings: [inv],
          invested: inv.investedAmount,
          current: inv.currentValue,
        });
      }
    });

    return Array.from(groups.values()).sort((a, b) => b.current - a.current);
  }, [filtered, clientMap, leadMap]);

  const startInlineEdit = (inv: Investment) => {
    setInlineEditingId(inv.id);
    setInlineInvested(String(inv.investedAmount));
    setInlineCurrent(String(inv.currentValue));
  };

  const saveInlineEdit = (inv: Investment) => {
    const newInvested = Math.max(0, Number(inlineInvested) || 0);
    const newCurrent = Math.max(0, Number(inlineCurrent) || 0);
    updateInvestment({
      ...inv,
      investedAmount: newInvested,
      currentValue: newCurrent,
      valuationStatus: 'Current',
      valuationDate: getTodayISO_IST(),
    });
    setInlineEditingId(null);
    toast.success(`Recalculated ${inv.id} (${getClientName(inv.clientId)}).`);
  };

  const handleSaveCashFlow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cashFlowInv) return;
    const amt = Math.max(0, Number(cashFlowAmount) || 0);
    if (amt <= 0) {
      toast.error('Cash flow amount must be positive.');
      return;
    }
    const signedAmt = cashFlowType === 'CONTRIBUTION' ? amt : -amt;
    const flowType: 'contribution' | 'withdrawal' = cashFlowType === 'CONTRIBUTION' ? 'contribution' : 'withdrawal';
    const nextFlow = { date: cashFlowDate || getTodayISO_IST(), amount: signedAmt, type: flowType };
    const existingFlows = cashFlowInv.cashFlows && cashFlowInv.cashFlows.length > 0
      ? cashFlowInv.cashFlows
      : [{ date: cashFlowInv.investmentDate, amount: cashFlowInv.investedAmount, type: 'contribution' as const }];
    const nextFlows = [...existingFlows, nextFlow];
    const nextInvested =
      cashFlowType === 'CONTRIBUTION'
        ? cashFlowInv.investedAmount + amt
        : Math.max(0, cashFlowInv.investedAmount - amt);
    const nextCurrent =
      cashFlowInv.valuationStatus === 'Missing'
        ? cashFlowInv.currentValue
        : cashFlowType === 'CONTRIBUTION'
        ? cashFlowInv.currentValue + amt
        : Math.max(0, cashFlowInv.currentValue - amt);

    updateInvestment({
      ...cashFlowInv,
      investedAmount: nextInvested,
      currentValue: nextCurrent,
      hasMultipleTransactions: true,
      cashFlows: nextFlows,
      valuationDate: cashFlowInv.valuationStatus === 'Missing' ? cashFlowInv.valuationDate : getTodayISO_IST(),
    });
    setCashFlowInv(null);
    toast.success(
      `Recorded ${cashFlowType === 'CONTRIBUTION' ? 'additional contribution' : 'withdrawal'} of ${formatINR(amt)} on ${cashFlowInv.id}.`
    );
  };

  const handleAddInvestment = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReviewer) {
      toast.error('Reviewers cannot create investment holdings.');
      return;
    }
    if (!productName.trim()) {
      toast.error('Please select or enter a Product / Scheme Name.');
      return;
    }
    const created = addInvestment({
      clientId,
      productId,
      productCategory,
      productName: productName.trim(),
      provider: provider.trim() || 'iYojana Partner',
      investmentDate,
      investedAmount: Math.max(0, Number(investedAmount) || 0),
      currentValue: valuationMissing ? 0 : Math.max(0, Number(currentValue) || 0),
      valuationStatus: valuationMissing ? 'Missing' : 'Current',
      valuationDate: valuationMissing ? '' : getTodayISO_IST(),
      folioOrPolicyNo: folioOrPolicyNo.trim() || `FOL-${Date.now().toString().slice(-4)}`,
      hasMultipleTransactions,
      sipAmount: productCategory === 'SIP' ? Number(sipAmount) || undefined : undefined,
      sipFrequency: productCategory === 'SIP' ? 'Monthly' : undefined,
      renewalDate:
        productCategory === 'Insurance' ||
        productCategory === 'Life Insurance' ||
        productCategory === 'Health Insurance'
          ? renewalDate || undefined
          : undefined,
      sumAssured:
        productCategory === 'Insurance' ||
        productCategory === 'Life Insurance' ||
        productCategory === 'Health Insurance'
          ? Number(sumAssured) || undefined
          : undefined,
      maturityDate: productCategory === 'Fixed Deposits' ? maturityDate || undefined : undefined,
      interestRatePct: productCategory === 'Fixed Deposits' ? Number(interestRatePct) || undefined : undefined,
      pranNumber: productCategory === 'NPS' ? pranNumber.trim() || undefined : undefined,
    });
    setAddOpen(false);
    toast.success(`Added investment ${created.id}.`);
  };

  const handleExport = () => {
    exportToCSV(
      `iyojana_demo_investments_${getTodayISO_IST()}.csv`,
      filtered.map((i) => {
        const client = clientMap.get(i.clientId);
        const gl = i.currentValue - i.investedAmount;
        const pct = i.investedAmount > 0 ? (gl / i.investedAmount) * 100 : 0;
        return {
          id: i.id,
          client: `${getClientName(i.clientId)} (${i.clientId})`,
          sourceLead: client?.sourceLeadId || 'Direct',
          rm: client ? getEmployeeName(client.relationshipManagerId) : '—',
          category: i.productCategory,
          product: i.productName,
          provider: i.provider,
          date: formatDateIN(i.investmentDate),
          invested: formatINR(i.investedAmount),
          current: formatINR(i.currentValue),
          gainLoss: formatINR(gl, true),
          returnPct: formatPercent(pct, true),
          valuationDate: formatDateIN(i.valuationDate),
        };
      }),
      [
        { key: 'id', label: 'Investment ID' },
        { key: 'client', label: 'Client' },
        { key: 'sourceLead', label: 'Originating Lead ID' },
        { key: 'rm', label: 'Relationship Manager' },
        { key: 'category', label: 'Product Category' },
        { key: 'product', label: 'Product Name' },
        { key: 'provider', label: 'Provider' },
        { key: 'date', label: 'Investment Date' },
        { key: 'invested', label: 'Invested Amount' },
        { key: 'current', label: 'Current Value' },
        { key: 'gainLoss', label: 'Gain/Loss' },
        { key: 'returnPct', label: 'Return %' },
        { key: 'valuationDate', label: 'Valuation Date' },
      ]
    );
    toast.success(`Exported ${filtered.length} investment holdings.`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Investment Master"
        subtitle="Complete Lead → Client → Investment lineage with live Gain/Loss recalculation and product allocation visibility."
        actions={
          <>
            <div className="inline-flex items-center gap-1 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg border border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer',
                  viewMode === 'grouped'
                    ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                    : 'text-slate-500'
                )}
              >
                <Layers className="w-3.5 h-3.5" />
                Client &amp; Lead View
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer',
                  viewMode === 'table'
                    ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                    : 'text-slate-500'
                )}
              >
                <TableProperties className="w-3.5 h-3.5" />
                Holdings Ledger
              </button>
            </div>
            {!isReviewer && (
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <Upload className="w-3.5 h-3.5" />
                Import Excel/CSV
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            {!isReviewer && (
              <Button variant="accent" size="sm" onClick={openAddInvestmentModal}>
                <Plus className="w-3.5 h-3.5" />
                Add Investment
              </Button>
            )}
          </>
        }
      />

      {/* Portfolio Aggregate Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">Filtered Invested Capital</div>
          <div className="text-lg font-bold font-mono-num mt-1">{formatINR(totals.invested)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{groupedByClient.length} client portfolios</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">Filtered Current Value</div>
          <div className="text-lg font-bold font-mono-num mt-1 text-[#12A89D]">
            {formatINR(totals.current)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">{filtered.length} active holdings</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">Net Gain / Loss</div>
          <div
            className={cn(
              'text-lg font-bold font-mono-num mt-1',
              totals.gl >= 0 ? 'text-[#16A34A] dark:text-emerald-400' : 'text-[#DC2626] dark:text-red-400'
            )}
          >
            {formatINR(totals.gl, true)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Live valuation delta</div>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-slate-500">Simple Portfolio Return</div>
          <div
            className={cn(
              'text-lg font-bold font-mono-num mt-1',
              totals.pct >= 0 ? 'text-[#16A34A] dark:text-emerald-400' : 'text-[#DC2626] dark:text-red-400'
            )}
          >
            {formatPercent(totals.pct, true)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Edit any value inline</div>
        </Card>
      </div>

      {/* Methodology Note */}
      <Card className="p-3.5 bg-slate-50/70 dark:bg-[#0F1929] flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
        <Info className="w-4 h-4 text-[#12A89D] shrink-0 mt-0.5" />
        <div>
          <strong>Lineage &amp; Return Method:</strong> Each holding displays its owning <strong>Client</strong> and originating converted <strong>Lead</strong> (<span className="font-mono-num">Lead → Client → Investment</span>). Returns use{' '}
          <span className="font-mono-num">Gain/Loss = Current Value − Invested</span> and{' '}
          <span className="font-mono-num">Return % = (Gain/Loss ÷ Invested) × 100</span>; multi-tranche holdings are marked illustrative (XIRR not calculated).
        </div>
      </Card>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <NativeSelect value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
            <option value="ALL">All Clients ({state.clients.length})</option>
            {state.clients.map((c) => (
              <option key={c.id} value={c.id}>{c.fullName} ({c.id})</option>
            ))}
          </NativeSelect>
          <NativeSelect value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
            <option value="ALL">All Product Categories</option>
            {PRODUCT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </NativeSelect>
          <NativeSelect
            value={returnFilter}
            onChange={(e) => setReturnFilter(e.target.value as 'ALL' | 'GAIN' | 'LOSS')}
          >
            <option value="ALL">All Return States (Gains &amp; Losses)</option>
            <option value="GAIN">Positive Gains Only (+)</option>
            <option value="LOSS">Drawdowns / Losses Only (−)</option>
          </NativeSelect>
        </div>
      </Card>

      {viewMode === 'grouped' ? (
        <div className="space-y-4">
          {groupedByClient.map(({ client, sourceLead, holdings, invested, current }) => {
            const gl = current - invested;
            const pct = invested > 0 ? (gl / invested) * 100 : 0;

            // Allocation breakdown across product categories for this client
            const catTotals = PRODUCT_CATEGORIES.map((cat) => ({
              cat,
              val: holdings
                .filter((h) => h.productCategory === cat)
                .reduce((s, h) => s + h.currentValue, 0),
            })).filter((x) => x.val > 0);

            return (
              <Card key={client.id} className="overflow-hidden">
                {/* Client + Originating Lead Header */}
                <div className="p-4 sm:px-5 bg-slate-50/70 dark:bg-[#0F1929] border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/clients/${client.id}`)}
                        className="text-base font-bold text-[#14243A] dark:text-white hover:text-[#12A89D] font-display inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>{client.fullName}</span>
                        <ArrowUpRight className="w-4 h-4 text-[#12A89D]" />
                      </button>
                      <span className="text-xs font-mono-num text-[#12A89D] font-semibold">{client.id}</span>
                      <span className="text-xs text-slate-300">·</span>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{client.segment}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>RM: <strong className="text-[#14243A] dark:text-slate-200">{getEmployeeName(client.relationshipManagerId)}</strong></span>
                      <span>·</span>
                      {sourceLead ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/leads?highlight=${sourceLead.id}`)}
                          className="inline-flex items-center gap-1 text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          <span>Originating Lead: <strong className="font-mono-num">{sourceLead.id}</strong> ({sourceLead.leadSource})</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ) : (
                        <span>Direct Client Onboarding</span>
                      )}
                    </div>
                  </div>

                  {/* Client Portfolio Totals */}
                  <div className="flex flex-wrap items-center gap-5 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">Invested</div>
                      <div className="font-mono-num font-semibold text-sm">{formatINRCompact(invested)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Current Value</div>
                      <div className="font-mono-num font-bold text-sm text-[#12A89D]">{formatINRCompact(current)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Net Gain / Loss</div>
                      <div
                        className={cn(
                          'font-mono-num font-bold text-sm',
                          gl >= 0 ? 'text-[#16A34A] dark:text-emerald-400' : 'text-[#DC2626] dark:text-red-400'
                        )}
                      >
                        {formatINR(gl, true)} ({formatPercent(pct, true)})
                      </div>
                    </div>
                  </div>
                </div>

                {/* Product Allocation Bar */}
                {current > 0 && (
                  <div className="px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex">
                      {catTotals.map((item) => (
                        <div
                          key={item.cat}
                          style={{
                            width: `${(item.val / current) * 100}%`,
                            backgroundColor: CAT_COLORS[item.cat],
                          }}
                          title={`${item.cat}: ${formatINR(item.val)}`}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 font-mono-num shrink-0">
                      {catTotals.map((item) => (
                        <span key={item.cat} className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-xs inline-block"
                            style={{ backgroundColor: CAT_COLORS[item.cat] }}
                          />
                          <span>
                            {item.cat} {Math.round((item.val / current) * 100)}%
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Holdings Rows for this Client */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-medium text-slate-500">
                        <th className="py-2.5 px-4 whitespace-nowrap">Investment ID</th>
                        <th className="py-2.5 px-4 whitespace-nowrap">Category &amp; Product</th>
                        <th className="py-2.5 px-4 whitespace-nowrap">Folio / Date</th>
                        <th className="py-2.5 px-4 whitespace-nowrap text-right">Invested</th>
                        <th className="py-2.5 px-4 whitespace-nowrap text-right">Current Value</th>
                        <th className="py-2.5 px-4 whitespace-nowrap text-right">Gain / Loss</th>
                        <th className="py-2.5 px-4 whitespace-nowrap text-right">Return %</th>
                        <th className="py-2.5 px-4 whitespace-nowrap text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {holdings.map((inv) => {
                        const isEditing = inlineEditingId === inv.id;
                        const isMissingVal = inv.valuationStatus === 'Missing' && !isEditing;
                        const liveInvested = isEditing ? Number(inlineInvested) || 0 : inv.investedAmount;
                        const liveCurrent = isEditing ? Number(inlineCurrent) || 0 : inv.currentValue;
                        const hGl = isMissingVal ? null : liveCurrent - liveInvested;
                        const hPct = hGl !== null && liveInvested > 0 ? (hGl / liveInvested) * 100 : null;

                        return (
                          <tr key={inv.id} className="hover:bg-slate-50/80 dark:hover:bg-[#1A2B44]/40">
                            <td className="py-3 px-4 font-mono-num font-medium text-[#12A89D] whitespace-nowrap">
                              {inv.id}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-semibold text-[#14243A] dark:text-white">
                                {inv.productName}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {inv.productCategory}
                                {inv.insuranceSubCategory ? ` · ${inv.insuranceSubCategory}` : ''} · {inv.provider}
                                {inv.hasMultipleTransactions && (
                                  <span className="text-amber-700 dark:text-amber-400 ml-1.5">
                                    · Multi-tranche cash flows ({inv.cashFlows?.length || 2})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono-num text-slate-500 whitespace-nowrap">
                              <div>{inv.folioOrPolicyNo}</div>
                              <div className="text-[11px]">{formatDateIN(inv.investmentDate)}</div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                              {isEditing ? (
                                <Input
                                  type="number"
                                  value={inlineInvested}
                                  onChange={(e) => setInlineInvested(e.target.value)}
                                  className="h-7 w-28 text-right font-mono-num text-xs ml-auto"
                                />
                              ) : (
                                formatINR(inv.investedAmount)
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                              {isEditing ? (
                                <Input
                                  type="number"
                                  value={inlineCurrent}
                                  onChange={(e) => setInlineCurrent(e.target.value)}
                                  className="h-7 w-28 text-right font-mono-num text-xs ml-auto"
                                />
                              ) : isMissingVal ? (
                                <span className="text-amber-600 dark:text-amber-400">N/A (Missing)</span>
                              ) : (
                                formatINR(inv.currentValue)
                              )}
                            </td>
                            <td
                              className={cn(
                                'py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap',
                                hGl === null
                                  ? 'text-slate-400'
                                  : hGl > 0
                                  ? 'text-[#16A34A] dark:text-emerald-400'
                                  : hGl < 0
                                  ? 'text-[#DC2626] dark:text-red-400'
                                  : 'text-slate-500'
                              )}
                            >
                              {hGl !== null ? formatINR(hGl, true) : 'N/A'}
                            </td>
                            <td
                              className={cn(
                                'py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap',
                                hPct === null
                                  ? 'text-slate-400'
                                  : hPct > 0
                                  ? 'text-[#16A34A] dark:text-emerald-400'
                                  : hPct < 0
                                  ? 'text-[#DC2626] dark:text-red-400'
                                  : 'text-slate-500'
                              )}
                            >
                              {hPct !== null ? formatPercent(hPct, true) : 'N/A'}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {isReviewer ? (
                                <span className="text-[11px] text-slate-400">Read-only</span>
                              ) : isEditing ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <Button size="sm" variant="accent" onClick={() => saveInlineEdit(inv)}>
                                    Save
                                  </Button>
                                  <Button size="sm" variant="outline" onClick={() => setInlineEditingId(null)}>
                                    Cancel
                                  </Button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCashFlowInv(inv);
                                      setCashFlowType('CONTRIBUTION');
                                      setCashFlowAmount('50000');
                                      setCashFlowDate(getTodayISO_IST());
                                    }}
                                    title="Add Contribution or Withdrawal"
                                    className="px-1.5 py-1 rounded-md text-[11px] font-medium text-[#12A89D] hover:bg-teal-50 dark:hover:bg-teal-950/30 cursor-pointer"
                                  >
                                    +Flow
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startInlineEdit(inv)}
                                    title="Edit Invested & Current Value"
                                    className="p-1.5 rounded-md text-slate-500 hover:text-[#12A89D] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      deleteInvestment(inv.id);
                                      toast.success(`Removed investment ${inv.id}.`);
                                    }}
                                    title="Delete Investment"
                                    className="p-1.5 rounded-md text-slate-400 hover:text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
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
            );
          })}
        </div>
      ) : (
        /* Flat Holdings Ledger Table with Client & Originating Lead Lineage */
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F1929] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3 whitespace-nowrap">ID &amp; Date</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Client &amp; Lead</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Product &amp; Category</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Invested</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Current Value</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Return &amp; Gain/Loss</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((inv) => {
                  const client = clientMap.get(inv.clientId);
                  const sourceLead = client?.sourceLeadId ? leadMap.get(client.sourceLeadId) : undefined;
                  const isEditing = inlineEditingId === inv.id;
                  const liveInvested = isEditing ? Number(inlineInvested) || 0 : inv.investedAmount;
                  const liveCurrent = isEditing ? Number(inlineCurrent) || 0 : inv.currentValue;
                  const gainLoss = liveCurrent - liveInvested;
                  const returnPct = liveInvested > 0 ? (gainLoss / liveInvested) * 100 : 0;

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/90 dark:hover:bg-[#1A2B44]/60">
                      <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                        <div className="font-medium text-[#12A89D]">{inv.id}</div>
                        <div className="text-[10px] text-slate-400">{formatDateIN(inv.investmentDate)}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate(`/clients/${inv.clientId}`)}
                          className="font-semibold text-[#14243A] dark:text-white hover:text-[#12A89D] hover:underline text-left cursor-pointer"
                        >
                          {getClientName(inv.clientId)} ({inv.clientId})
                        </button>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {sourceLead ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/leads?highlight=${sourceLead.id}`)}
                              className="text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              Lead {sourceLead.id}
                            </button>
                          ) : (
                            'Direct Client'
                          )}
                          {client && ` · ${getEmployeeName(client.relationshipManagerId).split(' ')[0]}`}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-medium text-[#14243A] dark:text-white">{inv.productName}</div>
                        <div className="text-[11px] text-slate-400">
                          {inv.productCategory} · {inv.provider}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                        {isEditing ? (
                          <Input
                            type="number"
                            value={inlineInvested}
                            onChange={(e) => setInlineInvested(e.target.value)}
                            className="h-7 w-28 text-right font-mono-num text-xs ml-auto"
                          />
                        ) : (
                          formatINR(inv.investedAmount)
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap">
                        {isEditing ? (
                          <Input
                            type="number"
                            value={inlineCurrent}
                            onChange={(e) => setInlineCurrent(e.target.value)}
                            className="h-7 w-28 text-right font-mono-num text-xs ml-auto"
                          />
                        ) : (
                          <>
                            <div>{formatINR(inv.currentValue)}</div>
                            <div className="text-[10px] font-normal text-slate-400">
                              Val {formatDateIN(inv.valuationDate)}
                            </div>
                          </>
                        )}
                      </td>
                      <td
                        className={cn(
                          'py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap',
                          gainLoss > 0
                            ? 'text-[#16A34A] dark:text-emerald-400'
                            : gainLoss < 0
                            ? 'text-[#DC2626] dark:text-red-400'
                            : 'text-slate-500'
                        )}
                      >
                        <div>{formatPercent(returnPct, true)}</div>
                        <div className="text-[10px] font-normal">{formatINR(gainLoss, true)}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button size="sm" variant="accent" onClick={() => saveInlineEdit(inv)}>
                              Save
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setInlineEditingId(null)}>
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startInlineEdit(inv)}
                              title="Edit Invested & Current Value"
                              className="p-1.5 rounded-md text-slate-500 hover:text-[#12A89D] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                deleteInvestment(inv.id);
                                toast.success(`Removed investment ${inv.id}.`);
                              }}
                              title="Delete Investment"
                              className="p-1.5 rounded-md text-slate-400 hover:text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
      )}

      {/* Add Investment Modal */}
      <ModalDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add Investment Holding"
        description="Select a category and available scheme from CRM catalogs (or choose Other for a custom scheme)."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleAddInvestment}>Add Investment</Button>
          </>
        }
      >
        <form onSubmit={handleAddInvestment} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel required>Client</FieldLabel>
            <NativeSelect value={clientId} onChange={(e) => setClientId(e.target.value)}>
              {state.clients.filter((c) => !c.isArchived).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.id}{c.sourceLeadId ? ` · from ${c.sourceLeadId}` : ''})
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Product Category</FieldLabel>
            <NativeSelect
              value={productCategory}
              onChange={(e) => handleCategoryChange(e.target.value as ProductCategory)}
            >
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </NativeSelect>
          </div>
          <div className="sm:col-span-2 space-y-2">
            <FieldLabel required>Product / Scheme Name</FieldLabel>
            <NativeSelect
              value={selectedSchemeId}
              onChange={(e) => handleSchemeSelect(e.target.value)}
            >
              {availableSchemes.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
              <option value={CUSTOM_SCHEME_VALUE}>Other / Custom Scheme...</option>
            </NativeSelect>
            {selectedSchemeId !== CUSTOM_SCHEME_VALUE && (() => {
              const activeOpt = availableSchemes.find((o) => o.id === selectedSchemeId);
              if (!activeOpt) return null;
              return (
                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                  <span>Source: {activeOpt.source}</span>
                  {activeOpt.hint && <span>· {activeOpt.hint}</span>}
                  {activeOpt.minInvestment ? <span>· Min {formatINR(activeOpt.minInvestment)}</span> : null}
                </div>
              );
            })()}
            {selectedSchemeId === CUSTOM_SCHEME_VALUE && (
              <Input
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Enter custom product or scheme name"
              />
            )}
          </div>
          <div>
            <FieldLabel>Provider / AMC</FieldLabel>
            <Input value={provider} onChange={(e) => setProvider(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Investment Date</FieldLabel>
            <Input type="date" value={investmentDate} onChange={(e) => setInvestmentDate(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Folio / Policy No.</FieldLabel>
            <Input value={folioOrPolicyNo} onChange={(e) => setFolioOrPolicyNo(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Invested Amount (₹)</FieldLabel>
            <Input type="number" min={0} value={investedAmount} onChange={(e) => setInvestedAmount(e.target.value)} />
          </div>
          <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div>
              <FieldLabel required={!valuationMissing}>Current Value (₹)</FieldLabel>
              <Input
                type="number"
                min={0}
                disabled={valuationMissing}
                value={valuationMissing ? '' : currentValue}
                placeholder={valuationMissing ? 'N/A (Valuation Missing)' : ''}
                onChange={(e) => setCurrentValue(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer sm:pt-7">
              <input
                type="checkbox"
                checked={valuationMissing}
                onChange={(e) => setValuationMissing(e.target.checked)}
                className="w-4 h-4 accent-[#12A89D]"
              />
              <span>Valuation currently unavailable (show N/A instead of ₹0)</span>
            </label>
          </div>
          {productCategory === 'SIP' && (
            <div>
              <FieldLabel>Monthly SIP Amount (₹)</FieldLabel>
              <Input type="number" min={0} value={sipAmount} onChange={(e) => setSipAmount(e.target.value)} />
            </div>
          )}
          {(productCategory === 'Insurance' ||
            productCategory === 'Life Insurance' ||
            productCategory === 'Health Insurance') && (
            <>
              <div>
                <FieldLabel>Policy Renewal Date</FieldLabel>
                <Input type="date" value={renewalDate} onChange={(e) => setRenewalDate(e.target.value)} />
              </div>
              <div>
                <FieldLabel>Sum Assured (₹)</FieldLabel>
                <Input type="number" min={0} value={sumAssured} onChange={(e) => setSumAssured(e.target.value)} />
              </div>
            </>
          )}
          {productCategory === 'Fixed Deposits' && (
            <>
              <div>
                <FieldLabel>FD Maturity Date</FieldLabel>
                <Input type="date" value={maturityDate} onChange={(e) => setMaturityDate(e.target.value)} />
              </div>
              <div>
                <FieldLabel>Interest Rate (%)</FieldLabel>
                <Input type="number" step="0.05" value={interestRatePct} onChange={(e) => setInterestRatePct(e.target.value)} />
              </div>
            </>
          )}
          {productCategory === 'NPS' && (
            <div>
              <FieldLabel>PRAN Number</FieldLabel>
              <Input value={pranNumber} onChange={(e) => setPranNumber(e.target.value)} placeholder="12-digit PRAN" />
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={hasMultipleTransactions}
                onChange={(e) => setHasMultipleTransactions(e.target.checked)}
                className="w-4 h-4 accent-[#12A89D]"
              />
              <span>Multiple cash-flow tranches (computes XIRR when cash flows recorded)</span>
            </label>
          </div>
        </form>
      </ModalDialog>

      {/* Cash Flow Contribution / Withdrawal Modal */}
      <ModalDialog
        open={Boolean(cashFlowInv)}
        onOpenChange={(open) => !open && setCashFlowInv(null)}
        title={`Log Cash Flow · ${cashFlowInv?.productName || ''}`}
        description="Record additional top-up purchase or partial withdrawal/redemption for accurate XIRR tracking."
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setCashFlowInv(null)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleSaveCashFlow}>Save Cash Flow</Button>
          </>
        }
      >
        <form onSubmit={handleSaveCashFlow} className="space-y-3 text-xs">
          <div>
            <FieldLabel>Transaction Type</FieldLabel>
            <NativeSelect
              value={cashFlowType}
              onChange={(e) => setCashFlowType(e.target.value as 'CONTRIBUTION' | 'WITHDRAWAL')}
            >
              <option value="CONTRIBUTION">Additional Contribution / Top-Up (+)</option>
              <option value="WITHDRAWAL">Partial Redemption / Withdrawal (−)</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel required>Amount (₹)</FieldLabel>
            <Input type="number" min={1} value={cashFlowAmount} onChange={(e) => setCashFlowAmount(e.target.value)} />
          </div>
          <div>
            <FieldLabel required>Transaction Date</FieldLabel>
            <Input type="date" value={cashFlowDate} onChange={(e) => setCashFlowDate(e.target.value)} />
          </div>
        </form>
      </ModalDialog>

      <ExcelImportModal
        open={importOpen}
        onOpenChange={setImportOpen}
        defaultModule="Investments"
      />
    </div>
  );
}
