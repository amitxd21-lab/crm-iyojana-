import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Building2,
  Calculator,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  FileText,
  History,
  MessageSquarePlus,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Cake,
  Copy,
  Send,
  FileDown,
  Mail,
  MessageCircle,
  Trash2,
  UserCog,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  Client,
  CLIENT_ACCOUNT_OPENING_STATUSES,
  CLIENT_KYC_STATUSES,
  ClientDocumentRecord,
  GOAL_CATEGORIES,
  GoalCategory,
  PARTNER_ONBOARDING_STAGES,
  PRODUCT_CATEGORIES,
  Priority,
  ProductCategory,
} from '@/src/types/crm';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  ProgressBar,
  SemanticStatus,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/src/components/ui/primitives';
import { ClientFormModal } from '@/src/components/clients/ClientFormModal';
import { MutualFundSelectionTab } from '@/src/components/clients/MutualFundSelectionTab';
import { ClientProductBasketPanel } from '@/src/components/clients/ClientProductBasketPanel';
import { RiskAssessmentPanel } from '@/src/components/clients/RiskAssessmentPanel';
import { ClientCommsAndCalendarPanel } from '@/src/components/clients/ClientCommsAndCalendarPanel';
import {
  formatDateIN,
  formatDateTimeIN,
  formatINR,
  formatPercent,
  getTaskUrgencyMeta,
  getTodayISO_IST,
} from '@/src/lib/formatters';
import {
  calculateAge,
  getEighteenthBirthdayISO,
  isAccountOpenedStatus,
  isKycVerifiedStatus,
  maskPanDisplay,
  maskPhoneDisplay,
  validateKycTransition,
} from '@/src/lib/validators';
import {
  CUSTOM_SCHEME_VALUE,
  getAvailableSchemesForCategory,
} from '@/src/lib/investmentCatalog';
import { computeKycProgressChecklist, evaluateClientAutomation } from '@/src/lib/clientRules';
import {
  buildAllClientMetricsMap,
  buildFamilyGroupsSummary,
  getRmColor,
} from '@/src/lib/clientAum';
import { buildUpcomingCelebrations, renderCelebrationGreeting } from '@/src/lib/familyCelebrations';
import { downloadAIGoalPlanPdf } from '@/src/lib/aiGoalPlanPdf';
import {
  buildWhatsAppClickToChatUrl,
  renderWhatsAppTemplate,
  WHATSAPP_TEMPLATES,
} from '@/src/lib/whatsappTemplates';
import { syncRecordBirthdayToRmCalendar } from '@/src/lib/googleWorkspace';
import { cn } from '@/src/lib/utils';

export default function ClientDetailPage() {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const {
    state,
    activeActor,
    privacyMaskEnabled,
    togglePrivacyMask,
    sortedTasks,
    mfSchemes,
    insuranceConfig,
    getClientPortfolioSummary,
    getEmployeeName,
    getClientName,
    updateClient,
    archiveClient,
    deleteClient,
    authorizedFetch,
    addClientActivity,
    uploadClientDocument,
    addTask,
    updateTask,
    addInvestment,
    addGoal,
    runAutomationRules,
    sendOrLogCommunication,
    approveAiGoalPlan,
  } = useCRM();

  const client = state.clients.find((c) => c.id === clientId);
  const today = getTodayISO_IST();
  const isReviewer = activeActor.accessRole === 'Reviewer';
  const canDeleteClient =
    activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager';

  const [changeRmOpen, setChangeRmOpen] = useState(false);
  const [nextRmId, setNextRmId] = useState('');
  const [syncBdayOnRmChange, setSyncBdayOnRmChange] = useState(true);
  const [savingRm, setSavingRm] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editDefaultTab, setEditDefaultTab] = useState<
    'personal' | 'contact' | 'professional' | 'family' | 'nominees' | 'kyc'
  >('personal');

  const [activityNote, setActivityNote] = useState('');
  const [activityType, setActivityType] = useState<'Call' | 'Meeting' | 'Email' | 'Review' | 'WhatsApp'>('Meeting');
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [quickWaOpen, setQuickWaOpen] = useState<boolean>(false);
  const [quickWaTemplateId, setQuickWaTemplateId] = useState<string>(WHATSAPP_TEMPLATES[0].id);
  const [quickWaMessage, setQuickWaMessage] = useState<string>('');

  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [quickTaskPriority, setQuickTaskPriority] = useState<Priority>('High');
  const [quickTaskDate, setQuickTaskDate] = useState(today);

  // Document Vault Upload Modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docCategory, setDocCategory] = useState<ClientDocumentRecord['category']>('KYC Form');
  const [docTitle, setDocTitle] = useState('');
  const [docFileName, setDocFileName] = useState('');
  const [docSensitive, setDocSensitive] = useState(true);

  // Quick Add Investment Modal
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [invCategory, setInvCategory] = useState<ProductCategory>('Mutual Funds');
  const [invSelectedSchemeId, setInvSelectedSchemeId] = useState<string>('');
  const [invProduct, setInvProduct] = useState('');
  const [invProvider, setInvProvider] = useState('');
  const [invProductId, setInvProductId] = useState<string | undefined>(undefined);
  const [invAmount, setInvAmount] = useState('500000');
  const [invCurrent, setInvCurrent] = useState('500000');
  const [invValuationMissing, setInvValuationMissing] = useState(false);

  // KYC rejection / reason prompt modal state
  const [kycReasonModalOpen, setKycReasonModalOpen] = useState(false);
  const [pendingKycStatus, setPendingKycStatus] = useState<Client['kycStatus'] | null>(null);
  const [kycReasonInput, setKycReasonInput] = useState('');

  // Quick Add Goal Modal
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalCat, setGoalCat] = useState<GoalCategory>("Children's Education");
  const [goalTargetAmt, setGoalTargetAmt] = useState('2500000');
  const [goalSavedAmt, setGoalSavedAmt] = useState('500000');
  const [goalTargetDate, setGoalTargetDate] = useState('2032-06-01');
  const [goalMemberId, setGoalMemberId] = useState('');

  const availableSchemes = useMemo(
    () => getAvailableSchemesForCategory(invCategory, state.products, mfSchemes, insuranceConfig),
    [invCategory, state.products, mfSchemes, insuranceConfig]
  );

  const openQuickAddInvestment = () => {
    const initialCat: ProductCategory = 'Mutual Funds';
    const opts = getAvailableSchemesForCategory(initialCat, state.products, mfSchemes, insuranceConfig);
    setInvCategory(initialCat);
    if (opts.length > 0) {
      setInvSelectedSchemeId(opts[0].id);
      setInvProduct(opts[0].schemeName);
      setInvProvider(opts[0].provider);
      setInvProductId(opts[0].productId);
    } else {
      setInvSelectedSchemeId(CUSTOM_SCHEME_VALUE);
      setInvProduct('');
      setInvProvider('');
      setInvProductId(undefined);
    }
    setInvAmount('500000');
    setInvCurrent('500000');
    setInvValuationMissing(false);
    setInvModalOpen(true);
  };

  const handleInvCategoryChange = (nextCategory: ProductCategory) => {
    setInvCategory(nextCategory);
    const opts = getAvailableSchemesForCategory(nextCategory, state.products, mfSchemes, insuranceConfig);
    if (opts.length > 0) {
      setInvSelectedSchemeId(opts[0].id);
      setInvProduct(opts[0].schemeName);
      setInvProvider(opts[0].provider);
      setInvProductId(opts[0].productId);
    } else {
      setInvSelectedSchemeId(CUSTOM_SCHEME_VALUE);
      setInvProduct('');
      setInvProvider('');
      setInvProductId(undefined);
    }
  };

  const handleInvSchemeChange = (schemeId: string) => {
    setInvSelectedSchemeId(schemeId);
    if (schemeId === CUSTOM_SCHEME_VALUE) {
      setInvProduct('');
      setInvProductId(undefined);
      return;
    }
    const found = availableSchemes.find((s) => s.id === schemeId);
    if (found) {
      setInvProduct(found.schemeName);
      setInvProvider(found.provider);
      setInvProductId(found.productId);
    }
  };

  const automationPreview = useMemo(() => {
    if (!client) return { newTasks: [], flags: [] };
    return evaluateClientAutomation(
      client,
      state.businessRules,
      state.investments,
      state.tasks,
      state.employees,
      today
    );
  }, [client, state.businessRules, state.investments, state.tasks, state.employees, today]);

  if (!client) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => navigate('/clients')}>
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Client Master
        </Button>
        <EmptyState
          title="Client record not found"
          description="The requested demonstration client ID does not exist."
          actionLabel="Return to Client Master"
          onAction={() => navigate('/clients')}
        />
      </div>
    );
  }

  const clientOnboardings = (state.partnerOnboardings || []).filter((o) => o.clientId === client.id);
  const clientBaskets = (state.approvedBaskets || []).filter((b) => b.clientId === client.id);
  const clientAiGoalPlans = (state.aiGoalPlans || []).filter((p) => p.clientId === client.id);
  const clientCommLogs = (state.communicationLogs || []).filter((l) => l.clientId === client.id);
  const clientCelebrations = buildUpcomingCelebrations({
    clients: [client],
    employees: state.employees,
    communicationLogs: state.communicationLogs || [],
    todayISO: today,
    windowDays: 365,
  });

  const metricsMap = useMemo(
    () => buildAllClientMetricsMap(state.clients, state.investments, state.reviews, state.tasks, today),
    [state.clients, state.investments, state.reviews, state.tasks, today]
  );
  const familySummaryBundle = useMemo(
    () => buildFamilyGroupsSummary(state.clients, state.investments, metricsMap),
    [state.clients, state.investments, metricsMap]
  );
  const aumMetrics = metricsMap.get(client.id);
  const clientFamilyGroupId = familySummaryBundle.clientToGroupId.get(client.id) || '';
  const clientFamilyGroup = familySummaryBundle.groups.find((g) => g.familyGroupId === clientFamilyGroupId);
  const rmColor = getRmColor(client.assignments.primaryRmId, state.settings);

  const portfolio = getClientPortfolioSummary(client.id);
  const clientInvestments = state.investments.filter((i) => i.clientId === client.id);
  const clientGoals = state.goals.filter((g) => g.linkedType === 'Client' && g.linkedId === client.id);
  const clientRevenues = state.revenues.filter((r) => r.clientId === client.id);
  const clientReviews = state.reviews.filter((r) => r.clientId === client.id);
  const clientTasks = sortedTasks.filter((t) => t.relatedType === 'Client' && t.relatedId === client.id);
  const pendingClientTasks = clientTasks.filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled');

  const totalRecognizedRev = clientRevenues.reduce((s, r) => s + r.recognizedRevenue, 0);
  const totalReceivedRev = clientRevenues.reduce((s, r) => s + r.amountReceived, 0);
  const clientAge = calculateAge(client.dob, today);
  const kycChecklist = computeKycProgressChecklist(client);

  const canViewSensitive =
    !privacyMaskEnabled && (activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager' || activeActor.accessRole === 'Advisor');

  const openEditorTab = (tab: typeof editDefaultTab) => {
    setEditDefaultTab(tab);
    setEditModalOpen(true);
  };

  const handleLogActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activityNote.trim()) return;
    addClientActivity(client.id, {
      date: today,
      time: new Intl.DateTimeFormat('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      }).format(new Date()),
      type: activityType,
      summary: activityNote.trim(),
      actor: activeActor.name,
    });
    setActivityNote('');
    toast.success('Activity logged to client profile.');
  };

  const toggleDocumentChecklist = (key: keyof typeof client.documents) => {
    const updated = {
      ...client,
      documents: { ...client.documents, [key]: !client.documents[key] },
    };
    updateClient(updated, `Toggled KYC checklist "${key}" to ${!client.documents[key] ? 'Verified' : 'Pending'}.`, 'KYC & Account');
    toast.success('Updated client KYC checklist.');
  };

  const handleUploadDocument = (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) {
      toast.error('Document title is required.');
      return;
    }
    uploadClientDocument(client.id, {
      category: docCategory,
      title: docTitle.trim(),
      fileName: docFileName.trim() || `${docTitle.trim().toLowerCase().replace(/\s+/g, '_')}.pdf`,
      fileSizeKB: 320,
      verificationStatus: 'Pending',
      sensitive: docSensitive,
    });
    setDocTitle('');
    setDocFileName('');
    setDocModalOpen(false);
    toast.success('Document record uploaded to Client Vault.');
  };

  const handleQuickAddInvestment = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReviewer) {
      toast.error('Reviewers cannot add investment holdings.');
      return;
    }
    if (!invProduct.trim()) {
      toast.error('Please select or enter a Product / Scheme Name.');
      return;
    }
    const amt = Math.max(0, Number(invAmount) || 0);
    const curr = invValuationMissing ? 0 : Math.max(0, Number(invCurrent) || 0);
    addInvestment({
      clientId: client.id,
      productId: invProductId,
      productCategory: invCategory,
      productName: invProduct.trim(),
      provider: invProvider.trim() || 'iYojana Partner',
      investmentDate: today,
      investedAmount: amt,
      currentValue: curr,
      valuationStatus: invValuationMissing ? 'Missing' : 'Current',
      valuationDate: invValuationMissing ? '' : today,
      folioOrPolicyNo: `FOL-${Date.now().toString().slice(-5)}`,
    });
    setInvProduct('');
    setInvModalOpen(false);
    toast.success('Added new holding to client portfolio.');
  };

  const handleQuickAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalName.trim()) {
      toast.error('Goal name is required.');
      return;
    }
    addGoal({
      goalName: goalName.trim(),
      category: goalCat,
      linkedType: 'Client',
      linkedId: client.id,
      linkedFamilyMemberId: goalMemberId || undefined,
      targetAmount: Math.max(10000, Number(goalTargetAmt) || 100000),
      currentSavings: Math.max(0, Number(goalSavedAmt) || 0),
      targetDate: goalTargetDate,
      priority: 'High',
      goalStatus: 'On Track',
    });
    setGoalName('');
    setGoalModalOpen(false);
    toast.success('Added new client financial goal.');
  };

  return (
    <div className="space-y-5">
      {/* Breadcrumb & Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate('/clients')}>
            <ArrowLeft className="w-3.5 h-3.5" />
            Clients
          </Button>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold text-[#14243A] dark:text-white font-display">
                {client.fullName}
              </h1>
              <span className="text-xs font-mono-num text-[#12A89D] font-semibold">{client.id}</span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {client.segment}
                {client.classificationOverride?.isOverridden && (
                  <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400">
                    (Override{client.classificationOverride.reason ? `: ${client.classificationOverride.reason}` : ''})
                  </span>
                )}
              </span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs text-slate-500">{client.clientType}</span>
              <span className="text-xs text-slate-400">·</span>
              <SemanticStatus
                label={client.clientStatus}
                tone={
                  client.clientStatus === 'Active' || client.clientStatus === 'Existing'
                    ? 'green'
                    : client.clientStatus === 'New'
                    ? 'blue'
                    : client.clientStatus === 'Inactive'
                    ? 'neutral'
                    : 'amber'
                }
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2">
              <span className="inline-flex items-center gap-1.5">
                Primary RM:
                <span
                  className="inline-block w-2 h-2 rounded-full"
                  style={{ backgroundColor: rmColor }}
                />
                <strong style={{ color: rmColor }}>{getEmployeeName(client.assignments.primaryRmId)}</strong>
                {!isReviewer && (
                  <button
                    type="button"
                    onClick={() => {
                      setNextRmId(client.assignments.primaryRmId || state.employees[0]?.id || 'EMP-03');
                      setSyncBdayOnRmChange(true);
                      setChangeRmOpen(true);
                    }}
                    className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-[#12A89D] hover:bg-[#12A89D]/10 cursor-pointer"
                  >
                    <UserCog className="w-3 h-3" />
                    Change RM
                  </button>
                )}
              </span>
              <span>·</span>
              <span>KYC: <strong>{client.kycDetails.kycStatus}</strong></span>
              <span>·</span>
              <span>Nominee: <strong>{client.nomineeStatus}</strong></span>
              <span>·</span>
              <span>City: {client.city}</span>
              {client.sourceLeadId && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => navigate(`/leads?highlight=${client.sourceLeadId}`)}
                    className="text-[#2563EB] dark:text-blue-400 hover:underline font-mono-num cursor-pointer"
                  >
                    Originating Lead: {client.sourceLeadId}
                  </button>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const tpl =
                WHATSAPP_TEMPLATES.find((t) => t.id === quickWaTemplateId) || WHATSAPP_TEMPLATES[0];
              setQuickWaMessage(
                renderWhatsAppTemplate(tpl.body, {
                  client,
                  advisorName: activeActor.name,
                })
              );
              setQuickWaOpen(true);
            }}
            className="border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setActiveTab('comms');
              const el = document.getElementById('client-detail-tabs');
              el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30"
          >
            <Mail className="w-3.5 h-3.5" />
            Email
          </Button>
          {!isReviewer && (
            <Button variant="accent" size="sm" onClick={openQuickAddInvestment}>
              <Plus className="w-3.5 h-3.5" />
              New Product
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={togglePrivacyMask}>
            {privacyMaskEnabled ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {privacyMaskEnabled ? 'Masked' : 'Unmasked'}
          </Button>
          {!isReviewer && (
            <>
              <Button variant="outline" size="sm" onClick={() => openEditorTab('personal')}>
                <Pencil className="w-3.5 h-3.5" />
                Edit Full Profile
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`/planner?relatedType=Client&relatedId=${client.id}`)}
              >
                <Calculator className="w-3.5 h-3.5" />
                SIP Planner
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`/insurance/proposals/new?clientId=${client.id}`)}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Insurance Proposal
              </Button>
              <Button
                variant="accent"
                size="sm"
                onClick={() => {
                  const created = runAutomationRules();
                  toast.success(
                    created > 0
                      ? `Evaluated IF/ELSE rules and created ${created} automated task(s).`
                      : 'All active compliance & workflow tasks are already up to date.'
                  );
                }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Run Rules Check
              </Button>
              {canDeleteClient && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Client
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Compliance / Rule Flags Strip (when triggered) */}
      {automationPreview.flags.length > 0 && (
        <Card className="p-3.5 bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/50">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Active Rule Alerts ({automationPreview.flags.length}):</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-amber-800 dark:text-amber-300">
              {automationPreview.flags.map((f, idx) => (
                <span key={idx}>• {f.message}</span>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Top Client Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <Card className="p-3.5">
          <div className="text-[11px] text-slate-500">Invested · Net Capital</div>
          <div className="text-base font-bold font-mono-num mt-1">
            {formatINR(aumMetrics?.investedAmount ?? portfolio.invested)}
          </div>
          {aumMetrics && aumMetrics.netInvestmentAmount !== aumMetrics.investedAmount && (
            <div className="text-[10px] text-slate-400 font-mono-num">
              Net: {formatINR(aumMetrics.netInvestmentAmount)}
            </div>
          )}
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-slate-500">Current AUM</div>
          <div className="text-base font-bold font-mono-num mt-1 text-[#12A89D]">
            {aumMetrics?.currentAum !== null && aumMetrics?.currentAum !== undefined
              ? formatINR(aumMetrics.currentAum)
              : 'N/A'}
          </div>
          <div className="text-[10px] text-slate-400 font-mono-num">
            {aumMetrics?.lastValuationDate ? `Valued ${formatDateIN(aumMetrics.lastValuationDate)}` : 'No valuation date'}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-slate-500">
            Gain / Loss · {aumMetrics?.returnMethod === 'XIRR' ? 'XIRR' : 'ROI'}
          </div>
          <div
            className={cn(
              'text-base font-bold font-mono-num mt-1',
              aumMetrics?.absoluteGainLoss === null || aumMetrics?.absoluteGainLoss === undefined
                ? 'text-slate-500'
                : aumMetrics.absoluteGainLoss > 0
                ? 'text-[#16A34A]'
                : aumMetrics.absoluteGainLoss < 0
                ? 'text-[#DC2626]'
                : 'text-slate-500'
            )}
          >
            {aumMetrics?.absoluteGainLoss !== null && aumMetrics?.absoluteGainLoss !== undefined
              ? formatINR(aumMetrics.absoluteGainLoss, true)
              : 'N/A'}{' '}
            ({aumMetrics?.displayRoiPct !== null && aumMetrics?.displayRoiPct !== undefined
              ? formatPercent(aumMetrics.displayRoiPct, true)
              : 'N/A'})
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-slate-500">Consolidated Family AUM</div>
          <div className="text-base font-bold font-mono-num mt-1 text-[#14243A] dark:text-white">
            {clientFamilyGroup ? formatINR(clientFamilyGroup.consolidatedAum) : formatINR(portfolio.currentValue)}
          </div>
          <div className="text-[10px] text-slate-400 font-mono-num">
            {clientFamilyGroupId} · {clientFamilyGroup?.members.length ?? 1} linked client(s)
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-slate-500">Family · Nominees</div>
          <div className="text-base font-bold font-mono-num mt-1">
            {client.familyMembers.length} · {client.nominees.length} ({client.nomineeStatus})
          </div>
          <div className="text-[10px] text-slate-400 font-mono-num">
            Rev: {formatINR(totalRecognizedRev)}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[11px] text-slate-500">Next Client Review</div>
          <div className="text-base font-bold font-mono-num mt-1">{formatDateIN(client.nextClientReview)}</div>
          <div className="text-[10px] text-slate-400 font-mono-num">
            Last: {aumMetrics?.lastReviewDate ? formatDateIN(aumMetrics.lastReviewDate) : 'N/A'}
          </div>
        </Card>
      </div>

      {/* 7 Comprehensive Tabs Covering All 13 Sections */}
      <Tabs id="client-detail-tabs" value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="w-full">
          <TabsTrigger value="overview">1. Overview &amp; Profile</TabsTrigger>
          <TabsTrigger value="family">
            2. Family ({client.familyMembers.length}) &amp; Nominees ({client.nominees.length})
          </TabsTrigger>
          <TabsTrigger value="investments">3. Investments ({clientInvestments.length})</TabsTrigger>
          <TabsTrigger value="goals">4. Financial Goals ({clientGoals.length})</TabsTrigger>
          <TabsTrigger value="kyc">5. KYC &amp; Documents ({client.documentRecords.length})</TabsTrigger>
          <TabsTrigger value="assignments">
            6. Assignments, Tasks ({pendingClientTasks.length}) &amp; Revenue
          </TabsTrigger>
          <TabsTrigger value="history">
            7. Activities &amp; History ({client.history.length})
          </TabsTrigger>
          <TabsTrigger value="mf-selection">8. Mutual Fund Selection</TabsTrigger>
          <TabsTrigger value="partners">
            9. Partners &amp; Baskets ({clientOnboardings.length + clientBaskets.length})
          </TabsTrigger>
          <TabsTrigger value="risk-assessment">10. Risk Assessment</TabsTrigger>
          <TabsTrigger value="comms">11. WhatsApp, Gmail &amp; Calendar</TabsTrigger>
        </TabsList>

        {/* TAB 1: PERSONAL, CONTACT, PROFESSIONAL & FINANCIAL */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Section 1: Personal */}
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold font-display">1. Personal Information</h2>
                <button
                  type="button"
                  onClick={() => openEditorTab('personal')}
                  className="text-xs text-[#12A89D] hover:underline cursor-pointer"
                >
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Full Name</div>
                  <div className="font-medium mt-0.5">{client.fullName}</div>
                </div>
                <div>
                  <div className="text-slate-500">Gender · Age</div>
                  <div className="font-medium mt-0.5">
                    {client.gender} · <span className="font-mono-num">{clientAge ?? '—'} yrs</span>
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Date of Birth</div>
                  <div className="font-mono-num mt-0.5">{formatDateIN(client.dob)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Marital Status</div>
                  <div className="font-medium mt-0.5">{client.maritalStatus}</div>
                </div>
                <div>
                  <div className="text-slate-500">Nationality</div>
                  <div className="font-medium mt-0.5">{client.nationality}</div>
                </div>
                <div>
                  <div className="text-slate-500">Client Since</div>
                  <div className="font-mono-num mt-0.5">{formatDateIN(client.clientSince)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Source · Referred By</div>
                  <div className="mt-0.5">{client.sourceOfClient}{client.referredBy ? ` · ${client.referredBy}` : ''}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500">Remarks</div>
                  <div className="mt-0.5 text-slate-700 dark:text-slate-300">{client.remarks || client.notes || '—'}</div>
                </div>
              </div>

              {/* Conditional Spouse display */}
              {client.maritalStatus === 'Married' && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <div className="text-slate-500">Spouse Name</div>
                    <div className="font-medium mt-0.5">{client.spouseName || '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Marriage Anniversary</div>
                    <div className="font-mono-num mt-0.5">{formatDateIN(client.marriageAnniversary)}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Linked Spouse Client</div>
                    <div className="mt-0.5">
                      {client.spouseClientId ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/clients/${client.spouseClientId}`)}
                          className="text-[#12A89D] hover:underline font-mono-num cursor-pointer"
                        >
                          {getClientName(client.spouseClientId)} ({client.spouseClientId})
                        </button>
                      ) : (
                        'Not linked'
                      )}
                    </div>
                  </div>
                </div>
              )}
            </Card>

            {/* Section 2: Contact Information */}
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold font-display">2. Contact Information</h2>
                <button
                  type="button"
                  onClick={() => openEditorTab('contact')}
                  className="text-xs text-[#12A89D] hover:underline cursor-pointer"
                >
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Primary Mobile</div>
                  <div className="font-mono-num font-medium mt-0.5">
                    {canViewSensitive ? client.contact.primaryMobile : maskPhoneDisplay(client.contact.primaryMobile)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">WhatsApp Number</div>
                  <div className="font-mono-num mt-0.5">
                    {canViewSensitive ? client.contact.whatsappNumber : maskPhoneDisplay(client.contact.whatsappNumber)}
                    {client.contact.whatsappSameAsPrimary && (
                      <span className="text-[10px] text-slate-400 ml-1">(Synced)</span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Alternate Mobile</div>
                  <div className="font-mono-num mt-0.5">
                    {client.contact.alternateMobile
                      ? canViewSensitive
                        ? client.contact.alternateMobile
                        : maskPhoneDisplay(client.contact.alternateMobile)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Preferred Channel</div>
                  <div className="font-medium mt-0.5">{client.contact.preferredCommunicationMethod}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500">Email Address</div>
                  <div className="font-medium mt-0.5 break-all">{client.contact.email}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500">Residential Address</div>
                  <div className="mt-0.5">
                    {client.contact.residentialAddress}, {client.contact.city}, {client.contact.state} —{' '}
                    <span className="font-mono-num">{client.contact.pinCode}</span>, {client.contact.country}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500">
                    Correspondence Address{' '}
                    {client.contact.correspondenceSameAsResidential && '(Same as Residential)'}
                  </div>
                  <div className="mt-0.5 text-slate-600 dark:text-slate-300">
                    {client.contact.correspondenceAddress || client.contact.residentialAddress}
                  </div>
                </div>
              </div>
            </Card>

            {/* Section 3: Professional Information */}
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold font-display">3. Professional Information</h2>
                <button
                  type="button"
                  onClick={() => openEditorTab('professional')}
                  className="text-xs text-[#12A89D] hover:underline cursor-pointer"
                >
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Occupation Type</div>
                  <div className="font-semibold mt-0.5">
                    {client.professional.occupationType}
                    {client.professional.customOccupation ? ` (${client.professional.customOccupation})` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Organization / Practice</div>
                  <div className="mt-0.5">{client.professional.employerOrBusinessName || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Role / Sector / Qualification</div>
                  <div className="mt-0.5">
                    {client.professional.designationOrRole ||
                      client.professional.industryOrSector ||
                      client.professional.practiceQualification ||
                      client.professional.pensionSource ||
                      client.professional.institutionOrCourse ||
                      client.professional.financialSupportSource ||
                      '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Source of Wealth</div>
                  <div className="mt-0.5">{client.professional.sourceOfWealth || '—'}</div>
                </div>
              </div>
            </Card>

            {/* Section 6: Financial & Risk Profile */}
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold font-display">6. Financial &amp; Risk Profile</h2>
                <button
                  type="button"
                  onClick={() => openEditorTab('professional')}
                  className="text-xs text-[#12A89D] hover:underline cursor-pointer"
                >
                  Edit
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Annual Income</div>
                  <div className="font-mono-num font-semibold mt-0.5">
                    {canViewSensitive && client.financial.annualIncome
                      ? formatINR(client.financial.annualIncome)
                      : client.financial.annualIncome
                      ? 'Masked (Toggle Privacy)'
                      : 'Not captured'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Monthly Investable Surplus</div>
                  <div className="font-mono-num font-semibold mt-0.5">
                    {canViewSensitive && client.financial.monthlyInvestableSurplus
                      ? formatINR(client.financial.monthlyInvestableSurplus)
                      : client.financial.monthlyInvestableSurplus
                      ? 'Masked (Toggle Privacy)'
                      : 'Not captured'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Risk Profile (Advisor Confirmed)</div>
                  <div className="mt-0.5">
                    <SemanticStatus
                      label={`${client.financial.riskProfile}${
                        client.financial.advisorConfirmed ? ' (Confirmed)' : ' (Pending Sign-off)'
                      }`}
                      tone={client.financial.riskProfile === 'Not Assessed' ? 'amber' : 'green'}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Emergency Fund</div>
                  <div className="font-mono-num mt-0.5">
                    {client.financial.emergencyFundMonths ? `${client.financial.emergencyFundMonths} months` : '—'}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500">Assets &amp; Insurance Cover</div>
                  <div className="mt-0.5">
                    {client.financial.existingAssetsSummary || '—'}
                    {client.financial.existingInsuranceCover ? ` · Cover: ${client.financial.existingInsuranceCover}` : ''}
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: FAMILY INFORMATION & NOMINEE DETAILS (Integrated inside Client Master) */}
        <TabsContent value="family" className="space-y-4">
          {clientFamilyGroup && (
            <Card className="p-4 bg-slate-50/70 dark:bg-[#0F1929] border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#14243A] dark:text-white flex items-center gap-2">
                    <span>Consolidated Family AUM · {clientFamilyGroup.familyLabel}</span>
                    <span className="font-mono-num text-[11px] text-[#12A89D]">{clientFamilyGroup.familyGroupId}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Includes only linked valid client portfolios without double-counting joint holdings; nominees without separate client portfolios are excluded.
                  </p>
                </div>
                <div className="flex items-center gap-5 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-400">Individual Client AUM</div>
                    <div className="font-mono-num font-bold text-[#14243A] dark:text-white">
                      {aumMetrics?.currentAum !== null && aumMetrics?.currentAum !== undefined
                        ? formatINR(aumMetrics.currentAum)
                        : 'N/A'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Consolidated Family AUM</div>
                    <div className="font-mono-num font-bold text-[#12A89D]">
                      {formatINR(clientFamilyGroup.consolidatedAum)}
                    </div>
                  </div>
                </div>
              </div>
              {clientFamilyGroup.members.length > 1 && (
                <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap gap-2">
                  {clientFamilyGroup.members.map((m) => (
                    <button
                      key={m.client.id}
                      type="button"
                      onClick={() => navigate(`/clients/${m.client.id}`)}
                      className={cn(
                        'px-2.5 py-1 rounded-md border text-[11px] cursor-pointer transition-colors',
                        m.client.id === client.id
                          ? 'border-[#12A89D] bg-[#12A89D]/10 text-[#14243A] dark:text-white font-semibold'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121E31] text-slate-600 dark:text-slate-300 hover:border-[#12A89D]'
                      )}
                    >
                      {m.client.fullName} ({m.client.id}) ·{' '}
                      <span className="font-mono-num">
                        {m.metrics.currentAum !== null ? formatINR(m.metrics.currentAum) : 'N/A'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Section 4: Family Information */}
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-sm font-semibold font-display">4. Family Information</h2>
                  <p className="text-xs text-slate-500">
                    Children: {client.hasChildren ? `Yes (${client.childrenCount})` : 'No'} · Stored Members:{' '}
                    {client.familyMembers.length}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => openEditorTab('family')}>
                  <Users className="w-3.5 h-3.5" />
                  Manage Family
                </Button>
              </div>

              {client.familyMembers.length === 0 ? (
                <EmptyState
                  title="No family members added"
                  description="Record spouse, children, parents, siblings, or dependants inside Client Master."
                  actionLabel="Add Family Member"
                  onAction={() => openEditorTab('family')}
                />
              ) : (
                <div className="space-y-2.5">
                  {client.familyMembers.map((fam) => {
                    const age = calculateAge(fam.dob, today);
                    return (
                      <div
                        key={fam.id}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800 text-xs flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="font-semibold text-[#14243A] dark:text-white flex items-center gap-2 flex-wrap">
                            <span>{fam.fullName}</span>
                            <span className="text-[#12A89D] font-medium">
                              {fam.relationship === 'Other' && fam.customRelationship
                                ? fam.customRelationship
                                : fam.relationship}
                            </span>
                            {fam.isAlive === false && <span className="text-slate-400">(Deceased)</span>}
                          </div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                            {fam.dob && <span className="font-mono-num">DOB {formatDateIN(fam.dob)} (Age {age})</span>}
                            {fam.anniversaryDate && (
                              <>
                                <span>·</span>
                                <span className="font-mono-num">Anniv {formatDateIN(fam.anniversaryDate)}</span>
                              </>
                            )}
                            {fam.occupation && (
                              <>
                                <span>·</span>
                                <span>{fam.occupation}</span>
                              </>
                            )}
                            <span>·</span>
                            <span>{fam.financiallyDependent ? 'Financially Dependent' : 'Independent'}</span>
                            {fam.isNominee && (
                              <>
                                <span>·</span>
                                <span className="text-[#16A34A] font-medium">Nominee</span>
                              </>
                            )}
                          </div>
                          {fam.linkedInsurancePolicyIds && fam.linkedInsurancePolicyIds.length > 0 && (
                            <div className="text-[11px] text-slate-500 font-mono-num">
                              Linked Policies: {fam.linkedInsurancePolicyIds.join(', ')}
                            </div>
                          )}
                          {fam.financialSupportNote && (
                            <div className="text-[11px] text-slate-500">Support: {fam.financialSupportNote}</div>
                          )}
                        </div>
                        {fam.isExistingClient && fam.linkedClientId && (
                          <button
                            type="button"
                            onClick={() => navigate(`/clients/${fam.linkedClientId}`)}
                            className="text-[11px] text-[#2563EB] dark:text-blue-400 hover:underline font-mono-num shrink-0 cursor-pointer"
                          >
                            Client {fam.linkedClientId}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Section 5: Nominee Details */}
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-sm font-semibold font-display">5. Nominee Details</h2>
                  <p className="text-xs text-slate-500">
                    Status: <strong>{client.nomineeStatus}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {(client.nomineeStatus === 'Pending' || client.nomineeStatus === 'Not Available') && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        addTask({
                          title: `Collect nominee details & AMC confirmation — ${client.fullName}`,
                          relatedType: 'Client',
                          relatedId: client.id,
                          assignedToId: client.assignments.primaryRmId,
                          dueDate: today,
                          dueTime: '12:00 PM',
                          type: 'Nominee Verification',
                          priority: 'High',
                          status: 'Pending',
                        });
                        toast.success('Created Nominee Follow-up Task.');
                      }}
                    >
                      + Nominee Task
                    </Button>
                  )}
                  <Button variant="accent" size="sm" onClick={() => openEditorTab('nominees')}>
                    Manage Nominees
                  </Button>
                </div>
              </div>

              {client.nominees.length === 0 ? (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  No nominees listed (Nominee Status: {client.nomineeStatus}). Use Manage Nominees to link an existing family member or add a new nominee.
                </div>
              ) : (
                <div className="space-y-3">
                  {client.nominees.map((nom) => {
                    const age = calculateAge(nom.dob, today);
                    const isMinor = age !== null && age < 18;
                    const eighteenth = isMinor ? getEighteenthBirthdayISO(nom.dob) : null;
                    return (
                      <div
                        key={nom.id}
                        className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-[#14243A] dark:text-white">
                            {nom.fullName} · <span className="text-[#12A89D]">{nom.relationship}</span>
                          </div>
                          <span className="font-mono-num font-bold text-[#14243A] dark:text-white">
                            {nom.allocationPct}%
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num flex flex-wrap items-center gap-x-2">
                          <span>DOB {formatDateIN(nom.dob)} (Age {age})</span>
                          <span>·</span>
                          <span className={nom.institutionConfirmed ? 'text-[#16A34A]' : 'text-[#D97706]'}>
                            {nom.institutionConfirmed
                              ? `Confirmed (${nom.confirmationReference || 'AMC/RTA'})`
                              : 'Pending AMC/Insurer Confirmation'}
                          </span>
                        </div>
                        {isMinor && (
                          <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-[11px] text-amber-900 dark:text-amber-200">
                            Minor Guardian: <strong>{nom.guardianName || 'Missing'}</strong> ({nom.guardianRelationship || '—'}) ·{' '}
                            {nom.guardianContact || 'Missing Contact'} · Turns 18 on {formatDateIN(eighteenth || undefined)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {client.nominationHistory.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500">Nomination History</div>
                  {client.nominationHistory.slice(0, 4).map((nh) => (
                    <div key={nh.id} className="text-[11px] text-slate-500 flex justify-between gap-2">
                      <span>{nh.action}: {nh.summary}</span>
                      <span className="font-mono-num shrink-0">{formatDateIN(nh.date)}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="text-[11px] text-slate-400">
                Disclaimer: CRM nominee details support operational tracking and require statutory confirmation with the AMC, RTA, or Insurer.
              </div>
            </Card>
          </div>

          {/* Family Celebrations & Communication Log */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cake className="w-4 h-4 text-[#D97706]" />
                  <div>
                    <h3 className="text-sm font-semibold font-display">
                      Upcoming Family Birthdays &amp; Anniversaries ({clientCelebrations.length})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Consent: <strong>{client.broadcastOptIn === 'N' ? 'Opted Out' : 'Opted In'}</strong> · Duplicate guard prevents repeat greetings per year.
                    </p>
                  </div>
                </div>
              </div>
              {clientCelebrations.length === 0 ? (
                <div className="py-4 text-xs text-slate-500">
                  No birthdays or marriage anniversaries recorded for this household.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {clientCelebrations.map((ev) => {
                    const msg = renderCelebrationGreeting(ev, state.settings.celebrationConfig);
                    return (
                      <div
                        key={ev.id}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-[#14243A] dark:text-white">{ev.personName}</span>
                            <span className="text-slate-500"> · {ev.relationship} · {ev.occasion}</span>
                          </div>
                          <span className="font-mono-num text-[11px] font-semibold text-[#12A89D]">
                            {ev.daysUntil === 0 ? 'Today' : `In ${ev.daysUntil}d`} ({formatDateIN(ev.occurrenceDate)})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-[#121E31] p-2 rounded border border-slate-200/70 dark:border-slate-800">
                          {msg}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[10px] text-slate-400">
                            {ev.alreadyLoggedThisYear ? 'Logged this year' : 'Not sent yet this year'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                void navigator.clipboard?.writeText(msg);
                                toast.success('Copied personalized greeting to clipboard.');
                              }}
                            >
                              <Copy className="w-3 h-3" />
                              Copy
                            </Button>
                            {!isReviewer && (
                              <Button
                                variant="accent"
                                size="sm"
                                disabled={ev.alreadyLoggedThisYear || !ev.consentGranted}
                                onClick={async () => {
                                  try {
                                    const logged = await sendOrLogCommunication({
                                      clientId: client.id,
                                      familyMemberId: ev.familyMemberId,
                                      category: ev.occasion === 'Birthday' ? 'Birthday Greeting' : 'Anniversary Greeting',
                                      channel: ev.preferredChannel === 'Email' ? 'Email' : 'WhatsApp',
                                      recipientName: ev.personName,
                                      recipientContact: ev.recipientContact,
                                      subject: `${ev.occasion} Wishes from iYojana Advisory`,
                                      messageBody: msg,
                                      dedupeKey: ev.dedupeKey,
                                    });
                                    toast.success(`Greeting recorded (${logged.deliveryStatus}).`);
                                  } catch (err) {
                                    toast.error(err instanceof Error ? err.message : 'Unable to log greeting.');
                                  }
                                }}
                              >
                                <Send className="w-3 h-3" />
                                {ev.alreadyLoggedThisYear ? 'Already Sent' : 'Log / Queue'}
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="p-5 space-y-3">
              <h3 className="text-sm font-semibold font-display">
                Client 360° Communication History ({clientCommLogs.length})
              </h3>
              {clientCommLogs.length === 0 ? (
                <div className="py-4 text-xs text-slate-500">
                  No greetings, reschedule links, or advisory messages logged yet for {client.fullName}.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {clientCommLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#14243A] dark:text-white">
                          {log.category} · {log.channel}
                        </span>
                        <SemanticStatus
                          label={log.deliveryStatus}
                          tone={
                            log.deliveryStatus === 'Provider Confirmed'
                              ? 'green'
                              : log.deliveryStatus === 'Failed'
                              ? 'red'
                              : 'amber'
                          }
                        />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        To: {log.recipientName} ({log.recipientContact || '—'}) · {formatDateTimeIN(log.createdAt)}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                        {log.messageBody}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </TabsContent>

        {/* TAB 3: ENHANCED INVESTMENTS & PRODUCT BASKET */}
        <TabsContent value="investments" className="space-y-4">
          <ClientProductBasketPanel
            client={client}
            investments={clientInvestments}
            isReviewer={isReviewer}
            onQuickAdd={openQuickAddInvestment}
          />
        </TabsContent>

        {/* TAB 4: FINANCIAL GOALS */}
        <TabsContent value="goals" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500">
              Goals linked to this Client &amp; family dependants, showing live funding gap and saved AI Goal Plans.
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => navigate(`/ai-goal-planner?clientId=${client.id}`)}>
                <Sparkles className="w-3.5 h-3.5 text-[#12A89D]" />
                Open in AI Goal Planner
              </Button>
              <Button variant="accent" size="sm" onClick={() => setGoalModalOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                Add Client Goal
              </Button>
            </div>
          </div>
          {clientGoals.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                title="No financial goals linked"
                description="Create a goal linked directly to this client or model one in AI Goal Planner."
                actionLabel="Add Client Goal"
                onAction={() => setGoalModalOpen(true)}
              />
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {clientGoals.map((g) => {
                const linkedFam = client.familyMembers.find((m) => m.id === g.linkedFamilyMemberId);
                const linkedInvValue = (g.linkedInvestmentIds || []).reduce((sum, id) => {
                  const inv = clientInvestments.find((i) => i.id === id);
                  return sum + (inv?.currentValue || 0);
                }, 0);
                const effectiveSaved = Math.max(g.currentSavings, linkedInvValue || g.currentSavings);
                const pct = Math.min(100, Math.round((effectiveSaved / Math.max(1, g.targetAmount)) * 100));
                const shortfall = Math.max(0, g.targetAmount - effectiveSaved);
                return (
                  <Card key={g.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs text-[#12A89D] font-medium">
                          {g.category}
                          {linkedFam ? ` · For ${linkedFam.fullName} (${linkedFam.relationship})` : ''}
                        </div>
                        <div className="text-sm font-semibold text-[#14243A] dark:text-white mt-0.5">
                          {g.goalName}
                        </div>
                      </div>
                      <SemanticStatus
                        label={g.goalStatus}
                        tone={
                          g.goalStatus === 'Achieved' || g.goalStatus === 'On Track'
                            ? 'green'
                            : g.goalStatus === 'At Risk'
                            ? 'amber'
                            : 'red'
                        }
                      />
                    </div>
                    <ProgressBar
                      value={pct}
                      tone={g.goalStatus === 'Behind' ? 'red' : g.goalStatus === 'At Risk' ? 'amber' : 'teal'}
                    />
                    <div className="flex items-center justify-between text-xs font-mono-num text-slate-600 dark:text-slate-300">
                      <span>Funded: {formatINR(effectiveSaved)} ({pct}%)</span>
                      <span>Shortfall: {formatINR(shortfall)}</span>
                      <span>Target: {formatINR(g.targetAmount)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-num">
                      Target Date: {formatDateIN(g.targetDate)} · Priority: {g.priority}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {clientAiGoalPlans.length > 0 && (
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold font-display">
                  Saved AI Goal Plans ({clientAiGoalPlans.length})
                </h3>
                <Button variant="outline" size="sm" onClick={() => navigate(`/ai-goal-planner?clientId=${client.id}`)}>
                  Manage in AI Goal Planner
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {clientAiGoalPlans.map((plan) => (
                  <div
                    key={plan.id}
                    className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[#14243A] dark:text-white">{plan.goalName}</div>
                        <div className="text-[11px] text-slate-500">
                          {plan.goalTier} · {plan.durationYears} yrs · {plan.illustrativeCategories.join(' / ')}
                        </div>
                      </div>
                      <SemanticStatus
                        label={plan.advisorApproved ? 'Advisor Approved' : 'Pending Approval'}
                        tone={plan.advisorApproved ? 'green' : 'amber'}
                      />
                    </div>
                    <div className="flex items-center justify-between font-mono-num text-[11px]">
                      <span>Target: {formatINR(plan.inflationAdjustedTarget)}</span>
                      <span className="text-[#12A89D] font-semibold">Req SIP: {formatINR(plan.requiredMonthlySip)}/mo</span>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      {!isReviewer && !plan.advisorApproved && (
                        <Button
                          variant="accent"
                          size="sm"
                          onClick={async () => {
                            await approveAiGoalPlan(plan.id);
                            toast.success(`Approved AI Goal Plan ${plan.id}.`);
                          }}
                        >
                          Approve
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          downloadAIGoalPlanPdf({
                            plan,
                            client,
                            advisorName: getEmployeeName(client.assignments.primaryRmId),
                          })
                        }
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        PDF
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </TabsContent>

        {/* TAB 5: KYC, ACCOUNT OPENING & DOCUMENTS */}
        <TabsContent value="kyc" className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold font-display">
                  9. KYC &amp; Account Opening Workflow ({client.clientType})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  PAN: <span className="font-mono-num">{canViewSensitive ? client.panMasked : maskPanDisplay(client.panMasked)}</span> · CKYC:{' '}
                  <span className="font-mono-num">{client.kycDetails.ckycNumber || 'Pending'}</span>
                </p>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <NativeSelect
                  value={client.kycDetails.kycStatus}
                  onChange={(e) => {
                    const nextKyc = e.target.value as Client['kycStatus'];
                    if (nextKyc === 'Rejected' || nextKyc === 'Additional Information Required') {
                      setPendingKycStatus(nextKyc);
                      setKycReasonInput(client.kycDetails.rejectionReason || '');
                      setKycReasonModalOpen(true);
                      return;
                    }
                    const kycErr = validateKycTransition(client.kycDetails.kycStatus, nextKyc, {
                      rejectionReason: client.kycDetails.rejectionReason,
                      panVerified: client.documents.panVerified,
                      ckycCompleted: client.documents.ckycCompleted,
                      hasUploadedDocs: client.documentRecords.length > 0,
                    });
                    if (kycErr) {
                      toast.error(kycErr);
                      return;
                    }
                    updateClient(
                      {
                        ...client,
                        kycStatus: nextKyc,
                        kycDetails: {
                          ...client.kycDetails,
                          kycStatus: nextKyc,
                          verifiedDate:
                            nextKyc === 'Verified'
                              ? client.kycDetails.verifiedDate || today
                              : client.kycDetails.verifiedDate,
                          verifiedByEmployeeId:
                            nextKyc === 'Verified'
                              ? client.kycDetails.verifiedByEmployeeId || activeActor.employeeId
                              : client.kycDetails.verifiedByEmployeeId,
                        },
                      },
                      `KYC Status updated to "${nextKyc}".`,
                      'KYC & Account'
                    );
                    toast.success(`KYC status updated to ${nextKyc}`);
                  }}
                  className="h-8 text-xs w-48"
                >
                  {CLIENT_KYC_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </NativeSelect>

                <NativeSelect
                  value={client.kycDetails.accountOpeningStatus}
                  onChange={(e) => {
                    const nextAcc = e.target.value as Client['accountOpeningStatus'];
                    updateClient(
                      {
                        ...client,
                        accountOpeningStatus: nextAcc,
                        kycDetails: { ...client.kycDetails, accountOpeningStatus: nextAcc },
                      },
                      `Account Opening Status updated to "${nextAcc}".`,
                      'KYC & Account'
                    );
                    toast.success(`Account Opening status updated to ${nextAcc}`);
                  }}
                  className="h-8 text-xs w-48"
                >
                  {CLIENT_ACCOUNT_OPENING_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            {client.kycDetails.rejectionReason && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/50 text-xs text-red-800 dark:text-red-300">
                <strong>Rejection / Pending Info Reason:</strong> {client.kycDetails.rejectionReason}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {kycChecklist.map((item) => {
                const isBaseToggle = item.key in client.documents;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={!isBaseToggle}
                    onClick={() => isBaseToggle && toggleDocumentChecklist(item.key as keyof typeof client.documents)}
                    className={cn(
                      'p-3.5 rounded-lg border text-left flex items-center gap-3 transition-colors',
                      isBaseToggle && 'cursor-pointer',
                      item.done
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/50'
                        : 'bg-slate-50 dark:bg-[#0F1929] border-slate-200 dark:border-slate-800'
                    )}
                  >
                    {item.done ? (
                      <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    <div>
                      <div className="text-xs font-medium text-[#14243A] dark:text-white">{item.label}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.done ? 'Verified' : item.required ? 'Required · Pending' : 'Optional'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-4 text-xs pt-2 text-slate-500">
              <span>
                KYC Verified: <strong>{isKycVerifiedStatus(client.kycDetails.kycStatus) ? 'Yes' : 'No'}</strong>
              </span>
              <span>·</span>
              <span>
                Account Opened: <strong>{isAccountOpenedStatus(client.kycDetails.accountOpeningStatus) ? 'Yes' : 'No'}</strong>
              </span>
            </div>
          </Card>

          {/* Section 11: Document Vault */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold font-display">11. Client Document Vault</h2>
                <p className="text-xs text-slate-500">
                  Identity, Bank Mandates, Entity Resolutions, and Nominee/Guardian proofs with verification status.
                </p>
              </div>
              <Button variant="accent" size="sm" onClick={() => setDocModalOpen(true)}>
                <Upload className="w-3.5 h-3.5" />
                Upload Document
              </Button>
            </div>

            {client.documentRecords.length === 0 ? (
              <p className="text-xs text-slate-500">No document files uploaded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {client.documentRecords.map((doc) => (
                  <div key={doc.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <FileText className="w-4 h-4 text-[#12A89D] mt-0.5 shrink-0" />
                      <div>
                        <div className="font-semibold text-[#14243A] dark:text-white">
                          {doc.title}
                          {doc.sensitive && <span className="ml-2 text-[10px] text-amber-600">(Sensitive)</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          {doc.category} · {doc.fileName} ({doc.fileSizeKB} KB) · Uploaded {formatDateIN(doc.uploadedAt)} by{' '}
                          {getEmployeeName(doc.uploadedById)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <NativeSelect
                        value={doc.verificationStatus}
                        onChange={(e) => {
                          const nextStatus = e.target.value as ClientDocumentRecord['verificationStatus'];
                          updateClient(
                            {
                              ...client,
                              documentRecords: client.documentRecords.map((d) =>
                                d.id === doc.id ? { ...d, verificationStatus: nextStatus } : d
                              ),
                            },
                            `Document "${doc.title}" marked ${nextStatus}.`,
                            'Document'
                          );
                          toast.success(`Document marked ${nextStatus}`);
                        }}
                        className="h-7 text-[11px] w-28"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Verified">Verified</option>
                        <option value="Rejected">Rejected</option>
                      </NativeSelect>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 6: EMPLOYEE ASSIGNMENTS, TASKS & REVENUE */}
        <TabsContent value="assignments" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Section 10: 5-Role Employee Assignments */}
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold font-display">10. Employee Assignments (5 Roles)</h2>
                <button
                  type="button"
                  onClick={() => openEditorTab('kyc')}
                  className="text-xs text-[#12A89D] hover:underline cursor-pointer"
                >
                  Reassign
                </button>
              </div>
              <div className="space-y-2.5 text-xs">
                {[
                  { label: 'Primary Relationship Manager', id: client.assignments.primaryRmId },
                  { label: 'Secondary Advisor', id: client.assignments.secondaryAdvisorId },
                  { label: 'Operations Employee', id: client.assignments.operationsEmployeeId },
                  { label: 'KYC Reviewer', id: client.assignments.kycReviewerId },
                  { label: 'Reporting Manager (Escalations)', id: client.assignments.reportingManagerId },
                ].map((r) => {
                  const emp = state.employees.find((e) => e.id === r.id);
                  return (
                    <div
                      key={r.label}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-500">{r.label}</span>
                      <span className="font-semibold text-[#14243A] dark:text-white">
                        {emp ? (
                          <>
                            {emp.name}
                            {emp.isActive === false && (
                              <span className="ml-1.5 text-[#DC2626]">[INACTIVE — Reassign]</span>
                            )}
                          </>
                        ) : (
                          'Unassigned'
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* Client Pending & Completed Tasks */}
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold font-display">
                  Client Tasks &amp; Escalations ({pendingClientTasks.length} pending)
                </h2>
                <button
                  type="button"
                  onClick={() => setQuickTaskOpen((v) => !v)}
                  className="text-xs font-medium text-[#12A89D] hover:underline cursor-pointer"
                >
                  {quickTaskOpen ? 'Close' : '+ Add Task'}
                </button>
              </div>

              {quickTaskOpen && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!quickTaskTitle.trim()) return;
                    addTask({
                      title: quickTaskTitle.trim(),
                      relatedType: 'Client',
                      relatedId: client.id,
                      assignedToId: client.assignments.primaryRmId,
                      dueDate: quickTaskDate,
                      dueTime: '11:00 AM',
                      type: 'Follow-up',
                      priority: quickTaskPriority,
                      status: quickTaskDate < today ? 'Overdue' : 'Pending',
                    });
                    setQuickTaskTitle('');
                    setQuickTaskOpen(false);
                    toast.success('Added client follow-up task.');
                  }}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <Input
                    value={quickTaskTitle}
                    onChange={(e) => setQuickTaskTitle(e.target.value)}
                    placeholder="New task or follow-up..."
                    className="h-8 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <NativeSelect
                      value={quickTaskPriority}
                      onChange={(e) => setQuickTaskPriority(e.target.value as Priority)}
                      className="h-8 text-xs flex-1"
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </NativeSelect>
                    <Input
                      type="date"
                      value={quickTaskDate}
                      onChange={(e) => setQuickTaskDate(e.target.value)}
                      className="h-8 text-xs flex-1"
                    />
                    <Button type="submit" variant="accent" size="sm" className="h-8 px-3">
                      Add
                    </Button>
                  </div>
                </form>
              )}

              <div className="space-y-2 max-h-80 overflow-y-auto">
                {clientTasks.map((t) => {
                  const meta = getTaskUrgencyMeta(t, today);
                  return (
                    <div
                      key={t.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 text-xs flex items-start justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div
                          className={cn(
                            'font-medium',
                            meta.isCompleted ? 'line-through text-slate-400' : 'text-[#14243A] dark:text-white'
                          )}
                        >
                          {t.isAutoGenerated ? '[Auto] ' : ''}{t.title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                          {t.priority} · {meta.urgencyLabel} · Due {formatDateIN(t.dueDate)} · {getEmployeeName(t.assignedToId)}
                        </div>
                      </div>
                      <Button
                        variant={meta.isCompleted ? 'ghost' : 'outline'}
                        size="sm"
                        onClick={() => updateTask({ ...t, status: meta.isCompleted ? 'Pending' : 'Completed' })}
                        className="h-7 px-2 text-[11px] shrink-0"
                      >
                        {meta.isCompleted ? 'Reopen' : 'Done'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          {/* Company Revenue Contribution */}
          <Card className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold font-display">Company Revenue Contribution (Distinct from Client AUM)</h2>
              <div className="text-xs font-mono-num">
                Recognized: <strong>{formatINR(totalRecognizedRev)}</strong> · Received:{' '}
                <strong className="text-[#16A34A]">{formatINR(totalReceivedRev)}</strong>
              </div>
            </div>
            {clientRevenues.length === 0 ? (
              <p className="text-xs text-slate-500">No revenue entries recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                      <th className="py-2 px-3">Revenue ID</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3">Type</th>
                      <th className="py-2 px-3 text-right">Recognized</th>
                      <th className="py-2 px-3 text-right">Received</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {clientRevenues.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 px-3 font-mono-num text-[#12A89D]">{r.id}</td>
                        <td className="py-2 px-3 font-mono-num">{formatDateIN(r.revenueDate)}</td>
                        <td className="py-2 px-3">{r.productName}</td>
                        <td className="py-2 px-3">{r.revenueType}</td>
                        <td className="py-2 px-3 text-right font-mono-num">{formatINR(r.recognizedRevenue)}</td>
                        <td className="py-2 px-3 text-right font-mono-num">{formatINR(r.amountReceived)}</td>
                        <td className="py-2 px-3">{r.revenueStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 7: ACTIVITIES, AUDIT HISTORY & MILESTONES */}
        <TabsContent value="history" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Section 12: Activities & Follow-ups */}
            <Card className="p-5 space-y-4">
              <h2 className="text-sm font-semibold font-display">12. Activities &amp; Follow-ups</h2>
              <form onSubmit={handleLogActivity} className="flex flex-col sm:flex-row gap-2">
                <NativeSelect
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value as typeof activityType)}
                  className="sm:w-32"
                >
                  <option value="Meeting">Meeting</option>
                  <option value="Call">Call</option>
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Email">Email</option>
                  <option value="Review">Review</option>
                </NativeSelect>
                <Input
                  value={activityNote}
                  onChange={(e) => setActivityNote(e.target.value)}
                  placeholder="Log a call, meeting, or client communication..."
                  className="flex-1"
                />
                <Button type="submit" variant="accent" size="md">
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  Log
                </Button>
              </form>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {client.activities.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-start justify-between gap-4 p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-100 dark:border-slate-800 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#12A89D]">{act.type}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>{act.summary}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-num text-right shrink-0">
                      <div>{formatDateIN(act.date)} · {act.time}</div>
                      <div>{act.actor}</div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Section 13: Client History Audit Trail */}
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold font-display flex items-center gap-2">
                  <History className="w-4 h-4 text-[#12A89D]" />
                  <span>13. Client History (Immutable Audit Log)</span>
                </h2>
                {!client.isArchived && !isReviewer && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      archiveClient(client.id);
                      toast.success(`Archived ${client.fullName}.`);
                    }}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Archive Client
                  </Button>
                )}
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {client.history.map((h) => (
                  <div
                    key={h.id}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-100 dark:border-slate-800 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#14243A] dark:text-white">{h.category}</span>
                      <span className="text-[11px] text-slate-500 font-mono-num">{formatDateTimeIN(h.timestamp)}</span>
                    </div>
                    <div className="text-slate-700 dark:text-slate-300">{h.summary}</div>
                    <div className="text-[11px] text-slate-400">
                      Actor: {h.actorName} ({h.actorRole})
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Reviews & Milestones */}
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold font-display">Reviews &amp; Key Family Milestones</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                <span>Client Birthday</span>
                <span className="font-mono-num font-medium">{formatDateIN(client.dob)}</span>
              </div>
              {client.maritalStatus === 'Married' && client.marriageAnniversary && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                  <span>Marriage Anniversary</span>
                  <span className="font-mono-num font-medium">{formatDateIN(client.marriageAnniversary)}</span>
                </div>
              )}
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
                <span>Client Since</span>
                <span className="font-mono-num font-medium">{formatDateIN(client.clientSince)}</span>
              </div>
              {clientReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between"
                >
                  <span>{rev.reviewType} ({rev.status})</span>
                  <span className="font-mono-num font-medium">{formatDateIN(rev.reviewDate)}</span>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        {/* TAB 8: MUTUAL FUND SELECTION CRITERIA */}
        <TabsContent value="mf-selection" className="space-y-4">
          <MutualFundSelectionTab
            client={client}
            existingAum={portfolio.currentValue}
            clientInvestments={clientInvestments}
            clientGoals={clientGoals}
          />
        </TabsContent>

        {/* TAB 9: PARTNERS, 12-STAGE ONBOARDING & APPROVED BASKETS */}
        <TabsContent value="partners" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Platform onboarding progress and client-approved investment baskets for {client.fullName}.
            </p>
            <Button variant="outline" size="sm" onClick={() => navigate('/partners')}>
              <Building2 className="w-3.5 h-3.5" />
              Open Partner Master
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5 space-y-3">
              <h2 className="text-sm font-semibold font-display">
                12-Stage Partner Onboarding ({clientOnboardings.length})
              </h2>
              {clientOnboardings.length === 0 ? (
                <p className="text-xs text-slate-500">No partner onboarding journeys started for this client.</p>
              ) : (
                <div className="space-y-2.5">
                  {clientOnboardings.map((rec) => {
                    const idx = PARTNER_ONBOARDING_STAGES.indexOf(rec.currentStage);
                    return (
                      <div
                        key={rec.id}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#14243A] dark:text-white">
                            {rec.partnerNameSnapshot}
                          </span>
                          <SemanticStatus
                            label={rec.overallStatus}
                            tone={rec.overallStatus === 'Activated' ? 'green' : 'blue'}
                          />
                        </div>
                        <div className="text-[11px] text-[#12A89D] font-medium">
                          Stage {idx + 1}/12: {rec.currentStage}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          KYC: {rec.kycStatusSnapshot} · Account: {rec.accountOpeningStatusSnapshot}
                          {rec.accountReferenceNumber ? ` · Ref ${rec.accountReferenceNumber}` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="p-5 space-y-3">
              <h2 className="text-sm font-semibold font-display">
                Approved Investment Baskets ({clientBaskets.length})
              </h2>
              {clientBaskets.length === 0 ? (
                <p className="text-xs text-slate-500">No approved baskets recorded for this client yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {clientBaskets.map((basket) => (
                    <div
                      key={basket.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#14243A] dark:text-white">
                          {basket.basketName}
                        </span>
                        <SemanticStatus
                          label={basket.status}
                          tone={
                            basket.status === 'Executed' || basket.status === 'Active' || basket.status === 'Client Approved'
                              ? 'green'
                              : 'amber'
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono-num">
                        <span>{basket.partnerNameSnapshot} · {basket.productCategory}</span>
                        <span className="font-semibold text-[#14243A] dark:text-white">
                          {formatINR(basket.proposedAmount)}
                        </span>
                      </div>
                      {basket.approvalReference && (
                        <div className="text-[11px] text-slate-400">
                          Ref: {basket.approvalReference}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </TabsContent>

        {/* TAB 10: 6-FACTOR RISK APPETITE ASSESSMENT */}
        <TabsContent value="risk-assessment" className="space-y-4">
          <RiskAssessmentPanel client={client} isReviewer={isReviewer} />
        </TabsContent>

        {/* TAB 11: WHATSAPP CLICK-TO-CHAT, GMAIL & GOOGLE CALENDAR */}
        <TabsContent value="comms" className="space-y-4">
          <ClientCommsAndCalendarPanel client={client} isReviewer={isReviewer} />
        </TabsContent>
      </Tabs>

      {/* Full Edit Profile Wizard Modal */}
      <ClientFormModal
        open={editModalOpen}
        onOpenChange={setEditModalOpen}
        initialClient={client}
        defaultTab={editDefaultTab}
      />

      {/* Upload Document Modal */}
      <ModalDialog
        open={docModalOpen}
        onOpenChange={setDocModalOpen}
        title="Upload Client Document"
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDocModalOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleUploadDocument}>Save Document</Button>
          </>
        }
      >
        <form onSubmit={handleUploadDocument} className="space-y-3 text-xs">
          <div>
            <FieldLabel>Document Category</FieldLabel>
            <NativeSelect
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value as ClientDocumentRecord['category'])}
            >
              {[
                'Identity (PAN/Aadhaar)',
                'Address Proof',
                'Bank & Mandate',
                'Income Proof',
                'HUF / Corporate / Trust',
                'Nominee & Guardian',
                'KYC Form',
                'Policy / Statement',
              ].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel required>Document Title</FieldLabel>
            <Input value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="e.g. Cancelled Cheque — HDFC Bank" />
          </div>
          <div>
            <FieldLabel>File Name</FieldLabel>
            <Input value={docFileName} onChange={(e) => setDocFileName(e.target.value)} placeholder="hdfc_mandate.pdf" />
          </div>
          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={docSensitive}
              onChange={(e) => setDocSensitive(e.target.checked)}
              className="accent-[#12A89D]"
            />
            <span>Mark as Sensitive Document (RBAC access logged)</span>
          </label>
        </form>
      </ModalDialog>

      {/* KYC Rejection / Additional Information Reason Modal */}
      <ModalDialog
        open={kycReasonModalOpen}
        onOpenChange={setKycReasonModalOpen}
        title={`Specify Reason · ${pendingKycStatus || 'KYC Update'}`}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setKycReasonModalOpen(false)}>Cancel</Button>
            <Button
              variant="accent"
              size="sm"
              onClick={() => {
                if (!pendingKycStatus) return;
                if (!kycReasonInput.trim()) {
                  toast.error('Please enter a reason before saving.');
                  return;
                }
                updateClient(
                  {
                    ...client,
                    kycStatus: pendingKycStatus,
                    kycDetails: {
                      ...client.kycDetails,
                      kycStatus: pendingKycStatus,
                      rejectionReason: kycReasonInput.trim(),
                    },
                  },
                  `KYC Status updated to "${pendingKycStatus}" (${kycReasonInput.trim()}).`,
                  'KYC & Account'
                );
                setKycReasonModalOpen(false);
                toast.success(`KYC status updated to ${pendingKycStatus}`);
              }}
            >
              Confirm Update
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <FieldLabel required>Rejection / Pending Clarification Reason</FieldLabel>
          <Input
            value={kycReasonInput}
            onChange={(e) => setKycReasonInput(e.target.value)}
            placeholder="e.g. PAN signature mismatch or address proof blurred"
          />
        </div>
      </ModalDialog>

      {/* Quick Add Investment Modal */}
      <ModalDialog
        open={invModalOpen}
        onOpenChange={setInvModalOpen}
        title={`Add Investment · ${client.fullName}`}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setInvModalOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleQuickAddInvestment}>Add Holding</Button>
          </>
        }
      >
        <form onSubmit={handleQuickAddInvestment} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <FieldLabel>Product Category</FieldLabel>
            <NativeSelect
              value={invCategory}
              onChange={(e) => handleInvCategoryChange(e.target.value as ProductCategory)}
            >
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Provider / AMC</FieldLabel>
            <Input
              value={invProvider}
              onChange={(e) => setInvProvider(e.target.value)}
              placeholder="HDFC AMC / ICICI Pru"
            />
          </div>
          <div className="sm:col-span-2 space-y-2">
            <FieldLabel required>Product / Scheme Name</FieldLabel>
            <NativeSelect
              value={invSelectedSchemeId}
              onChange={(e) => handleInvSchemeChange(e.target.value)}
            >
              {availableSchemes.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
              <option value={CUSTOM_SCHEME_VALUE}>Other / Custom Scheme...</option>
            </NativeSelect>
            {invSelectedSchemeId !== CUSTOM_SCHEME_VALUE && (() => {
              const activeOpt = availableSchemes.find((o) => o.id === invSelectedSchemeId);
              if (!activeOpt) return null;
              return (
                <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                  <span>Source: {activeOpt.source}</span>
                  {activeOpt.hint && <span>· {activeOpt.hint}</span>}
                  {activeOpt.minInvestment ? <span>· Min {formatINR(activeOpt.minInvestment)}</span> : null}
                </div>
              );
            })()}
            {invSelectedSchemeId === CUSTOM_SCHEME_VALUE && (
              <Input
                value={invProduct}
                onChange={(e) => setInvProduct(e.target.value)}
                placeholder="Enter custom product or scheme name"
              />
            )}
          </div>
          <div>
            <FieldLabel>Invested Amount (₹)</FieldLabel>
            <Input type="number" min={0} value={invAmount} onChange={(e) => setInvAmount(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Current Value (₹)</FieldLabel>
            <Input
              type="number"
              min={0}
              disabled={invValuationMissing}
              value={invValuationMissing ? '' : invCurrent}
              placeholder={invValuationMissing ? 'N/A (Valuation Missing)' : ''}
              onChange={(e) => setInvCurrent(e.target.value)}
            />
            <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
              <input
                type="checkbox"
                checked={invValuationMissing}
                onChange={(e) => setInvValuationMissing(e.target.checked)}
                className="accent-[#12A89D]"
              />
              <span>Mark valuation as Missing (displays N/A instead of ₹0)</span>
            </label>
          </div>
        </form>
      </ModalDialog>

      {/* Quick Add Goal Modal */}
      <ModalDialog
        open={goalModalOpen}
        onOpenChange={setGoalModalOpen}
        title={`Add Financial Goal · ${client.fullName}`}
        maxWidth="max-w-lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setGoalModalOpen(false)}>Cancel</Button>
            <Button variant="accent" size="sm" onClick={handleQuickAddGoal}>Save Goal</Button>
          </>
        }
      >
        <form onSubmit={handleQuickAddGoal} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2">
            <FieldLabel required>Goal Name</FieldLabel>
            <Input value={goalName} onChange={(e) => setGoalName(e.target.value)} placeholder="e.g. Daughter Higher Education Corpus" />
          </div>
          <div>
            <FieldLabel>Goal Category</FieldLabel>
            <NativeSelect value={goalCat} onChange={(e) => setGoalCat(e.target.value as GoalCategory)}>
              {GOAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Link Family Member (Optional)</FieldLabel>
            <NativeSelect value={goalMemberId} onChange={(e) => setGoalMemberId(e.target.value)}>
              <option value="">Self / Primary Household</option>
              {client.familyMembers.map((m) => (
                <option key={m.id} value={m.id}>{m.fullName} ({m.relationship})</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Target Amount (₹)</FieldLabel>
            <Input type="number" min={0} value={goalTargetAmt} onChange={(e) => setGoalTargetAmt(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Current Savings (₹)</FieldLabel>
            <Input type="number" min={0} value={goalSavedAmt} onChange={(e) => setGoalSavedAmt(e.target.value)} />
          </div>
          <div>
            <FieldLabel>Target Date</FieldLabel>
            <Input type="date" value={goalTargetDate} onChange={(e) => setGoalTargetDate(e.target.value)} />
          </div>
        </form>
      </ModalDialog>
      {/* Quick WhatsApp Dialog from Client Profile Header */}
      <ModalDialog
        open={quickWaOpen}
        onOpenChange={setQuickWaOpen}
        title={`WhatsApp · ${client.fullName}`}
        description={`Send a quick WhatsApp message to ${client.mobile || 'this client'} using Click-to-Chat.`}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setQuickWaOpen(false)}>
              Cancel
            </Button>
            {(() => {
              const waUrl = buildWhatsAppClickToChatUrl(client.mobile || '', quickWaMessage);
              if (!waUrl) {
                return (
                  <Button variant="accent" size="sm" disabled>
                    Invalid Mobile Number
                  </Button>
                );
              }
              return (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    void sendOrLogCommunication({
                      clientId: client.id,
                      category: 'General Advisory',
                      channel: 'WhatsApp',
                      recipientName: client.fullName,
                      recipientContact: client.mobile || '',
                      subject: `WhatsApp message to ${client.fullName}`,
                      messageBody: quickWaMessage,
                      allowDuplicate: true,
                    }).catch(() => {});
                    toast.success('Opened WhatsApp and logged activity.');
                    setQuickWaOpen(false);
                  }}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Open WhatsApp
                </a>
              );
            })()}
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <FieldLabel>Message Template</FieldLabel>
            <NativeSelect
              value={quickWaTemplateId}
              onChange={(e) => {
                const id = e.target.value;
                setQuickWaTemplateId(id);
                const tpl = WHATSAPP_TEMPLATES.find((t) => t.id === id) || WHATSAPP_TEMPLATES[0];
                setQuickWaMessage(
                  renderWhatsAppTemplate(tpl.body, {
                    client,
                    advisorName: activeActor.name,
                  })
                );
              }}
            >
              {WHATSAPP_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Message</FieldLabel>
            <textarea
              rows={5}
              value={quickWaMessage}
              onChange={(e) => setQuickWaMessage(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1320] p-2.5 text-xs text-[#14243A] dark:text-white focus:outline-none focus:border-[#12A89D]"
            />
          </div>
          {!client.mobile && (
            <div className="text-[11px] text-amber-600 dark:text-amber-400">
              No mobile number saved for this client yet. Edit profile to add a phone number first.
            </div>
          )}
        </div>
      </ModalDialog>

      {/* Change Assigned RM + Update Birthday Alert Modal */}
      <ModalDialog
        open={changeRmOpen}
        onOpenChange={setChangeRmOpen}
        title="Change Assigned RM"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" disabled={savingRm} onClick={() => setChangeRmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="accent"
              size="sm"
              disabled={savingRm || !nextRmId}
              onClick={async () => {
                if (!nextRmId) return;
                setSavingRm(true);
                try {
                  const oldRmName = getEmployeeName(client.assignments.primaryRmId);
                  const newRm = state.employees.find((e) => e.id === nextRmId);
                  const newRmName = newRm?.name || nextRmId;
                  const newRmGoogleEmail =
                    state.googleAccounts?.find((a) => a.employeeId === nextRmId)?.registeredEmail ||
                    newRm?.email;

                  const updatedClient: Client = {
                    ...client,
                    relationshipManagerId: nextRmId,
                    assignments: {
                      ...client.assignments,
                      primaryRmId: nextRmId,
                    },
                  };
                  updateClient(
                    updatedClient,
                    `Assigned RM changed from ${oldRmName} to ${newRmName}.`,
                    'Assignment'
                  );

                  if (syncBdayOnRmChange && client.dob) {
                    const syncResult = await syncRecordBirthdayToRmCalendar({
                      activeEmployeeId: activeActor.employeeId,
                      recordType: 'Client',
                      recordId: client.id,
                      recordName: client.fullName,
                      recordMobile: client.mobile,
                      dob: client.dob,
                      assignedRmName: newRmName,
                      assignedRmEmail: newRmGoogleEmail,
                      year: today.slice(0, 4),
                      authorizedFetch,
                    });
                    if (syncResult.status === 'created' || syncResult.status === 'updated') {
                      toast.success(`RM changed to ${newRmName}. ${syncResult.message}`);
                    } else if (syncResult.status === 'not_connected') {
                      toast.success(
                        `RM changed to ${newRmName}. Connect Google Calendar in Masters & Settings to push the birthday alert.`
                      );
                    } else {
                      toast.success(`RM changed to ${newRmName}.`);
                    }
                  } else {
                    toast.success(`RM changed to ${newRmName}.`);
                  }
                  setChangeRmOpen(false);
                } catch (err) {
                  toast.error(
                    err instanceof Error
                      ? err.message === 'GOOGLE_TOKEN_EXPIRED'
                        ? 'RM updated, but Google Calendar session expired. Reconnect in Masters & Settings to update the birthday alert.'
                        : `RM updated, but birthday alert sync failed: ${err.message}`
                      : 'Failed to update birthday alert.'
                  );
                  setChangeRmOpen(false);
                } finally {
                  setSavingRm(false);
                }
              }}
            >
              {savingRm ? 'Updating...' : 'Save RM & Update Alert'}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <FieldLabel required>Select New Assigned RM</FieldLabel>
            <NativeSelect value={nextRmId} onChange={(e) => setNextRmId(e.target.value)}>
              {state.employees
                .filter((e) => e.isActive !== false)
                .map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.email})
                  </option>
                ))}
            </NativeSelect>
          </div>
          {client.dob ? (
            <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5">
              <input
                type="checkbox"
                checked={syncBdayOnRmChange}
                onChange={(e) => setSyncBdayOnRmChange(e.target.checked)}
                className="mt-0.5 accent-[#12A89D]"
              />
              <span>
                Update Google Calendar birthday alert (DOB: <strong>{formatDateIN(client.dob)}</strong>) so the new RM receives the yearly reminder.
              </span>
            </label>
          ) : (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              No Date of Birth saved for this client yet. Add DOB in Edit Full Profile to enable birthday alerts.
            </p>
          )}
        </div>
      </ModalDialog>

      {/* Delete Client Confirmation Modal */}
      <ModalDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete Client?"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                deleteClient(client.id);
                setConfirmDeleteOpen(false);
                toast.success(`Deleted client "${client.fullName}" (${client.id}).`);
                navigate('/clients');
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Client
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Permanently delete <strong>{client.fullName}</strong> (<span className="font-mono-num">{client.id}</span>) and all linked investments, goals, tasks, and notes? This cannot be undone.
        </p>
      </ModalDialog>
    </div>
  );
}
