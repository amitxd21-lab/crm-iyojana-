import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Layers,
  Plus,
  Printer,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  BASKET_STATUSES,
  PARTNER_ONBOARDING_STAGES,
  PRODUCT_CATEGORIES,
  type ApprovedBasketRecord,
  type BasketStatus,
  type DocumentationChecklistTemplate,
  type PartnerIntegrationMode,
  type PartnerOnboardingRecord,
  type PartnerOnboardingStage,
  type PartnerRecord,
  type ProductCategory,
} from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  SemanticStatus,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from '@/src/components/ui/primitives';
import { formatDateIN, formatINR, formatINRCompact, getTodayISO_IST } from '@/src/lib/formatters';
import { isKycVerifiedStatus } from '@/src/lib/validators';
import { cn } from '@/src/lib/utils';

export default function PartnersPage() {
  const {
    state,
    activeActor,
    getClientName,
    getEmployeeName,
    upsertPartner,
    deletePartner,
    upsertPartnerOnboarding,
    upsertApprovedBasket,
    deleteApprovedBasket,
    upsertDocTemplate,
    deleteDocTemplate,
  } = useCRM();
  const navigate = useNavigate();

  const partners = state.partners || [];
  const onboardings = state.partnerOnboardings || [];
  const baskets = state.approvedBaskets || [];
  const docTemplates = state.docTemplates || [];
  const activeEmployees = state.employees.filter((e) => e.isActive);
  const activeClients = state.clients.filter((c) => !c.isArchived);
  const isAdmin = activeActor.accessRole === 'Admin';
  const isReviewer = activeActor.accessRole === 'Reviewer';
  const [activeTab, setActiveTab] = useState<'partners' | 'onboarding' | 'baskets' | 'docs'>('partners');

  // Partner modal
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<PartnerRecord | null>(null);
  const [pName, setPName] = useState('');
  const [pCategory, setPCategory] = useState('Mutual Fund Platform');
  const [pVerification, setPVerification] = useState<PartnerRecord['verificationStatus']>('Verified Platform');
  const [pMode, setPMode] = useState<PartnerIntegrationMode>('Manual Workflow');
  const [pWebsite, setPWebsite] = useState('');
  const [pPortalUrl, setPPortalUrl] = useState('');
  const [pContact, setPContact] = useState('');
  const [pProducts, setPProducts] = useState<ProductCategory[]>(['Mutual Funds']);
  const [pNotes, setPNotes] = useState('');

  // Onboarding modal
  const [onbModalOpen, setOnbModalOpen] = useState(false);
  const [onbClientId, setOnbClientId] = useState(activeClients[0]?.id || '');
  const [onbPartnerId, setOnbPartnerId] = useState(partners[0]?.id || '');
  const [onbStage, setOnbStage] = useState<PartnerOnboardingStage>('Qualified Lead');
  const [onbAccountRef, setOnbAccountRef] = useState('');
  const [onbDueDate, setOnbDueDate] = useState(getTodayISO_IST());
  const [onbRemarks, setOnbRemarks] = useState('');

  // Basket modal
  const [basketModalOpen, setBasketModalOpen] = useState(false);
  const [basketClientId, setBasketClientId] = useState(activeClients[0]?.id || '');
  const [basketPartnerId, setBasketPartnerId] = useState(partners[0]?.id || '');
  const [basketName, setBasketName] = useState('');
  const [basketProduct, setBasketProduct] = useState<ProductCategory>('Mutual Funds');
  const [basketAmount, setBasketAmount] = useState('500000');
  const [basketStatus, setBasketStatus] = useState<BasketStatus>('Draft');
  const [basketRef, setBasketRef] = useState('');
  const [basketNotes, setBasketNotes] = useState('');
  const [basketStatusFilter, setBasketStatusFilter] = useState<'All' | BasketStatus>('All');

  // Doc checklist interactive state + new template modal
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docName, setDocName] = useState('');
  const [docCategory, setDocCategory] = useState<ProductCategory>('Life Insurance');
  const [docPartnerName, setDocPartnerName] = useState('');
  const [docFormCode, setDocFormCode] = useState('');
  const [docItemsRaw, setDocItemsRaw] = useState('');
  const [docNote, setDocNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<
    { kind: 'partner' | 'basket' | 'doc'; id: string; label: string } | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const openPartnerEditor = (partner?: PartnerRecord) => {
    if (partner) {
      setEditingPartner(partner);
      setPName(partner.name);
      setPCategory(partner.category);
      setPVerification(partner.verificationStatus);
      setPMode(partner.integrationMode);
      setPWebsite(partner.officialWebsite || '');
      setPPortalUrl(partner.portalUrl || '');
      setPContact(partner.rmSupportContact || '');
      setPProducts(partner.supportedProducts || ['Mutual Funds']);
      setPNotes(partner.notes || '');
    } else {
      setEditingPartner(null);
      setPName('');
      setPCategory('Mutual Fund Platform');
      setPVerification('Partner Verification Pending');
      setPMode('Manual Workflow');
      setPWebsite('');
      setPPortalUrl('');
      setPContact('');
      setPProducts(['Mutual Funds']);
      setPNotes('');
    }
    setPartnerModalOpen(true);
  };

  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      toast.error('Only Principal Advisor (Admin) can add or edit Partner platforms.');
      return;
    }
    if (!pName.trim()) {
      toast.error('Partner name is required.');
      return;
    }
    const maxPtrNum = partners.reduce((max, p) => {
      const n = parseInt(p.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 0);
    const id = editingPartner?.id || `PTR-${String(maxPtrNum + 1).padStart(2, '0')}`;
    await upsertPartner({
      id,
      name: pName.trim(),
      category: pCategory.trim(),
      verificationStatus: pVerification,
      integrationMode: pMode,
      officialWebsite: pWebsite.trim() || undefined,
      portalUrl: pPortalUrl.trim() || undefined,
      rmSupportContact: pContact.trim() || undefined,
      supportedProducts: pProducts.length > 0 ? pProducts : ['Mutual Funds'],
      notes: pNotes.trim() || undefined,
      isActive: true,
    });
    toast.success(`Saved partner ${pName.trim()}.`);
    setPartnerModalOpen(false);
  };

  const handleCreateOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = activeClients.find((c) => c.id === onbClientId);
    const partner = partners.find((p) => p.id === onbPartnerId);
    if (!client || !partner) {
      toast.error('Select both a Client and a Partner.');
      return;
    }
    const today = getTodayISO_IST();
    const stageIdx = PARTNER_ONBOARDING_STAGES.indexOf(onbStage);
    const completedStages = PARTNER_ONBOARDING_STAGES.slice(0, Math.max(0, stageIdx)) as PartnerOnboardingStage[];

    await upsertPartnerOnboarding({
      id: `ONB-${Date.now().toString().slice(-5)}`,
      clientId: client.id,
      partnerId: partner.id,
      partnerNameSnapshot: partner.name,
      currentStage: onbStage,
      completedStages,
      overallStatus: onbStage === 'Continuous Client Servicing' ? 'Activated' : 'In Progress',
      kycStatusSnapshot: client.kycStatus,
      accountOpeningStatusSnapshot: client.accountOpeningStatus,
      accountReferenceNumber: onbAccountRef.trim() || undefined,
      startedDate: today,
      updatedAt: today,
      nextActionDueDate: onbDueDate || undefined,
      assignedToId: client.assignments.primaryRmId || activeActor.employeeId || 'EMP-03',
      remarks: onbRemarks.trim() || undefined,
    });
    toast.success(`Created ${partner.name} onboarding tracker for ${client.fullName}.`);
    setOnbModalOpen(false);
    setOnbAccountRef('');
    setOnbRemarks('');
  };

  const handleAdvanceOnboardingStage = async (rec: PartnerOnboardingRecord) => {
    const idx = PARTNER_ONBOARDING_STAGES.indexOf(rec.currentStage);
    if (idx === -1 || idx >= PARTNER_ONBOARDING_STAGES.length - 1) return;
    const nextStage = PARTNER_ONBOARDING_STAGES[idx + 1];
    const completed = Array.from(new Set([...(rec.completedStages || []), rec.currentStage]));
    await upsertPartnerOnboarding({
      ...rec,
      currentStage: nextStage,
      completedStages: completed,
      overallStatus: nextStage === 'Continuous Client Servicing' ? 'Activated' : rec.overallStatus,
      updatedAt: getTodayISO_IST(),
    });
    toast.success(`Advanced ${getClientName(rec.clientId)} to "${nextStage}".`);
  };

  const handleCreateBasket = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = activeClients.find((c) => c.id === basketClientId);
    const partner = partners.find((p) => p.id === basketPartnerId);
    if (!client || !partner || !basketName.trim()) {
      toast.error('Client, partner, and basket name are required.');
      return;
    }
    const today = getTodayISO_IST();
    await upsertApprovedBasket({
      id: `BSK-${Date.now().toString().slice(-5)}`,
      clientId: client.id,
      partnerId: partner.id,
      partnerNameSnapshot: partner.name,
      basketName: basketName.trim(),
      productCategory: basketProduct,
      proposedAmount: Number(basketAmount) || 0,
      status: basketStatus,
      createdDate: today,
      updatedAt: today,
      assignedToId: client.assignments.primaryRmId || activeActor.employeeId || 'EMP-03',
      approvalReference: basketRef.trim() || undefined,
      notes: basketNotes.trim() || undefined,
    });
    toast.success(`Saved approved basket "${basketName.trim()}".`);
    setBasketModalOpen(false);
    setBasketName('');
    setBasketRef('');
    setBasketNotes('');
  };

  const handleSaveDocTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      toast.error('Only Admin can add documentation templates.');
      return;
    }
    const lines = docItemsRaw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!docName.trim() || lines.length === 0) {
      toast.error('Template name and at least one document item are required.');
      return;
    }
    const tpl: DocumentationChecklistTemplate = {
      id: `DOCTPL-${Date.now().toString().slice(-4)}`,
      name: docName.trim(),
      productCategory: docCategory,
      partnerName: docPartnerName.trim() || undefined,
      formCode: docFormCode.trim() || undefined,
      sections: [
        {
          sectionTitle: 'Required Compliance Documents',
          items: lines.map((label, i) => ({
            id: `item-${i + 1}`,
            label,
            required: true,
          })),
        },
      ],
      requiredDocuments: lines,
      sourceVerificationNote: docNote.trim() || 'Added in Masters & Documentation Master by Admin.',
      isActive: true,
    };
    await upsertDocTemplate(tpl);
    toast.success(`Saved checklist template "${tpl.name}".`);
    setDocModalOpen(false);
    setDocName('');
    setDocItemsRaw('');
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (confirmDelete.kind === 'partner') await deletePartner(confirmDelete.id);
      if (confirmDelete.kind === 'basket') await deleteApprovedBasket(confirmDelete.id);
      if (confirmDelete.kind === 'doc') await deleteDocTemplate(confirmDelete.id);
      toast.success(`Deleted ${confirmDelete.label}.`);
      setConfirmDelete(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete record.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredBaskets = useMemo(
    () =>
      baskets.filter((b) => (basketStatusFilter === 'All' ? true : b.status === basketStatusFilter)),
    [baskets, basketStatusFilter]
  );

  const workflowStats = useMemo(() => {
    const kycVerifiedClients = activeClients.filter((c) => isKycVerifiedStatus(c.kycStatus)).length;
    const inProgressOnboarding = onboardings.filter((o) => o.overallStatus !== 'Activated').length;
    const activatedOnboarding = onboardings.filter((o) => o.overallStatus === 'Activated').length;
    const activeBasketsAmount = baskets.reduce((sum, b) => sum + (b.proposedAmount || 0), 0);
    const activeHoldings = state.investments.filter(
      (i) => i.transactionStatus !== 'Cancelled' && i.transactionStatus !== 'Rejected'
    ).length;
    return {
      kycVerifiedClients,
      inProgressOnboarding,
      activatedOnboarding,
      activeBasketsAmount,
      activeHoldings,
    };
  }, [activeClients, onboardings, baskets, state.investments]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Partners, Onboarding & Documentation Master"
        subtitle="Indian wealth distribution workflow: KYC readiness first, partner account/CAN mapping next, approved baskets & orders, then ongoing SIP servicing."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" />
              Print View
            </Button>
            {!isReviewer && (
              <Button variant="accent" size="sm" onClick={() => setOnbModalOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                New Client Onboarding
              </Button>
            )}
          </div>
        }
      />

      {/* 4-Step "First -> Next" Indian Partner Execution Workflow */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            step: '01 · FIRST',
            title: 'KYC & Mandate Ready',
            metric: `${workflowStats.kycVerifiedClients} / ${activeClients.length} KYC Verified`,
            sub: `${docTemplates.length} checklists · ${partners.length} partners`,
            tab: 'docs' as const,
          },
          {
            step: '02 · NEXT',
            title: 'Partner CAN / UCC Mapping',
            metric: `${workflowStats.inProgressOnboarding} In Progress`,
            sub: '12-stage onboarding & e-mandate',
            tab: 'onboarding' as const,
          },
          {
            step: '03 · THEN',
            title: 'Approved Basket & Order',
            metric: `${baskets.length} Baskets · ${formatINRCompact(workflowStats.activeBasketsAmount)}`,
            sub: 'Client sign-off before execution',
            tab: 'baskets' as const,
          },
          {
            step: '04 · ONGOING',
            title: 'Active Holdings & Payouts',
            metric: `${workflowStats.activatedOnboarding} Live · ${workflowStats.activeHoldings} Folios`,
            sub: 'SIP tracking, trail & servicing',
            tab: 'partners' as const,
          },
        ].map((item) => {
          const isCurrent = activeTab === item.tab;
          return (
            <button
              key={item.step}
              type="button"
              onClick={() => setActiveTab(item.tab)}
              className={cn(
                'text-left p-3 rounded-xl border bg-white dark:bg-[#121E31] transition-colors cursor-pointer hover:border-[#12A89D]/70',
                isCurrent
                  ? 'border-[#12A89D] ring-1 ring-[#12A89D]/25'
                  : 'border-slate-200/90 dark:border-slate-800'
              )}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#12A89D] font-mono-num">
                {item.step}
              </div>
              <div className="text-xs font-bold text-[#14243A] dark:text-white mt-0.5">
                {item.title}
              </div>
              <div className="text-sm font-bold font-mono-num text-[#14243A] dark:text-slate-100 mt-1">
                {item.metric}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {item.sub}
              </div>
            </button>
          );
        })}
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="space-y-4">
        <TabsList>
          <TabsTrigger value="partners">1. Partner Master ({partners.length})</TabsTrigger>
          <TabsTrigger value="onboarding">2. 12-Stage Onboarding ({onboardings.length})</TabsTrigger>
          <TabsTrigger value="baskets">3. Approved Baskets ({baskets.length})</TabsTrigger>
          <TabsTrigger value="docs">4. Documentation Master ({docTemplates.length})</TabsTrigger>
        </TabsList>

        {/* TAB 1: PARTNER MASTER */}
        <TabsContent value="partners" className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Unverified partners remain clearly flagged as <strong>Partner Verification Pending</strong> with Manual Workflow mode until verified.
            </p>
            {isAdmin && (
              <Button variant="outline" size="sm" onClick={() => openPartnerEditor()}>
                <Plus className="w-3.5 h-3.5" />
                Add Partner
              </Button>
            )}
          </div>

          {partners.length === 0 ? (
            <Card className="p-8 text-center space-y-3">
              <Building2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-[#14243A] dark:text-white">
                No partners listed yet
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Add only the real AMC, insurance, or distribution partners your office actually works with.
              </p>
              {isAdmin && (
                <Button variant="accent" size="sm" onClick={() => openPartnerEditor()}>
                  <Plus className="w-3.5 h-3.5" />
                  Add Partner
                </Button>
              )}
            </Card>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {partners.map((partner) => {
              const isPending = partner.verificationStatus === 'Partner Verification Pending';
              return (
                <Card
                  key={partner.id}
                  className={cn(
                    'p-4 space-y-3',
                    isPending ? 'border-amber-300 dark:border-amber-800/70' : ''
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#12A89D]" />
                        <h3 className="text-sm font-bold text-[#14243A] dark:text-white">
                          {partner.name}
                        </h3>
                        <SemanticStatus
                          label={partner.verificationStatus}
                          tone={isPending ? 'amber' : 'green'}
                        />
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {partner.category} · Mode: <strong>{partner.integrationMode}</strong>
                      </div>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button variant="ghost" size="sm" onClick={() => openPartnerEditor(partner)}>
                          Edit
                        </Button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({ kind: 'partner', id: partner.id, label: partner.name })
                          }
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          title="Delete Partner"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isPending && (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                      <span>
                        Partner Verification Pending: Operated via {partner.integrationMode}; no automated API connectivity claimed.
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {(partner.supportedProducts || []).map((prod) => (
                      <span
                        key={prod}
                        className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 text-[11px]"
                      >
                        {prod}
                      </span>
                    ))}
                  </div>

                  {partner.notes && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">{partner.notes}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                    <span>{partner.rmSupportContact || 'Support desk internal'}</span>
                    {partner.portalUrl && (
                      <a
                        href={partner.portalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#12A89D] hover:underline font-medium"
                      >
                        <span>Authorized Portal</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
          )}
        </TabsContent>

        {/* TAB 2: 12-STAGE GUIDED ONBOARDING */}
        <TabsContent value="onboarding" className="space-y-4">
          {onboardings.length === 0 ? (
            <Card className="p-8 text-center text-xs text-slate-500">
              No client partner onboardings recorded yet. Click &ldquo;New Client Onboarding&rdquo; to track the 12-stage journey.
            </Card>
          ) : (
            <div className="space-y-4">
              {onboardings.map((rec) => {
                const currentIdx = PARTNER_ONBOARDING_STAGES.indexOf(rec.currentStage);
                const progressPct = Math.round(((currentIdx + 1) / PARTNER_ONBOARDING_STAGES.length) * 100);
                return (
                  <Card key={rec.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/clients/${rec.clientId}`)}
                            className="text-sm font-bold text-[#14243A] dark:text-white hover:text-[#12A89D] cursor-pointer"
                          >
                            {getClientName(rec.clientId)}
                          </button>
                          <span className="text-xs text-slate-400">via</span>
                          <span className="text-xs font-semibold text-[#12A89D]">
                            {rec.partnerNameSnapshot}
                          </span>
                          <SemanticStatus
                            label={rec.overallStatus}
                            tone={
                              rec.overallStatus === 'Activated'
                                ? 'green'
                                : rec.overallStatus === 'Blocked'
                                ? 'red'
                                : rec.overallStatus === 'On Hold'
                                ? 'amber'
                                : 'blue'
                            }
                          />
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 font-mono-num">
                          {rec.id} · Stage {currentIdx + 1}/12: <strong>{rec.currentStage}</strong> · KYC Snapshot: {rec.kycStatusSnapshot} · Account Status: {rec.accountOpeningStatusSnapshot}
                          {rec.accountReferenceNumber ? ` · Ref: ${rec.accountReferenceNumber}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {!isReviewer && currentIdx < PARTNER_ONBOARDING_STAGES.length - 1 && (
                          <Button
                            variant="accent"
                            size="sm"
                            onClick={() => void handleAdvanceOnboardingStage(rec)}
                          >
                            Advance Stage
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Progress bar + 12 stages */}
                    <div className="space-y-2">
                      <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-[#12A89D] transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                        {PARTNER_ONBOARDING_STAGES.map((stage, sIdx) => {
                          const done = sIdx < currentIdx || (rec.completedStages || []).includes(stage);
                          const active = stage === rec.currentStage;
                          return (
                            <button
                              key={stage}
                              type="button"
                              disabled={isReviewer}
                              onClick={() =>
                                void upsertPartnerOnboarding({
                                  ...rec,
                                  currentStage: stage,
                                  completedStages: PARTNER_ONBOARDING_STAGES.slice(0, sIdx) as PartnerOnboardingStage[],
                                  overallStatus:
                                    stage === 'Continuous Client Servicing' ? 'Activated' : rec.overallStatus,
                                  updatedAt: getTodayISO_IST(),
                                })
                              }
                              className={cn(
                                'px-2 py-1 rounded text-left text-[10px] border truncate cursor-pointer',
                                active
                                  ? 'bg-[#12A89D] text-white border-[#12A89D] font-semibold'
                                  : done
                                  ? 'bg-emerald-50 dark:bg-emerald-950/30 text-[#16A34A] border-emerald-200 dark:border-emerald-800'
                                  : 'bg-slate-50 dark:bg-[#0F1929] text-slate-500 border-slate-200 dark:border-slate-800'
                              )}
                              title={stage}
                            >
                              {sIdx + 1}. {stage}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                      <span>RM: {getEmployeeName(rec.assignedToId)} · Started: {formatDateIN(rec.startedDate)}</span>
                      {rec.nextActionDueDate && (
                        <span className="font-mono-num">Next Action Due: {formatDateIN(rec.nextActionDueDate)}</span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: APPROVED BASKETS */}
        <TabsContent value="baskets" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Status Filter:</span>
              <NativeSelect
                value={basketStatusFilter}
                onChange={(e) => setBasketStatusFilter(e.target.value as typeof basketStatusFilter)}
                className="w-52 h-8 text-xs"
              >
                <option value="All">All Basket Statuses</option>
                {BASKET_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </NativeSelect>
            </div>
            {!isReviewer && (
              <Button variant="accent" size="sm" onClick={() => setBasketModalOpen(true)}>
                <Layers className="w-3.5 h-3.5" />
                Record Approved Basket
              </Button>
            )}
          </div>

          <Card className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-[#0F1929]">
                  <th className="py-2.5 px-3">Basket ID</th>
                  <th className="py-2.5 px-3">Client</th>
                  <th className="py-2.5 px-3">Partner &amp; Basket</th>
                  <th className="py-2.5 px-3 text-right">Proposed (₹)</th>
                  <th className="py-2.5 px-3">Workflow Status</th>
                  <th className="py-2.5 px-3">Approval Ref / Owner</th>
                  {!isReviewer && <th className="py-2.5 px-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredBaskets.length === 0 ? (
                  <tr>
                    <td colSpan={isReviewer ? 6 : 7} className="py-8 px-4 text-center text-xs text-slate-500">
                      No approved baskets recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredBaskets.map((basket) => (
                    <tr key={basket.id}>
                      <td className="py-2.5 px-3 font-mono-num text-[#12A89D]">{basket.id}</td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/clients/${basket.clientId}`)}
                          className="font-semibold text-[#14243A] dark:text-white hover:text-[#12A89D] cursor-pointer"
                        >
                          {getClientName(basket.clientId)}
                        </button>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium">{basket.basketName}</div>
                        <div className="text-[11px] text-slate-500">
                          {basket.partnerNameSnapshot} · {basket.productCategory}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold">
                        {formatINR(basket.proposedAmount)}
                      </td>
                      <td className="py-2.5 px-3">
                        <NativeSelect
                          disabled={isReviewer}
                          value={basket.status}
                          onChange={(e) =>
                            void upsertApprovedBasket({
                              ...basket,
                              status: e.target.value as BasketStatus,
                              updatedAt: getTodayISO_IST(),
                            })
                          }
                          className="h-8 text-xs w-44"
                        >
                          {BASKET_STATUSES.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </NativeSelect>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-500 font-mono-num">
                        <div>{basket.approvalReference || 'Pending client ref'}</div>
                        <div>{getEmployeeName(basket.assignedToId)} · {formatDateIN(basket.updatedAt)}</div>
                      </td>
                      {!isReviewer && (
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'basket', id: basket.id, label: basket.basketName })
                            }
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            title="Delete Basket"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </TabsContent>

        {/* TAB 4: SMART DOCUMENTATION MASTER */}
        <TabsContent value="docs" className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Verified operational checklists including the 4-section <strong>LIC Form 300</strong> underwriting checklist &amp; Mutual Fund CKYC / CAN / NACH kit.
            </p>
            {isAdmin && (
              <Button variant="outline" size="sm" onClick={() => setDocModalOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                Add Checklist Template
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {docTemplates.map((tpl) => (
              <Card key={tpl.id} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <ClipboardCheck className="w-4 h-4 text-[#12A89D]" />
                      <h3 className="text-sm font-bold text-[#14243A] dark:text-white">{tpl.name}</h3>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {tpl.productCategory}
                      {tpl.partnerName ? ` · ${tpl.partnerName}` : ''}
                      {tpl.formCode ? ` · Form ${tpl.formCode}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <SemanticStatus label={tpl.isActive ? 'Active' : 'Inactive'} tone={tpl.isActive ? 'green' : 'neutral'} />
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'doc', id: tpl.id, label: tpl.name })}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        title="Delete Checklist Template"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                  {tpl.sourceVerificationNote}
                </div>

                <div className="space-y-3">
                  {tpl.sections.map((sec) => (
                    <div key={sec.sectionTitle} className="space-y-1.5">
                      <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                        {sec.sectionTitle}
                      </div>
                      <div className="space-y-1">
                        {sec.items.map((item) => {
                          const key = `${tpl.id}:${item.id}`;
                          const checked = Boolean(checkedItems[key]);
                          return (
                            <label
                              key={item.id}
                              className="flex items-start gap-2 p-2 rounded-lg border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-[#0F1929] text-xs cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setCheckedItems((prev) => ({ ...prev, [key]: e.target.checked }))
                                }
                                className="mt-0.5 accent-[#12A89D]"
                              />
                              <div className="flex-1 min-w-0">
                                <span className={checked ? 'line-through text-slate-400' : ''}>
                                  {item.label}
                                </span>
                                {item.conditionalRule && (
                                  <div className="text-[10px] text-[#D97706] mt-0.5">
                                    Condition: {item.conditionalRule}
                                  </div>
                                )}
                              </div>
                              {item.required && (
                                <span className="text-[10px] font-semibold text-[#12A89D]">Required</span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Partner Editor Modal */}
      <ModalDialog
        open={partnerModalOpen}
        onOpenChange={setPartnerModalOpen}
        title={editingPartner ? `Edit Partner · ${editingPartner.name}` : 'Add Wealth / Insurance Partner'}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setPartnerModalOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleSavePartner}>Save Partner</Button>
          </>
        }
      >
        <form onSubmit={handleSavePartner} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Partner Name</FieldLabel>
              <Input value={pName} onChange={(e) => setPName(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Category</FieldLabel>
              <Input value={pCategory} onChange={(e) => setPCategory(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Verification Status</FieldLabel>
              <NativeSelect
                value={pVerification}
                onChange={(e) => setPVerification(e.target.value as PartnerRecord['verificationStatus'])}
              >
                <option value="Verified Platform">Verified Platform</option>
                <option value="Partner Verification Pending">Partner Verification Pending</option>
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Integration Mode</FieldLabel>
              <NativeSelect
                value={pMode}
                onChange={(e) => setPMode(e.target.value as PartnerIntegrationMode)}
              >
                <option value="Manual Workflow">Manual Workflow</option>
                <option value="Authorized Portal Link">Authorized Portal Link</option>
                <option value="Approved File Import">Approved File Import</option>
                <option value="Official API">Official API</option>
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Portal URL</FieldLabel>
              <Input value={pPortalUrl} onChange={(e) => setPPortalUrl(e.target.value)} placeholder="https://..." />
            </div>
            <div>
              <FieldLabel>RM Support Contact</FieldLabel>
              <Input value={pContact} onChange={(e) => setPContact(e.target.value)} />
            </div>
          </div>
          <div>
            <FieldLabel>Supported Products</FieldLabel>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {PRODUCT_CATEGORIES.map((prod) => {
                const active = pProducts.includes(prod);
                return (
                  <button
                    key={prod}
                    type="button"
                    onClick={() =>
                      setPProducts((prev) =>
                        active ? prev.filter((x) => x !== prod) : [...prev, prod]
                      )
                    }
                    className={cn(
                      'px-2 py-1 rounded text-[11px] border cursor-pointer',
                      active
                        ? 'bg-[#12A89D] text-white border-[#12A89D]'
                        : 'bg-white dark:bg-[#0F1929] border-slate-200 dark:border-slate-700'
                    )}
                  >
                    {prod}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <FieldLabel>Notes</FieldLabel>
            <Textarea rows={2} value={pNotes} onChange={(e) => setPNotes(e.target.value)} />
          </div>
        </form>
      </ModalDialog>

      {/* New Client Onboarding Modal */}
      <ModalDialog
        open={onbModalOpen}
        onOpenChange={setOnbModalOpen}
        title="Start 12-Stage Client Partner Onboarding"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setOnbModalOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleCreateOnboarding}>Create Tracker</Button>
          </>
        }
      >
        <form onSubmit={handleCreateOnboarding} className="space-y-3 text-xs">
          <div>
            <FieldLabel required>Client</FieldLabel>
            <NativeSelect value={onbClientId} onChange={(e) => setOnbClientId(e.target.value)}>
              {activeClients.map((c) => (
                <option key={c.id} value={c.id}>{c.fullName} ({c.id})</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel required>Partner Platform</FieldLabel>
            <NativeSelect value={onbPartnerId} onChange={(e) => setOnbPartnerId(e.target.value)}>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.verificationStatus})
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Initial Stage</FieldLabel>
            <NativeSelect
              value={onbStage}
              onChange={(e) => setOnbStage(e.target.value as PartnerOnboardingStage)}
            >
              {PARTNER_ONBOARDING_STAGES.map((st, idx) => (
                <option key={st} value={st}>{idx + 1}. {st}</option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Account / CAN Reference</FieldLabel>
              <Input value={onbAccountRef} onChange={(e) => setOnbAccountRef(e.target.value)} placeholder="CAN / Client Code" />
            </div>
            <div>
              <FieldLabel>Next Action Due Date</FieldLabel>
              <Input type="date" value={onbDueDate} onChange={(e) => setOnbDueDate(e.target.value)} />
            </div>
          </div>
          <div>
            <FieldLabel>Remarks</FieldLabel>
            <Textarea rows={2} value={onbRemarks} onChange={(e) => setOnbRemarks(e.target.value)} />
          </div>
        </form>
      </ModalDialog>

      {/* Approved Basket Modal */}
      <ModalDialog
        open={basketModalOpen}
        onOpenChange={setBasketModalOpen}
        title="Record Approved Investment Basket"
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setBasketModalOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleCreateBasket}>Save Basket</Button>
          </>
        }
      >
        <form onSubmit={handleCreateBasket} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Client</FieldLabel>
              <NativeSelect value={basketClientId} onChange={(e) => setBasketClientId(e.target.value)}>
                {activeClients.map((c) => (
                  <option key={c.id} value={c.id}>{c.fullName}</option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel required>Partner</FieldLabel>
              <NativeSelect value={basketPartnerId} onChange={(e) => setBasketPartnerId(e.target.value)}>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div>
            <FieldLabel required>Basket Name</FieldLabel>
            <Input
              value={basketName}
              onChange={(e) => setBasketName(e.target.value)}
              placeholder="e.g. Core Equity + Debt Retirement SIP Basket"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <FieldLabel>Product</FieldLabel>
              <NativeSelect
                value={basketProduct}
                onChange={(e) => setBasketProduct(e.target.value as ProductCategory)}
              >
                {PRODUCT_CATEGORIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Proposed Amount (₹)</FieldLabel>
              <Input type="number" min={0} value={basketAmount} onChange={(e) => setBasketAmount(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Status</FieldLabel>
              <NativeSelect
                value={basketStatus}
                onChange={(e) => setBasketStatus(e.target.value as BasketStatus)}
              >
                {BASKET_STATUSES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div>
            <FieldLabel>Client Approval Reference (WhatsApp / Email / Signed Sheet)</FieldLabel>
            <Input value={basketRef} onChange={(e) => setBasketRef(e.target.value)} placeholder="e.g. Email confirmation 04/12/2026" />
          </div>
          <div>
            <FieldLabel>Notes</FieldLabel>
            <Textarea rows={2} value={basketNotes} onChange={(e) => setBasketNotes(e.target.value)} />
          </div>
        </form>
      </ModalDialog>

      {/* Doc Checklist Template Modal */}
      <ModalDialog
        open={docModalOpen}
        onOpenChange={setDocModalOpen}
        title="Add Documentation Checklist Template"
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDocModalOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleSaveDocTemplate}>Save Template</Button>
          </>
        }
      >
        <form onSubmit={handleSaveDocTemplate} className="space-y-3 text-xs">
          <div>
            <FieldLabel required>Checklist Name</FieldLabel>
            <Input value={docName} onChange={(e) => setDocName(e.target.value)} placeholder="e.g. Health Insurance Mediclaim Onboarding Kit" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <FieldLabel>Category</FieldLabel>
              <NativeSelect value={docCategory} onChange={(e) => setDocCategory(e.target.value as ProductCategory)}>
                {PRODUCT_CATEGORIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Partner / Insurer</FieldLabel>
              <Input value={docPartnerName} onChange={(e) => setDocPartnerName(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Form Code</FieldLabel>
              <Input value={docFormCode} onChange={(e) => setDocFormCode(e.target.value)} />
            </div>
          </div>
          <div>
            <FieldLabel required>Required Documents (one per line)</FieldLabel>
            <Textarea
              rows={5}
              value={docItemsRaw}
              onChange={(e) => setDocItemsRaw(e.target.value)}
              placeholder={'PAN Card copy\nAadhaar / Address proof\nCancelled Cheque\nPrevious Policy Schedule'}
            />
          </div>
          <div>
            <FieldLabel>Verification Source Note</FieldLabel>
            <Input value={docNote} onChange={(e) => setDocNote(e.target.value)} placeholder="Compliance verification source note" />
          </div>
        </form>
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Confirm Delete"
        description={
          confirmDelete
            ? `Permanently delete "${confirmDelete.label}"?`
            : undefined
        }
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmDelete(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void handleConfirmDelete()}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300">
          This action cannot be undone.
        </p>
      </ModalDialog>
    </div>
  );
}
