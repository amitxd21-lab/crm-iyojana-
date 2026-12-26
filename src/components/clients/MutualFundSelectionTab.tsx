import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Columns2,
  Download,
  FileText,
  Filter,
  History,
  Info,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { Client, FinancialGoal, Investment, Priority } from '@/src/types/crm';
import {
  MF_ASSESSMENT_STATUSES,
  MF_FUND_CATEGORIES,
  MF_INVESTMENT_HORIZONS,
  MF_INVESTMENT_OBJECTIVES,
  MF_INVESTMENT_TYPES,
  MF_RISKOMETER_LEVELS,
  MF_RISK_PROFILES,
  type MFAssessmentStatus,
  type MFCriteriaAssessment,
  type MFFrequency,
  type MFFundCategory,
  type MFIncomeStability,
  type MFInvestmentExperience,
  type MFInvestmentHorizon,
  type MFInvestmentObjective,
  type MFInvestmentType,
  type MFLiquidityRequirement,
  type MFRiskProfile,
  type MFScheme,
  type MFSchemeAumRangeConfig,
  type MFSchemeFilterState,
} from '@/src/types/mutualFund';
import {
  CATEGORY_SUBCATEGORIES,
  buildMfComparisonCsvRows,
  canTransitionMfStatus,
  createEmptyMfSchemeFilters,
  evaluateMfSuitabilityWarnings,
  filterMfSchemes,
  formatSchemeAumCr,
  hasMissingSchemeMetadata,
  isRiskConflict,
  isSchemeDataOutdated,
} from '@/src/lib/mfSelection';
import { downloadMfSelectionPdf } from '@/src/lib/mfSelectionPdf';
import {
  exportToCSV,
  formatDateIN,
  formatDateTimeIN,
  formatINR,
  formatINRCompact,
  getTodayISO_IST,
} from '@/src/lib/formatters';
import { calculateAge } from '@/src/lib/validators';
import { DEFAULT_MF_SCHEME_AUM_RANGES } from '@/src/lib/migrations';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  Textarea,
} from '@/src/components/ui/primitives';
import { cn } from '@/src/lib/utils';

interface MutualFundSelectionTabProps {
  client: Client;
  existingAum: number;
  clientInvestments: Investment[];
  clientGoals: FinancialGoal[];
}

function getStatusBadgeClass(status: MFAssessmentStatus): string {
  switch (status) {
    case 'Investment Completed':
    case 'Client Approved':
      return 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC] dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'Investment Initiated':
    case 'Advisor Review':
    case 'Client Approval Pending':
      return 'bg-[#DBEAFE] text-[#1D4ED8] border-[#93C5FD] dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
    case 'Scheme Shortlisted':
    case 'Criteria Completed':
      return 'bg-[#CCFBF1] text-[#0F766E] border-[#5EEAD4] dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800';
    case 'On Hold':
    case 'Assessment Pending':
      return 'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D] dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'Rejected':
      return 'bg-[#FEE2E2] text-[#B91C1C] border-[#FCA5A5] dark:bg-red-950/60 dark:text-red-300 dark:border-red-800';
  }
}

function buildBlankAssessmentDraft(client: Client, activeEmployeeId: string, today: string): MFCriteriaAssessment {
  const nextFollowUp = (() => {
    const [y, m, d] = today.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + 3)).toISOString().slice(0, 10);
  })();
  const riskProfile: MFRiskProfile = client.financial.riskProfile || 'Not Assessed';
  return {
    id: '',
    clientId: client.id,
    investmentObjective: 'Wealth Creation',
    customObjectiveNote: '',
    riskProfile,
    investmentHorizon: '5–10 years',
    investmentType: 'SIP',
    expectedInvestmentAmount: 500000,
    monthlyInvestmentCapacity: client.financial.monthlyInvestableSurplus || 25000,
    liquidityRequirements: 'Moderate (1–3 Years)',
    investmentExperience: 'Intermediate (1–5 yrs)',
    incomeStability:
      client.professional.occupationType === 'Salaried'
        ? 'High / Stable Salaried'
        : client.professional.occupationType === 'Retired'
        ? 'Retired / Fixed Income'
        : 'Moderate / Variable Business',
    existingFinancialObligations: client.financial.liabilitiesSummary || 'None reported',
    expectedReturnAssumptionPct: 12,
    sipDetails: {
      amount: Math.min(25000, client.financial.monthlyInvestableSurplus || 10000) || 10000,
      frequency: 'Monthly',
      startDate: nextFollowUp,
      durationMonths: 60,
    },
    lumpSumDetails: {
      amount: 500000,
      proposedDate: nextFollowUp,
    },
    swpDetails: {
      withdrawalAmount: 20000,
      frequency: 'Monthly',
      startDate: nextFollowUp,
    },
    stpDetails: {
      sourceSchemeId: 'MFS-112',
      sourceSchemeName: 'SBI Liquid Fund — Regular Growth',
      destinationSchemeId: 'MFS-101',
      destinationSchemeName: 'PPFAS Flexi Cap Fund — Regular Growth',
      transferAmount: 25000,
      frequency: 'Monthly',
    },
    shortlistedSchemeIds: [],
    selectedSchemeId: '',
    selectionRationale: '',
    assignedAdvisorId: client.assignments.primaryRmId || activeEmployeeId,
    advisorRemarks: '',
    clientApprovalStatus: 'Pending',
    approvalStatus: riskProfile === 'Not Assessed' ? 'Assessment Pending' : 'Criteria Completed',
    selectionDate: today,
    nextFollowUpDate: nextFollowUp,
    followUpPriority: 'Medium',
    linkedGoalId: '',
    linkedDocumentRef: '',
    projectedTrailOrFeeNote: '',
    suitabilityWarningsSnapshot: [],
    historyLog: [],
    createdAt: today,
    updatedAt: today,
    createdById: activeEmployeeId,
  };
}

export function MutualFundSelectionTab({
  client,
  existingAum,
  clientInvestments,
  clientGoals,
}: MutualFundSelectionTabProps) {
  const { state, activeActor, authorizedFetch, refreshFromServer, getEmployeeName } = useCRM();
  const today = getTodayISO_IST();
  const clientAge = calculateAge(client.dob, today);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [schemes, setSchemes] = useState<MFScheme[]>([]);
  const [schemeAumRanges, setSchemeAumRanges] = useState<MFSchemeAumRangeConfig[]>(
    state.settings.mfSchemeAumRanges || DEFAULT_MF_SCHEME_AUM_RANGES
  );
  const [assessments, setAssessments] = useState<MFCriteriaAssessment[]>([]);
  const [activeAssessmentId, setActiveAssessmentId] = useState<string>('NEW');
  const [draft, setDraft] = useState<MFCriteriaAssessment>(() =>
    buildBlankAssessmentDraft(client, activeActor.employeeId, today)
  );
  const [criteriaEditable, setCriteriaEditable] = useState<boolean>(true);

  // Scheme Screening Filters (applied on "Search Schemes" or immediately)
  const [filters, setFilters] = useState<MFSchemeFilterState>(createEmptyMfSchemeFilters);
  const [appliedFilters, setAppliedFilters] = useState<MFSchemeFilterState>(createEmptyMfSchemeFilters);
  const [checkedSchemeIds, setCheckedSchemeIds] = useState<string[]>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);

  // Workflow Action Modals
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [approvalAction, setApprovalAction] = useState<'Client Approved' | 'Rejected' | 'On Hold'>('Client Approved');
  const [approvalRemarks, setApprovalRemarks] = useState('');

  const [investModalOpen, setInvestModalOpen] = useState(false);
  const [folioInput, setFolioInput] = useState('');
  const [markInvestCompleted, setMarkInvestCompleted] = useState(false);

  // Scheme AUM Range Config Modal (Admin/Manager)
  const [aumConfigOpen, setAumConfigOpen] = useState(false);
  const [editableRanges, setEditableRanges] = useState<MFSchemeAumRangeConfig[]>([]);

  const isReadOnlyReviewer = activeActor.accessRole === 'Reviewer';
  const canConfigureRanges = activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager';

  const loadData = useCallback(
    async (preferAssessmentId?: string) => {
      setLoading(true);
      try {
        const [catRes, assessRes] = await Promise.all([
          authorizedFetch('/api/mf-selection/catalog'),
          authorizedFetch(`/api/mf-selection/clients/${client.id}/assessments`),
        ]);
        if (catRes.ok) {
          const catData = (await catRes.json()) as {
            schemes: MFScheme[];
            schemeAumRanges: MFSchemeAumRangeConfig[];
          };
          setSchemes(catData.schemes || []);
          if (Array.isArray(catData.schemeAumRanges) && catData.schemeAumRanges.length > 0) {
            setSchemeAumRanges(catData.schemeAumRanges);
          }
        }
        if (assessRes.ok) {
          const assessData = (await assessRes.json()) as { assessments: MFCriteriaAssessment[] };
          const list = assessData.assessments || [];
          setAssessments(list);
          const targetId = preferAssessmentId || (list[0]?.id ?? 'NEW');
          const found = list.find((a) => a.id === targetId);
          if (found) {
            setActiveAssessmentId(found.id);
            setDraft(found);
            setCriteriaEditable(
              found.approvalStatus === 'Assessment Pending' ||
                found.approvalStatus === 'Criteria Completed' ||
                found.approvalStatus === 'Scheme Shortlisted'
            );
          } else {
            setActiveAssessmentId('NEW');
            setDraft(buildBlankAssessmentDraft(client, activeActor.employeeId, today));
            setCriteriaEditable(true);
          }
        }
      } catch {
        toast.error('Failed to load Mutual Fund Selection catalog.');
      } finally {
        setLoading(false);
      }
    },
    [authorizedFetch, client, activeActor.employeeId, today]
  );

  useEffect(() => {
    void loadData();
  }, [client.id]);

  const schemesById = useMemo(() => new Map(schemes.map((s) => [s.id, s])), [schemes]);

  // Dynamic parent-child subcategory list based on selected Fund Category
  const availableSubcategories = useMemo(() => {
    if (filters.category !== 'ALL' && filters.category in CATEGORY_SUBCATEGORIES) {
      return CATEGORY_SUBCATEGORIES[filters.category as MFFundCategory];
    }
    return Array.from(new Set(schemes.map((s) => s.subcategory))).sort();
  }, [filters.category, schemes]);

  const filteredSchemes = useMemo(
    () => filterMfSchemes(schemes, appliedFilters, schemeAumRanges),
    [schemes, appliedFilters, schemeAumRanges]
  );

  const shortlistedSchemes = useMemo(
    () =>
      draft.shortlistedSchemeIds
        .map((id) => schemesById.get(id))
        .filter((s): s is MFScheme => Boolean(s)),
    [draft.shortlistedSchemeIds, schemesById]
  );

  const selectedScheme = draft.selectedSchemeId ? schemesById.get(draft.selectedSchemeId) : undefined;

  const liveWarnings = useMemo(
    () => evaluateMfSuitabilityWarnings(draft, schemesById, client, today),
    [draft, schemesById, client, today]
  );

  const blockingWarning = liveWarnings.find((w) => w.blocksApproval);

  // Client snapshot facts
  const existingMfHoldings = useMemo(
    () =>
      clientInvestments.filter(
        (i) => i.productCategory === 'Mutual Funds' || i.productCategory === 'SIP'
      ),
    [clientInvestments]
  );
  const dependentFamily = useMemo(
    () => client.familyMembers.filter((f) => f.financiallyDependent),
    [client.familyMembers]
  );

  const handleSelectAssessment = (id: string) => {
    if (id === 'NEW') {
      setActiveAssessmentId('NEW');
      setDraft(buildBlankAssessmentDraft(client, activeActor.employeeId, today));
      setCriteriaEditable(true);
      setCheckedSchemeIds([]);
      return;
    }
    const found = assessments.find((a) => a.id === id);
    if (found) {
      setActiveAssessmentId(found.id);
      setDraft(found);
      setCriteriaEditable(
        found.approvalStatus === 'Assessment Pending' ||
          found.approvalStatus === 'Criteria Completed' ||
          found.approvalStatus === 'Scheme Shortlisted'
      );
      setCheckedSchemeIds([]);
    }
  };

  const handleObjectiveChange = (objective: MFInvestmentObjective) => {
    setDraft((prev) => ({ ...prev, investmentObjective: objective }));
    if (objective === 'Tax Saving') {
      const nextFilters: MFSchemeFilterState = {
        ...filters,
        category: 'ELSS',
        subcategory: 'ELSS Tax Saving (Sec 80C)',
        onlyTaxSavingElss: true,
      };
      setFilters(nextFilters);
      setAppliedFilters(nextFilters);
      toast.info('Tax Saving selected — filtered catalog to Section 80C ELSS (3-year statutory lock-in).');
    }
  };

  const handleCategoryFilterChange = (category: string) => {
    const validSubs =
      category !== 'ALL' && category in CATEGORY_SUBCATEGORIES
        ? CATEGORY_SUBCATEGORIES[category as MFFundCategory]
        : [];
    const nextSub =
      filters.subcategory !== 'ALL' && validSubs.includes(filters.subcategory)
        ? filters.subcategory
        : 'ALL';
    setFilters((prev) => ({ ...prev, category, subcategory: nextSub }));
  };

  const handleSearchSchemes = () => {
    setAppliedFilters({ ...filters });
    const count = filterMfSchemes(schemes, filters, schemeAumRanges).length;
    toast.success(`Screened ${count} Mutual Fund scheme(s) matching criteria.`);
  };

  const handleResetFilters = () => {
    const empty = createEmptyMfSchemeFilters();
    setFilters(empty);
    setAppliedFilters(empty);
    toast.info('Mutual Fund scheme filters reset.');
  };

  const toggleSchemeCheck = (schemeId: string) => {
    setCheckedSchemeIds((prev) =>
      prev.includes(schemeId) ? prev.filter((id) => id !== schemeId) : [...prev, schemeId]
    );
  };

  const handleAddCheckedToShortlist = () => {
    if (checkedSchemeIds.length === 0) {
      toast.error('Select at least one scheme checkbox to add to shortlist.');
      return;
    }
    const merged = Array.from(new Set([...draft.shortlistedSchemeIds, ...checkedSchemeIds]));
    setDraft((prev) => ({
      ...prev,
      shortlistedSchemeIds: merged,
      selectedSchemeId: prev.selectedSchemeId || checkedSchemeIds[0] || '',
    }));
    setCheckedSchemeIds([]);
    toast.success(`Added ${merged.length - draft.shortlistedSchemeIds.length} scheme(s) to shortlist.`);
  };

  const handleToggleSingleShortlist = (schemeId: string) => {
    const exists = draft.shortlistedSchemeIds.includes(schemeId);
    const nextShortlist = exists
      ? draft.shortlistedSchemeIds.filter((id) => id !== schemeId)
      : [...draft.shortlistedSchemeIds, schemeId];
    setDraft((prev) => ({
      ...prev,
      shortlistedSchemeIds: nextShortlist,
      selectedSchemeId:
        exists && prev.selectedSchemeId === schemeId
          ? nextShortlist[0] || ''
          : prev.selectedSchemeId || (!exists ? schemeId : ''),
    }));
  };

  const persistDraftToServer = async (): Promise<MFCriteriaAssessment | null> => {
    setSaving(true);
    try {
      const isCreate = !draft.id || activeAssessmentId === 'NEW';
      const url = isCreate
        ? `/api/mf-selection/clients/${client.id}/assessments`
        : `/api/mf-selection/assessments/${draft.id}`;
      const res = await authorizedFetch(url, {
        method: isCreate ? 'POST' : 'PUT',
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not save Mutual Fund assessment.');
        return null;
      }
      const saved = data.assessment as MFCriteriaAssessment;
      setDraft(saved);
      setActiveAssessmentId(saved.id);
      setAssessments((prev) => {
        const idx = prev.findIndex((a) => a.id === saved.id);
        return idx >= 0 ? prev.map((a) => (a.id === saved.id ? saved : a)) : [saved, ...prev];
      });
      await refreshFromServer();
      return saved;
    } catch {
      toast.error('Network error while saving Mutual Fund assessment.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAssessment = async () => {
    const saved = await persistDraftToServer();
    if (saved) {
      toast.success(`Saved Mutual Fund Selection Assessment ${saved.id} (${saved.approvalStatus}).`);
    }
  };

  const handleSubmitForAdvisorReview = async () => {
    const saved = await persistDraftToServer();
    if (!saved) return;

    const check = canTransitionMfStatus(saved, 'Advisor Review', liveWarnings);
    if (!check.allowed) {
      toast.error(check.reason || 'Suitability check failed.');
      return;
    }

    setSaving(true);
    try {
      const res = await authorizedFetch(`/api/mf-selection/assessments/${saved.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: 'Advisor Review',
          patch: saved,
          remarks: saved.advisorRemarks || 'Submitted for Advisor Review & suitability confirmation.',
          createFollowUpTask: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not submit for Advisor Review.');
        return;
      }
      const updated = data.assessment as MFCriteriaAssessment;
      setDraft(updated);
      setAssessments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setCriteriaEditable(false);
      await refreshFromServer();
      toast.success(
        data.createdTask
          ? `Submitted for Advisor Review and scheduled Follow-up Task ${data.createdTask.id}.`
          : 'Submitted for Advisor Review.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleMoveToClientApprovalPending = async () => {
    const saved = await persistDraftToServer();
    if (!saved) return;
    setSaving(true);
    try {
      const res = await authorizedFetch(`/api/mf-selection/assessments/${saved.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: 'Client Approval Pending',
          patch: saved,
          remarks: 'Advisor review completed; shared comparison sheet for Client Approval.',
          createFollowUpTask: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not move to Client Approval Pending.');
        return;
      }
      const updated = data.assessment as MFCriteriaAssessment;
      setDraft(updated);
      setAssessments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      await refreshFromServer();
      toast.success('Marked as Client Approval Pending.');
    } finally {
      setSaving(false);
    }
  };

  const openApprovalDialog = (mode: 'Client Approved' | 'Rejected' | 'On Hold') => {
    setApprovalAction(mode);
    setApprovalRemarks(
      mode === 'Client Approved'
        ? `Client confirmed selection of ${selectedScheme?.schemeName || 'scheme'} on ${formatDateIN(today)}.`
        : ''
    );
    setApprovalModalOpen(true);
  };

  const handleConfirmApprovalTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await persistDraftToServer();
    if (!saved) return;
    setSaving(true);
    try {
      const res = await authorizedFetch(`/api/mf-selection/assessments/${saved.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({
          toStatus: approvalAction,
          patch: saved,
          remarks: approvalRemarks.trim() || `Recorded ${approvalAction}.`,
          createFollowUpTask: approvalAction === 'On Hold',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || `Could not update status to ${approvalAction}.`);
        return;
      }
      const updated = data.assessment as MFCriteriaAssessment;
      setDraft(updated);
      setAssessments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setApprovalModalOpen(false);
      setCriteriaEditable(false);
      await refreshFromServer();
      toast.success(`Assessment ${updated.id} marked as ${updated.approvalStatus}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenInitiateInvestment = () => {
    if (!draft.id) {
      toast.error('Save and record Client Approval before adding to Investment Master.');
      return;
    }
    setFolioInput(`MF-${draft.id}`);
    setMarkInvestCompleted(false);
    setInvestModalOpen(true);
  };

  const handleConfirmInitiateInvestment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.id) return;
    setSaving(true);
    try {
      const res = await authorizedFetch(`/api/mf-selection/assessments/${draft.id}/initiate-investment`, {
        method: 'POST',
        body: JSON.stringify({
          folioNumber: folioInput.trim(),
          markCompleted: markInvestCompleted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not add investment to Investment Master.');
        return;
      }
      const updated = data.assessment as MFCriteriaAssessment;
      setDraft(updated);
      setAssessments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setInvestModalOpen(false);
      await refreshFromServer();
      toast.success(
        `Added Investment ${data.investment.id} to Investment Master${
          data.createdTask ? ` & created Task ${data.createdTask.id}` : ''
        }.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const targetSchemes = shortlistedSchemes.length > 0 ? shortlistedSchemes : filteredSchemes;
    if (targetSchemes.length === 0) {
      toast.error('No schemes available to export.');
      return;
    }
    const rows = buildMfComparisonCsvRows(targetSchemes, draft, client.fullName);
    const columns = Object.keys(rows[0]).map((key) => ({
      key: key as keyof (typeof rows)[number],
      label: key,
    }));
    exportToCSV(`iyojana_mf_selection_${client.id}_${draft.id || 'draft'}.csv`, rows, columns);
    toast.success(`Exported ${rows.length} scheme comparison row(s) to CSV.`);
  };

  const handleExportPdf = () => {
    const targetSchemes = shortlistedSchemes.length > 0 ? shortlistedSchemes : filteredSchemes.slice(0, 8);
    downloadMfSelectionPdf({
      client,
      existingAum,
      advisorName: getEmployeeName(draft.assignedAdvisorId),
      preparedBy: activeActor.name,
      assessment: draft,
      schemes: targetSchemes,
      warnings: liveWarnings,
    });
    toast.success('Generated Mutual Fund Selection Summary PDF.');
  };

  const openSchemeAumConfigModal = () => {
    setEditableRanges(schemeAumRanges.map((r) => ({ ...r })));
    setAumConfigOpen(true);
  };

  const handleSaveSchemeAumRanges = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authorizedFetch('/api/mf-selection/scheme-aum-ranges', {
        method: 'PUT',
        body: JSON.stringify({ ranges: editableRanges }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not save Scheme AUM ranges.');
        return;
      }
      setSchemeAumRanges(data.schemeAumRanges);
      await refreshFromServer();
      setAumConfigOpen(false);
      toast.success('Updated configurable Scheme AUM screening ranges.');
    } catch {
      toast.error('Network error updating Scheme AUM ranges.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Action & Workflow Bar */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div>
              <div className="text-[11px] uppercase tracking-wider font-semibold text-[#12A89D]">
                Mutual Fund Selection &amp; Suitability Workspace
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <NativeSelect
                  value={activeAssessmentId}
                  onChange={(e) => handleSelectAssessment(e.target.value)}
                  className="h-8 text-xs font-medium min-w-[240px]"
                >
                  <option value="NEW">+ New Mutual Fund Assessment</option>
                  {assessments.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.id} · {a.investmentObjective} ({a.investmentType}) — {a.approvalStatus}
                    </option>
                  ))}
                </NativeSelect>
                <span
                  className={cn(
                    'inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-semibold',
                    getStatusBadgeClass(draft.approvalStatus)
                  )}
                >
                  {draft.approvalStatus}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!isReadOnlyReviewer && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCriteriaEditable((v) => !v)}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {criteriaEditable ? 'Lock Criteria View' : 'Edit Criteria'}
                </Button>
                <Button size="sm" variant="primary" disabled={saving} onClick={handleSaveAssessment}>
                  <Save className="w-3.5 h-3.5" />
                  Save Assessment
                </Button>
                <Button
                  size="sm"
                  variant="accent"
                  disabled={saving || Boolean(blockingWarning)}
                  onClick={handleSubmitForAdvisorReview}
                >
                  <Send className="w-3.5 h-3.5" />
                  Submit for Advisor Review
                </Button>
                {draft.approvalStatus === 'Advisor Review' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={saving || Boolean(blockingWarning)}
                    onClick={handleMoveToClientApprovalPending}
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    Send for Client Approval
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving || Boolean(blockingWarning) || !draft.selectedSchemeId}
                  onClick={() => openApprovalDialog('Client Approved')}
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                  Record Client Approval
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={
                    saving ||
                    Boolean(draft.linkedInvestmentId) ||
                    (draft.approvalStatus !== 'Client Approved' &&
                      draft.approvalStatus !== 'Investment Initiated')
                  }
                  onClick={handleOpenInitiateInvestment}
                >
                  <Plus className="w-3.5 h-3.5" />
                  {draft.linkedInvestmentId ? `Linked (${draft.linkedInvestmentId})` : 'Add to Investment Master'}
                </Button>
              </>
            )}
            <Button size="sm" variant="outline" onClick={handleExportPdf}>
              <FileText className="w-3.5 h-3.5" />
              Export PDF
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          </div>
        </div>

        {/* Workflow Progress Stepper */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
          {MF_ASSESSMENT_STATUSES.slice(0, 8).map((step, idx) => {
            const activeIdx = MF_ASSESSMENT_STATUSES.indexOf(draft.approvalStatus);
            const isCurrent = draft.approvalStatus === step;
            const isDone = activeIdx >= 0 && activeIdx < 8 && idx < activeIdx;
            return (
              <React.Fragment key={step}>
                <span
                  className={cn(
                    'px-2 py-0.5 rounded font-medium border',
                    isCurrent
                      ? 'bg-[#14243A] text-white border-[#14243A] dark:bg-[#12A89D] dark:border-[#12A89D]'
                      : isDone
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
                      : 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:border-slate-800'
                  )}
                >
                  {idx + 1}. {step}
                </span>
                {idx < 7 && <span className="text-slate-300 dark:text-slate-600">→</span>}
              </React.Fragment>
            );
          })}
          {!isReadOnlyReviewer && draft.id && draft.approvalStatus !== 'Investment Completed' && (
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openApprovalDialog('On Hold')}
                className="text-[11px] px-2 py-0.5 rounded border border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 cursor-pointer"
              >
                Put On Hold
              </button>
              <button
                type="button"
                onClick={() => openApprovalDialog('Rejected')}
                className="text-[11px] px-2 py-0.5 rounded border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 cursor-pointer"
              >
                Reject
              </button>
            </div>
          )}
        </div>
      </Card>

      {/* 1. Auto-Populated Client Master Integration Snapshot */}
      <Card className="p-4">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            1. Auto-Retrieved Client Master Snapshot (No Duplicate Entry)
          </h2>
          <span className="text-[11px] text-slate-400">
            Synced live from Client Master · {client.id}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Client ID &amp; Name</div>
            <div className="font-semibold mt-0.5 text-[#14243A] dark:text-white">
              {client.fullName}
            </div>
            <div className="text-[11px] font-mono-num text-slate-500">{client.id}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Age · Classification</div>
            <div className="font-semibold mt-0.5">
              <span className="font-mono-num">{clientAge ?? '—'} yrs</span> · {client.segment}
            </div>
            <div className="text-[11px] text-slate-500">{client.clientType}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Occupation &amp; Annual Income</div>
            <div className="font-semibold mt-0.5">
              {client.professional.occupationType}
            </div>
            <div className="text-[11px] font-mono-num text-slate-500">
              {client.financial.annualIncome
                ? formatINR(client.financial.annualIncome)
                : client.professional.annualIncome
                ? formatINR(client.professional.annualIncome)
                : 'Not specified'}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Existing AUM &amp; RM</div>
            <div className="font-semibold font-mono-num mt-0.5 text-[#12A89D]">
              {formatINR(existingAum)}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              RM: {getEmployeeName(client.assignments.primaryRmId)}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">Goals · Holdings · Family</div>
            <div className="font-semibold font-mono-num mt-0.5">
              {clientGoals.length} Goals · {clientInvestments.length} Holdings ({existingMfHoldings.length} MF)
            </div>
            <div className="text-[11px] text-slate-500">
              {client.familyMembers.length} Family ({dependentFamily.length} Dependents) · {client.nominees.length} Nominees
            </div>
          </div>
        </div>
        {clientGoals.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 font-medium">Financial Goals:</span>
            {clientGoals.map((g) => (
              <span
                key={g.id}
                className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono-num"
              >
                {g.goalName} ({formatINRCompact(g.targetAmount)} · {formatDateIN(g.targetDate)})
              </span>
            ))}
          </div>
        )}
      </Card>

      {/* Suitability Warnings & Compliance Banner */}
      {liveWarnings.length > 0 && (
        <Card className="p-3.5 border-amber-200 dark:border-amber-900/70 bg-amber-50/50 dark:bg-amber-950/20 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4" />
              Suitability, Eligibility &amp; Data Verification Alerts ({liveWarnings.length})
            </div>
            <span className="text-[11px] text-amber-700 dark:text-amber-400">
              Never auto-approved by AUM, age, or historical returns
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {liveWarnings.map((w) => (
              <div
                key={w.id}
                className={cn(
                  'p-2.5 rounded-lg border text-xs flex items-start gap-2',
                  w.severity === 'error'
                    ? 'bg-red-50/90 border-red-200 text-red-900 dark:bg-red-950/40 dark:border-red-900 dark:text-red-200'
                    : w.severity === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
                    : 'bg-blue-50/80 border-blue-200 text-blue-900 dark:bg-blue-950/40 dark:border-blue-900 dark:text-blue-200'
                )}
              >
                {w.severity === 'info' ? (
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-semibold">
                    {w.title}
                    {w.blocksApproval && (
                      <span className="ml-1.5 text-[10px] uppercase px-1.5 py-0.5 rounded bg-red-600 text-white">
                        Blocks Approval
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] opacity-90">{w.message}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 2. Client Investment Criteria + Conditional Type Details */}
      <Card className="p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold font-display">
            2. Client Investment Criteria &amp; Conditional Mode Parameters
          </h2>
          {!criteriaEditable && (
            <span className="text-[11px] text-slate-500">
              Locked for review · Click &ldquo;Edit Criteria&rdquo; above to modify
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <FieldLabel required>Investment Objective</FieldLabel>
            <NativeSelect
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.investmentObjective}
              onChange={(e) => handleObjectiveChange(e.target.value as MFInvestmentObjective)}
            >
              {MF_INVESTMENT_OBJECTIVES.map((obj) => (
                <option key={obj} value={obj}>
                  {obj}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel required>Risk Profile</FieldLabel>
            <NativeSelect
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.riskProfile}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, riskProfile: e.target.value as MFRiskProfile }))
              }
            >
              {MF_RISK_PROFILES.map((rp) => (
                <option key={rp} value={rp}>
                  {rp}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel required>Investment Horizon</FieldLabel>
            <NativeSelect
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.investmentHorizon}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  investmentHorizon: e.target.value as MFInvestmentHorizon,
                }))
              }
            >
              {MF_INVESTMENT_HORIZONS.map((hz) => (
                <option key={hz} value={hz}>
                  {hz}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel required>Investment Type</FieldLabel>
            <NativeSelect
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.investmentType}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  investmentType: e.target.value as MFInvestmentType,
                }))
              }
            >
              {MF_INVESTMENT_TYPES.map((tp) => (
                <option key={tp} value={tp}>
                  {tp}
                </option>
              ))}
            </NativeSelect>
          </div>

          {draft.investmentObjective === 'Other' && (
            <div className="sm:col-span-2">
              <FieldLabel required>Specify Other Investment Objective</FieldLabel>
              <Input
                disabled={!criteriaEditable || isReadOnlyReviewer}
                value={draft.customObjectiveNote || ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, customObjectiveNote: e.target.value }))
                }
                placeholder="e.g., Foreign travel corpus or business liquidity buffer"
              />
            </div>
          )}

          <div>
            <FieldLabel>Expected Investment Amount (₹)</FieldLabel>
            <Input
              type="number"
              min={0}
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.expectedInvestmentAmount}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  expectedInvestmentAmount: Math.max(0, Number(e.target.value) || 0),
                }))
              }
            />
          </div>
          <div>
            <FieldLabel>Monthly Investment Capacity (₹)</FieldLabel>
            <Input
              type="number"
              min={0}
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.monthlyInvestmentCapacity}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  monthlyInvestmentCapacity: Math.max(0, Number(e.target.value) || 0),
                }))
              }
            />
          </div>
          <div>
            <FieldLabel>Liquidity Requirements</FieldLabel>
            <NativeSelect
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.liquidityRequirements}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  liquidityRequirements: e.target.value as MFLiquidityRequirement,
                }))
              }
            >
              <option value="High (T+1 / Instant)">High (T+1 / Instant)</option>
              <option value="Moderate (1–3 Years)">Moderate (1–3 Years)</option>
              <option value="Low (Long-Term Lock-in OK)">Low (Long-Term Lock-in OK)</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Investment Experience</FieldLabel>
            <NativeSelect
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.investmentExperience}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  investmentExperience: e.target.value as MFInvestmentExperience,
                }))
              }
            >
              <option value="Beginner (< 1 yr)">Beginner (&lt; 1 yr)</option>
              <option value="Intermediate (1–5 yrs)">Intermediate (1–5 yrs)</option>
              <option value="Experienced (5+ yrs)">Experienced (5+ yrs)</option>
            </NativeSelect>
          </div>

          <div>
            <FieldLabel>Income Stability</FieldLabel>
            <NativeSelect
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.incomeStability}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  incomeStability: e.target.value as MFIncomeStability,
                }))
              }
            >
              <option value="High / Stable Salaried">High / Stable Salaried</option>
              <option value="Moderate / Variable Business">Moderate / Variable Business</option>
              <option value="Retired / Fixed Income">Retired / Fixed Income</option>
              <option value="Irregular">Irregular</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Existing Financial Obligations</FieldLabel>
            <Input
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.existingFinancialObligations}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, existingFinancialObligations: e.target.value }))
              }
              placeholder="e.g., Home loan EMI ₹45k/mo, Education loan"
            />
          </div>
          <div>
            <FieldLabel>Expected Return Assumption (% p.a. — Non-Guaranteed)</FieldLabel>
            <Input
              type="number"
              step="0.5"
              min={0}
              max={30}
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.expectedReturnAssumptionPct}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  expectedReturnAssumptionPct: Number(e.target.value) || 0,
                }))
              }
            />
            <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
              Planning illustration only — strictly non-guaranteed &amp; subject to market risk.
            </div>
          </div>
          <div>
            <FieldLabel>Linked Financial Goal (Optional)</FieldLabel>
            <NativeSelect
              disabled={!criteriaEditable || isReadOnlyReviewer}
              value={draft.linkedGoalId || ''}
              onChange={(e) => setDraft((prev) => ({ ...prev, linkedGoalId: e.target.value }))}
            >
              <option value="">— No specific goal linked —</option>
              {clientGoals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.goalName} ({formatINRCompact(g.targetAmount)})
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        {/* Conditional Investment Type Block */}
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800">
          <div className="text-xs font-semibold text-[#14243A] dark:text-white mb-2.5">
            Conditional Execution Parameters — {draft.investmentType}
          </div>
          {draft.investmentType === 'SIP' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <FieldLabel required>SIP Amount (₹)</FieldLabel>
                <Input
                  type="number"
                  min={100}
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.sipDetails?.amount ?? 10000}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      sipDetails: {
                        amount: Math.max(0, Number(e.target.value) || 0),
                        frequency: prev.sipDetails?.frequency || 'Monthly',
                        startDate: prev.sipDetails?.startDate || today,
                        durationMonths: prev.sipDetails?.durationMonths || 60,
                      },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel required>Frequency</FieldLabel>
                <NativeSelect
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.sipDetails?.frequency || 'Monthly'}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      sipDetails: {
                        amount: prev.sipDetails?.amount ?? 10000,
                        frequency: e.target.value as MFFrequency,
                        startDate: prev.sipDetails?.startDate || today,
                        durationMonths: prev.sipDetails?.durationMonths || 60,
                      },
                    }))
                  }
                >
                  <option value="Monthly">Monthly</option>
                  <option value="Quarterly">Quarterly</option>
                  <option value="Weekly">Weekly</option>
                </NativeSelect>
              </div>
              <div>
                <FieldLabel required>SIP Start Date</FieldLabel>
                <Input
                  type="date"
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.sipDetails?.startDate || today}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      sipDetails: {
                        amount: prev.sipDetails?.amount ?? 10000,
                        frequency: prev.sipDetails?.frequency || 'Monthly',
                        startDate: e.target.value,
                        durationMonths: prev.sipDetails?.durationMonths || 60,
                      },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel required>Duration (Months)</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.sipDetails?.durationMonths ?? 60}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      sipDetails: {
                        amount: prev.sipDetails?.amount ?? 10000,
                        frequency: prev.sipDetails?.frequency || 'Monthly',
                        startDate: prev.sipDetails?.startDate || today,
                        durationMonths: Math.max(1, Number(e.target.value) || 12),
                      },
                    }))
                  }
                />
              </div>
            </div>
          )}

          {draft.investmentType === 'Lump Sum' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <FieldLabel required>Lump Sum Investment Amount (₹)</FieldLabel>
                <Input
                  type="number"
                  min={100}
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.lumpSumDetails?.amount ?? 500000}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      lumpSumDetails: {
                        amount: Math.max(0, Number(e.target.value) || 0),
                        proposedDate: prev.lumpSumDetails?.proposedDate || today,
                      },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel required>Proposed Investment Date</FieldLabel>
                <Input
                  type="date"
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.lumpSumDetails?.proposedDate || today}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      lumpSumDetails: {
                        amount: prev.lumpSumDetails?.amount ?? 500000,
                        proposedDate: e.target.value,
                      },
                    }))
                  }
                />
              </div>
            </div>
          )}

          {draft.investmentType === 'SWP' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <FieldLabel required>SWP Withdrawal Amount (₹)</FieldLabel>
                <Input
                  type="number"
                  min={500}
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.swpDetails?.withdrawalAmount ?? 20000}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      swpDetails: {
                        withdrawalAmount: Math.max(0, Number(e.target.value) || 0),
                        frequency: prev.swpDetails?.frequency || 'Monthly',
                        startDate: prev.swpDetails?.startDate || today,
                      },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel required>Withdrawal Frequency</FieldLabel>
                <NativeSelect
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.swpDetails?.frequency || 'Monthly'}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      swpDetails: {
                        withdrawalAmount: prev.swpDetails?.withdrawalAmount ?? 20000,
                        frequency: e.target.value as MFFrequency,
                        startDate: prev.swpDetails?.startDate || today,
                      },
                    }))
                  }
                >
                  <option value="Monthly">Monthly</option>
                  <option value="Quarterly">Quarterly</option>
                  <option value="Weekly">Weekly</option>
                </NativeSelect>
              </div>
              <div>
                <FieldLabel required>SWP Start Date</FieldLabel>
                <Input
                  type="date"
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.swpDetails?.startDate || today}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      swpDetails: {
                        withdrawalAmount: prev.swpDetails?.withdrawalAmount ?? 20000,
                        frequency: prev.swpDetails?.frequency || 'Monthly',
                        startDate: e.target.value,
                      },
                    }))
                  }
                />
              </div>
            </div>
          )}

          {draft.investmentType === 'STP' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <FieldLabel required>Source Scheme (Transfer From)</FieldLabel>
                <NativeSelect
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.stpDetails?.sourceSchemeId || ''}
                  onChange={(e) => {
                    const sc = schemesById.get(e.target.value);
                    setDraft((prev) => ({
                      ...prev,
                      stpDetails: {
                        sourceSchemeId: e.target.value,
                        sourceSchemeName: sc?.schemeName || e.target.value,
                        destinationSchemeId: prev.stpDetails?.destinationSchemeId || '',
                        destinationSchemeName: prev.stpDetails?.destinationSchemeName || '',
                        transferAmount: prev.stpDetails?.transferAmount ?? 25000,
                        frequency: prev.stpDetails?.frequency || 'Monthly',
                      },
                    }));
                  }}
                >
                  <option value="">Select source scheme</option>
                  {schemes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.schemeName} ({s.category})
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <FieldLabel required>Destination Scheme (Transfer To)</FieldLabel>
                <NativeSelect
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.stpDetails?.destinationSchemeId || ''}
                  onChange={(e) => {
                    const sc = schemesById.get(e.target.value);
                    setDraft((prev) => ({
                      ...prev,
                      stpDetails: {
                        sourceSchemeId: prev.stpDetails?.sourceSchemeId || '',
                        sourceSchemeName: prev.stpDetails?.sourceSchemeName || '',
                        destinationSchemeId: e.target.value,
                        destinationSchemeName: sc?.schemeName || e.target.value,
                        transferAmount: prev.stpDetails?.transferAmount ?? 25000,
                        frequency: prev.stpDetails?.frequency || 'Monthly',
                      },
                    }));
                  }}
                >
                  <option value="">Select destination scheme</option>
                  {schemes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.schemeName} ({s.category})
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <FieldLabel required>Transfer Amount (₹)</FieldLabel>
                <Input
                  type="number"
                  min={500}
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.stpDetails?.transferAmount ?? 25000}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      stpDetails: {
                        sourceSchemeId: prev.stpDetails?.sourceSchemeId || '',
                        sourceSchemeName: prev.stpDetails?.sourceSchemeName || '',
                        destinationSchemeId: prev.stpDetails?.destinationSchemeId || '',
                        destinationSchemeName: prev.stpDetails?.destinationSchemeName || '',
                        transferAmount: Math.max(0, Number(e.target.value) || 0),
                        frequency: prev.stpDetails?.frequency || 'Monthly',
                      },
                    }))
                  }
                />
              </div>
              <div>
                <FieldLabel required>Transfer Frequency</FieldLabel>
                <NativeSelect
                  disabled={!criteriaEditable || isReadOnlyReviewer}
                  value={draft.stpDetails?.frequency || 'Monthly'}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      stpDetails: {
                        sourceSchemeId: prev.stpDetails?.sourceSchemeId || '',
                        sourceSchemeName: prev.stpDetails?.sourceSchemeName || '',
                        destinationSchemeId: prev.stpDetails?.destinationSchemeId || '',
                        destinationSchemeName: prev.stpDetails?.destinationSchemeName || '',
                        transferAmount: prev.stpDetails?.transferAmount ?? 25000,
                        frequency: e.target.value as MFFrequency,
                      },
                    }))
                  }
                >
                  <option value="Monthly">Monthly</option>
                  <option value="Quarterly">Quarterly</option>
                  <option value="Weekly">Weekly</option>
                </NativeSelect>
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* 3. Mutual Fund Selection Filters & Scheme Catalog */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold font-display flex items-center gap-2">
              <Filter className="w-4 h-4 text-[#12A89D]" />
              3. Mutual Fund Scheme Screening &amp; Shortlisting
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Verified demonstration scheme catalog (no live NAV feeds). Historical returns are strictly non-guaranteed, and Scheme AUM ranges act as screening filters only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {canConfigureRanges && (
              <Button size="sm" variant="outline" onClick={openSchemeAumConfigModal}>
                <Sliders className="w-3.5 h-3.5" />
                Configure Scheme AUM Ranges
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={handleResetFilters}>
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </Button>
            <Button size="sm" variant="primary" onClick={handleSearchSchemes}>
              <Search className="w-3.5 h-3.5" />
              Search Schemes
            </Button>
          </div>
        </div>

        {/* 15+ Filter Inputs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div>
            <FieldLabel>AMC Name</FieldLabel>
            <Input
              value={filters.amcName}
              onChange={(e) => setFilters((p) => ({ ...p, amcName: e.target.value }))}
              placeholder="e.g., HDFC, PPFAS, SBI"
            />
          </div>
          <div>
            <FieldLabel>Scheme Name</FieldLabel>
            <Input
              value={filters.schemeName}
              onChange={(e) => setFilters((p) => ({ ...p, schemeName: e.target.value }))}
              placeholder="Search scheme..."
            />
          </div>
          <div>
            <FieldLabel>Fund Category</FieldLabel>
            <NativeSelect
              value={filters.category}
              onChange={(e) => handleCategoryFilterChange(e.target.value)}
            >
              <option value="ALL">All Approved Categories</option>
              {MF_FUND_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Fund Subcategory</FieldLabel>
            <NativeSelect
              value={filters.subcategory}
              onChange={(e) => setFilters((p) => ({ ...p, subcategory: e.target.value }))}
            >
              <option value="ALL">All Subcategories</option>
              {availableSubcategories.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Scheme AUM Range (Screening Only)</FieldLabel>
            <NativeSelect
              value={filters.schemeAumRangeId}
              onChange={(e) => setFilters((p) => ({ ...p, schemeAumRangeId: e.target.value }))}
            >
              <option value="ALL">All Scheme AUM Sizes</option>
              {schemeAumRanges.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
              <option value="CUSTOM">Custom Scheme AUM Range (₹ Cr)</option>
            </NativeSelect>
          </div>

          {filters.schemeAumRangeId === 'CUSTOM' && (
            <>
              <div>
                <FieldLabel>Custom Min Scheme AUM (₹ Cr)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  value={filters.customAumMinCr}
                  onChange={(e) => setFilters((p) => ({ ...p, customAumMinCr: e.target.value }))}
                  placeholder="e.g., 500"
                />
              </div>
              <div>
                <FieldLabel>Custom Max Scheme AUM (₹ Cr)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  value={filters.customAumMaxCr}
                  onChange={(e) => setFilters((p) => ({ ...p, customAumMaxCr: e.target.value }))}
                  placeholder="e.g., 10000"
                />
              </div>
            </>
          )}

          <div>
            <FieldLabel>Riskometer</FieldLabel>
            <NativeSelect
              value={filters.riskometer}
              onChange={(e) => setFilters((p) => ({ ...p, riskometer: e.target.value }))}
            >
              <option value="ALL">All Riskometer Levels</option>
              {MF_RISKOMETER_LEVELS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Max Expense Ratio (%)</FieldLabel>
            <Input
              type="number"
              step="0.05"
              min={0}
              value={filters.expenseRatioMax}
              onChange={(e) => setFilters((p) => ({ ...p, expenseRatioMax: e.target.value }))}
              placeholder="e.g., 1.50"
            />
          </div>
          <div>
            <FieldLabel>Min Hist. Return 1Y / 3Y / 5Y (%)</FieldLabel>
            <div className="grid grid-cols-3 gap-1">
              <Input
                type="number"
                step="0.5"
                value={filters.minReturn1Y}
                onChange={(e) => setFilters((p) => ({ ...p, minReturn1Y: e.target.value }))}
                placeholder="1Y"
                title="Min 1Y Historical Return % (Non-Guaranteed)"
              />
              <Input
                type="number"
                step="0.5"
                value={filters.minReturn3Y}
                onChange={(e) => setFilters((p) => ({ ...p, minReturn3Y: e.target.value }))}
                placeholder="3Y"
                title="Min 3Y Historical CAGR % (Non-Guaranteed)"
              />
              <Input
                type="number"
                step="0.5"
                value={filters.minReturn5Y}
                onChange={(e) => setFilters((p) => ({ ...p, minReturn5Y: e.target.value }))}
                placeholder="5Y"
                title="Min 5Y Historical CAGR % (Non-Guaranteed)"
              />
            </div>
          </div>
          <div>
            <FieldLabel>Max Min-SIP (₹) / Max Min-Lump (₹)</FieldLabel>
            <div className="grid grid-cols-2 gap-1">
              <Input
                type="number"
                min={0}
                value={filters.maxMinSip}
                onChange={(e) => setFilters((p) => ({ ...p, maxMinSip: e.target.value }))}
                placeholder="SIP ≤"
              />
              <Input
                type="number"
                min={0}
                value={filters.maxMinLumpSum}
                onChange={(e) => setFilters((p) => ({ ...p, maxMinLumpSum: e.target.value }))}
                placeholder="Lump ≤"
              />
            </div>
          </div>
          <div>
            <FieldLabel>Benchmark</FieldLabel>
            <Input
              value={filters.benchmark}
              onChange={(e) => setFilters((p) => ({ ...p, benchmark: e.target.value }))}
              placeholder="e.g., NIFTY 500"
            />
          </div>
          <div>
            <FieldLabel>Exit Load</FieldLabel>
            <NativeSelect
              value={filters.exitLoadFilter}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  exitLoadFilter: e.target.value as MFSchemeFilterState['exitLoadFilter'],
                }))
              }
            >
              <option value="ALL">Any Exit Load</option>
              <option value="NO_EXIT_LOAD">Nil Exit Load Only</option>
              <option value="HAS_EXIT_LOAD">Has Exit Load</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Lock-in Period</FieldLabel>
            <NativeSelect
              value={filters.lockInFilter}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  lockInFilter: e.target.value as MFSchemeFilterState['lockInFilter'],
                }))
              }
            >
              <option value="ALL">Any Lock-in</option>
              <option value="NO_LOCKIN">No Lock-in</option>
              <option value="ELSS_3YR">3 Years (ELSS Sec 80C)</option>
              <option value="OTHER_LOCKIN">Other Lock-in</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Plan Type</FieldLabel>
            <NativeSelect
              value={filters.planType}
              onChange={(e) =>
                setFilters((p) => ({ ...p, planType: e.target.value as MFSchemeFilterState['planType'] }))
              }
            >
              <option value="ALL">Direct &amp; Regular</option>
              <option value="Regular">Regular</option>
              <option value="Direct">Direct</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Option</FieldLabel>
            <NativeSelect
              value={filters.optionType}
              onChange={(e) =>
                setFilters((p) => ({
                  ...p,
                  optionType: e.target.value as MFSchemeFilterState['optionType'],
                }))
              }
            >
              <option value="ALL">Growth &amp; IDCW</option>
              <option value="Growth">Growth</option>
              <option value="IDCW">IDCW</option>
            </NativeSelect>
          </div>
          <div className="flex items-end pb-1.5">
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={filters.onlyTaxSavingElss}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, onlyTaxSavingElss: e.target.checked }))
                }
                className="rounded border-slate-300 text-[#12A89D]"
              />
              <span>ELSS Sec 80C Only</span>
            </label>
          </div>
        </div>

        {/* Action Toolbar above Scheme Results Table */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="text-xs text-slate-500">
            Showing <span className="font-semibold text-[#14243A] dark:text-white">{filteredSchemes.length}</span>{' '}
            of {schemes.length} verified schemes ·{' '}
            <span className="font-semibold text-[#12A89D]">{draft.shortlistedSchemeIds.length} shortlisted</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isReadOnlyReviewer && (
              <Button
                size="sm"
                variant="accent"
                disabled={checkedSchemeIds.length === 0}
                onClick={handleAddCheckedToShortlist}
              >
                <Plus className="w-3.5 h-3.5" />
                Add to Shortlist ({checkedSchemeIds.length})
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={shortlistedSchemes.length === 0 && checkedSchemeIds.length === 0}
              onClick={() => setCompareModalOpen(true)}
            >
              <Columns2 className="w-3.5 h-3.5" />
              Compare Schemes ({shortlistedSchemes.length || checkedSchemeIds.length})
            </Button>
          </div>
        </div>

        {/* Scheme Search Results Table */}
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-[#0F1929] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <th className="py-2 px-2.5 text-left w-8">Sel</th>
                <th className="py-2 px-2.5 text-left">Scheme Name &amp; AMC</th>
                <th className="py-2 px-2.5 text-left">Category / Subcategory</th>
                <th className="py-2 px-2.5 text-right">Scheme AUM</th>
                <th className="py-2 px-2.5 text-left">Riskometer</th>
                <th className="py-2 px-2.5 text-right">Exp. Ratio</th>
                <th className="py-2 px-2.5 text-right">Hist. 1Y / 3Y / 5Y*</th>
                <th className="py-2 px-2.5 text-right">Min SIP / Lump</th>
                <th className="py-2 px-2.5 text-left">Plan / Option</th>
                <th className="py-2 px-2.5 text-left">Source &amp; Updated</th>
                <th className="py-2 px-2.5 text-right">Shortlist</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-6 text-center text-slate-500">
                    Loading verified Mutual Fund catalog...
                  </td>
                </tr>
              ) : filteredSchemes.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-6 text-center text-slate-500">
                    No Mutual Fund schemes match the current filters. Try clicking &ldquo;Reset Filters&rdquo;.
                  </td>
                </tr>
              ) : (
                filteredSchemes.map((s) => {
                  const isShortlisted = draft.shortlistedSchemeIds.includes(s.id);
                  const isPrimary = draft.selectedSchemeId === s.id;
                  const outdated = isSchemeDataOutdated(s.lastUpdatedDate, today, 90) || hasMissingSchemeMetadata(s);
                  const riskClash =
                    draft.riskProfile !== 'Not Assessed' && isRiskConflict(draft.riskProfile, s.riskometer);

                  return (
                    <tr
                      key={s.id}
                      className={cn(
                        'hover:bg-slate-50/80 dark:hover:bg-[#17263D]/60',
                        isPrimary && 'bg-teal-50/40 dark:bg-teal-950/20'
                      )}
                    >
                      <td className="py-2 px-2.5">
                        <input
                          type="checkbox"
                          checked={checkedSchemeIds.includes(s.id)}
                          onChange={() => toggleSchemeCheck(s.id)}
                          aria-label={`Select ${s.schemeName}`}
                          className="rounded border-slate-300 text-[#12A89D]"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <div className="font-semibold text-[#14243A] dark:text-white flex items-center gap-1.5 flex-wrap">
                          <span>{s.schemeName}</span>
                          {s.taxBenefit80C && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                              Sec 80C · 3Y Lock-in
                            </span>
                          )}
                          {isPrimary && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#12A89D] text-white font-semibold">
                              Primary Selected
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s.amcName} · Bench: {s.benchmark}
                        </div>
                      </td>
                      <td className="py-2 px-2.5">
                        <div className="font-medium">{s.category}</div>
                        <div className="text-[11px] text-slate-500">{s.subcategory}</div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono-num">
                        {formatSchemeAumCr(s.schemeAumCr)}
                      </td>
                      <td className="py-2 px-2.5">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border',
                            riskClash
                              ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                              : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                          )}
                        >
                          {riskClash && <AlertTriangle className="w-3 h-3" />}
                          {s.riskometer}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono-num">
                        {s.expenseRatioPct !== null ? `${s.expenseRatioPct.toFixed(2)}%` : 'N/A'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono-num">
                        {s.return1Y !== null ? `${s.return1Y}%` : 'N/A'} /{' '}
                        {s.return3Y !== null ? `${s.return3Y}%` : 'N/A'} /{' '}
                        {s.return5Y !== null ? `${s.return5Y}%` : 'N/A'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono-num">
                        <div>{formatINR(s.minSipAmount)}</div>
                        <div className="text-[10px] text-slate-500">{formatINR(s.minLumpSumAmount)}</div>
                      </td>
                      <td className="py-2 px-2.5">
                        <div>{s.planType}</div>
                        <div className="text-[11px] text-slate-500">{s.optionType}</div>
                      </td>
                      <td className="py-2 px-2.5">
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[150px]" title={s.verifiedSource}>
                          {s.verifiedSource}
                        </div>
                        <div
                          className={cn(
                            'text-[10px] font-mono-num',
                            outdated ? 'text-amber-600 font-semibold' : 'text-slate-500'
                          )}
                        >
                          {formatDateIN(s.lastUpdatedDate)} {outdated ? '(Verify)' : ''}
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right">
                        {!isReadOnlyReviewer && (
                          <Button
                            size="sm"
                            variant={isShortlisted ? 'secondary' : 'outline'}
                            onClick={() => handleToggleSingleShortlist(s.id)}
                          >
                            {isShortlisted ? 'Shortlisted' : 'Shortlist'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="text-[11px] text-slate-500">
          *Historical 1Y/3Y/5Y figures shown above are historical catalog benchmarks and are not indicative or guaranteed future returns. Mutual Fund investments are subject to market risks.
        </div>
      </Card>

      {/* 4. Shortlisted Side-by-Side Comparison + Selection, Rationale & Approval Tracking */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="p-4 lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold font-display">
              4. Shortlisted Schemes &amp; Side-by-Side Comparison ({shortlistedSchemes.length})
            </h2>
            {shortlistedSchemes.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => setCompareModalOpen(true)}>
                <Columns2 className="w-3.5 h-3.5" />
                Full Side-by-Side View
              </Button>
            )}
          </div>

          {shortlistedSchemes.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
              No schemes shortlisted yet. Check schemes in Section 3 and click &ldquo;Add to Shortlist&rdquo;.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-[#0F1929] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                    <th className="py-2 px-2.5 text-left">Primary</th>
                    <th className="py-2 px-2.5 text-left">Scheme / AMC</th>
                    <th className="py-2 px-2.5 text-left">Category &amp; Risk</th>
                    <th className="py-2 px-2.5 text-right">AUM / Exp.</th>
                    <th className="py-2 px-2.5 text-right">Hist. 1Y/3Y/5Y*</th>
                    <th className="py-2 px-2.5 text-left">Exit Load / Min</th>
                    <th className="py-2 px-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {shortlistedSchemes.map((s) => {
                    const isSelected = draft.selectedSchemeId === s.id;
                    return (
                      <tr
                        key={s.id}
                        className={cn(isSelected && 'bg-teal-50/40 dark:bg-teal-950/20')}
                      >
                        <td className="py-2 px-2.5">
                          <input
                            type="radio"
                            name="primarySelectedScheme"
                            disabled={isReadOnlyReviewer}
                            checked={isSelected}
                            onChange={() =>
                              setDraft((prev) => ({ ...prev, selectedSchemeId: s.id }))
                            }
                            aria-label={`Select primary ${s.schemeName}`}
                          />
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-semibold text-[#14243A] dark:text-white">
                            {s.schemeName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {s.amcName} · {s.benchmark}
                          </div>
                        </td>
                        <td className="py-2 px-2.5">
                          <div>{s.category}</div>
                          <div className="text-[11px] text-slate-500">{s.riskometer}</div>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono-num">
                          <div>{formatSchemeAumCr(s.schemeAumCr)}</div>
                          <div className="text-[11px] text-slate-500">
                            {s.expenseRatioPct !== null ? `${s.expenseRatioPct}%` : 'N/A'}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono-num">
                          {s.return1Y ?? 'N/A'}% / {s.return3Y ?? 'N/A'}% / {s.return5Y ?? 'N/A'}%
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="text-[11px]">{s.exitLoad}</div>
                          <div className="text-[10px] font-mono-num text-slate-500">
                            SIP {formatINR(s.minSipAmount)} · Lump {formatINR(s.minLumpSumAmount)}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          {!isReadOnlyReviewer && (
                            <button
                              type="button"
                              onClick={() => handleToggleSingleShortlist(s.id)}
                              className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                              title="Remove from shortlist"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Audit & Revision History */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#14243A] dark:text-white mb-2">
              <History className="w-3.5 h-3.5 text-[#12A89D]" />
              Assessment Revision &amp; Approval Audit Trail ({draft.historyLog.length})
            </div>
            {draft.historyLog.length === 0 ? (
              <div className="text-xs text-slate-500">
                Save the assessment to start tracking immutable workflow &amp; approval audit history.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {draft.historyLog.map((h) => (
                  <div
                    key={h.id}
                    className="p-2 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 text-xs flex items-start justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-[#14243A] dark:text-white">
                        {h.action}{' '}
                        <span className="text-[11px] font-normal text-slate-500">
                          ({h.fromStatus} → {h.toStatus})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                        {h.remarks}
                      </div>
                    </div>
                    <div className="text-right text-[10px] text-slate-400 shrink-0 font-mono-num">
                      <div>{h.actorName}</div>
                      <div>{formatDateTimeIN(h.timestamp)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Selection Rationale, Advisor Assignment & CRM Integration Links */}
        <Card className="p-4 lg:col-span-5 space-y-3">
          <h2 className="text-sm font-semibold font-display">
            5. Recommendation Rationale, Approval &amp; CRM Links
          </h2>

          <div className="space-y-3 text-xs">
            <div>
              <FieldLabel required>Selected Primary Scheme</FieldLabel>
              <NativeSelect
                disabled={isReadOnlyReviewer}
                value={draft.selectedSchemeId}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, selectedSchemeId: e.target.value }))
                }
              >
                <option value="">Select primary Mutual Fund scheme</option>
                {shortlistedSchemes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.schemeName} ({s.amcName})
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <FieldLabel required>Selection Rationale &amp; Suitability Notes</FieldLabel>
              <Textarea
                rows={3}
                disabled={isReadOnlyReviewer}
                value={draft.selectionRationale}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, selectionRationale: e.target.value }))
                }
                placeholder="Document asset allocation rationale, horizon alignment, risk suitability, and exit load considerations..."
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <FieldLabel>Assigned Advisor</FieldLabel>
                <NativeSelect
                  disabled={isReadOnlyReviewer}
                  value={draft.assignedAdvisorId}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, assignedAdvisorId: e.target.value }))
                  }
                >
                  {state.employees
                    .filter((e) => e.isActive)
                    .map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.role})
                      </option>
                    ))}
                </NativeSelect>
              </div>
              <div>
                <FieldLabel>Client Approval Status</FieldLabel>
                <div className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F1929] flex items-center justify-between text-xs font-medium">
                  <span>{draft.clientApprovalStatus}</span>
                  {draft.clientApprovalTimestamp && (
                    <span className="text-[10px] text-slate-500 font-mono-num">
                      {formatDateIN(draft.clientApprovalTimestamp.slice(0, 10))}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div>
              <FieldLabel>Advisor Remarks</FieldLabel>
              <Textarea
                rows={2}
                disabled={isReadOnlyReviewer}
                value={draft.advisorRemarks}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, advisorRemarks: e.target.value }))
                }
                placeholder="Compliance remarks, KYC/mandate verification status, or client discussion notes..."
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <FieldLabel>Selection Date</FieldLabel>
                <Input
                  type="date"
                  disabled={isReadOnlyReviewer}
                  value={draft.selectionDate}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, selectionDate: e.target.value }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Next Follow-up Date</FieldLabel>
                <Input
                  type="date"
                  disabled={isReadOnlyReviewer}
                  value={draft.nextFollowUpDate}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, nextFollowUpDate: e.target.value }))
                  }
                />
              </div>
              <div>
                <FieldLabel>Follow-up Priority</FieldLabel>
                <NativeSelect
                  disabled={isReadOnlyReviewer}
                  value={draft.followUpPriority || 'Medium'}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      followUpPriority: e.target.value as Priority,
                    }))
                  }
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </NativeSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <FieldLabel>Linked Mandate / Proposal Document</FieldLabel>
                <NativeSelect
                  disabled={isReadOnlyReviewer}
                  value={draft.linkedDocumentRef || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, linkedDocumentRef: e.target.value }))
                  }
                >
                  <option value="">— Link Client Vault document —</option>
                  {client.documentRecords.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title} ({doc.category})
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div>
                <FieldLabel>Revenue Master Trail / Advisory Note</FieldLabel>
                <Input
                  disabled={isReadOnlyReviewer}
                  value={draft.projectedTrailOrFeeNote || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, projectedTrailOrFeeNote: e.target.value }))
                  }
                  placeholder="e.g., Est. 0.80% p.a. distributor trail"
                />
              </div>
            </div>

            {draft.linkedInvestmentId && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Synced to Investment Master as <strong className="font-mono-num">{draft.linkedInvestmentId}</strong>.
                  Client AUM reflects this holding only from verified Investment Master valuation.
                </span>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Side-by-Side Comparison Modal */}
      <ModalDialog
        open={compareModalOpen}
        onOpenChange={setCompareModalOpen}
        title="Side-by-Side Mutual Fund Scheme Comparison"
        description="Compare shortlisted schemes across AMC, Scheme AUM (screening filter only), Riskometer, Historical Returns (non-guaranteed), Expense Ratio, Exit Load, and verified metadata."
        maxWidth="max-w-6xl"
        footer={
          <>
            <Button variant="outline" onClick={handleExportCsv}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            <Button variant="outline" onClick={handleExportPdf}>
              <FileText className="w-3.5 h-3.5" />
              Export PDF
            </Button>
            <Button variant="primary" onClick={() => setCompareModalOpen(false)}>
              Close
            </Button>
          </>
        }
      >
        {(() => {
          const compareList =
            shortlistedSchemes.length > 0
              ? shortlistedSchemes
              : checkedSchemeIds
                  .map((id) => schemesById.get(id))
                  .filter((s): s is MFScheme => Boolean(s));
          if (compareList.length === 0) {
            return (
              <div className="py-6 text-center text-xs text-slate-500">
                Select or shortlist schemes first to compare side-by-side.
              </div>
            );
          }
          const rows: { label: string; render: (s: MFScheme) => React.ReactNode }[] = [
            { label: 'AMC Name', render: (s) => s.amcName },
            { label: 'Fund Category / Subcategory', render: (s) => `${s.category} · ${s.subcategory}` },
            { label: 'Scheme AUM (Screening Only)', render: (s) => formatSchemeAumCr(s.schemeAumCr) },
            { label: 'Riskometer', render: (s) => s.riskometer },
            {
              label: 'Historical Return 1Y (Non-Guaranteed)',
              render: (s) => (s.return1Y !== null ? `${s.return1Y}%` : 'N/A'),
            },
            {
              label: 'Historical Return 3Y (Non-Guaranteed)',
              render: (s) => (s.return3Y !== null ? `${s.return3Y}%` : 'N/A'),
            },
            {
              label: 'Historical Return 5Y (Non-Guaranteed)',
              render: (s) => (s.return5Y !== null ? `${s.return5Y}%` : 'N/A'),
            },
            {
              label: 'Expense Ratio',
              render: (s) => (s.expenseRatioPct !== null ? `${s.expenseRatioPct.toFixed(2)}%` : 'N/A'),
            },
            {
              label: 'Min Investment (SIP / Lump Sum)',
              render: (s) => `${formatINR(s.minSipAmount)} / ${formatINR(s.minLumpSumAmount)}`,
            },
            { label: 'Plan & Option', render: (s) => `${s.planType} · ${s.optionType}` },
            { label: 'Benchmark', render: (s) => s.benchmark },
            { label: 'Exit Load', render: (s) => s.exitLoad },
            { label: 'Lock-in Period', render: (s) => s.lockInPeriod },
            {
              label: 'Verified Source & Last Updated',
              render: (s) => `${s.verifiedSource} (${formatDateIN(s.lastUpdatedDate)})`,
            },
          ];

          return (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-[#0F1929] border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-3 text-left w-52">Metric</th>
                    {compareList.map((s) => (
                      <th key={s.id} className="py-2.5 px-3 text-left min-w-[200px]">
                        <div className="font-semibold text-[#14243A] dark:text-white">
                          {s.schemeName}
                        </div>
                        {!isReadOnlyReviewer && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                shortlistedSchemeIds: Array.from(
                                  new Set([...prev.shortlistedSchemeIds, s.id])
                                ),
                                selectedSchemeId: s.id,
                              }))
                            }
                            className={cn(
                              'mt-1 text-[11px] px-2 py-0.5 rounded border cursor-pointer',
                              draft.selectedSchemeId === s.id
                                ? 'bg-[#12A89D] text-white border-[#12A89D]'
                                : 'border-slate-300 text-slate-600 hover:bg-white'
                            )}
                          >
                            {draft.selectedSchemeId === s.id ? 'Primary Selected' : 'Set as Primary'}
                          </button>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((row) => (
                    <tr key={row.label}>
                      <td className="py-2 px-3 font-medium text-slate-600 dark:text-slate-300 bg-slate-50/70 dark:bg-[#0F1929]/50">
                        {row.label}
                      </td>
                      {compareList.map((s) => (
                        <td key={s.id} className="py-2 px-3 font-mono-num">
                          {row.render(s)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
      </ModalDialog>

      {/* Client Approval / On Hold / Rejection Modal */}
      <ModalDialog
        open={approvalModalOpen}
        onOpenChange={setApprovalModalOpen}
        title={
          approvalAction === 'Client Approved'
            ? 'Record Client Approval'
            : approvalAction === 'On Hold'
            ? 'Put Assessment On Hold'
            : 'Reject Mutual Fund Proposal'
        }
        description={`Assessment ${draft.id || '(New)'} · Client: ${client.fullName}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmApprovalTransition} className="space-y-4">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 text-xs space-y-1">
            <div>
              <strong>Selected Scheme:</strong> {selectedScheme?.schemeName || 'None'}
            </div>
            <div>
              <strong>Investment Mode:</strong> {draft.investmentType} ·{' '}
              <strong>Risk Profile:</strong> {draft.riskProfile}
            </div>
          </div>
          <div>
            <FieldLabel required>Approval / Decision Remarks</FieldLabel>
            <Textarea
              rows={3}
              required
              value={approvalRemarks}
              onChange={(e) => setApprovalRemarks(e.target.value)}
              placeholder="Record client consent mode (in-person / signed form / email) or reason for hold/rejection..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setApprovalModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={approvalAction === 'Rejected' ? 'danger' : 'primary'}
              disabled={saving}
            >
              Confirm {approvalAction}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Add to Investment Master Modal */}
      <ModalDialog
        open={investModalOpen}
        onOpenChange={setInvestModalOpen}
        title="Add Approved Mutual Fund to Investment Master"
        description="Pre-fills Investment Master from this approved Mutual Fund Selection without re-entry. Updates Client AUM from actual Investment Master holding."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmInitiateInvestment} className="space-y-4">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 text-xs space-y-1">
            <div>
              <strong>Scheme:</strong> {selectedScheme?.schemeName}
            </div>
            <div>
              <strong>AMC:</strong> {selectedScheme?.amcName}
            </div>
            <div>
              <strong>Type:</strong> {draft.investmentType} ·{' '}
              <strong>Amount:</strong>{' '}
              {formatINR(
                (draft.investmentType === 'SIP'
                  ? draft.sipDetails?.amount
                  : draft.investmentType === 'Lump Sum'
                  ? draft.lumpSumDetails?.amount
                  : draft.investmentType === 'SWP'
                  ? draft.swpDetails?.withdrawalAmount
                  : draft.stpDetails?.transferAmount) ?? 0
              )}
            </div>
          </div>
          <div>
            <FieldLabel required>Folio / Order Reference Number</FieldLabel>
            <Input
              required
              value={folioInput}
              onChange={(e) => setFolioInput(e.target.value)}
              placeholder="e.g., FOLIO-883421"
            />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={markInvestCompleted}
              onChange={(e) => setMarkInvestCompleted(e.target.checked)}
              className="rounded border-slate-300 text-[#12A89D]"
            />
            <span>Mark assessment immediately as &ldquo;Investment Completed&rdquo; (otherwise &ldquo;Investment Initiated&rdquo; + creates execution follow-up task)</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setInvestModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              Confirm &amp; Create Investment
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Configurable Scheme AUM Ranges Modal (Admin/Manager) */}
      <ModalDialog
        open={aumConfigOpen}
        onOpenChange={setAumConfigOpen}
        title="Configure Scheme AUM Screening Ranges"
        description="Applies strictly to Mutual Fund Scheme AUM screening filters (separate from individual Client AUM ranges)."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveSchemeAumRanges} className="space-y-3">
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {editableRanges.map((r, idx) => (
              <div
                key={r.id}
                className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs"
              >
                <div className="col-span-5">
                  <Input
                    value={r.label}
                    onChange={(e) =>
                      setEditableRanges((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                      )
                    }
                    placeholder="Label"
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    type="number"
                    min={0}
                    value={r.minCr}
                    onChange={(e) =>
                      setEditableRanges((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, minCr: Math.max(0, Number(e.target.value) || 0) } : item
                        )
                      )
                    }
                    placeholder="Min Cr"
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    type="number"
                    min={0}
                    value={r.maxCr ?? ''}
                    onChange={(e) =>
                      setEditableRanges((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                maxCr: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0),
                              }
                            : item
                        )
                      )
                    }
                    placeholder="Max Cr (blank=∞)"
                  />
                </div>
                <div className="col-span-1 text-right">
                  {editableRanges.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditableRanges((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setEditableRanges((prev) => [
                  ...prev,
                  {
                    id: `MF_CUSTOM_${Date.now()}`,
                    label: 'New Bracket',
                    minCr: 0,
                    maxCr: null,
                  },
                ])
              }
            >
              <Plus className="w-3.5 h-3.5" />
              Add Range
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setAumConfigOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save Ranges
              </Button>
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
