import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Sliders, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import { InsuranceSubCategory, PRODUCT_CATEGORIES, Product, ProductCategory } from '@/src/types/crm';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  SemanticStatus,
  Textarea,
} from '@/src/components/ui/primitives';
import { formatINRCompact } from '@/src/lib/formatters';

export default function ProductsPage() {
  const { state, activeActor, addProduct, updateProduct, deleteProduct, updateSettings } = useCRM();
  const isReviewer = activeActor.accessRole === 'Reviewer';
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [nifModalOpen, setNifModalOpen] = useState(false);

  const [nifName, setNifName] = useState(state.settings.nifDisplayName);
  const [nifNote, setNifNote] = useState(state.settings.nifDefinitionNote);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProductCategory>('SIF');
  const [subCategory, setSubCategory] = useState<InsuranceSubCategory>('Life Insurance');
  const [provider, setProvider] = useState('');
  const [riskProfile, setRiskProfile] = useState<Product['riskProfile']>('Moderate');
  const [minInvestment, setMinInvestment] = useState('1000000');
  const [feeStructure, setFeeStructure] = useState('');
  const [description, setDescription] = useState('');

  const filteredProducts = useMemo(() => {
    return state.products.filter((p) => catFilter === 'ALL' || p.category === catFilter);
  }, [state.products, catFilter]);

  const productMetrics = useMemo(() => {
    const map = new Map<string, { aum: number; clients: Set<string> }>();
    state.investments.forEach((inv) => {
      if (inv.transactionStatus === 'Cancelled' || inv.transactionStatus === 'Rejected') return;
      const entry = map.get(inv.productName) || { aum: 0, clients: new Set() };
      if (inv.valuationStatus !== 'Missing') {
        entry.aum += Number(inv.currentValue) || 0;
      }
      entry.clients.add(inv.clientId);
      map.set(inv.productName, entry);
    });
    return map;
  }, [state.investments]);

  const openModal = (prod?: Product) => {
    if (prod) {
      setEditing(prod);
      setCode(prod.code);
      setName(prod.name);
      setCategory(prod.category);
      setSubCategory(prod.subCategory || 'Life Insurance');
      setProvider(prod.provider);
      setRiskProfile(prod.riskProfile);
      setMinInvestment(String(prod.minInvestment));
      setFeeStructure(prod.feeStructure);
      setDescription(prod.description);
    } else {
      setEditing(null);
      setCode('IYJ-NEW-01');
      setName('');
      setCategory('SIF');
      setSubCategory('Life Insurance');
      setProvider('');
      setRiskProfile('Moderate');
      setMinInvestment('1000000');
      setFeeStructure('1.5% Annual Trail');
      setDescription('');
    }
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !provider.trim()) {
      toast.error('Product Name and Provider are required.');
      return;
    }
    const payload: Omit<Product, 'id'> = {
      code: code.trim() || 'IYJ-PRD',
      name: name.trim(),
      category,
      subCategory: category === 'Insurance' ? subCategory : undefined,
      provider: provider.trim(),
      riskProfile,
      minInvestment: Number(minInvestment) || 0,
      feeStructure: feeStructure.trim(),
      isActive: editing ? editing.isActive : true,
      description: description.trim(),
    };
    if (editing) {
      updateProduct({ ...editing, ...payload });
      toast.success(`Updated product ${payload.name}.`);
    } else {
      addProduct(payload);
      toast.success(`Added product ${payload.name}.`);
    }
    setFormOpen(false);
  };

  const handleSaveNif = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      ...state.settings,
      nifDisplayName: nifName.trim() || 'NIF (Configurable Category)',
      nifDefinitionNote: nifNote.trim(),
    });
    setNifModalOpen(false);
    toast.success('Updated configurable NIF category definition.');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProduct(deleteTarget.id);
      toast.success(`Deleted product ${deleteTarget.name}.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete product.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Product Master"
        subtitle="Curated wealth catalog spanning SIF, NIF (configurable), PMS, and Life & Health Insurance."
        actions={
          !isReviewer ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setNifModalOpen(true)}>
                <Sliders className="w-3.5 h-3.5" />
                Configure NIF Category
              </Button>
              <Button variant="accent" size="sm" onClick={() => openModal()}>
                <Plus className="w-3.5 h-3.5" />
                Add Product
              </Button>
            </>
          ) : undefined
        }
      />

      {/* Configurable NIF Info Callout */}
      <Card className="p-4 bg-slate-50/70 dark:bg-[#0F1929]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-semibold text-[#14243A] dark:text-white">
              Organization-Configurable Category: {state.settings.nifDisplayName}
            </span>
            <p className="text-slate-600 dark:text-slate-300 mt-0.5">
              {state.settings.nifDefinitionNote}
            </p>
          </div>
          {!isReviewer && (
            <Button variant="outline" size="sm" onClick={() => setNifModalOpen(true)}>
              Edit NIF Label
            </Button>
          )}
        </div>
      </Card>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg w-fit border border-slate-200/70 dark:border-slate-800">
        {['ALL', 'Mutual Funds', 'SIP', 'PMS', 'SIF', 'NIF', 'AIF', 'Insurance', 'Fixed Deposits', 'NPS'].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              catFilter === cat
                ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#14243A] dark:hover:text-white'
            }`}
          >
            {cat === 'ALL' ? 'All Categories' : cat}
          </button>
        ))}
      </div>

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title={catFilter === 'ALL' ? 'No products added yet' : `No ${catFilter} products yet`}
            description="Add your mutual fund, SIP, PMS, SIF, insurance, or fixed deposit products here so your team can pick them in proposals and investments."
            actionLabel={isReviewer ? undefined : 'Add Product'}
            onAction={isReviewer ? undefined : () => openModal()}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProducts.map((prod) => {
            const stats = productMetrics.get(prod.name) || { aum: 0, clients: new Set() };
            return (
              <Card key={prod.id} className="p-5 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-mono-num text-[#12A89D] font-medium">
                        {prod.code} · {prod.category}
                        {prod.subCategory ? ` / ${prod.subCategory}` : ''}
                      </div>
                      <h2 className="text-base font-semibold text-[#14243A] dark:text-white font-display mt-0.5">
                        {prod.name}
                      </h2>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{prod.provider}</div>
                    </div>
                    {!isReviewer && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openModal(prod)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-[#12A89D] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Edit Product"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(prod)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          title="Delete Product"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {prod.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                      {prod.description}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Min Ticket</span>
                    <span className="font-mono-num font-semibold">{formatINRCompact(prod.minInvestment)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Fee / Commission</span>
                    <span className="font-medium text-right max-w-[60%] truncate">{prod.feeStructure || '—'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">AUM · Clients</span>
                    <span className="font-mono-num font-semibold text-[#12A89D]">
                      {formatINRCompact(stats.aum)} · {stats.clients.size} clients
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-500">Risk: {prod.riskProfile}</span>
                    <SemanticStatus
                      label={prod.isActive ? 'Active' : 'Inactive'}
                      tone={prod.isActive ? 'green' : 'neutral'}
                    />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <ModalDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing ? `Edit Product · ${editing.code}` : 'Add Product'}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleSave}>Save Product</Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel required>Product Name</FieldLabel>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Product Code</FieldLabel>
            <Input value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Category</FieldLabel>
            <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as ProductCategory)}>
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </NativeSelect>
          </div>
          {category === 'Insurance' ? (
            <div>
              <FieldLabel>Insurance Sub-Category</FieldLabel>
              <NativeSelect
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value as InsuranceSubCategory)}
              >
                <option value="Life Insurance">Life Insurance</option>
                <option value="Health Insurance">Health Insurance</option>
              </NativeSelect>
            </div>
          ) : (
            <div>
              <FieldLabel>Risk Profile</FieldLabel>
              <NativeSelect
                value={riskProfile}
                onChange={(e) => setRiskProfile(e.target.value as Product['riskProfile'])}
              >
                <option value="Conservative">Conservative</option>
                <option value="Moderate">Moderate</option>
                <option value="Aggressive">Aggressive</option>
                <option value="Protection">Protection</option>
              </NativeSelect>
            </div>
          )}
          <div>
            <FieldLabel required>Provider / AMC / Insurer</FieldLabel>
            <Input value={provider} onChange={(e) => setProvider(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Minimum Investment (₹)</FieldLabel>
            <Input type="number" value={minInvestment} onChange={(e) => setMinInvestment(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Fee / Commission Structure</FieldLabel>
            <Input value={feeStructure} onChange={(e) => setFeeStructure(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>Description</FieldLabel>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </form>
      </ModalDialog>

      {/* Configure NIF Modal */}
      <ModalDialog
        open={nifModalOpen}
        onOpenChange={setNifModalOpen}
        title="Configure NIF Category Definition"
        description="Customize how NIF is labeled and explained across iYojana CRM until final business definition sign-off."
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setNifModalOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleSaveNif}>Save Configuration</Button>
          </>
        }
      >
        <form onSubmit={handleSaveNif} className="space-y-4">
          <div>
            <FieldLabel required>NIF Display Name</FieldLabel>
            <Input value={nifName} onChange={(e) => setNifName(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Organization Taxonomy Note</FieldLabel>
            <Textarea rows={3} value={nifNote} onChange={(e) => setNifNote(e.target.value)} />
          </div>
        </form>
      </ModalDialog>
      {/* Delete Product Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete Product"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.name}" (${deleteTarget.code}) from Product Master? Existing client investments using this product name will remain untouched.`
            : undefined
        }
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void handleConfirmDelete()}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete Product'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300">
          This removes the product from the catalog immediately.
        </p>
      </ModalDialog>
    </div>
  );
}
