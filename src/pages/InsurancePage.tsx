import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderClock,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  INSURANCE_PROPOSAL_STATUSES,
  type InsuranceAuditLogEntry,
  type InsuranceFollowUp,
  type InsuranceLineType,
  type InsuranceMasterConfig,
  type InsurancePolicyRecord,
  type InsuranceProposal,
} from '@/src/types/insurance';
import { useCRM } from '@/src/context/CRMContext';
import {
  buildGoogleCalendarUrl,
  fetchInsuranceOverview,
  fetchInsuranceProposalDetail,
  updateInsuranceFollowUp,
  updateInsuranceMasterConfig,
} from '@/src/lib/insuranceApi';
import {
  buildProposalDraftFromClient,
  createBlankInsuranceProposal,
} from '@/src/lib/insuranceValidators';
import {
  getDefaultInsuranceConfig,
  INSURANCE_FIELD_MAPPINGS,
} from '@/src/lib/insuranceFieldMapping';
import { formatDateIN, formatINR, formatINRCompact, getTodayISO_IST } from '@/src/lib/formatters';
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/src/components/ui/primitives';
import { InsuranceProposalWizard } from '@/src/components/insurance/InsuranceProposalWizard';
import { InsurancePdfModal } from '@/src/components/insurance/InsurancePdfModal';
import { cn } from '@/src/lib/utils';

export default function InsurancePage() {
  const { proposalId } = useParams<{ proposalId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const {
    state,
    activeActor,
    authorizedFetch,
    refreshFromServer,
    getClientName,
    getEmployeeName,
  } = useCRM();

  const isNewRoute = location.pathname === '/insurance/proposals/new';
  const isDetailRoute = Boolean(proposalId) && !isNewRoute;
  const isReviewer = activeActor.accessRole === 'Reviewer';

  const [loading, setLoading] = useState(true);
  const [proposals, setProposals] = useState<InsuranceProposal[]>([]);
  const [policies, setPolicies] = useState<InsurancePolicyRecord[]>([]);
  const [followUps, setFollowUps] = useState<InsuranceFollowUp[]>([]);
  const [config, setConfig] = useState<InsuranceMasterConfig>(getDefaultInsuranceConfig);

  const [activeProposalDetail, setActiveProposalDetail] = useState<InsuranceProposal | null>(null);
  const [activeAuditLogs, setActiveAuditLogs] = useState<InsuranceAuditLogEntry[]>([]);

  // Filters
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | InsuranceLineType>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [policySourceFilter, setPolicySourceFilter] = useState<'ALL' | 'Insurance Master' | 'Client Portfolio'>('ALL');
  const [policyClientFilter, setPolicyClientFilter] = useState<string>('ALL');

  // Quick PDF Modal on list / blank template
  const [pdfModalProposal, setPdfModalProposal] = useState<InsuranceProposal | null>(null);
  const [pdfBlankMode, setPdfBlankMode] = useState(false);

  // Add Provider modal
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [newProvName, setNewProvName] = useState('');
  const [newProvType, setNewProvType] = useState<InsuranceLineType>('Life Insurance');
  const [newProvPlans, setNewProvPlans] = useState('');

  const today = getTodayISO_IST();

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchInsuranceOverview(authorizedFetch);
      setProposals(data.proposals);
      setPolicies(data.policies);
      setFollowUps(data.followUps);
      setConfig(data.config);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load Insurance Master records.');
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, activeActor.employeeId]);

  useEffect(() => {
    if (!isDetailRoute || !proposalId) {
      setActiveProposalDetail(null);
      setActiveAuditLogs([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchInsuranceProposalDetail(authorizedFetch, proposalId);
        if (!cancelled) {
          setActiveProposalDetail(res.proposal);
          setActiveAuditLogs(res.auditLogs);
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : 'Unable to open proposal.');
          navigate('/insurance');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDetailRoute, proposalId, authorizedFetch, navigate, activeActor.employeeId]);

  const newProposalInitialDraft = useMemo(() => {
    const paramClientId = searchParams.get('clientId') || '';
    const paramType = searchParams.get('type') === 'Health Insurance' ? 'Health Insurance' : 'Life Insurance';
    const base = createBlankInsuranceProposal('INS-PROP-NEW', activeActor.employeeId, paramType);
    if (!paramClientId) return base;
    const client = state.clients.find((c) => c.id === paramClientId);
    if (!client) return base;
    const invs = state.investments.filter((i) => i.clientId === client.id);
    return buildProposalDraftFromClient(client, invs, base);
  }, [searchParams, activeActor.employeeId, state.clients, state.investments]);

  const filteredProposals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return proposals.filter((p) => {
      if (typeFilter !== 'ALL' && p.proposalDetails.insuranceType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && p.proposalDetails.proposalStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.personalDetails.fullName.toLowerCase().includes(q) ||
        p.proposalDetails.insuranceProvider.toLowerCase().includes(q) ||
        p.proposalDetails.planAndTerm.toLowerCase().includes(q) ||
        p.proposalDetails.policyNumber.toLowerCase().includes(q) ||
        getClientName(p.clientId).toLowerCase().includes(q)
      );
    });
  }, [proposals, typeFilter, statusFilter, searchQuery, getClientName]);

  const filteredPolicies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return policies.filter((pol) => {
      if (typeFilter !== 'ALL' && pol.insuranceType !== typeFilter) return false;
      if (policySourceFilter !== 'ALL' && pol.sourceOrigin !== policySourceFilter) return false;
      if (policyClientFilter !== 'ALL' && pol.clientId !== policyClientFilter) return false;
      if (!q) return true;
      return (
        pol.policyNumber.toLowerCase().includes(q) ||
        pol.provider.toLowerCase().includes(q) ||
        pol.planName.toLowerCase().includes(q) ||
        getClientName(pol.clientId).toLowerCase().includes(q)
      );
    });
  }, [policies, typeFilter, policySourceFilter, policyClientFilter, searchQuery, getClientName]);

  const pendingDocItems = useMemo(() => {
    const items: {
      proposal: InsuranceProposal;
      pendingCount: number;
      rejectedCount: number;
      categories: string[];
    }[] = [];
    for (const p of proposals) {
      const pending = p.documents.filter((d) => d.status === 'Pending' || d.status === 'Rejected' || d.status === 'Under Verification');
      if (pending.length > 0 && p.proposalDetails.proposalStatus !== 'Policy Issued' && p.proposalDetails.proposalStatus !== 'Cancelled') {
        items.push({
          proposal: p,
          pendingCount: pending.filter((d) => d.status === 'Pending' || d.status === 'Under Verification').length,
          rejectedCount: pending.filter((d) => d.status === 'Rejected').length,
          categories: pending.map((d) => d.category),
        });
      }
    }
    return items;
  }, [proposals]);

  const upcomingRenewals = useMemo(() => {
    return policies
      .filter((p) => p.renewalDate && p.status === 'Active')
      .slice()
      .sort((a, b) => (a.renewalDate || '').localeCompare(b.renewalDate || ''));
  }, [policies]);

  const metrics = useMemo(() => {
    const totalSumProposed = proposals.reduce(
      (s, p) => s + (Number(p.proposalDetails.sumProposed) || 0),
      0
    );
    const totalCoverActive = policies.reduce((s, p) => s + (Number(p.sumAssured) || 0), 0);
    const totalAnnualPremium = policies.reduce((s, p) => s + (Number(p.premiumAmount) || 0), 0);
    const pendingProposals = proposals.filter(
      (p) =>
        p.proposalDetails.proposalStatus !== 'Policy Issued' &&
        p.proposalDetails.proposalStatus !== 'Cancelled' &&
        p.proposalDetails.proposalStatus !== 'Rejected'
    ).length;
    const pendingFollowUps = followUps.filter((f) => f.status !== 'Completed').length;

    return {
      totalProposals: proposals.length,
      pendingProposals,
      totalSumProposed,
      totalPolicies: policies.length,
      totalCoverActive,
      totalAnnualPremium,
      pendingDocProposals: pendingDocItems.length,
      pendingFollowUps,
    };
  }, [proposals, policies, pendingDocItems, followUps]);

  const handleToggleLegacyConfirm = async (key: string) => {
    if (activeActor.accessRole !== 'Admin' && activeActor.accessRole !== 'Manager') {
      toast.error('Only Admin or Manager roles can confirm legacy form label mappings.');
      return;
    }
    const nextConfig: InsuranceMasterConfig = {
      ...config,
      legacyLabels: config.legacyLabels.map((lbl) =>
        lbl.key === key ? { ...lbl, confirmedByAdmin: !lbl.confirmedByAdmin } : lbl
      ),
    };
    try {
      const res = await updateInsuranceMasterConfig(authorizedFetch, nextConfig);
      setConfig(res.config);
      toast.success('Updated legacy label confirmation status.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update config.');
    }
  };

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProvName.trim()) return;
    const nextConfig: InsuranceMasterConfig = {
      ...config,
      providers: [
        ...config.providers,
        {
          id: `PROV-${Date.now()}`,
          name: newProvName.trim(),
          supportedTypes: [newProvType],
          plans: newProvPlans
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          active: true,
        },
      ],
    };
    try {
      const res = await updateInsuranceMasterConfig(authorizedFetch, nextConfig);
      setConfig(res.config);
      setProviderModalOpen(false);
      setNewProvName('');
      setNewProvPlans('');
      toast.success(`Added insurance provider "${newProvName.trim()}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save provider.');
    }
  };

  const handleCompleteFollowUp = async (fu: InsuranceFollowUp) => {
    try {
      const res = await updateInsuranceFollowUp(authorizedFetch, fu.id, { status: 'Completed' });
      setFollowUps((prev) => prev.map((f) => (f.id === fu.id ? res.followUp : f)));
      await refreshFromServer();
      toast.success('Marked follow-up completed and synced Task Master.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update follow-up.');
    }
  };

  // ---------- Render Wizard Views ----------
  if (isNewRoute) {
    return (
      <InsuranceProposalWizard
        initialProposal={newProposalInitialDraft}
        isNew
        config={config}
        onBack={() => navigate('/insurance')}
        onSavedProposal={(saved, created) => {
          void loadOverview();
          if (created) {
            navigate(`/insurance/proposals/${saved.id}`, { replace: true });
          }
        }}
      />
    );
  }

  if (isDetailRoute) {
    if (!activeProposalDetail) {
      return (
        <div className="p-8 text-center text-sm text-slate-500">
          Loading digital insurance proposal...
        </div>
      );
    }
    return (
      <InsuranceProposalWizard
        initialProposal={activeProposalDetail}
        isNew={false}
        config={config}
        initialAuditLogs={activeAuditLogs}
        onBack={() => navigate('/insurance')}
        onSavedProposal={(saved) => {
          setActiveProposalDetail(saved);
          void loadOverview();
        }}
      />
    );
  }

  // ---------- Render Insurance Master Hub ----------
  return (
    <div className="space-y-5">
      <PageHeader
        title="Insurance Master & Digital Proposals"
        subtitle="Life & Health Insurance proposals, Client Master policy portfolio, underwriting checklists, renewals, and PDF forms."
        actions={
          <>
            {!isReviewer && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setPdfBlankMode(true);
                    setPdfModalProposal(
                      createBlankInsuranceProposal('BLANK-FORM', activeActor.employeeId, 'Life Insurance')
                    );
                  }}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Blank Form PDF
                </Button>
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => navigate('/insurance/proposals/new')}
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  New Insurance Proposal
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Proposals</div>
          <div className="text-2xl font-bold text-[#14243A] dark:text-white font-mono-num mt-1">
            {metrics.pendingProposals}{' '}
            <span className="text-xs font-normal text-slate-500">/ {metrics.totalProposals} total</span>
          </div>
          <div className="text-[11px] text-[#12A89D] font-mono-num mt-1">
            Sum Proposed: {formatINRCompact(metrics.totalSumProposed)}
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Existing Policies Portfolio</div>
          <div className="text-2xl font-bold text-[#14243A] dark:text-white font-mono-num mt-1">
            {metrics.totalPolicies}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num mt-1">
            Total Cover: {formatINRCompact(metrics.totalCoverActive)}
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pending Document Proposals</div>
          <div className="text-2xl font-bold text-[#B45309] dark:text-amber-400 font-mono-num mt-1">
            {metrics.pendingDocProposals}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">KYC / Medical / Income verification</div>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Follow-ups &amp; Renewals</div>
          <div className="text-2xl font-bold text-[#14243A] dark:text-white font-mono-num mt-1">
            {metrics.pendingFollowUps}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-num mt-1">
            Annual Premium Book: {formatINRCompact(metrics.totalAnnualPremium)}
          </div>
        </Card>
      </div>

      {/* Main Module Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="overview">Insurance Overview</TabsTrigger>
            <TabsTrigger value="proposals">All Proposals ({proposals.length})</TabsTrigger>
            <TabsTrigger value="policies">Client Portfolio &amp; Policies ({policies.length})</TabsTrigger>
            <TabsTrigger value="documents">Pending Documents ({pendingDocItems.length})</TabsTrigger>
            <TabsTrigger value="renewals">Renewals &amp; Follow-ups</TabsTrigger>
            <TabsTrigger value="config">Providers &amp; Field Mapping</TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search proposal, client, policy..."
                className="h-8 pl-8 w-56 text-xs"
              />
            </div>
            <NativeSelect
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | InsuranceLineType)}
              className="h-8 w-36 text-xs"
            >
              <option value="ALL">All Lines</option>
              <option value="Life Insurance">Life Insurance</option>
              <option value="Health Insurance">Health Insurance</option>
            </NativeSelect>
          </div>
        </div>

        {/* TAB 1: Overview */}
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-7 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Recent Digital Insurance Proposals
                </h2>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab('proposals')}>
                  View All
                </Button>
              </div>
              {loading ? (
                <div className="text-xs text-slate-500 py-6 text-center">Loading proposals...</div>
              ) : proposals.length === 0 ? (
                <EmptyState
                  title="No insurance proposals yet"
                  description="Initiate a digital Life or Health Insurance proposal linked directly to Client Master."
                  actionLabel="New Proposal"
                  onAction={() => navigate('/insurance/proposals/new')}
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {proposals.slice(0, 6).map((p) => (
                    <div
                      key={p.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#14243A] dark:text-white truncate">
                          {p.personalDetails.fullName || getClientName(p.clientId)}{' '}
                          <span className="font-mono-num text-[#12A89D] ml-1">{p.id}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {p.proposalDetails.insuranceProvider} · {p.proposalDetails.planAndTerm} · Sum:{' '}
                          <span className="font-mono-num">
                            {p.proposalDetails.sumProposed ? formatINR(Number(p.proposalDetails.sumProposed)) : '—'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <SemanticStatus
                          label={p.proposalDetails.proposalStatus}
                          tone={
                            p.proposalDetails.proposalStatus === 'Policy Issued' ||
                            p.proposalDetails.proposalStatus === 'Approved'
                              ? 'green'
                              : p.proposalDetails.proposalStatus === 'Rejected'
                              ? 'red'
                              : 'amber'
                          }
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/insurance/proposals/${p.id}`)}
                        >
                          Open
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="lg:col-span-5 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Actionable Follow-ups &amp; Renewals
                </h2>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab('renewals')}>
                  Manage
                </Button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {followUps.slice(0, 5).map((fu) => (
                  <div key={fu.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-[#14243A] dark:text-white truncate">
                        {fu.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {fu.followUpType} · Due {formatDateIN(fu.dueDate)} ·{' '}
                        {getEmployeeName(fu.assignedToId)}
                      </div>
                    </div>
                    <SemanticStatus
                      label={fu.status}
                      tone={fu.status === 'Completed' ? 'green' : fu.dueDate < today ? 'red' : 'amber'}
                    />
                  </div>
                ))}
                {followUps.length === 0 && (
                  <div className="py-6 text-center text-xs text-slate-500">
                    No pending insurance follow-ups.
                  </div>
                )}
              </div>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: All Proposals */}
        <TabsContent value="proposals" className="space-y-3">
          <Card className="p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500">Workflow Status:</span>
              <NativeSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 w-48 text-xs"
              >
                <option value="ALL">All Workflow Statuses</option>
                {INSURANCE_PROPOSAL_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="text-xs text-slate-500 font-mono-num">
              Showing {filteredProposals.length} of {proposals.length} proposals
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F6F8FC] dark:bg-[#0B1320] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="p-3 text-left">Proposal ID</th>
                    <th className="p-3 text-left">Client / Proposer</th>
                    <th className="p-3 text-left">Insurer &amp; Plan</th>
                    <th className="p-3 text-right">Sum Proposed</th>
                    <th className="p-3 text-right">Premium</th>
                    <th className="p-3 text-left">Advisor</th>
                    <th className="p-3 text-left">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredProposals.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-[#1A2B44]/40">
                      <td className="p-3 font-mono-num font-semibold text-[#12A89D] whitespace-nowrap">
                        {p.id}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-[#14243A] dark:text-white">
                          {p.personalDetails.fullName || 'Draft Proposer'}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num">
                          {p.clientId || 'Unlinked'} · {p.personalDetails.maritalStatus}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-[#14243A] dark:text-white">
                          {p.proposalDetails.insuranceProvider}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {p.proposalDetails.insuranceType} · {p.proposalDetails.planAndTerm}
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono-num">
                        {p.proposalDetails.sumProposed ? formatINR(Number(p.proposalDetails.sumProposed)) : '—'}
                      </td>
                      <td className="p-3 text-right font-mono-num">
                        {p.proposalDetails.premium ? formatINR(Number(p.proposalDetails.premium)) : '—'}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {getEmployeeName(p.proposalDetails.assignedAdvisorId)}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <SemanticStatus
                          label={p.proposalDetails.proposalStatus}
                          tone={
                            p.proposalDetails.proposalStatus === 'Policy Issued' ||
                            p.proposalDetails.proposalStatus === 'Approved'
                              ? 'green'
                              : p.proposalDetails.proposalStatus === 'Rejected' ||
                                p.proposalDetails.proposalStatus === 'Cancelled'
                              ? 'red'
                              : 'amber'
                          }
                        />
                      </td>
                      <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                        {!isReviewer && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setPdfBlankMode(false);
                              setPdfModalProposal(p);
                            }}
                          >
                            PDF
                          </Button>
                        )}
                        <Button
                          variant="accent"
                          size="sm"
                          onClick={() => navigate(`/insurance/proposals/${p.id}`)}
                        >
                          {isReviewer ? 'Verify Docs' : 'Open Form'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* TAB 3: Client Portfolio & Existing Insurance Policies */}
        <TabsContent value="policies" className="space-y-3">
          <Card className="p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <NativeSelect
                value={policySourceFilter}
                onChange={(e) => setPolicySourceFilter(e.target.value as typeof policySourceFilter)}
                className="h-8 w-44 text-xs"
              >
                <option value="ALL">All Policy Sources</option>
                <option value="Insurance Master">Insurance Master Issued</option>
                <option value="Client Portfolio">Client Portfolio (Existing)</option>
              </NativeSelect>
              <NativeSelect
                value={policyClientFilter}
                onChange={(e) => setPolicyClientFilter(e.target.value)}
                className="h-8 w-56 text-xs"
              >
                <option value="ALL">All Clients</option>
                {state.clients
                  .filter((c) => !c.isArchived)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.id})
                    </option>
                  ))}
              </NativeSelect>
            </div>
            <div className="text-xs text-slate-500 font-mono-num">
              {filteredPolicies.length} policies · Cover:{' '}
              {formatINRCompact(filteredPolicies.reduce((s, p) => s + p.sumAssured, 0))}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F6F8FC] dark:bg-[#0B1320] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="p-3 text-left">Policy Number</th>
                    <th className="p-3 text-left">Client</th>
                    <th className="p-3 text-left">Insurer &amp; Plan</th>
                    <th className="p-3 text-right">Sum Assured</th>
                    <th className="p-3 text-right">Premium</th>
                    <th className="p-3 text-left">Commencement / Renewal</th>
                    <th className="p-3 text-left">Source</th>
                    <th className="p-3 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPolicies.slice(0, 100).map((pol) => (
                    <tr key={pol.id} className="hover:bg-slate-50/70 dark:hover:bg-[#1A2B44]/40">
                      <td className="p-3 font-mono-num font-semibold text-[#14243A] dark:text-white">
                        {pol.policyNumber}
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/clients/${pol.clientId}`)}
                          className="text-[#2563EB] dark:text-blue-400 hover:underline font-medium text-left cursor-pointer"
                        >
                          {getClientName(pol.clientId)}
                        </button>
                      </td>
                      <td className="p-3">
                        <div className="font-medium text-[#14243A] dark:text-white">{pol.provider}</div>
                        <div className="text-[11px] text-slate-500">
                          {pol.insuranceType} · {pol.planAndTerm}
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono-num">{formatINR(pol.sumAssured)}</td>
                      <td className="p-3 text-right font-mono-num">{formatINR(pol.premiumAmount)}</td>
                      <td className="p-3 font-mono-num text-[11px]">
                        <div>DOC: {formatDateIN(pol.dateOfCommencement)}</div>
                        {pol.renewalDate && <div className="text-slate-500">Ren: {formatDateIN(pol.renewalDate)}</div>}
                      </td>
                      <td className="p-3 text-[11px] text-slate-600 dark:text-slate-300">
                        {pol.sourceOrigin}
                      </td>
                      <td className="p-3">
                        <SemanticStatus
                          label={pol.status}
                          tone={pol.status === 'Active' ? 'green' : pol.status === 'Lapsed' ? 'red' : 'amber'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filteredPolicies.length > 100 && (
              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                Showing first 100 of {filteredPolicies.length} policies. Filter by Client or search by policy number to narrow results.
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 4: Pending Documents */}
        <TabsContent value="documents" className="space-y-3">
          <Card className="overflow-hidden">
            {pendingDocItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                All active insurance proposals have their required documents verified.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingDocItems.map((item) => (
                  <div
                    key={item.proposal.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#14243A] dark:text-white">
                          {item.proposal.personalDetails.fullName || getClientName(item.proposal.clientId)}
                        </span>
                        <span className="text-xs font-mono-num text-[#12A89D]">{item.proposal.id}</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        Pending / Under Review ({item.pendingCount}) · Rejected ({item.rejectedCount}):{' '}
                        <span className="text-slate-700 dark:text-slate-300">
                          {item.categories.slice(0, 6).join(', ')}
                          {item.categories.length > 6 ? ` +${item.categories.length - 6} more` : ''}
                        </span>
                      </div>
                    </div>
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => navigate(`/insurance/proposals/${item.proposal.id}`)}
                    >
                      Open Document Checklist
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 5: Renewals & Follow-ups */}
        <TabsContent value="renewals" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Proposal &amp; Policy Follow-ups (Synced with Task Master)
                </h3>
                <span className="text-xs font-mono-num text-slate-500">{followUps.length} items</span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {followUps.map((fu) => (
                  <div key={fu.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-semibold text-[#14243A] dark:text-white">{fu.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {fu.followUpType} · Due {formatDateIN(fu.dueDate)} ·{' '}
                        {getEmployeeName(fu.assignedToId)}
                        {fu.linkedTaskId ? ` · Task ${fu.linkedTaskId}` : ''}
                      </div>
                      <a
                        href={buildGoogleCalendarUrl({
                          title: fu.title,
                          dateISO: fu.dueDate,
                          details: `iYojana Insurance Follow-up (${fu.proposalId})`,
                        })}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#2563EB] hover:underline pt-0.5"
                      >
                        <CalendarDays className="w-3 h-3" />
                        Google Calendar Reminder
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <SemanticStatus
                        label={fu.status}
                        tone={fu.status === 'Completed' ? 'green' : fu.dueDate < today ? 'red' : 'amber'}
                      />
                      {fu.status !== 'Completed' && !isReviewer && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleCompleteFollowUp(fu)}
                        >
                          Done
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Upcoming Insurance Renewals &amp; Premium Due
                </h3>
                <span className="text-xs font-mono-num text-slate-500">
                  {upcomingRenewals.length} active
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[460px] overflow-y-auto">
                {upcomingRenewals.slice(0, 25).map((pol) => (
                  <div key={pol.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-[#14243A] dark:text-white truncate">
                        {getClientName(pol.clientId)} · {pol.policyNumber}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {pol.provider} · {pol.planName} ·{' '}
                        <span className="font-mono-num">{formatINR(pol.premiumAmount)}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <div className="font-mono-num font-semibold text-[#14243A] dark:text-white">
                        {formatDateIN(pol.renewalDate || '')}
                      </div>
                      {pol.renewalDate && (
                        <a
                          href={buildGoogleCalendarUrl({
                            title: `Insurance Renewal: ${getClientName(pol.clientId)} (${pol.policyNumber})`,
                            dateISO: pol.renewalDate,
                            details: `${pol.provider} · ${pol.planName} · Premium ${formatINR(pol.premiumAmount)}`,
                          })}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-[#2563EB] hover:underline inline-flex items-center gap-1"
                        >
                          Sync Calendar
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 6: Providers, Plans, Legacy Abbreviation Confirmation & Field Mapping */}
        <TabsContent value="config" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Configured Insurance Providers &amp; Product Plans
                </h3>
                {(activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager') && (
                  <Button variant="outline" size="sm" onClick={() => setProviderModalOpen(true)}>
                    <Plus className="w-3.5 h-3.5" />
                    Add Provider
                  </Button>
                )}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {config.providers.map((prov) => (
                  <div key={prov.id} className="py-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#14243A] dark:text-white">{prov.name}</span>
                      <span className="text-[11px] text-[#12A89D] font-medium">
                        {prov.supportedTypes.join(', ')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Plans: {prov.plans.join(' · ') || 'Custom plans allowed'}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-4 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                  Legacy Form Abbreviation Confirmation Register
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Abbreviations from the physical proposal form are preserved verbatim and flagged for Admin confirmation.
                </p>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {config.legacyLabels.map((lbl) => (
                  <div key={lbl.key} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-[#14243A] dark:text-white">
                        {lbl.originalLabel}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        {lbl.confirmedMeaning}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{lbl.notes}</div>
                    </div>
                    <Button
                      variant={lbl.confirmedByAdmin ? 'accent' : 'outline'}
                      size="sm"
                      onClick={() => handleToggleLegacyConfirm(lbl.key)}
                    >
                      {lbl.confirmedByAdmin ? 'Confirmed' : 'Flagged · Confirm'}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-[#14243A] dark:text-white">
                Field-by-Field Mapping Matrix (Physical Proposal Form → Digital Steps → Database → PDF Export)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F6F8FC] dark:bg-[#0B1320] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="p-2.5 text-left">Original Section</th>
                    <th className="p-2.5 text-left">Original Field Label</th>
                    <th className="p-2.5 text-left">Digital Step</th>
                    <th className="p-2.5 text-left">Database Table &amp; Column</th>
                    <th className="p-2.5 text-left">PDF Export Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {INSURANCE_FIELD_MAPPINGS.map((row, idx) => (
                    <tr key={idx}>
                      <td className="p-2.5 font-medium text-[#14243A] dark:text-white">
                        {row.originalSection}
                      </td>
                      <td className="p-2.5">
                        {row.originalFieldLabel}
                        {row.needsAdminConfirmation && (
                          <span className="ml-1.5 text-[10px] text-[#B45309] font-medium">
                            (Legacy Ref)
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 whitespace-nowrap">{row.digitalStep}</td>
                      <td className="p-2.5 font-mono-num text-[11px] text-slate-600 dark:text-slate-300">
                        {row.databaseTable}.{row.databaseColumn}
                      </td>
                      <td className="p-2.5 text-slate-600 dark:text-slate-300">{row.pdfExportTarget}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add Provider Modal */}
      <ModalDialog
        open={providerModalOpen}
        onOpenChange={setProviderModalOpen}
        title="Add Configurable Insurance Provider & Plans"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setProviderModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-provider-form" variant="accent" size="sm">
              Save Provider
            </Button>
          </>
        }
      >
        <form id="add-provider-form" onSubmit={handleAddProvider} className="space-y-3.5">
          <div>
            <FieldLabel required>Insurer / Provider Name</FieldLabel>
            <Input
              value={newProvName}
              onChange={(e) => setNewProvName(e.target.value)}
              placeholder="e.g., Bajaj Allianz Life"
              required
            />
          </div>
          <div>
            <FieldLabel>Supported Insurance Type</FieldLabel>
            <NativeSelect
              value={newProvType}
              onChange={(e) => setNewProvType(e.target.value as InsuranceLineType)}
            >
              <option value="Life Insurance">Life Insurance</option>
              <option value="Health Insurance">Health Insurance</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Product Plans (comma-separated)</FieldLabel>
            <Input
              value={newProvPlans}
              onChange={(e) => setNewProvPlans(e.target.value)}
              placeholder="e.g., eTouch Term, Smart Protect Goal"
            />
          </div>
        </form>
      </ModalDialog>

      {/* PDF Preview / Export Modal */}
      {pdfModalProposal && (
        <InsurancePdfModal
          open={Boolean(pdfModalProposal)}
          onOpenChange={(open) => !open && setPdfModalProposal(null)}
          proposal={pdfModalProposal}
          initialFormat="original"
          initialBlankMode={pdfBlankMode}
        />
      )}
    </div>
  );
}
