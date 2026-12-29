import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Download,
  Search,
  Eye,
  Pencil,
  Trash2,
  UserCheck,
  ArrowUpDown,
  CheckCircle2,
  Circle,
  AlertCircle,
  MessageSquarePlus,
  Columns3,
  TableProperties,
  Calculator,
  ArrowRight,
  Archive,
  RotateCcw,
  Phone,
  Mail,
  MessageCircle,
  Clock,
  BarChart2,
  ChevronDown,
  ChevronUp,
  Upload,
  UserCog,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  ACTIVE_WORKING_STAGES,
  AccountOpeningStatus,
  ClosureOutcome,
  CommunicationMethod,
  ConversionReadiness,
  DEFAULT_LEAD_SOURCES,
  DocumentStatus,
  FollowUpStatus,
  InsuranceSubCategory,
  KYCStatus,
  Lead,
  LeadStatus,
  MaritalStatus,
  MeetingStatus,
  Priority,
  PRODUCT_CATEGORIES,
  ProductCategory,
  Segment,
  WORKING_STAGES,
  WorkingStage,
} from '@/src/types/crm';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  ModalDialog,
  NativeSelect,
  PageHeader,
  Textarea,
} from '@/src/components/ui/primitives';
import { exportToCSV, formatDateIN, formatINR, formatINRCompact, getTaskUrgencyMeta, getTodayISO_IST, addDaysIST } from '@/src/lib/formatters';
import { cleanIndianMobileDigits, isKycVerifiedStatus } from '@/src/lib/validators';
import {
  LEAD_JOURNEY_PHASES,
  evaluateLeadJourney,
  findDuplicateLead,
  findMatchingExistingClient,
  getLeadPhaseIndex,
  validateLeadManualUpdate,
} from '@/src/lib/leadWorkflow';
import { LeadChecklistsPanel } from '@/src/components/leads/LeadChecklistsPanel';
import { ExcelImportModal } from '@/src/components/import/ExcelImportModal';
import { syncRecordBirthdayToRmCalendar } from '@/src/lib/googleWorkspace';
import { cn } from '@/src/lib/utils';

const SEGMENTS: Segment[] = ['HNI', 'Ultra HNI', 'Retail'];
const STATUSES: LeadStatus[] = ['OPEN', 'WORKING', 'CLOSED'];
const NON_CONVERTED_OUTCOMES: ClosureOutcome[] = [
  'Dropped',
  'Not Interested',
  'Deferred',
  'Unqualified',
  'On Hold',
  'Lost',
  'Duplicate',
];

function computeDaysSince(dateStr: string | undefined, todayISO: string): number {
  if (!dateStr) return 0;
  const iso = dateStr.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 0;
  const diff = Math.floor((Date.parse(`${todayISO}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 86400000);
  return Math.max(0, diff);
}

function buildWhatsAppHref(mobile: string, fullName: string): string {
  const digits = cleanIndianMobileDigits(mobile);
  const msg = encodeURIComponent(`Namaste ${fullName}, reaching out from iYojana Wealth Advisory regarding your financial review.`);
  return digits.length === 10 ? `https://wa.me/91${digits}?text=${msg}` : `https://wa.me/?text=${msg}`;
}

function buildTelHref(mobile: string): string {
  const cleaned = (mobile || '').replace(/[^+\d]/g, '');
  return `tel:${cleaned || ''}`;
}

const JOURNEY_PHASES = LEAD_JOURNEY_PHASES;

function priorityClass(priority: Priority) {
  if (priority === 'High') return 'text-[#DC2626] dark:text-red-400 font-semibold';
  if (priority === 'Medium') return 'text-[#D97706] dark:text-amber-400 font-medium';
  return 'text-slate-500 dark:text-slate-400';
}

export default function LeadsPage() {
  const {
    state,
    activeActor,
    getEmployeeName,
    addLead,
    updateLead,
    archiveLead,
    restoreLead,
    deleteLead,
    addLeadActivity,
    findMatchingClientForLead,
    convertLeadToClient,
    authorizedFetch,
  } = useCRM();
  const isReviewer = activeActor.accessRole === 'Reviewer';
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = getTodayISO_IST();

  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') || 'ALL');
  const [productFilter, setProductFilter] = useState<string>('ALL');
  const [employeeFilter, setEmployeeFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [pipelineTab, setPipelineTab] = useState<'active' | 'converted' | 'closed' | 'archived'>('active');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [viewMode, setViewMode] = useState<'table' | 'board'>('table');
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [dropPhaseIdx, setDropPhaseIdx] = useState<number | null>(null);

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [convertLead, setConvertLead] = useState<Lead | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const leadSourceOptions = useMemo(
    () =>
      state.settings.leadSources && state.settings.leadSources.length > 0
        ? state.settings.leadSources
        : [...DEFAULT_LEAD_SOURCES],
    [state.settings.leadSources]
  );

  // Sync URL ?highlight= or ?lead= or ?new=1
  useEffect(() => {
    const highlight = searchParams.get('highlight') || searchParams.get('lead');
    const isNew = searchParams.get('new');
    const statusParam = searchParams.get('status');
    if (statusParam) {
      setStatusFilter(statusParam);
      if (statusParam === 'CLOSED') setPipelineTab('closed');
    }
    if (highlight) {
      const exists = state.leads.find((l) => l.id === highlight);
      if (exists) {
        if (exists.isArchived) setPipelineTab('archived');
        else if (exists.convertedClientId || exists.closureOutcome === 'Converted') setPipelineTab('converted');
        else if (exists.leadStatus === 'CLOSED') setPipelineTab('closed');
        else setPipelineTab('active');
        setSelectedLeadId(highlight);
      }
    }
    if (isNew === '1') {
      if (!isReviewer) {
        setEditingLead(null);
        setFormOpen(true);
      }
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, state.leads, isReviewer]);

  const selectedLead = useMemo(
    () => state.leads.find((l) => l.id === selectedLeadId) || null,
    [state.leads, selectedLeadId]
  );

  const tabCounts = useMemo(() => {
    let active = 0;
    let converted = 0;
    let closed = 0;
    let archived = 0;
    for (const l of state.leads) {
      if (l.isArchived) {
        archived += 1;
      } else if (Boolean(l.convertedClientId) || l.closureOutcome === 'Converted') {
        converted += 1;
      } else if (l.leadStatus === 'CLOSED') {
        closed += 1;
      } else {
        active += 1;
      }
    }
    return { active, converted, closed, archived };
  }, [state.leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.leads
      .filter((l) => {
        const isConvertedLead = Boolean(l.convertedClientId) || l.closureOutcome === 'Converted';
        if (pipelineTab === 'archived') {
          if (!l.isArchived) return false;
        } else if (pipelineTab === 'converted') {
          if (l.isArchived || !isConvertedLead) return false;
        } else if (pipelineTab === 'closed') {
          if (l.isArchived || isConvertedLead || l.leadStatus !== 'CLOSED') return false;
        } else {
          // Active pipeline excludes archived, converted, and closed leads
          if (l.isArchived || isConvertedLead || l.leadStatus === 'CLOSED') return false;
        }

        if (segmentFilter !== 'ALL' && l.segment !== segmentFilter) return false;
        if (pipelineTab === 'active' && statusFilter !== 'ALL' && l.leadStatus !== statusFilter) return false;
        if (productFilter !== 'ALL' && l.productInterest !== productFilter) return false;
        if (employeeFilter !== 'ALL' && l.leadOwnerId !== employeeFilter) return false;
        if (sourceFilter !== 'ALL' && l.leadSource !== sourceFilter) return false;
        if (q) {
          const hay = `${l.id} ${l.fullName} ${l.mobile} ${l.email} ${l.company || ''} ${l.financialRequirements || ''} ${l.workingStage} ${l.leadSource}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sortOrder === 'asc'
          ? (a.nextFollowUpDate || '9999-12-31').localeCompare(b.nextFollowUpDate || '9999-12-31')
          : (b.nextFollowUpDate || '').localeCompare(a.nextFollowUpDate || '')
      );
  }, [state.leads, search, segmentFilter, statusFilter, productFilter, employeeFilter, sourceFilter, pipelineTab, sortOrder]);

  const activeBoardLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.leads.filter((l) => {
      if (l.isArchived || l.convertedClientId || l.closureOutcome === 'Converted' || l.leadStatus === 'CLOSED') {
        return false;
      }
      if (segmentFilter !== 'ALL' && l.segment !== segmentFilter) return false;
      if (statusFilter !== 'ALL' && l.leadStatus !== statusFilter) return false;
      if (productFilter !== 'ALL' && l.productInterest !== productFilter) return false;
      if (employeeFilter !== 'ALL' && l.leadOwnerId !== employeeFilter) return false;
      if (sourceFilter !== 'ALL' && l.leadSource !== sourceFilter) return false;
      if (q) {
        const hay = `${l.id} ${l.fullName} ${l.mobile} ${l.email} ${l.company || ''} ${l.financialRequirements || ''} ${l.workingStage}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.leads, search, segmentFilter, statusFilter, productFilter, employeeFilter, sourceFilter]);

  const sourceAnalytics = useMemo(() => {
    const activeLeads = state.leads.filter((l) => !l.isArchived);
    const map = new Map<string, { count: number; converted: number }>();
    for (const l of activeLeads) {
      const prev = map.get(l.leadSource) || { count: 0, converted: 0 };
      prev.count += 1;
      if (l.closureOutcome === 'Converted' || l.convertedClientId) prev.converted += 1;
      map.set(l.leadSource, prev);
    }
    return Array.from(map.entries())
      .map(([source, stats]) => ({ source, ...stats }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }, [state.leads]);

  const handleExportCSV = () => {
    exportToCSV(
      `iyojana_demo_leads_${getTodayISO_IST()}.csv`,
      filteredLeads.map((l) => ({
        id: l.id,
        fullName: l.fullName,
        mobile: l.mobile,
        leadSource: l.leadSource,
        owner: getEmployeeName(l.leadOwnerId),
        segment: l.segment,
        product: l.insuranceSubCategory ? `${l.productInterest} (${l.insuranceSubCategory})` : l.productInterest,
        expectedInvestment: formatINR(l.expectedInvestment),
        status: l.leadStatus,
        workingStage: l.workingStage,
        priority: l.priority,
        nextFollowUp: formatDateIN(l.nextFollowUpDate),
      })),
      [
        { key: 'id', label: 'Lead ID' },
        { key: 'fullName', label: 'Full Name' },
        { key: 'mobile', label: 'Mobile' },
        { key: 'leadSource', label: 'Lead Source' },
        { key: 'owner', label: 'Lead Owner' },
        { key: 'segment', label: 'Segment' },
        { key: 'product', label: 'Product Interest' },
        { key: 'expectedInvestment', label: 'Expected Investment (INR)' },
        { key: 'status', label: 'Lead Status' },
        { key: 'workingStage', label: 'Working Stage' },
        { key: 'priority', label: 'Priority' },
        { key: 'nextFollowUp', label: 'Next Follow-up' },
      ]
    );
    toast.success(`Exported ${filteredLeads.length} demo leads to CSV.`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Lead Master"
        subtitle="Active prospects stay in Pipeline until onboarded; converting a lead moves them to Client Master."
        actions={
          <>
            <div className="inline-flex items-center gap-1 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg border border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                  viewMode === 'table'
                    ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                    : 'text-slate-500'
                )}
              >
                <TableProperties className="w-3.5 h-3.5" />
                Table
              </button>
              <button
                type="button"
                onClick={() => {
                  setPipelineTab('active');
                  setViewMode('board');
                }}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap',
                  viewMode === 'board'
                    ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs'
                    : 'text-slate-500'
                )}
              >
                <Columns3 className="w-3.5 h-3.5" />
                Pipeline Board
              </button>
            </div>
            <Button variant="outline" size="sm" onClick={handleExportCSV}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            {!isReviewer && (
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <Upload className="w-3.5 h-3.5" />
                Import PDF / Excel
              </Button>
            )}
            {!isReviewer && (
              <Button
                variant="accent"
                size="sm"
                onClick={() => {
                  setEditingLead(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                Add Lead
              </Button>
            )}
          </>
        }
      />

      {/* Pipeline Lifecycle Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F7] dark:bg-[#0F1929] rounded-lg border border-slate-200/70 dark:border-slate-800">
          {(
            [
              { id: 'active', label: `Active Pipeline (${tabCounts.active})` },
              { id: 'converted', label: `Converted → Clients (${tabCounts.converted})` },
              { id: 'closed', label: `Closed / Dropped (${tabCounts.closed})` },
              { id: 'archived', label: `Archived (${tabCounts.archived})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setPipelineTab(tab.id);
                if (tab.id !== 'active' && viewMode === 'board') setViewMode('table');
              }}
              className={cn(
                'px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                pipelineTab === tab.id
                  ? 'bg-white dark:bg-[#1A2B44] text-[#14243A] dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#14243A] dark:hover:text-white'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Converted prospects move automatically to Client Master; click any row for Call, WhatsApp, Edit &amp; Journey.
        </span>
      </div>

      {/* Compact Filter Toolbar */}
      <Card className="p-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, mobile, need, stage..."
              className="pl-9 h-9 text-xs"
            />
          </div>
          <NativeSelect value={segmentFilter} onChange={(e) => setSegmentFilter(e.target.value)} className="h-9 text-xs">
            <option value="ALL">All Segments</option>
            {SEGMENTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </NativeSelect>
          <NativeSelect value={productFilter} onChange={(e) => setProductFilter(e.target.value)} className="h-9 text-xs">
            <option value="ALL">All Products</option>
            {PRODUCT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'NIF' ? state.settings.nifDisplayName.split(' ')[0] : cat}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={employeeFilter} onChange={(e) => setEmployeeFilter(e.target.value)} className="h-9 text-xs">
            <option value="ALL">All Owners</option>
            {state.employees.map((emp) => (
              <option key={emp.id} value={emp.id}>{emp.name}</option>
            ))}
          </NativeSelect>
          <NativeSelect value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="h-9 text-xs">
            <option value="ALL">All Sources</option>
            {leadSourceOptions.map((src) => (
              <option key={src} value={src}>{src}</option>
            ))}
          </NativeSelect>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2.5">
            <span>
              Showing <strong className="font-mono-num text-[#14243A] dark:text-white">{filteredLeads.length}</strong>{' '}
              {pipelineTab === 'active'
                ? 'active pipeline'
                : pipelineTab === 'converted'
                ? 'converted'
                : pipelineTab === 'closed'
                ? 'closed'
                : 'archived'}{' '}
              leads
            </span>
            {pipelineTab === 'active' && (
              <NativeSelect
                value={statusFilter === 'CLOSED' ? 'ALL' : statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-7 text-[11px] w-32"
              >
                <option value="ALL">OPEN + WORKING</option>
                <option value="OPEN">OPEN only</option>
                <option value="WORKING">WORKING only</option>
              </NativeSelect>
            )}
            {sourceAnalytics.length > 0 && (
              <span className="hidden xl:inline-flex items-center gap-1.5 text-slate-400">
                <BarChart2 className="w-3 h-3 text-[#12A89D]" />
                {sourceAnalytics.map((sa) => (
                  <button
                    key={sa.source}
                    type="button"
                    onClick={() => setSourceFilter((prev) => (prev === sa.source ? 'ALL' : sa.source))}
                    className={cn(
                      'px-1.5 py-0.5 rounded font-mono-num cursor-pointer hover:text-[#12A89D]',
                      sourceFilter === sa.source ? 'bg-[#12A89D]/10 text-[#12A89D] font-semibold' : ''
                    )}
                  >
                    {sa.source} ({sa.count})
                  </button>
                ))}
              </span>
            )}
            {(segmentFilter !== 'ALL' || statusFilter !== 'ALL' || productFilter !== 'ALL' || employeeFilter !== 'ALL' || sourceFilter !== 'ALL' || search) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSegmentFilter('ALL');
                  setStatusFilter('ALL');
                  setProductFilter('ALL');
                  setEmployeeFilter('ALL');
                  setSourceFilter('ALL');
                }}
                className="text-[#12A89D] hover:underline font-medium cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
            className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-[#12A89D] cursor-pointer whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>Follow-up ({sortOrder === 'asc' ? 'Earliest' : 'Latest'})</span>
          </button>
        </div>
      </Card>

      {/* Lead Table or Pipeline Board */}
      {viewMode === 'board' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {JOURNEY_PHASES.map((phase, phaseIdx) => {
            const phaseLeads = activeBoardLeads.filter((l) => {
              if (phaseIdx === JOURNEY_PHASES.length - 1) {
                return phase.stages.includes(l.workingStage) || l.conversionReadiness === 'Ready for Conversion';
              }
              return phase.stages.includes(l.workingStage);
            });
            const phaseValue = phaseLeads.reduce((s, l) => s + l.expectedInvestment, 0);
            const targetStage = phase.stages[0] as WorkingStage;
            const nextPhaseFirstStage = JOURNEY_PHASES[phaseIdx + 1]?.stages[0] as WorkingStage | undefined;

            return (
              <Card
                key={phase.label}
                onDragOver={(e) => {
                  if (isReviewer) return;
                  e.preventDefault();
                  setDropPhaseIdx(phaseIdx);
                }}
                onDragLeave={() => {
                  if (dropPhaseIdx === phaseIdx) setDropPhaseIdx(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropPhaseIdx(null);
                  const droppedId = e.dataTransfer.getData('text/plain') || draggingLeadId;
                  setDraggingLeadId(null);
                  if (!droppedId || isReviewer) return;
                  const targetLead = state.leads.find((l) => l.id === droppedId);
                  if (!targetLead || targetLead.closureOutcome === 'Converted') return;
                  const nextStatus: LeadStatus =
                    targetLead.leadStatus === 'OPEN' ? 'WORKING' : targetLead.leadStatus;
                  const candidate = { ...targetLead, leadStatus: nextStatus, workingStage: targetStage };
                  const err = validateLeadManualUpdate(candidate);
                  if (err) {
                    toast.error(err);
                    return;
                  }
                  updateLead(
                    candidate,
                    `Moved via Pipeline Board from "${targetLead.workingStage}" to "${targetStage}".`
                  );
                  toast.success(`${targetLead.fullName} moved to ${phase.label}.`);
                }}
                className={cn(
                  'p-3.5 space-y-3 bg-slate-50/60 dark:bg-[#0F1929]/70 transition-colors',
                  dropPhaseIdx === phaseIdx && 'ring-2 ring-[#12A89D] bg-[#12A89D]/5'
                )}
              >
                <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-slate-800">
                  <div>
                    <div className="text-xs font-semibold text-[#14243A] dark:text-white font-display">
                      0{phaseIdx + 1}. {phase.label}
                    </div>
                    <div className="text-[11px] font-mono-num text-[#12A89D] font-semibold mt-0.5">
                      {formatINRCompact(phaseValue)} pipeline
                    </div>
                  </div>
                  <span className="text-xs font-mono-num text-slate-500 font-semibold">
                    {phaseLeads.length}
                  </span>
                </div>

                {phaseLeads.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    {isReviewer ? 'No matching leads in phase.' : 'Drag a lead card here or use stage controls.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {phaseLeads.map((lead) => {
                      const ageDays = computeDaysSince(lead.enquiryDate || lead.createdAt, today);
                      const stageDays = computeDaysSince(lead.stageEnteredAt || lead.createdAt, today);
                      return (
                      <div
                        key={lead.id}
                        draggable={!isReviewer && lead.closureOutcome !== 'Converted'}
                        onDragStart={(e) => {
                          setDraggingLeadId(lead.id);
                          e.dataTransfer.setData('text/plain', lead.id);
                        }}
                        onDragEnd={() => {
                          setDraggingLeadId(null);
                          setDropPhaseIdx(null);
                        }}
                        className={cn(
                          'p-3 rounded-lg bg-white dark:bg-[#121E31] border border-slate-200/90 dark:border-slate-800 space-y-2',
                          !isReviewer && lead.closureOutcome !== 'Converted' && 'cursor-grab active:cursor-grabbing',
                          draggingLeadId === lead.id && 'opacity-50'
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedLeadId(lead.id)}
                            className="text-left min-w-0 cursor-pointer group"
                          >
                            <div className="text-xs font-semibold text-[#14243A] dark:text-white group-hover:text-[#12A89D] truncate">
                              {lead.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                              {lead.id} · {lead.segment} · {lead.productInterest}
                            </div>
                          </button>
                          <span className={cn('text-[11px] shrink-0', priorityClass(lead.priority))}>
                            {lead.priority}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono-num font-semibold text-[#14243A] dark:text-slate-100">
                            {formatINRCompact(lead.expectedInvestment)}
                          </span>
                          <span className="text-[11px] text-slate-500 font-mono-num">
                            {lead.nextFollowUpDate ? formatDateIN(lead.nextFollowUpDate) : 'No follow-up'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 gap-2">
                          <span className="truncate">Stage: {lead.workingStage}</span>
                          <span className="font-mono-num text-[10px] text-slate-400 shrink-0" title="Lead Age / Stage Duration">
                            {ageDays}d age · {stageDays}d stg
                          </span>
                        </div>

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedLeadId(lead.id)}
                              className="text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-[#12A89D] cursor-pointer"
                            >
                              Details
                            </button>
                            <a
                              href={buildTelHref(lead.mobile)}
                              title="Call Lead"
                              className="p-1 text-slate-400 hover:text-[#14243A] dark:hover:text-white"
                            >
                              <Phone className="w-3 h-3" />
                            </a>
                            <a
                              href={buildWhatsAppHref(lead.mobile, lead.fullName)}
                              target="_blank"
                              rel="noreferrer"
                              title="WhatsApp Draft"
                              className="p-1 text-emerald-600 hover:text-emerald-700"
                            >
                              <MessageCircle className="w-3 h-3" />
                            </a>
                          </div>
                          <div className="flex items-center gap-2">
                            {!isReviewer && lead.leadStatus !== 'CLOSED' && nextPhaseFirstStage && (
                              <button
                                type="button"
                                onClick={() => {
                                  const rec = evaluateLeadJourney(lead, today);
                                  if (rec.actionKind === 'convert') {
                                    setConvertLead(lead);
                                    return;
                                  }
                                  if (!rec.patch) return;
                                  updateLead(
                                    { ...lead, ...rec.patch },
                                    rec.activityNote || `Advanced via Pipeline Board: ${rec.nextActionLabel}`
                                  );
                                  toast.success(`${lead.fullName}: ${rec.nextActionLabel}`);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                <span>Next Step</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                            {!isReviewer && lead.leadStatus !== 'CLOSED' && (
                              <button
                                type="button"
                                onClick={() => navigate(`/planner?relatedType=Lead&relatedId=${lead.id}`)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#14243A] dark:text-slate-200 hover:text-[#12A89D] cursor-pointer"
                              >
                                <Calculator className="w-3 h-3" />
                                <span>SIP</span>
                              </button>
                            )}
                            {!isReviewer && lead.leadStatus !== 'CLOSED' && (
                              <button
                                type="button"
                                onClick={() => setConvertLead(lead)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#12A89D] hover:underline cursor-pointer"
                              >
                                <UserCheck className="w-3 h-3" />
                                <span>Convert</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
      <Card className="overflow-hidden">
        {filteredLeads.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching leads found"
              description="Try clearing one of the active filters or add a new lead."
              actionLabel={isReviewer ? undefined : 'Add Lead'}
              onAction={
                isReviewer
                  ? undefined
                  : () => {
                      setEditingLead(null);
                      setFormOpen(true);
                    }
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F1929] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Lead ID</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Full Name</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Mobile</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Lead Source</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Lead Owner</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Segment</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Product</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap text-right">Expected Inv.</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Lead Status</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Working Stages</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredLeads.map((lead) => {
                  const isConvertedRow = Boolean(lead.convertedClientId) || lead.closureOutcome === 'Converted';
                  const ownerShort = getEmployeeName(lead.leadOwnerId).split(' ')[0];
                  const phaseIdx = getLeadPhaseIndex(lead);
                  const statusDisplay = isConvertedRow
                    ? 'CONVERTED'
                    : lead.closureOutcome
                    ? `${lead.leadStatus} (${lead.closureOutcome})`
                    : lead.leadStatus;
                  return (
                    <tr
                      key={lead.id}
                      onClick={() => setSelectedLeadId(lead.id)}
                      className="hover:bg-slate-50/90 dark:hover:bg-[#1A2B44]/60 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-2.5 whitespace-nowrap font-mono-num font-semibold text-[#12A89D]">
                        {lead.id}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <div className="font-semibold text-[#14243A] dark:text-white hover:text-[#12A89D] truncate max-w-[165px]">
                          {lead.fullName}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <a
                          href={buildTelHref(lead.mobile)}
                          className="font-mono-num text-slate-700 dark:text-slate-200 hover:text-[#12A89D]"
                        >
                          {lead.mobile}
                        </a>
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300 truncate max-w-[115px]">
                        {lead.leadSource}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap text-slate-700 dark:text-slate-200">
                        {ownerShort}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap text-slate-700 dark:text-slate-200">
                        {lead.segment}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap font-medium text-[#14243A] dark:text-slate-100 truncate max-w-[125px]">
                        {lead.productInterest}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap text-right font-mono-num font-semibold text-[#14243A] dark:text-slate-100">
                        {formatINRCompact(lead.expectedInvestment)}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <span
                          className={cn(
                            'text-[11px] font-semibold',
                            isConvertedRow
                              ? 'text-[#16A34A] dark:text-emerald-400'
                              : lead.leadStatus === 'OPEN'
                              ? 'text-[#2563EB] dark:text-blue-400'
                              : lead.leadStatus === 'WORKING'
                              ? 'text-[#D97706] dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          )}
                        >
                          {statusDisplay}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <div className="font-medium text-[#14243A] dark:text-slate-100 truncate max-w-[175px]">
                          {lead.workingStage}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono-num">
                          Phase {phaseIdx + 1}/4 · {lead.nextFollowUpDate ? formatDateIN(lead.nextFollowUpDate) : 'No date'}
                        </div>
                      </td>
                      <td
                        className="py-2.5 px-2.5 whitespace-nowrap text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {lead.isArchived ? (
                            !isReviewer && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => {
                                  restoreLead(lead.id);
                                  toast.success(`Restored ${lead.fullName} to active pipeline.`);
                                }}
                              >
                                <RotateCcw className="w-3 h-3" />
                                Restore
                              </Button>
                            )
                          ) : isConvertedRow && lead.convertedClientId ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-[11px] text-[#12A89D] border-[#12A89D]/40"
                              onClick={() => navigate(`/clients/${lead.convertedClientId}`)}
                            >
                              {lead.convertedClientId}
                            </Button>
                          ) : (
                            !isReviewer &&
                            lead.leadStatus !== 'CLOSED' && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 px-2 text-[11px] text-[#12A89D] border-[#12A89D]/40"
                                  onClick={() => navigate(`/planner?relatedType=Lead&relatedId=${lead.id}`)}
                                  title="Open Simple SIP & Risk Planner for this Lead"
                                >
                                  <Calculator className="w-3 h-3" />
                                  Propose SIP
                                </Button>
                                <Button
                                  variant="accent"
                                  size="sm"
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() => setConvertLead(lead)}
                                >
                                  <UserCheck className="w-3 h-3" />
                                  Convert
                                </Button>
                              </>
                            )
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-[11px]"
                            onClick={() => setSelectedLeadId(lead.id)}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Open
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      )}

      {/* Lead Journey & Independent Tracking Detail Modal */}
      {selectedLead && (
        <LeadDetailModal
          lead={selectedLead}
          onClose={() => setSelectedLeadId(null)}
          onEdit={() => {
            setEditingLead(selectedLead);
            setFormOpen(true);
          }}
          onConvert={() => setConvertLead(selectedLead)}
          onArchive={() => {
            archiveLead(selectedLead.id, 'Archived via Lead Detail');
            toast.success(`Archived lead ${selectedLead.fullName}.`);
            setSelectedLeadId(null);
          }}
          onRestore={() => {
            restoreLead(selectedLead.id);
            toast.success(`Restored ${selectedLead.fullName}.`);
          }}
          onDelete={() => setDeleteTarget(selectedLead)}
          onOpenPlanner={() => {
            setSelectedLeadId(null);
            navigate(`/planner?relatedType=Lead&relatedId=${selectedLead.id}`);
          }}
          onUpdateLead={updateLead}
          onAddActivity={addLeadActivity}
          onNavigateClient={(clientId) => {
            setSelectedLeadId(null);
            navigate(`/clients/${clientId}`);
          }}
        />
      )}

      {/* Add / Edit Lead Modal */}
      <LeadFormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        initialLead={editingLead}
        onOpenExistingLead={(existingId) => {
          setFormOpen(false);
          setSelectedLeadId(existingId);
        }}
        onSave={async (data) => {
          try {
            let savedId = '';
            let savedName = data.fullName;
            let savedMobile = data.mobile;
            let savedDob = data.dob;
            let savedOwnerId = data.leadOwnerId;
            if (editingLead) {
              updateLead(
                { ...editingLead, ...data, assignedEmployeeId: data.leadOwnerId },
                data.leadOwnerId !== editingLead.leadOwnerId
                  ? `Lead RM changed from ${getEmployeeName(editingLead.leadOwnerId)} to ${getEmployeeName(data.leadOwnerId)}.`
                  : 'Lead details updated.'
              );
              savedId = editingLead.id;
              savedName = data.fullName || editingLead.fullName;
              savedMobile = data.mobile || editingLead.mobile;
              savedDob = data.dob;
              savedOwnerId = data.leadOwnerId;
              toast.success(`Updated lead ${savedName}.`);
            } else {
              const created = addLead({ ...data, assignedEmployeeId: data.leadOwnerId });
              savedId = created.id;
              savedName = created.fullName;
              savedMobile = created.mobile;
              savedDob = created.dob;
              savedOwnerId = created.leadOwnerId;
              toast.success(`Added new lead ${created.id} — ${created.fullName}.`);
              setSelectedLeadId(created.id);
            }
            setFormOpen(false);
            // If Date of Birth is provided and Google Calendar is connected, push/update RM birthday reminder
            if (savedDob && /^\d{4}-\d{2}-\d{2}$/.test(savedDob)) {
              const rm = state.employees.find((e) => e.id === savedOwnerId);
              const rmEmail =
                state.googleAccounts?.find((a) => a.employeeId === savedOwnerId)?.registeredEmail ||
                rm?.email;
              try {
                const syncRes = await syncRecordBirthdayToRmCalendar({
                  activeEmployeeId: activeActor.employeeId,
                  recordType: 'Lead',
                  recordId: savedId,
                  recordName: savedName,
                  recordMobile: savedMobile,
                  dob: savedDob,
                  assignedRmName: rm?.name || savedOwnerId,
                  assignedRmEmail: rmEmail,
                  year: today.slice(0, 4),
                  authorizedFetch,
                });
                if (syncRes.status === 'created' || syncRes.status === 'updated') {
                  toast.success(syncRes.message);
                }
              } catch (syncErr) {
                if (syncErr instanceof Error && syncErr.message === 'GOOGLE_TOKEN_EXPIRED') {
                  toast.info('Lead saved. Reconnect Google Calendar in Masters & Settings to push the birthday alert.');
                }
              }
            }
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Unable to save lead.');
          }
        }}
      />

      {/* Convert to Client Modal */}
      {convertLead && (
        <ConvertToClientModal
          lead={convertLead}
          matchingClient={findMatchingClientForLead(convertLead)}
          onClose={() => setConvertLead(null)}
          onConfirm={(payload) => {
            const result = convertLeadToClient(payload);
            setConvertLead(null);
            setSelectedLeadId(null);
            toast.success(
              `Converted ${convertLead.fullName} to Client ${result.client.id}`,
              {
                description: `${result.goalsTransferred} goal(s) and ${result.activitiesTransferred} activity log(s) preserved. No automatic investments or revenue generated.`,
                action: {
                  label: 'Open Client',
                  onClick: () => navigate(`/clients/${result.client.id}`),
                },
              }
            );
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Demo Lead"
        description="This removes the lead from local demonstration state."
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (deleteTarget) {
                  try {
                    deleteLead(deleteTarget.id);
                    if (selectedLeadId === deleteTarget.id) setSelectedLeadId(null);
                    toast.success(`Deleted demo lead ${deleteTarget.id}.`);
                    setDeleteTarget(null);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Unable to delete lead.');
                  }
                }
              }}
            >
              Delete Lead
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Are you sure you want to delete{' '}
          <strong className="text-[#14243A] dark:text-white">{deleteTarget?.fullName}</strong> (
          <span className="font-mono-num">{deleteTarget?.id}</span>)?
        </p>
      </ModalDialog>

      {/* PDF / Excel / CSV Lead List Import */}
      <ExcelImportModal
        open={importOpen}
        onOpenChange={setImportOpen}
        defaultModule="Leads"
      />
    </div>
  );
}

// Lead Detail Modal with Visual Journey Timeline + 6 Independent Trackers + Activity History
function LeadDetailModal({
  lead,
  onClose,
  onEdit,
  onConvert,
  onArchive,
  onRestore,
  onDelete,
  onOpenPlanner,
  onUpdateLead,
  onAddActivity,
  onNavigateClient,
}: {
  lead: Lead;
  onClose: () => void;
  onEdit: () => void;
  onConvert: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onDelete: () => void;
  onOpenPlanner: () => void;
  onUpdateLead: (lead: Lead, note?: string, skipAutoTask?: boolean) => void;
  onAddActivity: (leadId: string, act: Omit<Lead['activities'][0], 'id'>) => void;
  onNavigateClient: (clientId: string) => void;
}) {
  const { state, activeActor, sortedPendingTasks, getEmployeeName, addTask, updateTask, authorizedFetch } = useCRM();
  const isReviewer = activeActor.accessRole === 'Reviewer';
  const isConverted = lead.closureOutcome === 'Converted' || Boolean(lead.convertedClientId);
  const [activityNote, setActivityNote] = useState('');
  const [activityType, setActivityType] = useState<Lead['activities'][0]['type']>('Call');
  const today = getTodayISO_IST();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [extraOptionsOpen, setExtraOptionsOpen] = useState(false);
  const [closePanelOpen, setClosePanelOpen] = useState(false);
  const [closeOutcomeChoice, setCloseOutcomeChoice] = useState<ClosureOutcome>('On Hold');
  const [closeReasonInput, setCloseReasonInput] = useState('');
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [quickTaskPriority, setQuickTaskPriority] = useState<Priority>(lead.priority);
  const [quickTaskDate, setQuickTaskDate] = useState(lead.nextFollowUpDate || today);
  const [changeRmOpen, setChangeRmOpen] = useState(false);
  const [nextRmId, setNextRmId] = useState(lead.leadOwnerId);
  const [rmDobInput, setRmDobInput] = useState(lead.dob || '');
  const [syncBdayOnRmChange, setSyncBdayOnRmChange] = useState(true);
  const [savingRm, setSavingRm] = useState(false);

  const linkedGoals = state.goals.filter(
    (g) => g.linkedType === 'Lead' && g.linkedId === lead.id
  );
  const linkedTasks = sortedPendingTasks.filter(
    (t) => t.relatedType === 'Lead' && t.relatedId === lead.id
  );

  const journeyRec = useMemo(() => evaluateLeadJourney(lead, today), [lead, today]);
  const currentPhaseIdx = journeyRec.phaseIndex;

  const handleExecuteGuidedAction = () => {
    if (isReviewer) return;
    if (journeyRec.actionKind === 'view_client' && lead.convertedClientId) {
      onNavigateClient(lead.convertedClientId);
      return;
    }
    if (journeyRec.actionKind === 'convert') {
      onConvert();
      return;
    }
    if (!journeyRec.patch) return;

    const updatedLead: Lead = { ...lead, ...journeyRec.patch };
    const err = validateLeadManualUpdate(updatedLead);
    if (err) {
      toast.error(err);
      return;
    }

    // One task leads to the next task: mark older open workflow tasks completed and schedule next task
    for (const pending of linkedTasks) {
      updateTask({ ...pending, status: 'Completed' });
    }

    onUpdateLead(
      updatedLead,
      journeyRec.activityNote || `Advanced workflow: ${journeyRec.nextActionLabel}.`,
      Boolean(journeyRec.nextTaskTitle)
    );

    if (journeyRec.nextTaskTitle) {
      const nextDue = journeyRec.nextTaskDueDate || addDaysIST(today, 1);
      addTask({
        title: journeyRec.nextTaskTitle,
        relatedType: 'Lead',
        relatedId: lead.id,
        assignedToId: lead.leadOwnerId,
        dueDate: nextDue,
        dueTime: '11:00 AM',
        type: journeyRec.nextTaskType || 'Follow-up',
        priority: lead.priority,
        status: nextDue < today ? 'Overdue' : 'Pending',
        isAutoGenerated: true,
        notes: `Guided workflow step (${journeyRec.phaseLabel})`,
      });
    }

    toast.success(`${journeyRec.nextActionLabel} completed.`, {
      description: journeyRec.nextTaskTitle
        ? `Next task scheduled: ${journeyRec.nextTaskTitle}`
        : undefined,
    });
  };

  const handleQuickReschedule = () => {
    if (isReviewer || isConverted) return;
    const nextDate = addDaysIST(today, 2);
    onUpdateLead(
      {
        ...lead,
        leadStatus: 'WORKING',
        meetingStatus: 'Rescheduled',
        followUpStatus: 'In Progress',
        nextFollowUpDate: nextDate,
      },
      `Discovery meeting rescheduled to ${formatDateIN(nextDate)}.`
    );
    toast.success(`Meeting rescheduled to ${formatDateIN(nextDate)}.`);
  };

  const handleCloseLeadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReviewer || isConverted) return;
    if ((closeOutcomeChoice === 'Lost' || closeOutcomeChoice === 'Unqualified') && !closeReasonInput.trim()) {
      toast.error('Please state the Lost / Unqualified reason.');
      return;
    }
    onUpdateLead(
      {
        ...lead,
        leadStatus: 'CLOSED',
        closureOutcome: closeOutcomeChoice,
        lostReason: closeReasonInput.trim() || undefined,
      },
      `Closed lead with outcome "${closeOutcomeChoice}"${closeReasonInput.trim() ? `: ${closeReasonInput.trim()}` : '.'}`
    );
    setClosePanelOpen(false);
    setCloseReasonInput('');
    toast.success(`Lead closed (${closeOutcomeChoice}).`);
  };

  const handleTrackChange = (
    field:
      | 'leadStatus'
      | 'closureOutcome'
      | 'workingStage'
      | 'meetingStatus'
      | 'followUpStatus'
      | 'kycStatus'
      | 'documentStatus'
      | 'accountOpeningStatus'
      | 'conversionReadiness',
    value: string
  ) => {
    if (isReviewer) return;
    if (isConverted && (field === 'leadStatus' || field === 'closureOutcome')) {
      toast.error('Converted leads cannot be reopened or altered from Converted outcome.');
      return;
    }
    const updated = { ...lead, [field]: value } as Lead;
    if (field === 'leadStatus' && value !== 'CLOSED') {
      updated.closureOutcome = undefined;
    } else if (field === 'leadStatus' && value === 'CLOSED' && !updated.closureOutcome) {
      updated.closureOutcome = 'On Hold';
    }
    const ruleErr = validateLeadManualUpdate(updated);
    if (ruleErr) {
      toast.error(ruleErr);
      return;
    }
    onUpdateLead(updated, `Updated ${field.replace(/([A-Z])/g, ' $1').toLowerCase()} to "${value}".`);
    toast.success(`Updated to ${value}`);
  };

  const handleLogActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activityNote.trim()) return;
    onAddActivity(lead.id, {
      date: getTodayISO_IST(),
      time: new Intl.DateTimeFormat('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      }).format(new Date()),
      type: activityType,
      summary: activityNote.trim(),
      actor: getEmployeeName(lead.leadOwnerId),
    });
    setActivityNote('');
    toast.success('Activity logged to lead history.');
  };

  return (
    <ModalDialog
      open={true}
      onOpenChange={(o) => !o && onClose()}
      title={`${lead.fullName} · ${lead.id}`}
      description={`${lead.segment} · ${lead.productInterest}${
        lead.insuranceSubCategory ? ` (${lead.insuranceSubCategory})` : ''
      } · Expected ${formatINR(lead.expectedInvestment)}`}
      maxWidth="max-w-4xl"
      footer={
        <div className="flex items-center justify-between w-full gap-2 flex-wrap">
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 flex-wrap">
              RM: <strong className="text-[#14243A] dark:text-white">{getEmployeeName(lead.leadOwnerId)}</strong>
              {!isReviewer && (
                <button
                  type="button"
                  onClick={() => {
                    setNextRmId(lead.leadOwnerId || state.employees[0]?.id || 'EMP-03');
                    setRmDobInput(lead.dob || '');
                    setSyncBdayOnRmChange(true);
                    setChangeRmOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-[#12A89D] hover:bg-[#12A89D]/10 cursor-pointer"
                >
                  <UserCog className="w-3 h-3" />
                  Change RM
                </button>
              )}
              {' · '}Next follow-up:{' '}
              <span className="font-mono-num">{lead.nextFollowUpDate ? formatDateIN(lead.nextFollowUpDate) : '—'}</span>
            </span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-mono-num">
              <Clock className="w-3 h-3 text-[#12A89D]" />
              {computeDaysSince(lead.enquiryDate || lead.createdAt, today)}d age · {computeDaysSince(lead.stageEnteredAt || lead.createdAt, today)}d stage
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <a
              href={buildTelHref(lead.mobile)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#12A89D]"
            >
              <Phone className="w-3.5 h-3.5" />
              Call
            </a>
            <a
              href={buildWhatsAppHref(lead.mobile, lead.fullName)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:border-emerald-400"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
            {lead.email && (
              <a
                href={`mailto:${lead.email}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#12A89D]"
              >
                <Mail className="w-3.5 h-3.5" />
                Email
              </a>
            )}
            <Button variant="outline" size="sm" onClick={onOpenPlanner}>
              <Calculator className="w-3.5 h-3.5" />
              SIP Proposal PDF
            </Button>
            {!isReviewer && (
              <Button variant="outline" size="sm" onClick={onEdit}>
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </Button>
            )}
            {!isReviewer && !isConverted && (
              lead.isArchived ? (
                <Button variant="outline" size="sm" onClick={onRestore}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={onArchive}>
                  <Archive className="w-3.5 h-3.5" />
                  Archive
                </Button>
              )
            )}
            {!isReviewer && !isConverted && (
              <Button variant="ghost" size="sm" className="text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30" onClick={onDelete}>
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
            {!isReviewer && lead.leadStatus === 'CLOSED' && !isConverted && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleTrackChange('leadStatus', 'WORKING')}
              >
                Reopen Lead
              </Button>
            )}
            <ModalDialog
              open={changeRmOpen}
              onOpenChange={setChangeRmOpen}
              title="Change Lead Assigned RM"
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
                        const oldName = getEmployeeName(lead.leadOwnerId);
                        const newRm = state.employees.find((e) => e.id === nextRmId);
                        const newRmName = newRm?.name || nextRmId;
                        const newRmEmail =
                          state.googleAccounts?.find((a) => a.employeeId === nextRmId)?.registeredEmail ||
                          newRm?.email;
                        const cleanedDob = rmDobInput.trim() || undefined;
                        onUpdateLead(
                          {
                            ...lead,
                            leadOwnerId: nextRmId,
                            assignedEmployeeId: nextRmId,
                            dob: cleanedDob,
                          },
                          `Assigned RM changed from ${oldName} to ${newRmName}.`,
                          true
                        );
                        if (syncBdayOnRmChange && cleanedDob && /^\d{4}-\d{2}-\d{2}$/.test(cleanedDob)) {
                          const syncRes = await syncRecordBirthdayToRmCalendar({
                            activeEmployeeId: activeActor.employeeId,
                            recordType: 'Lead',
                            recordId: lead.id,
                            recordName: lead.fullName,
                            recordMobile: lead.mobile,
                            dob: cleanedDob,
                            assignedRmName: newRmName,
                            assignedRmEmail: newRmEmail,
                            year: today.slice(0, 4),
                            authorizedFetch,
                          });
                          if (syncRes.status === 'created' || syncRes.status === 'updated') {
                            toast.success(`Lead RM changed to ${newRmName}. ${syncRes.message}`);
                          } else if (syncRes.status === 'not_connected') {
                            toast.success(
                              `Lead RM changed to ${newRmName}. Connect Google Calendar in Masters & Settings to push the birthday alert.`
                            );
                          } else {
                            toast.success(`Lead RM changed to ${newRmName}.`);
                          }
                        } else {
                          toast.success(`Lead RM changed to ${newRmName}.`);
                        }
                        setChangeRmOpen(false);
                      } catch (err) {
                        toast.error(
                          err instanceof Error
                            ? err.message === 'GOOGLE_TOKEN_EXPIRED'
                              ? 'Lead RM updated, but Google Calendar session expired. Reconnect in Masters & Settings.'
                              : `Lead RM updated, but birthday alert sync failed: ${err.message}`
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
                  <FieldLabel required>Select New Lead RM</FieldLabel>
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
                <div>
                  <FieldLabel>Date of Birth (for Google Calendar Birthday Alert)</FieldLabel>
                  <Input
                    type="date"
                    value={rmDobInput}
                    onChange={(e) => setRmDobInput(e.target.value)}
                  />
                </div>
                <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5">
                  <input
                    type="checkbox"
                    checked={syncBdayOnRmChange}
                    onChange={(e) => setSyncBdayOnRmChange(e.target.checked)}
                    className="mt-0.5 accent-[#12A89D]"
                  />
                  <span>
                    Send/update yearly Google Calendar birthday alert so the new RM gets the reminder.
                  </span>
                </label>
              </div>
            </ModalDialog>
            {lead.convertedClientId ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onNavigateClient(lead.convertedClientId!)}
              >
                View Converted Client ({lead.convertedClientId})
              </Button>
            ) : (
              !isReviewer &&
              lead.leadStatus !== 'CLOSED' && (
                <Button variant="accent" size="sm" onClick={onConvert}>
                  <UserCheck className="w-3.5 h-3.5" />
                  Convert to Client
                </Button>
              )
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {(lead.financialRequirements || lead.financialGoalsSummary || lead.notes) && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/80 dark:border-slate-800 text-xs">
            <span className="font-semibold text-[#14243A] dark:text-white">What Client Needs: </span>
            <span className="text-slate-600 dark:text-slate-300">
              {lead.financialRequirements || lead.financialGoalsSummary || lead.notes}
            </span>
          </div>
        )}

        {/* 4-Phase Linear Lead Journey Timeline */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              4-Stage Guided Lead Journey (One Step → Next Task)
            </h3>
            <span className="text-xs font-medium text-[#12A89D]">
              Stage: {lead.workingStage} · {lead.leadStatus}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {JOURNEY_PHASES.map((phase, idx) => {
              const completed = isConverted || idx < currentPhaseIdx;
              const current = !isConverted && lead.leadStatus !== 'CLOSED' && idx === currentPhaseIdx;
              return (
                <div
                  key={phase.id}
                  className={cn(
                    'rounded-lg p-3 border text-xs',
                    completed
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/50'
                      : current
                      ? 'bg-[#12A89D]/10 border-[#12A89D]'
                      : 'bg-slate-50 dark:bg-[#0F1929] border-slate-200 dark:border-slate-800'
                  )}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-[#14243A] dark:text-white">
                    {completed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                    ) : (
                      <Circle
                        className={cn(
                          'w-3.5 h-3.5 shrink-0',
                          current ? 'text-[#12A89D]' : 'text-slate-400'
                        )}
                      />
                    )}
                    <span className="truncate">{phase.shortLabel}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {completed ? 'Completed' : current ? 'Current Step' : 'Upcoming'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Original Guided Next-Step Action Bar stays right after the 4-stage journey */}

        {/* Guided Next-Step Action Bar (Rule-Driven Workflow) */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0F1929] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#12A89D]">
                Next Action · {journeyRec.phaseLabel}
              </div>
              <div className="text-sm font-semibold text-[#14243A] dark:text-white">
                {journeyRec.currentStepSummary}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {journeyRec.nextTaskPreview}
              </div>
            </div>
            {!isReviewer && (
              <Button
                variant={journeyRec.actionKind === 'resolve_blocker' ? 'primary' : 'accent'}
                size="md"
                onClick={handleExecuteGuidedAction}
                className="shrink-0"
              >
                <span>{journeyRec.nextActionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>

          {journeyRec.ruleBlocker && (
            <div className="p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#D97706]" />
              <span>{journeyRec.ruleBlocker}</span>
            </div>
          )}

          {/* Contextual Edge-Case Controls + Live Rule Status Line */}
          <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
              <span>Meeting: <strong>{lead.meetingStatus}</strong></span>
              <span>Docs: <strong>{lead.documentStatus}</strong></span>
              <span>KYC: <strong>{lead.kycStatus}</strong></span>
              <span>Account: <strong>{lead.accountOpeningStatus}</strong></span>
            </div>
            {!isReviewer && !isConverted && lead.leadStatus !== 'CLOSED' && (
              <div className="flex flex-wrap items-center gap-3">
                {currentPhaseIdx === 0 && lead.meetingStatus === 'Scheduled' && (
                  <button
                    type="button"
                    onClick={handleQuickReschedule}
                    className="text-[#D97706] hover:underline font-medium cursor-pointer"
                  >
                    Reschedule Meeting (+2d)
                  </button>
                )}
                {currentPhaseIdx === 2 && (
                  <button
                    type="button"
                    onClick={onOpenPlanner}
                    className="text-[#12A89D] hover:underline font-medium cursor-pointer"
                  >
                    Generate SIP Proposal PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setClosePanelOpen((v) => !v)}
                  className="text-slate-500 hover:text-[#DC2626] font-medium cursor-pointer"
                >
                  {closePanelOpen ? 'Cancel Close' : 'Put On Hold / Close Lost'}
                </button>
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((v) => !v)}
                  className="text-slate-500 hover:text-[#12A89D] font-medium cursor-pointer"
                >
                  {advancedOpen ? 'Hide Overrides' : 'Manual Stage Overrides'}
                </button>
              </div>
            )}
          </div>

          {closePanelOpen && !isReviewer && !isConverted && (
            <form
              onSubmit={handleCloseLeadSubmit}
              className="p-3 rounded-lg bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
            >
              <div>
                <FieldLabel>Closure Outcome</FieldLabel>
                <NativeSelect
                  value={closeOutcomeChoice}
                  onChange={(e) => setCloseOutcomeChoice(e.target.value as ClosureOutcome)}
                  className="h-8 text-xs"
                >
                  {NON_CONVERTED_OUTCOMES.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="sm:col-span-2">
                <FieldLabel required={closeOutcomeChoice === 'Lost' || closeOutcomeChoice === 'Unqualified'}>
                  Reason / Remarks
                </FieldLabel>
                <Input
                  value={closeReasonInput}
                  onChange={(e) => setCloseReasonInput(e.target.value)}
                  placeholder="State clear reason (mandatory for Lost / Unqualified)..."
                  className="h-8 text-xs"
                />
              </div>
              <Button type="submit" variant="danger" size="sm" className="h-8">
                Confirm Close
              </Button>
            </form>
          )}
        </div>

        {/* Extra Options Dropdown — Closed by default so the normal process flow stays undisturbed */}
        {!isConverted && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121E31] overflow-hidden">
            <button
              type="button"
              onClick={() => setExtraOptionsOpen((v) => !v)}
              aria-expanded={extraOptionsOpen}
              className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#1A2B44]/40 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs">
                {extraOptionsOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#12A89D] shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span className="font-semibold text-[#14243A] dark:text-white">
                  Extra Options (Discovery Meeting &amp; KYC Checklist)
                </span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                {extraOptionsOpen
                  ? 'Click to close'
                  : `Meeting: ${lead.meetingStatus} · Docs: ${lead.documentStatus}`}
              </span>
            </button>
            {extraOptionsOpen && (
              <div className="p-3.5 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0F1929]/50">
                <LeadChecklistsPanel
                  lead={lead}
                  isReviewer={isReviewer}
                  isConverted={isConverted}
                  onUpdateLead={onUpdateLead}
                  onAddTask={addTask}
                  onOpenPlanner={onOpenPlanner}
                />
              </div>
            )}
          </div>
        )}

        {/* Manual Status & Tracker Overrides (Collapsed by default for clean workflow) */}
        {advancedOpen && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <FieldLabel>Main Lead Status</FieldLabel>
              <NativeSelect
                value={lead.leadStatus}
                disabled={isReviewer || isConverted}
                onChange={(e) => handleTrackChange('leadStatus', e.target.value)}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </NativeSelect>
            </div>
            {lead.leadStatus === 'CLOSED' && (
              <div>
                <FieldLabel>Closure Outcome</FieldLabel>
                <NativeSelect
                  value={lead.closureOutcome || 'On Hold'}
                  disabled={isReviewer || isConverted}
                  onChange={(e) => handleTrackChange('closureOutcome', e.target.value)}
                >
                  {isConverted && <option value="Converted">Converted</option>}
                  {NON_CONVERTED_OUTCOMES.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </NativeSelect>
              </div>
            )}
            <div className={lead.leadStatus === 'CLOSED' ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-3'}>
              <FieldLabel>Working Stage</FieldLabel>
              <NativeSelect
                value={lead.workingStage}
                disabled={isReviewer || isConverted}
                onChange={(e) => handleTrackChange('workingStage', e.target.value)}
              >
                {(isConverted ? WORKING_STAGES : ACTIVE_WORKING_STAGES).map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <FieldLabel>Meeting Status</FieldLabel>
              <NativeSelect
                value={lead.meetingStatus}
                onChange={(e) => handleTrackChange('meetingStatus', e.target.value)}
              >
                {(['Not Scheduled', 'Scheduled', 'Completed', 'Rescheduled'] as MeetingStatus[]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Follow-up Status</FieldLabel>
              <NativeSelect
                value={lead.followUpStatus}
                onChange={(e) => handleTrackChange('followUpStatus', e.target.value)}
              >
                {(['Pending', 'In Progress', 'Completed', 'Overdue'] as FollowUpStatus[]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>KYC Status</FieldLabel>
              <NativeSelect
                value={lead.kycStatus}
                onChange={(e) => handleTrackChange('kycStatus', e.target.value)}
              >
                {(['Not Started', 'Documents Requested', 'Documents Received', 'Under Review', 'Additional Information Required', 'Verified', 'Rejected', 'Pending', 'In Progress', 'Completed'] as KYCStatus[]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Document Status</FieldLabel>
              <NativeSelect
                value={lead.documentStatus}
                onChange={(e) => handleTrackChange('documentStatus', e.target.value)}
              >
                {(['Not Requested', 'Requested', 'Pending', 'Partially Complete', 'Received', 'Verified'] as DocumentStatus[]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Account Opening Status</FieldLabel>
              <NativeSelect
                value={lead.accountOpeningStatus}
                onChange={(e) => handleTrackChange('accountOpeningStatus', e.target.value)}
              >
                {(['Not Initiated', 'Application Started', 'Documents Pending', 'Submitted', 'Under Processing', 'Opened', 'Rejected', 'Pending', 'In Progress'] as AccountOpeningStatus[]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <FieldLabel>Conversion Readiness</FieldLabel>
              <NativeSelect
                value={lead.conversionReadiness}
                onChange={(e) => handleTrackChange('conversionReadiness', e.target.value)}
              >
                {(['Not Ready', 'Partial', 'Ready for Conversion'] as ConversionReadiness[]).map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="sm:col-span-2">
              <FieldLabel>Linked Financial Goals ({linkedGoals.length})</FieldLabel>
              <div className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F1929] flex items-center text-xs text-slate-600 dark:text-slate-300 truncate">
                {linkedGoals.length === 0
                  ? 'No goals linked yet'
                  : linkedGoals.map((g) => `${g.goalName} (${formatINR(g.targetAmount)})`).join(' · ')}
              </div>
            </div>
          </div>
        )}

        {/* Linked Pending Tasks (Globally sorted by urgency & due date) */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Pending Tasks &amp; Follow-ups ({linkedTasks.length})
            </h3>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-slate-400">Sorted by urgency &amp; due date</span>
              <button
                type="button"
                onClick={() => setQuickTaskOpen((v) => !v)}
                className="text-[11px] font-semibold text-[#12A89D] hover:underline cursor-pointer"
              >
                {quickTaskOpen ? 'Cancel' : '+ Add Follow-up Task'}
              </button>
            </div>
          </div>

          {quickTaskOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickTaskTitle.trim()) return;
                addTask({
                  title: quickTaskTitle.trim(),
                  relatedType: 'Lead',
                  relatedId: lead.id,
                  assignedToId: lead.leadOwnerId,
                  dueDate: quickTaskDate,
                  dueTime: '11:00 AM',
                  type: 'Follow-up',
                  priority: quickTaskPriority,
                  status: quickTaskDate < today ? 'Overdue' : 'Pending',
                });
                setQuickTaskTitle('');
                setQuickTaskOpen(false);
                toast.success(`Scheduled ${quickTaskPriority}-priority task for ${lead.fullName}.`);
              }}
              className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-2"
            >
              <Input
                value={quickTaskTitle}
                onChange={(e) => setQuickTaskTitle(e.target.value)}
                placeholder="e.g. Call for CKYC verification & proposal review..."
                className="h-8 text-xs flex-1"
              />
              <NativeSelect
                value={quickTaskPriority}
                onChange={(e) => setQuickTaskPriority(e.target.value as Priority)}
                className="h-8 text-xs sm:w-28"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </NativeSelect>
              <Input
                type="date"
                value={quickTaskDate}
                onChange={(e) => setQuickTaskDate(e.target.value)}
                className="h-8 text-xs sm:w-36"
              />
              <Button type="submit" variant="accent" size="sm" className="h-8 px-3 shrink-0">
                Save Task
              </Button>
            </form>
          )}

          {linkedTasks.length === 0 ? (
            <p className="text-xs text-slate-500">No pending follow-ups for this lead.</p>
          ) : (
            <div className="space-y-2">
              {linkedTasks.map((t) => {
                const meta = getTaskUrgencyMeta(t, today);
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200/70 dark:border-slate-800 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#14243A] dark:text-white truncate">{t.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono-num">
                        <span
                          className={cn(
                            'font-sans font-semibold',
                            t.priority === 'High'
                              ? 'text-[#DC2626] dark:text-red-400'
                              : t.priority === 'Medium'
                              ? 'text-[#D97706] dark:text-amber-400'
                              : 'text-slate-500'
                          )}
                        >
                          {t.priority}
                        </span>
                        <span>·</span>
                        <span
                          className={cn(
                            'font-sans font-medium',
                            meta.isOverdue
                              ? 'text-[#DC2626] dark:text-red-400'
                              : meta.isDueToday
                              ? 'text-[#12A89D]'
                              : 'text-slate-500'
                          )}
                        >
                          {meta.urgencyLabel}
                        </span>
                        <span>·</span>
                        <span>
                          Due {formatDateIN(t.dueDate)}
                          {t.dueTime ? ` (${t.dueTime})` : ''}
                        </span>
                        <span>·</span>
                        <span className="font-sans">{getEmployeeName(t.assignedToId)}</span>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        updateTask({ ...t, status: 'Completed' });
                        toast.success(`Completed "${t.title}".`);
                      }}
                      className="h-7 px-2.5 text-[11px] shrink-0"
                    >
                      Done
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Simulated Activity History & Log New Activity */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Activity & Stage History
          </h3>
          <form onSubmit={handleLogActivity} className="flex flex-col sm:flex-row gap-2">
            <NativeSelect
              value={activityType}
              onChange={(e) => setActivityType(e.target.value as Lead['activities'][0]['type'])}
              className="sm:w-40"
            >
              <option value="Call">Call</option>
              <option value="Meeting">Meeting</option>
              <option value="Email">Email</option>
              <option value="WhatsApp">WhatsApp</option>
              <option value="KYC">KYC</option>
              <option value="Document">Document</option>
            </NativeSelect>
            <Input
              value={activityNote}
              onChange={(e) => setActivityNote(e.target.value)}
              placeholder="Log a call summary, meeting note, or follow-up update..."
              className="flex-1"
            />
            <Button type="submit" variant="primary" size="md">
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Log Activity
            </Button>
          </form>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {lead.activities.map((act) => (
              <div
                key={act.id}
                className="flex items-start justify-between gap-4 p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-100 dark:border-slate-800 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#12A89D]">{act.type}</span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="text-[#14243A] dark:text-slate-100">{act.summary}</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num whitespace-nowrap text-right shrink-0">
                  <div>{formatDateIN(act.date)} · {act.time}</div>
                  <div>{act.actor}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}

// Add / Edit Lead Form Modal (Duplicate Lead Guard + Quick Capture)
function LeadFormModal({
  open,
  onOpenChange,
  initialLead,
  onOpenExistingLead,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialLead: Lead | null;
  onOpenExistingLead?: (leadId: string) => void;
  onSave: (data: Omit<Lead, 'id' | 'createdAt' | 'activities'>) => void;
}) {
  const { state } = useCRM();
  const leadSourceOptions = useMemo(
    () =>
      state.settings.leadSources && state.settings.leadSources.length > 0
        ? state.settings.leadSources
        : [...DEFAULT_LEAD_SOURCES],
    [state.settings.leadSources]
  );

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [altMobile, setAltMobile] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [designation, setDesignation] = useState('');
  const [enquiryDate, setEnquiryDate] = useState(getTodayISO_IST());
  const [leadSource, setLeadSource] = useState<Lead['leadSource']>('Referral');
  const [referralDetails, setReferralDetails] = useState('');
  const [leadOwnerId, setLeadOwnerId] = useState(state.employees[0]?.id || 'EMP-03');
  const [relationshipCategory, setRelationshipCategory] = useState<'New' | 'Existing'>('New');
  const [segment, setSegment] = useState<Segment>('HNI');
  const [productInterest, setProductInterest] = useState<ProductCategory>('Mutual Funds');
  const [interestedProducts, setInterestedProducts] = useState<ProductCategory[]>(['Mutual Funds']);
  const [insuranceSubCategory, setInsuranceSubCategory] = useState<InsuranceSubCategory>('Life Insurance');
  const [expectedInvestment, setExpectedInvestment] = useState('2500000');
  const [financialRequirements, setFinancialRequirements] = useState('');
  const [financialGoalsSummary, setFinancialGoalsSummary] = useState('');
  const [leadStatus, setLeadStatus] = useState<LeadStatus>('OPEN');
  const [closureOutcome, setClosureOutcome] = useState<ClosureOutcome>('On Hold');
  const [lostReason, setLostReason] = useState('');
  const [workingStage, setWorkingStage] = useState<WorkingStage>('Initial Contact');
  const [priority, setPriority] = useState<Priority>('High');
  const [nextFollowUpDate, setNextFollowUpDate] = useState(getTodayISO_IST());
  const [preferredChannel, setPreferredChannel] = useState<CommunicationMethod>('WhatsApp');
  const [communicationConsent, setCommunicationConsent] = useState(true);
  const [city, setCity] = useState('');
  const [dob, setDob] = useState('');
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus>('Married');
  const [notes, setNotes] = useState('');
  const [showProgressive, setShowProgressive] = useState(false);

  useEffect(() => {
    if (initialLead) {
      const parts = initialLead.fullName.trim().split(/\s+/);
      setFirstName(initialLead.firstName || parts[0] || '');
      setLastName(initialLead.lastName || parts.slice(1).join(' ') || '');
      setFullName(initialLead.fullName);
      setMobile(initialLead.mobile);
      setAltMobile(initialLead.altMobile || '');
      setEmail(initialLead.email);
      setCompany(initialLead.company || '');
      setDesignation(initialLead.designation || '');
      setEnquiryDate(initialLead.enquiryDate || initialLead.createdAt || getTodayISO_IST());
      setLeadSource(initialLead.leadSource);
      setReferralDetails(initialLead.referralDetails || '');
      setLeadOwnerId(initialLead.leadOwnerId || state.employees[0]?.id || 'EMP-03');
      setRelationshipCategory(initialLead.relationshipCategory || initialLead.leadType || 'New');
      setSegment(initialLead.segment);
      setProductInterest(initialLead.productInterest);
      setInterestedProducts(
        initialLead.interestedProducts && initialLead.interestedProducts.length > 0
          ? initialLead.interestedProducts
          : [initialLead.productInterest]
      );
      setInsuranceSubCategory(initialLead.insuranceSubCategory || 'Life Insurance');
      setExpectedInvestment(String(initialLead.expectedInvestment));
      setFinancialRequirements(initialLead.financialRequirements || '');
      setFinancialGoalsSummary(initialLead.financialGoalsSummary || '');
      setLeadStatus(initialLead.leadStatus);
      setClosureOutcome(initialLead.closureOutcome || 'On Hold');
      setLostReason(initialLead.lostReason || '');
      setWorkingStage(initialLead.workingStage);
      setPriority(initialLead.priority);
      setNextFollowUpDate(initialLead.nextFollowUpDate);
      setPreferredChannel(initialLead.preferredChannel || 'WhatsApp');
      setCommunicationConsent(initialLead.communicationConsent !== false);
      setCity(initialLead.city || '');
      setDob(initialLead.dob || '');
      setMaritalStatus(initialLead.maritalStatus || 'Married');
      setNotes(initialLead.notes);
      setShowProgressive(Boolean(initialLead.company || initialLead.designation || initialLead.financialRequirements));
    } else {
      setFirstName('');
      setLastName('');
      setFullName('');
      setMobile('+91 ');
      setAltMobile('');
      setEmail('');
      setCompany('');
      setDesignation('');
      setEnquiryDate(getTodayISO_IST());
      setLeadSource('Referral');
      setReferralDetails('');
      setLeadOwnerId(state.employees[0]?.id || 'EMP-03');
      setRelationshipCategory('New');
      setSegment('HNI');
      setProductInterest('Mutual Funds');
      setInterestedProducts(['Mutual Funds']);
      setInsuranceSubCategory('Life Insurance');
      setExpectedInvestment('2500000');
      setFinancialRequirements('');
      setFinancialGoalsSummary('');
      setLeadStatus('OPEN');
      setClosureOutcome('On Hold');
      setLostReason('');
      setWorkingStage('Initial Contact');
      setPriority('Medium');
      setNextFollowUpDate(getTodayISO_IST());
      setPreferredChannel('WhatsApp');
      setCommunicationConsent(true);
      setCity('');
      setDob('');
      setMaritalStatus('Married');
      setNotes('');
      setShowProgressive(false);
    }
  }, [initialLead, open, state.employees]);

  const isConverted = initialLead?.closureOutcome === 'Converted' || Boolean(initialLead?.convertedClientId);
  const requiresLostReason = leadStatus === 'CLOSED' && (closureOutcome === 'Lost' || closureOutcome === 'Unqualified');

  const duplicateMatch = useMemo(
    () =>
      findDuplicateLead(state.leads, {
        mobile,
        email,
        excludeLeadId: initialLead?.id,
      }),
    [state.leads, mobile, email, initialLead?.id]
  );

  const matchingClient = useMemo(
    () =>
      !initialLead
        ? findMatchingExistingClient(state.clients, { mobile, email })
        : undefined,
    [state.clients, mobile, email, initialLead]
  );

  const toggleProductChoice = (cat: ProductCategory) => {
    setInterestedProducts((prev) =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter((x) => x !== cat) : prev) : [...prev, cat]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedFullName = (fullName || `${firstName} ${lastName}`).trim();
    if (!resolvedFullName || !mobile.trim()) {
      toast.error('Please enter Full Name and Mobile number.');
      return;
    }
    if (duplicateMatch) {
      toast.error(
        `Duplicate lead blocked: ${duplicateMatch.existingLead.fullName} (${duplicateMatch.existingLead.id}) matches this ${duplicateMatch.matchedBy}.`
      );
      return;
    }
    if (requiresLostReason && !lostReason.trim()) {
      toast.error('Please enter a Lost / Unqualified Reason before closing this lead.');
      return;
    }
    const expInv = Math.max(0, Number(expectedInvestment) || 0);
    onSave({
      firstName: firstName.trim() || undefined,
      lastName: lastName.trim() || undefined,
      fullName: resolvedFullName,
      mobile: mobile.trim(),
      altMobile: altMobile.trim() || undefined,
      email: email.trim() || 'prospect@iyojana.demo',
      company: company.trim() || undefined,
      designation: designation.trim() || undefined,
      enquiryDate,
      leadSource,
      referralDetails: referralDetails.trim() || undefined,
      leadOwnerId,
      leadType: relationshipCategory,
      relationshipCategory,
      segment,
      financialSegment: segment,
      productInterest,
      interestedProducts,
      insuranceSubCategory:
        productInterest === 'Insurance' || productInterest === 'Life Insurance' || productInterest === 'Health Insurance'
          ? insuranceSubCategory
          : undefined,
      financialRequirements: financialRequirements.trim() || undefined,
      financialGoalsSummary: financialGoalsSummary.trim() || undefined,
      expectedInvestment: expInv,
      expectedBusinessValue: expInv,
      leadStatus: isConverted ? 'CLOSED' : leadStatus,
      closureOutcome: isConverted ? 'Converted' : leadStatus === 'CLOSED' ? closureOutcome : undefined,
      lostReason: requiresLostReason ? lostReason.trim() : undefined,
      workingStage,
      priority,
      nextFollowUpDate,
      preferredChannel,
      communicationConsent,
      meetingStatus: initialLead?.meetingStatus || 'Not Scheduled',
      followUpStatus: initialLead?.followUpStatus || 'Pending',
      kycStatus: initialLead?.kycStatus || 'Not Started',
      documentStatus: initialLead?.documentStatus || 'Not Requested',
      accountOpeningStatus: initialLead?.accountOpeningStatus || 'Not Initiated',
      conversionReadiness: initialLead?.conversionReadiness || 'Not Ready',
      city: city.trim() || undefined,
      dob: dob || undefined,
      maritalStatus,
      notes: notes.trim(),
    });
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={initialLead ? `Edit Lead · ${initialLead.id}` : 'Add New Lead'}
      description="Quick-capture core details with automatic duplicate prevention (INR & IST)."
      maxWidth="max-w-3xl"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="accent" size="sm" onClick={handleSubmit} disabled={Boolean(duplicateMatch)}>
            {initialLead ? 'Save Changes' : 'Create Lead'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {duplicateMatch && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#DC2626] dark:text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                <strong>Duplicate Lead Blocked:</strong> {duplicateMatch.existingLead.fullName} (
                <span className="font-mono-num">{duplicateMatch.existingLead.id}</span>) already matches this{' '}
                {duplicateMatch.matchedBy} ({duplicateMatch.existingLead.workingStage}).
              </span>
            </div>
            {onOpenExistingLead && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-[11px]"
                onClick={() => onOpenExistingLead(duplicateMatch.existingLead.id)}
              >
                Open Existing Lead
              </Button>
            )}
          </div>
        )}
        {!duplicateMatch && matchingClient && (
          <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-xs text-blue-900 dark:text-blue-200">
            Existing Client detected: <strong>{matchingClient.fullName}</strong> ({matchingClient.id}) shares this contact for cross-sell tracking.
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <FieldLabel required>Full Name</FieldLabel>
            <Input
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                const parts = e.target.value.trim().split(/\s+/);
                if (!firstName) setFirstName(parts[0] || '');
              }}
              placeholder="e.g. Aaravendra Kulkarni"
            />
          </div>
          <div>
            <FieldLabel required>Mobile</FieldLabel>
            <Input value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="+91 98200 12345" />
          </div>
          <div>
            <FieldLabel>Email</FieldLabel>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.in" />
          </div>
          <div>
            <FieldLabel>Lead Source</FieldLabel>
            <NativeSelect value={leadSource} onChange={(e) => setLeadSource(e.target.value)}>
              {leadSourceOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Assigned RM (Lead Owner)</FieldLabel>
            <NativeSelect value={leadOwnerId} onChange={(e) => setLeadOwnerId(e.target.value)}>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name} ({e.email})</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Financial Segment</FieldLabel>
            <NativeSelect value={segment} onChange={(e) => setSegment(e.target.value as Segment)}>
              {SEGMENTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Primary Product Interest</FieldLabel>
            <NativeSelect value={productInterest} onChange={(e) => setProductInterest(e.target.value as ProductCategory)}>
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'NIF' ? state.settings.nifDisplayName : cat}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Expected Investment / Value (₹)</FieldLabel>
            <Input
              type="number"
              min={0}
              step={50000}
              value={expectedInvestment}
              onChange={(e) => setExpectedInvestment(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel>Lead Status</FieldLabel>
            <NativeSelect
              value={leadStatus}
              disabled={isConverted}
              onChange={(e) => setLeadStatus(e.target.value as LeadStatus)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </NativeSelect>
          </div>
          {leadStatus === 'CLOSED' && (
            <div>
              <FieldLabel>Closure Outcome</FieldLabel>
              <NativeSelect
                value={closureOutcome}
                disabled={isConverted}
                onChange={(e) => setClosureOutcome(e.target.value as ClosureOutcome)}
              >
                {isConverted && <option value="Converted">Converted</option>}
                {NON_CONVERTED_OUTCOMES.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </NativeSelect>
            </div>
          )}
          {requiresLostReason && (
            <div className="sm:col-span-2">
              <FieldLabel required>Lost / Unqualified Reason</FieldLabel>
              <Input
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                placeholder="Mandatory: state exact reason (e.g. Chose competitor, Budget mismatch, Unreachable after 4 attempts)..."
              />
            </div>
          )}
          <div>
            <FieldLabel>Working Stage</FieldLabel>
            <NativeSelect
              value={workingStage}
              disabled={isConverted}
              onChange={(e) => setWorkingStage(e.target.value as WorkingStage)}
            >
              {(isConverted ? WORKING_STAGES : ACTIVE_WORKING_STAGES).map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Priority</FieldLabel>
            <NativeSelect value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </NativeSelect>
          </div>
          <div>
            <FieldLabel>Next Follow-up Date</FieldLabel>
            <Input type="date" value={nextFollowUpDate} onChange={(e) => setNextFollowUpDate(e.target.value)} />
          </div>
          <div>
            <FieldLabel>City</FieldLabel>
            <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Mumbai / Pune / Thane" />
          </div>
          <div>
            <FieldLabel>Date of Birth (RM Birthday Alert)</FieldLabel>
            <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel>What Client Needs / Advisory Goal</FieldLabel>
            <Input
              value={financialRequirements}
              onChange={(e) => {
                setFinancialRequirements(e.target.value);
                setFinancialGoalsSummary(e.target.value);
              }}
              placeholder="e.g. Monthly SIP ₹50k for retirement + ₹2 Cr term cover + health floater"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setShowProgressive((v) => !v)}
            className="text-xs font-semibold text-[#12A89D] hover:underline cursor-pointer"
          >
            {showProgressive
              ? '− Hide Extra Profile & Multi-Product Fields'
              : '+ Expand Extra Fields (Company, Alt Mobile, Multi-Products, Enquiry Date, Consent)'}
          </button>

          {showProgressive && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-3">
              <div>
                <FieldLabel>Alternate Mobile</FieldLabel>
                <Input value={altMobile} onChange={(e) => setAltMobile(e.target.value)} placeholder="+91 ..." />
              </div>
              <div>
                <FieldLabel>Enquiry Date</FieldLabel>
                <Input type="date" value={enquiryDate} onChange={(e) => setEnquiryDate(e.target.value)} />
              </div>
              <div>
                <FieldLabel>Company / Business</FieldLabel>
                <Input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Organization name" />
              </div>
              <div>
                <FieldLabel>Designation / Role</FieldLabel>
                <Input value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Director / Founder" />
              </div>
              <div>
                <FieldLabel>Relationship Type</FieldLabel>
                <NativeSelect
                  value={relationshipCategory}
                  onChange={(e) => setRelationshipCategory(e.target.value as 'New' | 'Existing')}
                >
                  <option value="New">New Prospect</option>
                  <option value="Existing">Existing Family / Group Relationship</option>
                </NativeSelect>
              </div>
              <div>
                <FieldLabel>Referral / Source Details</FieldLabel>
                <Input
                  value={referralDetails}
                  onChange={(e) => setReferralDetails(e.target.value)}
                  placeholder="Referred by / Event name"
                />
              </div>
              <div>
                <FieldLabel>Preferred Channel</FieldLabel>
                <NativeSelect
                  value={preferredChannel}
                  onChange={(e) => setPreferredChannel(e.target.value as CommunicationMethod)}
                >
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Phone Call">Phone Call</option>
                  <option value="Email">Email</option>
                  <option value="In-Person Meeting">In-Person Meeting</option>
                </NativeSelect>
              </div>
              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={communicationConsent}
                    onChange={(e) => setCommunicationConsent(e.target.checked)}
                    className="w-4 h-4 accent-[#12A89D]"
                  />
                  <span>Communication Consent Recorded</span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <FieldLabel>Interested Products (Multi-Select)</FieldLabel>
                <div className="flex flex-wrap gap-2 mt-1">
                  {(['Mutual Funds', 'SIP', 'LIC', 'Health Insurance', 'PMS', 'SIF', 'Fixed Deposits', 'NPS'] as ProductCategory[]).map((cat) => (
                    <label
                      key={cat}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={interestedProducts.includes(cat)}
                        onChange={() => toggleProductChoice(cat)}
                        className="accent-[#12A89D]"
                      />
                      <span>{cat}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2">
                <FieldLabel>Financial Requirements &amp; Goals Summary</FieldLabel>
                <Input
                  value={financialRequirements}
                  onChange={(e) => {
                    setFinancialRequirements(e.target.value);
                    setFinancialGoalsSummary(e.target.value);
                  }}
                  placeholder="e.g. Retirement corpus + Term protection + Tax saving ELSS"
                />
              </div>
            </div>
          )}
        </div>

        <div>
          <FieldLabel>Advisory Notes</FieldLabel>
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Discovery context, risk appetite, or special instructions..." />
        </div>
      </form>
    </ModalDialog>
  );
}

// Lead-to-Client Conversion Confirmation Modal (Section 7)
function ConvertToClientModal({
  lead,
  matchingClient,
  onClose,
  onConfirm,
}: {
  lead: Lead;
  matchingClient?: ReturnType<ReturnType<typeof useCRM>['findMatchingClientForLead']>;
  onClose: () => void;
  onConfirm: (payload: Parameters<ReturnType<typeof useCRM>['convertLeadToClient']>[0]) => void;
}) {
  const { state } = useCRM();
  const [mode, setMode] = useState<'create' | 'link'>(matchingClient ? 'link' : 'create');
  const [city, setCity] = useState(lead.city || 'Mumbai');
  const [dob, setDob] = useState(lead.dob || '1982-07-15');
  const [panMasked, setPanMasked] = useState('');
  const [investmentHeadId, setInvestmentHeadId] = useState(state.employees[0]?.id || 'EMP-03');
  const [checklist, setChecklist] = useState({
    kycVerified: isKycVerifiedStatus(lead.kycStatus),
    documentsCollected: lead.documentStatus === 'Verified' || lead.documentStatus === 'Received',
    goalAlignmentReviewed: true,
    rmAssigned: Boolean(lead.leadOwnerId),
    clientConsentConfirmed: true,
  });

  const linkedGoalsCount = state.goals.filter(
    (g) => g.linkedType === 'Lead' && g.linkedId === lead.id
  ).length;

  const requiredValid =
    Boolean(lead.fullName.trim()) &&
    Boolean(lead.mobile.trim()) &&
    Boolean(lead.segment) &&
    (mode === 'link' || (Boolean(city.trim()) && Boolean(dob)));

  const allChecklistChecked = Object.values(checklist).every(Boolean);

  const handleConfirm = () => {
    if (!requiredValid) {
      toast.error('Required onboarding fields (Name, Mobile, Segment, City, DOB) must be completed.');
      return;
    }
    if (!allChecklistChecked) {
      toast.error('Please confirm all onboarding checklist items before converting.');
      return;
    }
    onConfirm({
      leadId: lead.id,
      mode,
      existingClientId: matchingClient?.id,
      city,
      dob,
      panMasked,
      investmentHeadId,
      checklist,
    });
  };

  return (
    <ModalDialog
      open={true}
      onOpenChange={(o) => !o && onClose()}
      title={`Convert Lead to Client · ${lead.id}`}
      description="Validates onboarding fields, links or creates a Client Master record, preserves goals & activities, and marks Lead as Closed (Converted)."
      maxWidth="max-w-2xl"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="accent"
            size="sm"
            onClick={handleConfirm}
            disabled={!requiredValid || !allChecklistChecked}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Confirm Conversion
          </Button>
        </>
      }
    >
      <div className="space-y-5 text-xs">
        {/* Existing Client Detection */}
        {matchingClient ? (
          <div className="p-3.5 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-blue-900 dark:text-blue-200">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Matching Client Detected: {matchingClient.fullName} ({matchingClient.id})</span>
            </div>
            <p className="text-blue-800 dark:text-blue-300">
              Mobile or email matches an existing Client Master record. Choose whether to link this lead&apos;s goals and activity history to the existing client or create a separate client record.
            </p>
            <div className="flex items-center gap-4 pt-1">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="radio"
                  checked={mode === 'link'}
                  onChange={() => setMode('link')}
                  className="accent-[#12A89D]"
                />
                <span>Link to Existing Client ({matchingClient.id})</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="radio"
                  checked={mode === 'create'}
                  onChange={() => setMode('create')}
                  className="accent-[#12A89D]"
                />
                <span>Create Separate Client Record</span>
              </label>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
            No duplicate mobile/email found in Client Master. A new Client Master record will be created.
          </div>
        )}

        {/* Required Client Onboarding Fields */}
        {mode === 'create' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel required>Client City</FieldLabel>
              <Input value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div>
              <FieldLabel required>Date of Birth</FieldLabel>
              <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
            </div>
            <div>
              <FieldLabel>PAN Reference (Masked Demo)</FieldLabel>
              <Input value={panMasked} onChange={(e) => setPanMasked(e.target.value.toUpperCase())} />
            </div>
            <div>
              <FieldLabel>Investment Head</FieldLabel>
              <NativeSelect value={investmentHeadId} onChange={(e) => setInvestmentHeadId(e.target.value)}>
                {state.employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.name} ({e.role})</option>
                ))}
              </NativeSelect>
            </div>
          </div>
        )}

        {/* Onboarding Checklist */}
        <div className="space-y-2">
          <div className="font-semibold text-[#14243A] dark:text-white">
            Client Onboarding Checklist (Required)
          </div>
          <div className="grid grid-cols-1 gap-2 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0F1929]">
            {[
              { key: 'kycVerified', label: 'KYC & CKYC verification status confirmed' },
              { key: 'documentsCollected', label: 'Identity, PAN, and Bank Mandate documents verified' },
              { key: 'goalAlignmentReviewed', label: `Financial goals aligned & preserved (${linkedGoalsCount} linked goal${linkedGoalsCount === 1 ? '' : 's'})` },
              { key: 'rmAssigned', label: 'Relationship Manager & Investment Head assigned' },
              { key: 'clientConsentConfirmed', label: 'Client onboarding consent & risk profile signed' },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2.5 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={checklist[item.key as keyof typeof checklist]}
                  onChange={(e) =>
                    setChecklist((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="w-4 h-4 rounded accent-[#12A89D]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Governance Note */}
        <div className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200">
          <strong>Conversion Policy:</strong> Converting a lead closes the lead with outcome <em>Converted</em> and preserves {linkedGoalsCount} financial goal(s) and {lead.activities.length} activity log(s). Investments and Revenue must be recorded separately once funds are deployed.
        </div>
      </div>
    </ModalDialog>
  );
}
