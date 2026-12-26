import React, { useMemo, useState } from 'react';
import { Pencil, Plus, History, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { Client, Investment, ProductCategory } from '@/src/types/crm';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  SemanticStatus,
} from '@/src/components/ui/primitives';
import { formatDateIN, formatINR, formatPercent, getTodayISO_IST } from '@/src/lib/formatters';
import { cn } from '@/src/lib/utils';

const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Mutual Funds',
  'PMS',
  'SIF',
  'Insurance',
  'Fixed Deposits',
  'Bonds',
  'Other',
];

interface Props {
  client: Client;
  investments: Investment[];
  isReviewer: boolean;
  onQuickAdd: () => void;
}

export function ClientProductBasketPanel({ client, investments, isReviewer, onQuickAdd }: Props) {
  const { updateInvestment, state } = useCRM();
  const [editing, setEditing] = useState<Investment | null>(null);
  const [saving, setSaving] = useState(false);

  // Edit form state
  const [productName, setProductName] = useState('');
  const [provider, setProvider] = useState('');
  const [productCategory, setProductCategory] = useState<ProductCategory>('Mutual Funds');
  const [folioOrPolicyNo, setFolioOrPolicyNo] = useState('');
  const [investedAmount, setInvestedAmount] = useState('');
  const [currentValue, setCurrentValue] = useState('');
  const [sipAmount, setSipAmount] = useState('');
  const [investmentDate, setInvestmentDate] = useState(getTodayISO_IST());
  const [renewalDate, setRenewalDate] = useState('');
  const [maturityDate, setMaturityDate] = useState('');
  const [valuationStatus, setValuationStatus] = useState<'Current' | 'Stale' | 'Missing'>('Current');

  const investmentHistory = useMemo(
    () =>
      (client.history || []).filter(
        (h) => h.category === 'Investment' || h.category === 'Mutual Fund Selection'
      ),
    [client.history]
  );

  const totalInvested = investments.reduce((s, i) => s + (Number(i.investedAmount) || 0), 0);
  const totalCurrent = investments.reduce(
    (s, i) => s + (i.valuationStatus === 'Missing' ? 0 : Number(i.currentValue) || 0),
    0
  );
  const uniqueCategories = new Set(investments.map((i) => i.productCategory)).size;

  const openEdit = (inv: Investment) => {
    setEditing(inv);
    setProductName(inv.productName);
    setProvider(inv.provider);
    setProductCategory(inv.productCategory);
    setFolioOrPolicyNo(inv.folioOrPolicyNo);
    setInvestedAmount(String(inv.investedAmount));
    setCurrentValue(String(inv.currentValue));
    setSipAmount(inv.sipAmount ? String(inv.sipAmount) : '');
    setInvestmentDate(inv.investmentDate || getTodayISO_IST());
    setRenewalDate(inv.renewalDate || '');
    setMaturityDate(inv.maturityDate || '');
    setValuationStatus((inv.valuationStatus as 'Current' | 'Stale' | 'Missing') || 'Current');
  };

  const duplicateWarning = useMemo(() => {
    if (!editing) return null;
    const normFolio = folioOrPolicyNo.trim().toLowerCase();
    if (!normFolio) return null;
    const clash = investments.find(
      (i) => i.id !== editing.id && i.folioOrPolicyNo.trim().toLowerCase() === normFolio && i.provider.trim().toLowerCase() === provider.trim().toLowerCase()
    );
    return clash ? `Another holding (${clash.id} — ${clash.productName}) already uses this folio/policy number.` : null;
  }, [editing, folioOrPolicyNo, provider, investments]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!productName.trim() || !provider.trim()) {
      toast.error('Product name and provider are required.');
      return;
    }
    setSaving(true);
    try {
      const updated: Investment = {
        ...editing,
        productName: productName.trim(),
        provider: provider.trim(),
        productCategory,
        folioOrPolicyNo: folioOrPolicyNo.trim() || 'PENDING',
        investedAmount: Math.max(0, Number(investedAmount) || 0),
        currentValue: Math.max(0, Number(currentValue) || 0),
        sipAmount: sipAmount ? Math.max(0, Number(sipAmount) || 0) : undefined,
        investmentDate,
        renewalDate: renewalDate || undefined,
        maturityDate: maturityDate || undefined,
        valuationStatus,
      };
      await updateInvestment(updated);
      toast.success(`Updated product holding ${updated.id}.`);
      setEditing(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update holding.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-500">
          Multi-product investment basket for <strong>{client.fullName}</strong> ({investments.length} holdings across {uniqueCategories} categories · Invested <strong className="font-mono-num">{formatINR(totalInvested)}</strong> · Current <strong className="font-mono-num">{formatINR(totalCurrent)}</strong>).
        </div>
        {!isReviewer && (
          <Button variant="accent" size="sm" onClick={onQuickAdd}>
            <Plus className="w-3.5 h-3.5" />
            Add Product to Basket
          </Button>
        )}
      </div>

      <Card className="overflow-hidden">
        {investments.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No products in this client’s basket yet"
              description="Add Mutual Funds, SIPs, PMS, SIF, Insurance, Fixed Deposits, or Bonds directly under this client without creating duplicate client profiles."
              actionLabel={isReviewer ? undefined : 'Add Product to Basket'}
              onAction={isReviewer ? undefined : onQuickAdd}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F1929] text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Product &amp; Provider</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Date &amp; Terms</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Invested</th>
                  <th className="py-3 px-4 text-right">Current Value</th>
                  <th className="py-3 px-4 text-right">Gain / Return</th>
                  {!isReviewer && <th className="py-3 px-4 text-right">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {investments.map((inv) => {
                  const isMissingVal = inv.valuationStatus === 'Missing';
                  const gl = isMissingVal ? null : inv.currentValue - inv.investedAmount;
                  const pct = gl !== null && inv.investedAmount > 0 ? (gl / inv.investedAmount) * 100 : null;
                  const statusTone =
                    inv.valuationStatus === 'Missing'
                      ? 'red'
                      : inv.valuationStatus === 'Stale'
                      ? 'amber'
                      : 'green';
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/80 dark:hover:bg-[#1A2B44]/50">
                      <td className="py-3 px-4 font-mono-num text-[#12A89D]">{inv.id}</td>
                      <td className="py-3 px-4 font-medium">
                        {inv.productName}
                        <span className="block text-[11px] text-slate-400">
                          {inv.provider} · {inv.folioOrPolicyNo}
                        </span>
                      </td>
                      <td className="py-3 px-4">{inv.productCategory}</td>
                      <td className="py-3 px-4 font-mono-num text-[11px] text-slate-500">
                        <div>{formatDateIN(inv.investmentDate)}</div>
                        {inv.sipAmount ? <div>SIP: {formatINR(inv.sipAmount)}/mo</div> : null}
                        {inv.renewalDate ? <div>Renewal: {formatDateIN(inv.renewalDate)}</div> : null}
                        {inv.maturityDate ? <div>Maturity: {formatDateIN(inv.maturityDate)}</div> : null}
                      </td>
                      <td className="py-3 px-4">
                        <SemanticStatus label={inv.valuationStatus || 'Current'} tone={statusTone} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">{formatINR(inv.investedAmount)}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
                        {isMissingVal ? (
                          <span className="text-amber-600 dark:text-amber-400">N/A</span>
                        ) : (
                          formatINR(inv.currentValue)
                        )}
                      </td>
                      <td
                        className={cn(
                          'py-3 px-4 text-right font-mono-num font-semibold',
                          gl === null ? 'text-slate-400' : gl > 0 ? 'text-[#16A34A]' : gl < 0 ? 'text-[#DC2626]' : 'text-slate-500'
                        )}
                      >
                        {gl !== null ? (
                          <>
                            <div>{formatINR(gl, true)}</div>
                            <div className="text-[10px]">{pct !== null ? formatPercent(pct, true) : ''}</div>
                          </>
                        ) : (
                          'N/A'
                        )}
                      </td>
                      {!isReviewer && (
                        <td className="py-3 px-4 text-right">
                          <Button variant="outline" size="sm" onClick={() => openEdit(inv)}>
                            <Pencil className="w-3 h-3" />
                            Edit
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Complete Product & Investment History */}
      <Card className="p-4 space-y-2.5">
        <h3 className="text-xs font-semibold font-display flex items-center gap-1.5 text-[#14243A] dark:text-white">
          <History className="w-3.5 h-3.5 text-[#12A89D]" />
          <span>Product &amp; Investment Change History ({investmentHistory.length})</span>
        </h3>
        {investmentHistory.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            No product edit or selection history entries recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto text-xs">
            {investmentHistory.map((h) => (
              <div key={h.id} className="py-2 flex items-start justify-between gap-3">
                <div>
                  <div className="text-[#14243A] dark:text-slate-100">{h.summary}</div>
                  <div className="text-[10px] text-slate-400">
                    {h.category} · By {h.actorName} ({h.actorRole})
                  </div>
                </div>
                <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
                  {formatDateIN(h.date)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Edit Product Modal */}
      <ModalDialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
        title={`Edit Product Holding (${editing?.id || ''})`}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button variant="accent" size="sm" disabled={saving} onClick={handleSaveEdit}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
          {duplicateWarning && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{duplicateWarning}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel>Product Name *</FieldLabel>
              <Input
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                list="client-product-catalog"
                required
              />
              <datalist id="client-product-catalog">
                {state.products.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
            </div>
            <div>
              <FieldLabel>Provider / AMC / Insurer *</FieldLabel>
              <Input value={provider} onChange={(e) => setProvider(e.target.value)} required />
            </div>
            <div>
              <FieldLabel>Category</FieldLabel>
              <NativeSelect
                value={productCategory}
                onChange={(e) => setProductCategory(e.target.value as ProductCategory)}
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Folio / Policy No.</FieldLabel>
              <Input value={folioOrPolicyNo} onChange={(e) => setFolioOrPolicyNo(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Invested Amount (₹)</FieldLabel>
              <Input
                type="number"
                min={0}
                value={investedAmount}
                onChange={(e) => setInvestedAmount(e.target.value)}
                className="font-mono-num"
              />
            </div>
            <div>
              <FieldLabel>Current Value (₹)</FieldLabel>
              <Input
                type="number"
                min={0}
                value={currentValue}
                onChange={(e) => setCurrentValue(e.target.value)}
                className="font-mono-num"
              />
            </div>
            <div>
              <FieldLabel>Monthly SIP Amount (₹, optional)</FieldLabel>
              <Input
                type="number"
                min={0}
                value={sipAmount}
                onChange={(e) => setSipAmount(e.target.value)}
                className="font-mono-num"
              />
            </div>
            <div>
              <FieldLabel>Valuation Status</FieldLabel>
              <NativeSelect
                value={valuationStatus}
                onChange={(e) =>
                  setValuationStatus(e.target.value as 'Current' | 'Stale' | 'Missing')
                }
              >
                <option value="Current">Current</option>
                <option value="Stale">Stale</option>
                <option value="Missing">Missing</option>
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Investment Date</FieldLabel>
              <Input
                type="date"
                value={investmentDate}
                onChange={(e) => setInvestmentDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>Renewal Date (optional)</FieldLabel>
              <Input
                type="date"
                value={renewalDate}
                onChange={(e) => setRenewalDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>Maturity Date (optional)</FieldLabel>
              <Input
                type="date"
                value={maturityDate}
                onChange={(e) => setMaturityDate(e.target.value)}
              />
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
