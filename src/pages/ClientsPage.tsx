import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpDown,
  Bookmark,
  Check,
  Columns3,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import * as Popover from '@radix-ui/react-popover';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  CLIENT_ACCOUNT_OPENING_STATUSES,
  CLIENT_KYC_STATUSES,
  CLIENT_STATUSES,
  Client,
  ClientStatus,
  ClientTableSavedView,
  ClientType,
  NomineeStatus,
  PRODUCT_CATEGORIES,
  Segment,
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
  SemanticStatus,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/src/components/ui/primitives';
import { ClientFormModal } from '@/src/components/clients/ClientFormModal';
import { AumConfigModal } from '@/src/components/clients/AumConfigModal';
import { ExcelImportModal } from '@/src/components/import/ExcelImportModal';
import {
  exportToCSV,
  exportToExcelXLS,
  formatDateIN,
  formatINR,
  formatINRCompact,
  formatPercent,
  getTodayISO_IST,
} from '@/src/lib/formatters';
import { isKycVerifiedStatus, maskPhoneDisplay } from '@/src/lib/validators';
import { DEFAULT_AUM_RANGES } from '@/src/lib/migrations';
import {
  buildAllClientMetricsMap,
  buildFamilyGroupsSummary,
  ClientAdvancedFilters,
  ClientQuickFilter,
  ClientSortOption,
  computeClientMasterSummary,
  computeFilteredPortfolioSummary,
  computeRmSummaries,
  countActiveClientFilters,
  createDefaultClientFilters,
  filterAndSortClients,
  getRmColor,
} from '@/src/lib/clientAum';
import { downloadClientMasterReportPdf, pdfINR } from '@/src/lib/clientMasterPdf';
import { cn } from '@/src/lib/utils';

export interface ColumnDef {
  id: string;
  label: string;
  align?: 'left' | 'right';
}

const ALL_CLIENT_COLUMNS: ColumnDef[] = [
  { id: 'serialNumber', label: 'S.No.' },
  { id: 'id', label: 'Client ID' },
  { id: 'fullName', label: 'Client Name' },
  { id: 'mobile', label: 'Mobile Number' },
  { id: 'email', label: 'Email' },
  { id: 'relationshipManagerId', label: 'Assigned RM' },
  { id: 'segment', label: 'Client Classification' },
  { id: 'invested', label: 'Total Invested Amount', align: 'right' },
  { id: 'currentValue', label: 'Current AUM', align: 'right' },
  { id: 'gainLoss', label: 'Gain / Loss', align: 'right' },
  { id: 'roi', label: 'ROI', align: 'right' },
  { id: 'clientStatus', label: 'Client Status' },
  { id: 'lastReviewDate', label: 'Last Review Date' },
  { id: 'nextFollowUp', label: 'Next Follow-up' },
  // Optional columns toggled via Customize Columns
  { id: 'clientType', label: 'Client Type' },
  { id: 'city', label: 'City' },
  { id: 'dob', label: 'Date of Birth' },
  { id: 'age', label: 'Age' },
  { id: 'kycStatus', label: 'KYC Status' },
  { id: 'accountOpeningStatus', label: 'Account Opening' },
  { id: 'nomineeStatus', label: 'Nominee Status' },
  { id: 'familyGroupId', label: 'Family Group ID' },
  { id: 'lastValuationDate', label: 'Last Valuation Date' },
];

const DEFAULT_VISIBLE_COLS = [
  'id',
  'fullName',
  'mobile',
  'relationshipManagerId',
  'currentValue',
  'roi',
  'nextFollowUp',
];

const SORT_OPTIONS: { id: ClientSortOption; label: string }[] = [
  { id: 'aum_desc', label: 'Highest AUM to Lowest' },
  { id: 'aum_asc', label: 'Lowest AUM to Highest' },
  { id: 'invested_desc', label: 'Highest Invested Amount' },
  { id: 'gain_desc', label: 'Highest Gain' },
  { id: 'loss_desc', label: 'Highest Loss' },
  { id: 'roi_desc', label: 'Highest ROI' },
  { id: 'recent_desc', label: 'Recently Added Clients' },
  { id: 'review_asc', label: 'Upcoming Client Reviews' },
];

const QUICK_FILTER_OPTIONS: { id: ClientQuickFilter; label: string }[] = [
  { id: 'TOP_10_AUM', label: 'Top 10 Clients by AUM' },
  { id: 'TOP_25_AUM', label: 'Top 25 Clients by AUM' },
  { id: 'TOP_50_AUM', label: 'Top 50 Clients by AUM' },
  { id: 'NEGATIVE_RETURNS', label: 'Clients with Negative Returns' },
  { id: 'NO_INVESTMENTS', label: 'Clients Without Investments' },
  { id: 'HIGH_VALUE', label: 'High-Value Clients' },
  { id: 'DUE_FOR_REVIEW', label: 'Clients Due for Review' },
];

type ExportScope = 'filtered' | 'all' | 'top10' | 'top25' | 'top50' | 'rm_wise' | 'family_wise';

export default function ClientsPage() {
  const {
    state,
    activeActor,
    privacyMaskEnabled,
    togglePrivacyMask,
    getEmployeeName,
    bulkUpdateClients,
    archiveClient,
    deleteClient,
    updateSettings,
  } = useCRM();
  const navigate = useNavigate();
  const today = getTodayISO_IST();

  const [activeSubTab, setActiveSubTab] = useState<'directory' | 'rm' | 'family'>('directory');

  // Draft vs Applied filters (Apply Filters commits staged advanced filter edits; quick filters/search apply immediately)
  const [appliedFilters, setAppliedFilters] = useState<ClientAdvancedFilters>(() =>
    createDefaultClientFilters()
  );
  const [draftFilters, setDraftFilters] = useState<ClientAdvancedFilters>(() =>
    createDefaultClientFilters()
  );
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [rmSearchQuery, setRmSearchQuery] = useState('');
  const [familySearchQuery, setFamilySearchQuery] = useState('');

  const [visibleCols, setVisibleCols] = useState<string[]>(DEFAULT_VISIBLE_COLS);
  const [activeViewId, setActiveViewId] = useState<string>('');
  const [newViewName, setNewViewName] = useState('');

  const [sortBy, setSortBy] = useState<ClientSortOption>('aum_desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkRmId, setBulkRmId] = useState(state.employees[0]?.id || 'EMP-03');
  const [bulkStatus, setBulkStatus] = useState<ClientStatus>('Active');
  const [bulkSegment, setBulkSegment] = useState<Segment>('HNI');

  const [addOpen, setAddOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);

  const [exportScope, setExportScope] = useState<ExportScope>('filtered');

  const isReviewer = activeActor.accessRole === 'Reviewer';
  const canBulkManage = activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager';
  const canExportSensitive = !isReviewer;
  const mustMaskExport = privacyMaskEnabled || !canExportSensitive;

  const aumRanges = useMemo(
    () =>
      state.settings.aumRanges && state.settings.aumRanges.length > 0
        ? state.settings.aumRanges
        : DEFAULT_AUM_RANGES,
    [state.settings.aumRanges]
  );

  // Core computed metrics, family consolidation & RM summaries
  const metricsMap = useMemo(
    () => buildAllClientMetricsMap(state.clients, state.investments, state.reviews, state.tasks, today),
    [state.clients, state.investments, state.reviews, state.tasks, today]
  );

  const familyBundle = useMemo(
    () => buildFamilyGroupsSummary(state.clients, state.investments, metricsMap),
    [state.clients, state.investments, metricsMap]
  );

  const companySummary = useMemo(
    () => computeClientMasterSummary(state.clients, metricsMap),
    [state.clients, metricsMap]
  );

  const rmSummaries = useMemo(
    () => computeRmSummaries(state.employees, state.clients, state.tasks, metricsMap, state.settings),
    [state.employees, state.clients, state.tasks, metricsMap, state.settings]
  );

  const filteredClients = useMemo(
    () =>
      filterAndSortClients(
        state.clients,
        appliedFilters,
        sortBy,
        metricsMap,
        familyBundle.clientToGroupId,
        state.settings
      ),
    [state.clients, appliedFilters, sortBy, metricsMap, familyBundle.clientToGroupId, state.settings]
  );

  const filteredSummary = useMemo(
    () => computeFilteredPortfolioSummary(filteredClients, metricsMap, companySummary.totalAum),
    [filteredClients, metricsMap, companySummary.totalAum]
  );

  const activeFilterCount = useMemo(() => countActiveClientFilters(appliedFilters), [appliedFilters]);
  const hasPendingDraftChanges = useMemo(
    () => JSON.stringify(draftFilters) !== JSON.stringify(appliedFilters),
    [draftFilters, appliedFilters]
  );

  const totalPages = Math.max(1, Math.ceil(filteredClients.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedClients = useMemo(
    () => filteredClients.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredClients, safePage, pageSize]
  );

  const searchableRmList = useMemo(() => {
    const q = rmSearchQuery.trim().toLowerCase();
    return state.employees.filter(
      (e) => !q || e.name.toLowerCase().includes(q) || e.role.toLowerCase().includes(q)
    );
  }, [state.employees, rmSearchQuery]);

  const filteredFamilyGroups = useMemo(() => {
    const q = familySearchQuery.trim().toLowerCase();
    return familyBundle.groups.filter((g) => {
      if (!q) return true;
      const memberText = g.members.map((m) => `${m.client.fullName} ${m.client.id}`).join(' ').toLowerCase();
      return (
        g.familyGroupId.toLowerCase().includes(q) ||
        g.familyLabel.toLowerCase().includes(q) ||
        memberText.includes(q)
      );
    });
  }, [familyBundle.groups, familySearchQuery]);

  const commitImmediateFilterPatch = (patch: Partial<ClientAdvancedFilters>) => {
    setDraftFilters((prev) => ({ ...prev, ...patch }));
    setAppliedFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  const handleApplyFilters = () => {
    setAppliedFilters({ ...draftFilters });
    setPage(1);
    toast.success('Applied Client Master filters.');
  };

  const handleResetFilters = () => {
    const clean = createDefaultClientFilters();
    setDraftFilters(clean);
    setAppliedFilters(clean);
    setActiveViewId('');
    setSortBy('aum_desc');
    setPage(1);
    toast.info('Reset all Client Master filters.');
  };

  const toggleSortColumn = (colId: string) => {
    const mapColToSort: Record<string, ClientSortOption> = {
      currentValue: sortBy === 'aum_desc' ? 'aum_asc' : 'aum_desc',
      invested: 'invested_desc',
      gainLoss: sortBy === 'gain_desc' ? 'loss_desc' : 'gain_desc',
      roi: 'roi_desc',
      nextFollowUp: 'review_asc',
      fullName: 'name_asc',
      id: 'id_asc',
    };
    if (mapColToSort[colId]) {
      setSortBy(mapColToSort[colId]);
      setPage(1);
    }
  };

  const applySavedView = (viewId: string) => {
    setActiveViewId(viewId);
    const view = state.settings.savedClientViews.find((v) => v.id === viewId);
    if (!view) return;
    setVisibleCols(view.visibleColumns);
    const nextPatch: Partial<ClientAdvancedFilters> = {
      segment: view.filters.segment || 'ALL',
      clientStatus: view.filters.status || 'ALL',
      kycStatus: view.filters.kycStatus || 'ALL',
      accountOpeningStatus: view.filters.accountOpeningStatus || 'ALL',
      clientType: view.filters.clientType || 'ALL',
      nomineeStatus: view.filters.nomineeStatus || 'ALL',
      rmId: view.filters.rmId || 'ALL',
      aumRangeId: view.filters.aumRangeId || 'ALL',
      productCategory: view.filters.productCategory || 'ALL',
    };
    commitImmediateFilterPatch(nextPatch);
  };

  const saveCurrentView = () => {
    const trimmed = newViewName.trim();
    if (!trimmed) {
      toast.error('Enter a view name first.');
      return;
    }
    const newView: ClientTableSavedView = {
      id: `VIEW-${Date.now()}`,
      name: trimmed,
      visibleColumns: visibleCols,
      filters: {
        segment: appliedFilters.segment !== 'ALL' ? appliedFilters.segment : undefined,
        status: appliedFilters.clientStatus !== 'ALL' ? appliedFilters.clientStatus : undefined,
        kycStatus: appliedFilters.kycStatus !== 'ALL' ? appliedFilters.kycStatus : undefined,
        accountOpeningStatus:
          appliedFilters.accountOpeningStatus !== 'ALL'
            ? appliedFilters.accountOpeningStatus
            : undefined,
        clientType: appliedFilters.clientType !== 'ALL' ? appliedFilters.clientType : undefined,
        nomineeStatus:
          appliedFilters.nomineeStatus !== 'ALL' ? appliedFilters.nomineeStatus : undefined,
        rmId: appliedFilters.rmId !== 'ALL' ? appliedFilters.rmId : undefined,
        aumRangeId: appliedFilters.aumRangeId !== 'ALL' ? appliedFilters.aumRangeId : undefined,
        productCategory:
          appliedFilters.productCategory !== 'ALL' ? appliedFilters.productCategory : undefined,
      },
      sortBy,
      sortDir: 'desc',
    };
    updateSettings({
      ...state.settings,
      savedClientViews: [...state.settings.savedClientViews, newView],
    });
    setActiveViewId(newView.id);
    setNewViewName('');
    toast.success(`Saved view "${trimmed}".`);
  };

  // ---------- Exports (CSV / Excel / Printable PDF across Scopes with RBAC guard) ----------
  const getScopedExportClients = (scope: ExportScope): Client[] => {
    if (scope === 'all') {
      return state.clients.filter((c) => !c.isArchived);
    }
    if (scope === 'top10' || scope === 'top25' || scope === 'top50') {
      const limit = scope === 'top10' ? 10 : scope === 'top25' ? 25 : 50;
      return [...state.clients]
        .filter((c) => !c.isArchived && (metricsMap.get(c.id)?.currentAum ?? 0) > 0)
        .sort(
          (a, b) =>
            (metricsMap.get(b.id)?.currentAum ?? 0) - (metricsMap.get(a.id)?.currentAum ?? 0)
        )
        .slice(0, limit);
    }
    if (scope === 'rm_wise') {
      return [...filteredClients].sort((a, b) => {
        const rmA = getEmployeeName(a.assignments.primaryRmId);
        const rmB = getEmployeeName(b.assignments.primaryRmId);
        const cmp = rmA.localeCompare(rmB);
        if (cmp !== 0) return cmp;
        return (metricsMap.get(b.id)?.currentAum ?? 0) - (metricsMap.get(a.id)?.currentAum ?? 0);
      });
    }
    return filteredClients;
  };

  const buildClientExportRows = (list: Client[], useAsciiCurrency = false) => {
    const money = (v: number | null, sign = false) =>
      v === null
        ? 'N/A'
        : useAsciiCurrency
        ? pdfINR(v, sign)
        : formatINR(v, sign);

    return list.map((c, idx) => {
      const m = metricsMap.get(c.id)!;
      return {
        serialNumber: String(idx + 1),
        id: c.id,
        fullName: c.fullName,
        mobile: mustMaskExport ? maskPhoneDisplay(c.mobile) : c.mobile,
        email: mustMaskExport ? 'Restricted / Masked' : c.email,
        relationshipManagerId: getEmployeeName(c.assignments.primaryRmId),
        segment: c.classificationOverride?.isOverridden
          ? `${c.segment} (Override)`
          : c.segment,
        invested: money(m.investedAmount),
        currentValue: money(m.currentAum),
        gainLoss: money(m.absoluteGainLoss, true),
        roi:
          m.displayRoiPct !== null
            ? `${formatPercent(m.displayRoiPct, true)}${m.returnMethod === 'XIRR' ? ' XIRR' : ''}`
            : 'N/A',
        clientStatus: c.clientStatus,
        lastReviewDate: m.lastReviewDate ? formatDateIN(m.lastReviewDate) : 'N/A',
        nextFollowUp: m.nextFollowUpDate ? formatDateIN(m.nextFollowUpDate) : 'N/A',
        clientType: c.clientType,
        city: c.city,
        dob: formatDateIN(c.dob),
        age: m.age !== null ? `${m.age} yrs` : 'N/A',
        kycStatus: c.kycDetails.kycStatus,
        accountOpeningStatus: c.kycDetails.accountOpeningStatus,
        nomineeStatus: c.nomineeStatus,
        familyGroupId: familyBundle.clientToGroupId.get(c.id) || '—',
        lastValuationDate: m.lastValuationDate ? formatDateIN(m.lastValuationDate) : 'N/A',
      };
    });
  };

  const runExport = (format: 'csv' | 'xls' | 'pdf', scopeOverride?: ExportScope) => {
    const scope = scopeOverride || exportScope;
    if (!canExportSensitive && !privacyMaskEnabled) {
      toast.error('Reviewers can only export privacy-masked operational records.');
      return;
    }

    if (scope === 'family_wise') {
      const famRows = filteredFamilyGroups.map((g, i) => ({
        sno: String(i + 1),
        familyGroupId: g.familyGroupId,
        familyLabel: g.familyLabel,
        linkedClients: g.members
          .map(
            (m) =>
              `${m.client.fullName} (${m.client.id}: ${
                format === 'pdf'
                  ? pdfINR(m.metrics.currentAum)
                  : m.metrics.currentAum !== null
                  ? formatINR(m.metrics.currentAum)
                  : 'N/A'
              })`
          )
          .join('; '),
        nonClientExcluded: String(g.nomineesWithoutClientPortfolioCount),
        consolidatedInvested:
          format === 'pdf' ? pdfINR(g.consolidatedInvested) : formatINR(g.consolidatedInvested),
        consolidatedAum:
          format === 'pdf' ? pdfINR(g.consolidatedAum) : formatINR(g.consolidatedAum),
        consolidatedGainLoss:
          format === 'pdf'
            ? pdfINR(g.consolidatedGainLoss, true)
            : formatINR(g.consolidatedGainLoss, true),
      }));

      const famCols: { key: keyof (typeof famRows)[0]; label: string }[] = [
        { key: 'sno', label: 'S.No.' },
        { key: 'familyGroupId', label: 'Family Group ID' },
        { key: 'familyLabel', label: 'Household / Primary Client' },
        { key: 'linkedClients', label: 'Linked Client Portfolios & Individual AUM' },
        { key: 'nonClientExcluded', label: 'Non-Client Nominees Excluded' },
        { key: 'consolidatedInvested', label: 'Consolidated Invested' },
        { key: 'consolidatedAum', label: 'Consolidated Family AUM' },
        { key: 'consolidatedGainLoss', label: 'Consolidated Gain / Loss' },
      ];

      if (format === 'csv') {
        exportToCSV(`iyojana_family_aum_${today}.csv`, famRows, famCols);
      } else if (format === 'xls') {
        exportToExcelXLS(`iyojana_family_aum_${today}.xls`, 'Family AUM', famRows, famCols);
      } else {
        downloadClientMasterReportPdf({
          title: 'Family-Wise Consolidated AUM Report',
          subtitle: 'Linked valid client portfolios only (joint holdings deduplicated; non-client nominees excluded)',
          generatedBy: `${activeActor.name} (${activeActor.accessRole})`,
          summaryPairs: [
            { label: 'Family Groups', value: String(famRows.length) },
            { label: 'Company Total AUM', value: pdfINR(companySummary.totalAum) },
            { label: 'Total Invested', value: pdfINR(companySummary.totalInvested) },
          ],
          headers: famCols.map((c) => c.label),
          rows: famRows.map((r) => famCols.map((c) => String(r[c.key]))),
          filename: `iyojana_family_aum_${today}.pdf`,
        });
      }
      toast.success(`Exported Family-wise AUM report (${format.toUpperCase()}).`);
      return;
    }

    const list = getScopedExportClients(scope);
    const scopeLabels: Record<ExportScope, string> = {
      filtered: 'Filtered Clients',
      all: 'All Clients',
      top10: 'Top 10 Clients by AUM',
      top25: 'Top 25 Clients by AUM',
      top50: 'Top 50 Clients by AUM',
      rm_wise: 'RM-wise Client Records',
      family_wise: 'Family-wise AUM',
    };

    const cols = ALL_CLIENT_COLUMNS.filter((c) => visibleCols.includes(c.id)).map((c) => ({
      key: c.id as keyof ReturnType<typeof buildClientExportRows>[0],
      label: c.label,
    }));

    const rows = buildClientExportRows(list, format === 'pdf');

    if (format === 'csv') {
      exportToCSV(`iyojana_clients_${scope}_${today}.csv`, rows, cols);
    } else if (format === 'xls') {
      exportToExcelXLS(`iyojana_clients_${scope}_${today}.xls`, 'Client Master', rows, cols);
    } else {
      const scopeTotals = computeFilteredPortfolioSummary(
        list,
        metricsMap,
        companySummary.totalAum
      );
      downloadClientMasterReportPdf({
        title: `Client Master Report — ${scopeLabels[scope]}`,
        subtitle: `Scope: ${scopeLabels[scope]} | Records: ${list.length} | Masking: ${
          mustMaskExport ? 'Sensitive Fields Masked' : 'Authorized Full View'
        }`,
        generatedBy: `${activeActor.name} (${activeActor.accessRole})`,
        summaryPairs: [
          { label: 'Matching Clients', value: String(scopeTotals.matchingCount) },
          { label: 'Combined AUM', value: pdfINR(scopeTotals.combinedAum) },
          { label: 'Combined Invested', value: pdfINR(scopeTotals.combinedInvested) },
          { label: 'Combined Gain/Loss', value: pdfINR(scopeTotals.combinedGainLoss, true) },
          { label: 'Avg AUM / Client', value: pdfINR(scopeTotals.averageAumPerClient) },
          {
            label: '% of Company AUM',
            value: `${scopeTotals.shareOfCompanyAumPct.toFixed(1)}%`,
          },
        ],
        headers: cols.map((c) => c.label),
        rows: rows.map((r) => cols.map((c) => String(r[c.key] ?? ''))),
        filename: `iyojana_clients_${scope}_${today}.pdf`,
      });
    }
    toast.success(`Exported ${list.length} record(s) (${scopeLabels[scope]} · ${format.toUpperCase()}).`);
  };

  const toggleSelectAllPage = (checked: boolean) => {
    if (checked) {
      setSelectedIds(Array.from(new Set([...selectedIds, ...paginatedClients.map((c) => c.id)])));
    } else {
      const pageSet = new Set(paginatedClients.map((c) => c.id));
      setSelectedIds(selectedIds.filter((id) => !pageSet.has(id)));
    }
  };

  const statusTone = (status: ClientStatus) => {
    if (status === 'Active' || status === 'Existing') return 'green' as const;
    if (status === 'New') return 'blue' as const;
    if (status === 'Review Due' || status === 'High Priority') return 'amber' as const;
    return 'neutral' as const;
  };

  const kycTone = (kyc: string) => {
    if (isKycVerifiedStatus(kyc)) return 'green' as const;
    if (kyc === 'Rejected') return 'red' as const;
    return 'amber' as const;
  };

  const nomineeTone = (status: NomineeStatus) => {
    if (status === 'Available' || status === 'Not Applicable') return 'green' as const;
    if (status === 'Not Available') return 'red' as const;
    return 'amber' as const;
  };

  const activeColSet = new Set(visibleCols);

  const summaryCards = [
    {
      id: 'total',
      label: 'Total Clients',
      value: String(companySummary.totalClients),
      sub: 'Non-archived records',
      active:
        appliedFilters.activeBand === 'ALL' &&
        appliedFilters.quickFilter === 'NONE' &&
        appliedFilters.aumRangeId === 'ALL',
      onClick: () =>
        commitImmediateFilterPatch({
          activeBand: 'ALL',
          clientStatus: 'ALL',
          quickFilter: 'NONE',
          aumRangeId: 'ALL',
        }),
    },
    {
      id: 'active',
      label: 'Active Clients',
      value: String(companySummary.activeClients),
      sub: 'Serviced portfolios',
      tone: 'text-[#16A34A] dark:text-emerald-400',
      active: appliedFilters.activeBand === 'ACTIVE_ONLY',
      onClick: () =>
        commitImmediateFilterPatch({
          activeBand: appliedFilters.activeBand === 'ACTIVE_ONLY' ? 'ALL' : 'ACTIVE_ONLY',
          clientStatus: 'ALL',
        }),
    },
    {
      id: 'inactive',
      label: 'Inactive Clients',
      value: String(companySummary.inactiveClients),
      sub: 'Dormant / paused',
      tone: 'text-slate-600 dark:text-slate-300',
      active: appliedFilters.activeBand === 'INACTIVE_ONLY',
      onClick: () =>
        commitImmediateFilterPatch({
          activeBand: appliedFilters.activeBand === 'INACTIVE_ONLY' ? 'ALL' : 'INACTIVE_ONLY',
          clientStatus: 'ALL',
        }),
    },
    {
      id: 'aum',
      label: 'Total AUM',
      value: formatINRCompact(companySummary.totalAum),
      sub: formatINR(companySummary.totalAum),
      tone: 'text-[#12A89D]',
      active: sortBy === 'aum_desc' && appliedFilters.quickFilter === 'TOP_10_AUM',
      onClick: () => {
        setSortBy('aum_desc');
        commitImmediateFilterPatch({
          quickFilter: appliedFilters.quickFilter === 'TOP_10_AUM' ? 'NONE' : 'TOP_10_AUM',
        });
      },
    },
    {
      id: 'invested',
      label: 'Total Invested Amount',
      value: formatINRCompact(companySummary.totalInvested),
      sub: formatINR(companySummary.totalInvested),
      active: sortBy === 'invested_desc',
      onClick: () => {
        setSortBy('invested_desc');
        setPage(1);
      },
    },
    {
      id: 'gainloss',
      label: 'Total Gain / Loss',
      value: formatINRCompact(companySummary.totalGainLoss, true),
      sub: formatINR(companySummary.totalGainLoss, true),
      tone:
        companySummary.totalGainLoss > 0
          ? 'text-[#16A34A] dark:text-emerald-400'
          : companySummary.totalGainLoss < 0
          ? 'text-[#DC2626] dark:text-red-400'
          : 'text-slate-500',
      active:
        appliedFilters.quickFilter === 'NEGATIVE_RETURNS' || sortBy === 'gain_desc',
      onClick: () => {
        setSortBy('gain_desc');
        setPage(1);
      },
    },
    {
      id: 'noinv',
      label: 'Clients Without Investments',
      value: String(companySummary.clientsWithoutInvestments),
      sub: '₹0 AUM · Zero holdings',
      tone: 'text-amber-600 dark:text-amber-400',
      active:
        appliedFilters.aumRangeId === 'NO_INVESTMENT' ||
        appliedFilters.quickFilter === 'NO_INVESTMENTS',
      onClick: () =>
        commitImmediateFilterPatch({
          aumRangeId: appliedFilters.aumRangeId === 'NO_INVESTMENT' ? 'ALL' : 'NO_INVESTMENT',
          quickFilter: 'NONE',
        }),
    },
    {
      id: 'review',
      label: 'Clients Due for Review',
      value: String(companySummary.clientsDueForReview),
      sub: 'Review due / overdue',
      tone: 'text-[#DC2626] dark:text-red-400',
      active: appliedFilters.quickFilter === 'DUE_FOR_REVIEW',
      onClick: () =>
        commitImmediateFilterPatch({
          quickFilter:
            appliedFilters.quickFilter === 'DUE_FOR_REVIEW' ? 'NONE' : 'DUE_FOR_REVIEW',
        }),
    },
  ];

  const familyGroupOptions = useMemo(
    () =>
      familyBundle.groups.filter((g) => g.members.length > 1 || Boolean(g.members[0]?.client.familyGroupId)),
    [familyBundle.groups]
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Client Master & AUM Analytics"
        subtitle="Dynamic AUM range filtering, cash-flow aware ROI/XIRR, RM colour-coded portfolios, Family AUM consolidation, and multi-format reporting."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={togglePrivacyMask}>
              {privacyMaskEnabled ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {privacyMaskEnabled ? 'Privacy Mask: On' : 'Privacy Mask: Off'}
            </Button>

            {!isReviewer && (
              <>
                <Button variant="outline" size="sm" onClick={() => setConfigOpen(true)}>
                  <Settings2 className="w-3.5 h-3.5" />
                  Configure AUM &amp; Tiers
                </Button>
              </>
            )}

            {/* Unified Multi-Scope Export Center (CSV, Excel, PDF with RBAC) */}
            <Popover.Root>
              <Popover.Trigger asChild>
                <Button variant="outline" size="sm">
                  <Download className="w-3.5 h-3.5" />
                  Export Reports
                </Button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 w-72 rounded-xl bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 shadow-xl p-3.5 space-y-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#14243A] dark:text-white">
                      Export Client Master Report
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {mustMaskExport
                        ? 'Sensitive mobile/email fields masked per RBAC/Privacy setting.'
                        : 'Includes authorized full contact & portfolio metrics.'}
                    </div>
                  </div>
                  <div>
                    <FieldLabel>Report Scope</FieldLabel>
                    <NativeSelect
                      value={exportScope}
                      onChange={(e) => setExportScope(e.target.value as ExportScope)}
                      className="h-8 text-xs"
                    >
                      <option value="filtered">Filtered Clients ({filteredClients.length})</option>
                      <option value="all">All Active Clients ({companySummary.totalClients})</option>
                      <option value="top10">Top 10 Clients by AUM</option>
                      <option value="top25">Top 25 Clients by AUM</option>
                      <option value="top50">Top 50 Clients by AUM</option>
                      <option value="rm_wise">RM-wise Client Records</option>
                      <option value="family_wise">Family-wise AUM Report</option>
                    </NativeSelect>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => runExport('csv')}>
                      <Download className="w-3 h-3" />
                      CSV
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => runExport('xls')}>
                      <FileSpreadsheet className="w-3 h-3" />
                      Excel
                    </Button>
                    <Button variant="accent" size="sm" onClick={() => runExport('pdf')}>
                      <FileText className="w-3 h-3" />
                      PDF
                    </Button>
                  </div>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>

            {!isReviewer && (
              <>
                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                  <Upload className="w-3.5 h-3.5" />
                  Import PDF / Excel
                </Button>
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => {
                    setEditingClient(null);
                    setAddOpen(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Client
                </Button>
              </>
            )}
          </>
        }
      />

      {/* 1. Clickable Client Master Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
        {summaryCards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={card.onClick}
            className={cn(
              'text-left rounded-xl p-2.5 bg-white dark:bg-[#121E31] border transition-all cursor-pointer hover:border-[#12A89D]/70',
              card.active
                ? 'border-[#12A89D] ring-1 ring-[#12A89D]/30'
                : 'border-slate-200/90 dark:border-slate-800'
            )}
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {card.label}
            </div>
            <div
              className={cn(
                'text-sm font-bold font-mono-num mt-0.5 truncate',
                card.tone || 'text-[#14243A] dark:text-white'
              )}
            >
              {card.value}
            </div>
            <div className="text-[10px] text-slate-400 font-mono-num truncate mt-0.5">
              {card.sub}
            </div>
          </button>
        ))}
      </div>

      {/* Sub-navigation Tabs within Client Master */}
      <Tabs
        value={activeSubTab}
        onValueChange={(v) => setActiveSubTab(v as typeof activeSubTab)}
        className="space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="directory">
              Clients Directory &amp; AUM ({filteredClients.length})
            </TabsTrigger>
            <TabsTrigger value="rm">
              RM Portfolio Breakdown ({rmSummaries.length})
            </TabsTrigger>
            <TabsTrigger value="family">
              Family AUM Consolidation ({familyBundle.groups.length})
            </TabsTrigger>
          </TabsList>

          {activeFilterCount > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="font-medium text-[#12A89D]">
                {activeFilterCount} filter(s) active
              </span>
              <Button variant="ghost" size="sm" onClick={handleResetFilters} className="h-7 px-2 text-xs">
                <RotateCcw className="w-3 h-3" />
                Reset Filters
              </Button>
            </div>
          )}
        </div>

        {/* SUB-TAB 1: DIRECTORY, FILTERS & AUM TABLE */}
        <TabsContent value="directory" className="space-y-4">
          {/* Search + AUM Range + Sort + Saved Views + Advanced Filters */}
          <Card className="p-4 space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 flex-1 flex-wrap">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    value={draftFilters.search}
                    onChange={(e) => commitImmediateFilterPatch({ search: e.target.value })}
                    placeholder="Quick search Client ID, Name, Mobile, Email, Family..."
                    className="pl-9 h-9 text-xs"
                  />
                </div>

                {/* Primary AUM Range Selector */}
                <NativeSelect
                  value={draftFilters.aumRangeId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    commitImmediateFilterPatch({ aumRangeId: nextId });
                    if (nextId === 'CUSTOM') setFiltersExpanded(true);
                  }}
                  className="w-56 h-9 text-xs"
                  aria-label="Filter by AUM range"
                >
                  <option value="ALL">All AUM Ranges</option>
                  {aumRanges.map((rng) => (
                    <option key={rng.id} value={rng.id}>
                      {rng.label}
                    </option>
                  ))}
                  <option value="CUSTOM">Custom AUM range</option>
                </NativeSelect>

                {/* Sort Selector */}
                <NativeSelect
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as ClientSortOption);
                    setPage(1);
                  }}
                  className="w-52 h-9 text-xs"
                  aria-label="Sort clients"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      Sort: {opt.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <NativeSelect
                  value={activeViewId}
                  onChange={(e) => applySavedView(e.target.value)}
                  className="w-44 h-9 text-xs"
                  aria-label="Saved table view"
                >
                  <option value="">Saved Views...</option>
                  {state.settings.savedClientViews.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </NativeSelect>

                <Button
                  variant={filtersExpanded ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => setFiltersExpanded((v) => !v)}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {filtersExpanded ? 'Hide Advanced Filters' : 'Advanced Filters'}
                </Button>

                {/* Customize Columns */}
                <Popover.Root>
                  <Popover.Trigger asChild>
                    <Button variant="outline" size="sm">
                      <Columns3 className="w-3.5 h-3.5" />
                      Columns ({visibleCols.length})
                    </Button>
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      align="end"
                      sideOffset={6}
                      className="z-50 w-64 rounded-xl bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 shadow-xl p-3 space-y-2 max-h-80 overflow-y-auto"
                    >
                      <div className="flex items-center justify-between pb-1 border-b border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-semibold text-[#14243A] dark:text-white">
                          Visible Table Columns
                        </span>
                        <button
                          type="button"
                          onClick={() => setVisibleCols(DEFAULT_VISIBLE_COLS)}
                          className="text-[11px] text-[#12A89D] hover:underline cursor-pointer"
                        >
                          Default
                        </button>
                      </div>
                      {ALL_CLIENT_COLUMNS.map((col) => {
                        const checked = activeColSet.has(col.id);
                        return (
                          <label
                            key={col.id}
                            className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer py-0.5"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setVisibleCols((prev) => [...prev, col.id]);
                                } else if (visibleCols.length > 2) {
                                  setVisibleCols((prev) => prev.filter((id) => id !== col.id));
                                }
                              }}
                              className="accent-[#12A89D]"
                            />
                            <span>{col.label}</span>
                          </label>
                        );
                      })}
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>

                {/* Save View Preset */}
                <Popover.Root>
                  <Popover.Trigger asChild>
                    <Button variant="outline" size="sm">
                      <Bookmark className="w-3.5 h-3.5" />
                      Save View
                    </Button>
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      align="end"
                      sideOffset={6}
                      className="z-50 w-64 rounded-xl bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 shadow-xl p-3 space-y-2.5"
                    >
                      <div className="text-xs font-semibold">Save Current Filter &amp; Columns</div>
                      <Input
                        value={newViewName}
                        onChange={(e) => setNewViewName(e.target.value)}
                        placeholder="e.g. Top HNI - Mumbai"
                        className="h-8 text-xs"
                      />
                      <Button variant="accent" size="sm" className="w-full" onClick={saveCurrentView}>
                        Save View Preset
                      </Button>
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
              </div>
            </div>

            {/* Custom AUM Range Inline Strip when selected */}
            {draftFilters.aumRangeId === 'CUSTOM' && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0F1929] border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-xs">
                <div>
                  <FieldLabel>
                    Minimum AUM (₹){' '}
                    {draftFilters.customAumMin && (
                      <span className="font-mono-num text-[#12A89D]">
                        ({formatINRCompact(Number(draftFilters.customAumMin) || 0)})
                      </span>
                    )}
                  </FieldLabel>
                  <Input
                    type="number"
                    min={0}
                    placeholder="e.g. 500000"
                    value={draftFilters.customAumMin}
                    onChange={(e) =>
                      setDraftFilters((p) => ({ ...p, customAumMin: e.target.value }))
                    }
                    className="h-8 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <FieldLabel>
                    Maximum AUM (₹){' '}
                    {draftFilters.customAumMax && (
                      <span className="font-mono-num text-[#12A89D]">
                        ({formatINRCompact(Number(draftFilters.customAumMax) || 0)})
                      </span>
                    )}
                  </FieldLabel>
                  <Input
                    type="number"
                    min={0}
                    placeholder="e.g. 2500000"
                    value={draftFilters.customAumMax}
                    onChange={(e) =>
                      setDraftFilters((p) => ({ ...p, customAumMax: e.target.value }))
                    }
                    className="h-8 text-xs font-mono-num"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="accent" size="sm" onClick={handleApplyFilters}>
                    Apply Custom Range
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      commitImmediateFilterPatch({
                        aumRangeId: 'ALL',
                        customAumMin: '',
                        customAumMax: '',
                      })
                    }
                  >
                    Clear
                  </Button>
                </div>
              </div>
            )}

            {/* Quick Ranking & Diagnostic Filter Buttons */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-medium text-slate-500 mr-1">Quick Filters:</span>
              {QUICK_FILTER_OPTIONS.map((qOpt) => {
                const isActive = appliedFilters.quickFilter === qOpt.id;
                return (
                  <button
                    key={qOpt.id}
                    type="button"
                    onClick={() =>
                      commitImmediateFilterPatch({
                        quickFilter: isActive ? 'NONE' : qOpt.id,
                      })
                    }
                    className={cn(
                      'px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer',
                      isActive
                        ? 'bg-[#14243A] text-white border-[#14243A] dark:bg-[#12A89D] dark:border-[#12A89D]'
                        : 'bg-white dark:bg-[#0F1929] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#12A89D]'
                    )}
                  >
                    {qOpt.label}
                  </button>
                );
              })}
            </div>

            {/* Full 18-Criteria Advanced Multi-Filter Panel */}
            {filtersExpanded && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <FieldLabel>Client Name</FieldLabel>
                    <Input
                      value={draftFilters.clientName}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, clientName: e.target.value }))
                      }
                      placeholder="Filter by name"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <FieldLabel>Client ID</FieldLabel>
                    <Input
                      value={draftFilters.clientId}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, clientId: e.target.value }))
                      }
                      placeholder="e.g. CL-2007"
                      className="h-8 text-xs font-mono-num"
                    />
                  </div>
                  <div>
                    <FieldLabel>Mobile Number</FieldLabel>
                    <Input
                      value={draftFilters.mobile}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, mobile: e.target.value }))
                      }
                      placeholder="10-digit or partial"
                      className="h-8 text-xs font-mono-num"
                    />
                  </div>
                  <div>
                    <FieldLabel>Email</FieldLabel>
                    <Input
                      value={draftFilters.email}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, email: e.target.value }))
                      }
                      placeholder="Email address"
                      className="h-8 text-xs"
                    />
                  </div>

                  {/* Invested Amount Range */}
                  <div>
                    <FieldLabel>Invested Amount Min (₹)</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      value={draftFilters.investedMin}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, investedMin: e.target.value }))
                      }
                      placeholder="Min ₹"
                      className="h-8 text-xs font-mono-num"
                    />
                  </div>
                  <div>
                    <FieldLabel>Invested Amount Max (₹)</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      value={draftFilters.investedMax}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, investedMax: e.target.value }))
                      }
                      placeholder="Max ₹"
                      className="h-8 text-xs font-mono-num"
                    />
                  </div>

                  {/* ROI % Range */}
                  <div>
                    <FieldLabel>ROI % Min</FieldLabel>
                    <Input
                      type="number"
                      step="0.1"
                      value={draftFilters.roiMin}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, roiMin: e.target.value }))
                      }
                      placeholder="e.g. -10"
                      className="h-8 text-xs font-mono-num"
                    />
                  </div>
                  <div>
                    <FieldLabel>ROI % Max</FieldLabel>
                    <Input
                      type="number"
                      step="0.1"
                      value={draftFilters.roiMax}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, roiMax: e.target.value }))
                      }
                      placeholder="e.g. 25"
                      className="h-8 text-xs font-mono-num"
                    />
                  </div>

                  {/* Age Range */}
                  <div>
                    <FieldLabel>Age Min (Years)</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      value={draftFilters.ageMin}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, ageMin: e.target.value }))
                      }
                      placeholder="e.g. 25"
                      className="h-8 text-xs font-mono-num"
                    />
                  </div>
                  <div>
                    <FieldLabel>Age Max (Years)</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      value={draftFilters.ageMax}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, ageMax: e.target.value }))
                      }
                      placeholder="e.g. 60"
                      className="h-8 text-xs font-mono-num"
                    />
                  </div>

                  {/* Searchable RM Filter */}
                  <div className="sm:col-span-2">
                    <FieldLabel>Relationship Manager (Searchable)</FieldLabel>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        value={rmSearchQuery}
                        onChange={(e) => setRmSearchQuery(e.target.value)}
                        placeholder="Search RM name..."
                        className="h-8 text-xs"
                      />
                      <NativeSelect
                        value={draftFilters.rmId}
                        onChange={(e) =>
                          setDraftFilters((p) => ({ ...p, rmId: e.target.value }))
                        }
                        className="h-8 text-xs"
                      >
                        <option value="ALL">All Relationship Managers</option>
                        <option value="">Unassigned</option>
                        {searchableRmList.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name}
                          </option>
                        ))}
                      </NativeSelect>
                    </div>
                  </div>

                  {/* Classification, Status, Product, KYC, Account Opening, Family */}
                  <div>
                    <FieldLabel>Classification</FieldLabel>
                    <NativeSelect
                      value={draftFilters.segment}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, segment: e.target.value }))
                      }
                      className="h-8 text-xs"
                    >
                      <option value="ALL">All (Retail / HNI / Ultra HNI)</option>
                      <option value="Retail">Retail</option>
                      <option value="HNI">HNI</option>
                      <option value="Ultra HNI">Ultra HNI</option>
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Active / Inactive Status</FieldLabel>
                    <NativeSelect
                      value={draftFilters.clientStatus !== 'ALL' ? draftFilters.clientStatus : draftFilters.activeBand}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === 'ALL' || v === 'ACTIVE_ONLY' || v === 'INACTIVE_ONLY') {
                          setDraftFilters((p) => ({
                            ...p,
                            activeBand: v,
                            clientStatus: 'ALL',
                          }));
                        } else {
                          setDraftFilters((p) => ({
                            ...p,
                            activeBand: 'ALL',
                            clientStatus: v,
                          }));
                        }
                      }}
                      className="h-8 text-xs"
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="ACTIVE_ONLY">Active Clients Only</option>
                      <option value="INACTIVE_ONLY">Inactive Clients Only</option>
                      {CLIENT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          Status: {s}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Product Category</FieldLabel>
                    <NativeSelect
                      value={draftFilters.productCategory}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, productCategory: e.target.value }))
                      }
                      className="h-8 text-xs"
                    >
                      <option value="ALL">All Product Categories</option>
                      {PRODUCT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>KYC Status</FieldLabel>
                    <NativeSelect
                      value={draftFilters.kycStatus}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, kycStatus: e.target.value }))
                      }
                      className="h-8 text-xs"
                    >
                      <option value="ALL">All KYC Statuses</option>
                      {CLIENT_KYC_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <div>
                    <FieldLabel>Account-Opening Status</FieldLabel>
                    <NativeSelect
                      value={draftFilters.accountOpeningStatus}
                      onChange={(e) =>
                        setDraftFilters((p) => ({
                          ...p,
                          accountOpeningStatus: e.target.value,
                        }))
                      }
                      className="h-8 text-xs"
                    >
                      <option value="ALL">All Account Statuses</option>
                      {CLIENT_ACCOUNT_OPENING_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Family Group</FieldLabel>
                    <NativeSelect
                      value={draftFilters.familyGroupId}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, familyGroupId: e.target.value }))
                      }
                      className="h-8 text-xs"
                    >
                      <option value="ALL">All Family Groups</option>
                      {familyGroupOptions.map((g) => (
                        <option key={g.familyGroupId} value={g.familyGroupId}>
                          {g.familyGroupId} — {g.familyLabel}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Client Type</FieldLabel>
                    <NativeSelect
                      value={draftFilters.clientType}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, clientType: e.target.value }))
                      }
                      className="h-8 text-xs"
                    >
                      <option value="ALL">All Client Types</option>
                      {(['Individual', 'Joint', 'HUF', 'Corporate', 'Trust', 'Other'] as ClientType[]).map(
                        (t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        )
                      )}
                    </NativeSelect>
                  </div>
                  <div>
                    <FieldLabel>Nominee Status</FieldLabel>
                    <NativeSelect
                      value={draftFilters.nomineeStatus}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, nomineeStatus: e.target.value }))
                      }
                      className="h-8 text-xs"
                    >
                      <option value="ALL">All Nominee Statuses</option>
                      <option value="Available">Available</option>
                      <option value="Pending">Pending</option>
                      <option value="Not Available">Not Available</option>
                      <option value="Not Applicable">Not Applicable</option>
                    </NativeSelect>
                  </div>

                  {/* Date Ranges */}
                  <div>
                    <FieldLabel>Joining Date (From)</FieldLabel>
                    <Input
                      type="date"
                      value={draftFilters.joiningDateFrom}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, joiningDateFrom: e.target.value }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <FieldLabel>Joining Date (To)</FieldLabel>
                    <Input
                      type="date"
                      value={draftFilters.joiningDateTo}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, joiningDateTo: e.target.value }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <FieldLabel>Last Interaction (From)</FieldLabel>
                    <Input
                      type="date"
                      value={draftFilters.lastInteractionFrom}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, lastInteractionFrom: e.target.value }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <FieldLabel>Last Interaction (To)</FieldLabel>
                    <Input
                      type="date"
                      value={draftFilters.lastInteractionTo}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, lastInteractionTo: e.target.value }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <FieldLabel>Next Review Date (From)</FieldLabel>
                    <Input
                      type="date"
                      value={draftFilters.nextReviewFrom}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, nextReviewFrom: e.target.value }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <FieldLabel>Next Review Date (To)</FieldLabel>
                    <Input
                      type="date"
                      value={draftFilters.nextReviewTo}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, nextReviewTo: e.target.value }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={draftFilters.showArchived}
                      onChange={(e) =>
                        setDraftFilters((p) => ({ ...p, showArchived: e.target.checked }))
                      }
                      className="accent-[#12A89D]"
                    />
                    <span>Include Archived Clients</span>
                  </label>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button variant="outline" size="sm" onClick={handleResetFilters}>
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Filters
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => runExport('xls', 'filtered')}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Export Filtered Data
                    </Button>
                    <Button variant="accent" size="sm" onClick={handleApplyFilters}>
                      <Check className="w-3.5 h-3.5" />
                      Apply Filters{hasPendingDraftChanges ? ' *' : ''}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Table Meta & Rows-per-page (10, 25, 50, 100) */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
              <div className="flex items-center gap-3 flex-wrap">
                <span>
                  Showing{' '}
                  <strong className="font-mono-num text-[#14243A] dark:text-white">
                    {filteredClients.length}
                  </strong>{' '}
                  matching client(s)
                </span>
                {appliedFilters.rmId !== 'ALL' && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#14243A] dark:text-white">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: getRmColor(appliedFilters.rmId, state.settings) }}
                    />
                    RM: {getEmployeeName(appliedFilters.rmId)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span>Rows per page:</span>
                <NativeSelect
                  value={String(pageSize)}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="h-7 w-20 text-xs"
                  aria-label="Records per page"
                >
                  <option value="10">10</option>
                  <option value="25">25</option>
                  <option value="50">50</option>
                  <option value="100">100</option>
                </NativeSelect>
              </div>
            </div>
          </Card>

          {/* 10. Dynamic Filtered Summary Strip (Separate from Company Totals) */}
          {activeFilterCount > 0 && (
            <Card className="p-3.5 bg-[#F4F8FB] dark:bg-[#0F1929] border-[#12A89D]/40">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
                <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                  Filtered Portfolio Summary (Distinct from Company Totals)
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => runExport('csv', 'filtered')}
                    className="h-7 text-[11px]"
                  >
                    CSV
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => runExport('xls', 'filtered')}
                    className="h-7 text-[11px]"
                  >
                    Excel
                  </Button>
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => runExport('pdf', 'filtered')}
                    className="h-7 text-[11px]"
                  >
                    PDF Report
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500">Matching Clients</div>
                  <div className="font-mono-num font-bold text-[#14243A] dark:text-white mt-0.5">
                    {filteredSummary.matchingCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Combined Filtered AUM</div>
                  <div className="font-mono-num font-bold text-[#12A89D] mt-0.5">
                    {formatINR(filteredSummary.combinedAum)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Combined Invested</div>
                  <div className="font-mono-num font-bold mt-0.5">
                    {formatINR(filteredSummary.combinedInvested)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Combined Gain / Loss</div>
                  <div
                    className={cn(
                      'font-mono-num font-bold mt-0.5',
                      filteredSummary.combinedGainLoss > 0
                        ? 'text-[#16A34A] dark:text-emerald-400'
                        : filteredSummary.combinedGainLoss < 0
                        ? 'text-[#DC2626] dark:text-red-400'
                        : 'text-slate-500'
                    )}
                  >
                    {formatINR(filteredSummary.combinedGainLoss, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Avg AUM per Client</div>
                  <div className="font-mono-num font-bold mt-0.5">
                    {formatINR(filteredSummary.averageAumPerClient)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">% of Company Total AUM</div>
                  <div className="font-mono-num font-bold text-[#14243A] dark:text-white mt-0.5">
                    {filteredSummary.shareOfCompanyAumPct.toFixed(1)}%
                  </div>
                </div>
              </div>
            </Card>
          )}

          {/* RBAC-Gated Bulk Actions Bar */}
          {selectedIds.length > 0 && (
            <Card className="p-3.5 bg-[#14243A] text-white flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-medium">
                <strong className="font-mono-num">{selectedIds.length}</strong> client(s) selected
              </div>
              {canBulkManage ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <NativeSelect
                    value={bulkRmId}
                    onChange={(e) => setBulkRmId(e.target.value)}
                    className="h-8 w-40 bg-white/10 border-white/20 text-white text-xs"
                  >
                    <option value="" className="text-slate-900">
                      Unassigned
                    </option>
                    {state.employees.map((e) => (
                      <option key={e.id} value={e.id} className="text-slate-900">
                        {e.name}
                      </option>
                    ))}
                  </NativeSelect>
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => {
                      const n = bulkUpdateClients(selectedIds, 'assignRm', bulkRmId);
                      toast.success(`Reassigned Primary RM for ${n} client(s).`);
                      setSelectedIds([]);
                    }}
                  >
                    Assign RM
                  </Button>

                  <NativeSelect
                    value={bulkStatus}
                    onChange={(e) => setBulkStatus(e.target.value as ClientStatus)}
                    className="h-8 w-32 bg-white/10 border-white/20 text-white text-xs"
                  >
                    {CLIENT_STATUSES.map((s) => (
                      <option key={s} value={s} className="text-slate-900">
                        {s}
                      </option>
                    ))}
                  </NativeSelect>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const n = bulkUpdateClients(selectedIds, 'updateStatus', bulkStatus);
                      toast.success(`Updated status to ${bulkStatus} for ${n} client(s).`);
                      setSelectedIds([]);
                    }}
                  >
                    Set Status
                  </Button>

                  <NativeSelect
                    value={bulkSegment}
                    onChange={(e) => setBulkSegment(e.target.value as Segment)}
                    className="h-8 w-28 bg-white/10 border-white/20 text-white text-xs"
                  >
                    <option value="Retail" className="text-slate-900">
                      Retail
                    </option>
                    <option value="HNI" className="text-slate-900">
                      HNI
                    </option>
                    <option value="Ultra HNI" className="text-slate-900">
                      Ultra HNI
                    </option>
                  </NativeSelect>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const n = bulkUpdateClients(selectedIds, 'updateClassification', bulkSegment);
                      toast.success(`Updated classification to ${bulkSegment} for ${n} client(s).`);
                      setSelectedIds([]);
                    }}
                  >
                    Set Tier
                  </Button>

                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      selectedIds.forEach((id) => archiveClient(id));
                      toast.success(`Archived ${selectedIds.length} client(s).`);
                      setSelectedIds([]);
                    }}
                  >
                    Archive
                  </Button>
                </div>
              ) : (
                <div className="text-xs text-amber-300">
                  Bulk operations require Admin or Manager role (current role: {activeActor.accessRole}).
                </div>
              )}
            </Card>
          )}

          {/* Client Master Table */}
          <Card className="overflow-hidden">
            {filteredClients.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No matching clients"
                  description="Adjust or reset your AUM / multi-criteria filters, or add a new Client Master profile."
                  actionLabel="Reset All Filters"
                  onAction={handleResetFilters}
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F1929] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-3 w-8">
                          <input
                            type="checkbox"
                            checked={
                              paginatedClients.length > 0 &&
                              paginatedClients.every((c) => selectedIds.includes(c.id))
                            }
                            onChange={(e) => toggleSelectAllPage(e.target.checked)}
                            aria-label="Select all on page"
                            className="accent-[#12A89D]"
                          />
                        </th>
                        {ALL_CLIENT_COLUMNS.filter((c) => activeColSet.has(c.id)).map((col) => {
                          const sortable = [
                            'id',
                            'fullName',
                            'invested',
                            'currentValue',
                            'gainLoss',
                            'roi',
                            'nextFollowUp',
                          ].includes(col.id);
                          return (
                            <th
                              key={col.id}
                              className={cn(
                                'py-3 px-3 whitespace-nowrap',
                                col.align === 'right' && 'text-right'
                              )}
                            >
                              {sortable ? (
                                <button
                                  type="button"
                                  onClick={() => toggleSortColumn(col.id)}
                                  className={cn(
                                    'inline-flex items-center gap-1 hover:text-[#12A89D] cursor-pointer',
                                    col.align === 'right' && 'flex-row-reverse'
                                  )}
                                >
                                  <span>{col.label}</span>
                                  <ArrowUpDown className="w-3 h-3 opacity-50" />
                                </button>
                              ) : (
                                <span>{col.label}</span>
                              )}
                            </th>
                          );
                        })}
                        <th className="py-3 px-3 whitespace-nowrap text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {paginatedClients.map((client: Client, idx: number) => {
                        const m = metricsMap.get(client.id)!;
                        const checked = selectedIds.includes(client.id);
                        const serialNo = (safePage - 1) * pageSize + idx + 1;
                        const rmColor = getRmColor(
                          client.assignments.primaryRmId,
                          state.settings
                        );
                        const showRankBadge =
                          (appliedFilters.quickFilter === 'TOP_10_AUM' ||
                            appliedFilters.quickFilter === 'TOP_25_AUM' ||
                            appliedFilters.quickFilter === 'TOP_50_AUM') &&
                          m.aumRank;

                        return (
                          <tr
                            key={client.id}
                            onClick={() => navigate(`/clients/${client.id}`)}
                            className="hover:bg-slate-50/90 dark:hover:bg-[#1A2B44]/60 transition-colors cursor-pointer"
                          >
                            <td
                              className="py-2.5 px-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedIds((prev) =>
                                    e.target.checked
                                      ? [...prev, client.id]
                                      : prev.filter((id) => id !== client.id)
                                  )
                                }
                                aria-label={`Select ${client.fullName}`}
                                className="accent-[#12A89D]"
                              />
                            </td>

                            {activeColSet.has('serialNumber') && (
                              <td className="py-2.5 px-3 font-mono-num text-slate-500 whitespace-nowrap">
                                {serialNo}
                                {showRankBadge && (
                                  <span className="ml-1.5 text-[10px] font-semibold text-[#12A89D]">
                                    #{idx + 1}
                                  </span>
                                )}
                              </td>
                            )}

                            {activeColSet.has('id') && (
                              <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                                <div className="font-medium text-[#12A89D]">{client.id}</div>
                                <span className="text-[10px] text-slate-400">
                                  {m.aumRank ? `#${m.aumRank} · ` : ''}
                                  <span
                                    className={
                                      client.clientStatus === 'Active'
                                        ? 'text-[#16A34A] dark:text-emerald-400'
                                        : 'text-slate-400'
                                    }
                                  >
                                    {client.clientStatus}
                                  </span>
                                </span>
                              </td>
                            )}

                            {activeColSet.has('fullName') && (
                              <td className="py-2.5 px-3 font-semibold text-[#14243A] dark:text-white whitespace-nowrap">
                                <div>
                                  {client.fullName}
                                  {client.isArchived && (
                                    <span className="ml-1.5 text-[10px] text-slate-400">
                                      (Archived)
                                    </span>
                                  )}
                                </div>
                                <span className="block text-[11px] font-normal text-slate-400">
                                  {client.segment} · {client.familyMembers.length} fam · {client.nominees.length} nom
                                </span>
                              </td>
                            )}

                            {activeColSet.has('mobile') && (
                              <td className="py-2.5 px-3 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                <div>{privacyMaskEnabled ? maskPhoneDisplay(client.mobile) : client.mobile}</div>
                                {client.city && (
                                  <span className="block font-sans text-[10px] text-slate-400">
                                    {client.city}
                                  </span>
                                )}
                              </td>
                            )}

                            {activeColSet.has('email') && (
                              <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap max-w-[180px] truncate">
                                {client.email}
                              </td>
                            )}

                            {activeColSet.has('relationshipManagerId') && (
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1.5 font-medium">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: rmColor }}
                                  />
                                  <span style={{ color: rmColor }}>
                                    {getEmployeeName(client.assignments.primaryRmId)}
                                  </span>
                                </span>
                              </td>
                            )}

                            {activeColSet.has('segment') && (
                              <td className="py-2.5 px-3 whitespace-nowrap font-medium">
                                <span>{client.segment}</span>
                                {client.classificationOverride?.isOverridden && (
                                  <span
                                    title={client.classificationOverride.reason || 'Manual Override'}
                                    className="block text-[10px] font-normal text-amber-600 dark:text-amber-400"
                                  >
                                    Manual Override
                                  </span>
                                )}
                              </td>
                            )}

                            {activeColSet.has('invested') && (
                              <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                                {formatINR(m.investedAmount)}
                                {m.netInvestmentAmount !== m.investedAmount && (
                                  <span className="block text-[10px] text-slate-400">
                                    Net: {formatINR(m.netInvestmentAmount)}
                                  </span>
                                )}
                              </td>
                            )}

                            {activeColSet.has('currentValue') && (
                              <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[#14243A] dark:text-white whitespace-nowrap">
                                {m.currentAum !== null ? formatINR(m.currentAum) : 'N/A'}
                                <span className="block text-[10px] font-normal text-slate-400">
                                  Inv {formatINRCompact(m.investedAmount)} · {m.holdingCount} hold
                                </span>
                              </td>
                            )}

                            {activeColSet.has('gainLoss') && (
                              <td
                                className={cn(
                                  'py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap',
                                  m.absoluteGainLoss === null
                                    ? 'text-slate-400'
                                    : m.absoluteGainLoss > 0
                                    ? 'text-[#16A34A] dark:text-emerald-400'
                                    : m.absoluteGainLoss < 0
                                    ? 'text-[#DC2626] dark:text-red-400'
                                    : 'text-slate-500'
                                )}
                              >
                                {m.absoluteGainLoss !== null
                                  ? formatINR(m.absoluteGainLoss, true)
                                  : 'N/A'}
                              </td>
                            )}

                            {activeColSet.has('roi') && (
                              <td
                                className={cn(
                                  'py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap',
                                  m.displayRoiPct === null
                                    ? 'text-slate-400'
                                    : m.displayRoiPct > 0
                                    ? 'text-[#16A34A] dark:text-emerald-400'
                                    : m.displayRoiPct < 0
                                    ? 'text-[#DC2626] dark:text-red-400'
                                    : 'text-slate-500'
                                )}
                              >
                                {m.displayRoiPct !== null ? (
                                  <>
                                    <span>{formatPercent(m.displayRoiPct, true)} ({m.returnMethod})</span>
                                    <span className="block text-[10px] font-normal text-slate-400">
                                      {m.absoluteGainLoss !== null ? formatINRCompact(m.absoluteGainLoss, true) : '—'}
                                    </span>
                                  </>
                                ) : (
                                  'N/A'
                                )}
                              </td>
                            )}

                            {activeColSet.has('clientStatus') && (
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <SemanticStatus
                                  label={client.clientStatus}
                                  tone={statusTone(client.clientStatus)}
                                />
                              </td>
                            )}

                            {activeColSet.has('lastReviewDate') && (
                              <td className="py-2.5 px-3 font-mono-num text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                {m.lastReviewDate ? formatDateIN(m.lastReviewDate) : 'N/A'}
                              </td>
                            )}

                            {activeColSet.has('nextFollowUp') && (
                              <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                                <span
                                  className={cn(
                                    m.isDueForReview
                                      ? 'text-[#DC2626] dark:text-red-400 font-semibold'
                                      : 'text-slate-600 dark:text-slate-300'
                                  )}
                                >
                                  {m.nextFollowUpDate ? formatDateIN(m.nextFollowUpDate) : 'N/A'}
                                </span>
                                <span className="block font-sans text-[10px] text-slate-400">
                                  KYC: {client.kycDetails.kycStatus}
                                </span>
                              </td>
                            )}

                            {activeColSet.has('clientType') && (
                              <td className="py-2.5 px-3 whitespace-nowrap">{client.clientType}</td>
                            )}

                            {activeColSet.has('city') && (
                              <td className="py-2.5 px-3 whitespace-nowrap">{client.city}</td>
                            )}

                            {activeColSet.has('dob') && (
                              <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                                {formatDateIN(client.dob)}
                              </td>
                            )}

                            {activeColSet.has('age') && (
                              <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                                {m.age !== null ? `${m.age} yrs` : 'N/A'}
                              </td>
                            )}

                            {activeColSet.has('kycStatus') && (
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <SemanticStatus
                                  label={client.kycDetails.kycStatus}
                                  tone={kycTone(client.kycDetails.kycStatus)}
                                />
                              </td>
                            )}

                            {activeColSet.has('accountOpeningStatus') && (
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {client.kycDetails.accountOpeningStatus}
                              </td>
                            )}

                            {activeColSet.has('nomineeStatus') && (
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <SemanticStatus
                                  label={client.nomineeStatus}
                                  tone={nomineeTone(client.nomineeStatus)}
                                />
                              </td>
                            )}

                            {activeColSet.has('familyGroupId') && (
                              <td className="py-2.5 px-3 font-mono-num whitespace-nowrap text-[#12A89D]">
                                {familyBundle.clientToGroupId.get(client.id) || '—'}
                              </td>
                            )}

                            {activeColSet.has('lastValuationDate') && (
                              <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                                {m.lastValuationDate ? formatDateIN(m.lastValuationDate) : 'N/A'}
                              </td>
                            )}

                            <td
                              className="py-2.5 px-3 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => navigate(`/clients/${client.id}`)}
                                  title="Open Client Profile"
                                  className="h-7 px-2"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Open
                                </Button>
                                {!isReviewer && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      setEditingClient(client);
                                      setAddOpen(true);
                                    }}
                                    title="Edit Client"
                                    className="h-7 px-2"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                                {canBulkManage && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setDeleteTarget(client)}
                                    title="Delete Client"
                                    className="h-7 px-2 text-[#DC2626] hover:text-[#B91C1C] hover:bg-red-50 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono-num">
                    Page {safePage} of {totalPages} ({filteredClients.length} matching records ·{' '}
                    {pageSize}/page)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              </>
            )}
          </Card>
        </TabsContent>

        {/* SUB-TAB 2: RM PORTFOLIO BREAKDOWN */}
        <TabsContent value="rm" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                Relationship Manager Portfolios &amp; Colour Identification
              </h2>
              <p className="text-xs text-slate-500">
                Consistent RM colour coding across Client Master. Click any RM card to filter the Client Directory.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => runExport('xls', 'rm_wise')}>
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export RM-wise Excel
              </Button>
              <Button variant="accent" size="sm" onClick={() => runExport('pdf', 'rm_wise')}>
                <FileText className="w-3.5 h-3.5" />
                RM-wise PDF
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {rmSummaries.map((rm) => (
              <Card
                key={rm.employeeId || 'UNASSIGNED'}
                className="p-4 space-y-3 hover:border-[#12A89D] transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-white shadow-xs"
                      style={{ backgroundColor: rm.color }}
                    />
                    <div className="min-w-0">
                      <div
                        className="text-sm font-bold truncate"
                        style={{ color: rm.color }}
                      >
                        {rm.employeeName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {rm.role} {!rm.isActive ? '· Inactive' : ''}
                      </div>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      commitImmediateFilterPatch({ rmId: rm.employeeId });
                      setActiveSubTab('directory');
                    }}
                    className="h-7 text-[11px]"
                  >
                    Filter Clients
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="text-[11px] text-slate-500">Assigned Clients</div>
                    <div className="font-mono-num font-bold text-[#14243A] dark:text-white">
                      {rm.assignedClientsCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Total Managed AUM</div>
                    <div className="font-mono-num font-bold text-[#12A89D]">
                      {formatINRCompact(rm.totalManagedAum)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Pending Reviews</div>
                    <div className="font-mono-num font-semibold text-amber-600 dark:text-amber-400">
                      {rm.pendingReviewsCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">Pending Follow-ups</div>
                    <div className="font-mono-num font-semibold text-[#14243A] dark:text-white">
                      {rm.pendingFollowUpsCount}
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* SUB-TAB 3: FAMILY AUM CONSOLIDATION */}
        <TabsContent value="family" className="space-y-4">
          <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={familySearchQuery}
                onChange={(e) => setFamilySearchQuery(e.target.value)}
                placeholder="Search Family Group ID or member name..."
                className="pl-9 h-9 text-xs"
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="outline" size="sm" onClick={() => runExport('csv', 'family_wise')}>
                <Download className="w-3.5 h-3.5" />
                Family CSV
              </Button>
              <Button variant="outline" size="sm" onClick={() => runExport('xls', 'family_wise')}>
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Family Excel
              </Button>
              <Button variant="accent" size="sm" onClick={() => runExport('pdf', 'family_wise')}>
                <FileText className="w-3.5 h-3.5" />
                Family PDF
              </Button>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-[#0F1929] border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-[#12A89D]" />
              <span>
                Family AUM includes only linked valid Client portfolios and prevents double-counting of joint holdings. Non-client nominees are never counted as investment owners.
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0F1929] text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Family Group ID</th>
                    <th className="py-3 px-4">Household / Primary Client</th>
                    <th className="py-3 px-4">Linked Client Portfolios &amp; Individual AUM</th>
                    <th className="py-3 px-4 text-right">Consolidated Invested</th>
                    <th className="py-3 px-4 text-right">Consolidated Family AUM</th>
                    <th className="py-3 px-4 text-right">Gain / Loss</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredFamilyGroups.slice(0, 60).map((grp) => (
                    <tr
                      key={grp.familyGroupId}
                      className="hover:bg-slate-50/80 dark:hover:bg-[#1A2B44]/50"
                    >
                      <td className="py-3 px-4 font-mono-num font-semibold text-[#12A89D] whitespace-nowrap">
                        {grp.familyGroupId}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#14243A] dark:text-white">
                        <div>{grp.familyLabel}</div>
                        {grp.nomineesWithoutClientPortfolioCount > 0 && (
                          <div className="text-[10px] font-normal text-slate-400">
                            {grp.nomineesWithoutClientPortfolioCount} non-client nominee(s) excluded from AUM
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {grp.members.map((mem) => (
                            <button
                              key={mem.client.id}
                              type="button"
                              onClick={() => navigate(`/clients/${mem.client.id}`)}
                              className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121E31] text-[11px] hover:border-[#12A89D] cursor-pointer"
                            >
                              {mem.client.fullName} ({mem.client.id}):{' '}
                              <strong className="font-mono-num">
                                {mem.metrics.currentAum !== null
                                  ? formatINR(mem.metrics.currentAum)
                                  : 'N/A'}
                              </strong>
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                        {formatINR(grp.consolidatedInvested)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-[#14243A] dark:text-white whitespace-nowrap">
                        {formatINR(grp.consolidatedAum)}
                      </td>
                      <td
                        className={cn(
                          'py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap',
                          grp.consolidatedGainLoss > 0
                            ? 'text-[#16A34A] dark:text-emerald-400'
                            : grp.consolidatedGainLoss < 0
                            ? 'text-[#DC2626] dark:text-red-400'
                            : 'text-slate-500'
                        )}
                      >
                        {formatINR(grp.consolidatedGainLoss, true)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            commitImmediateFilterPatch({ familyGroupId: grp.familyGroupId });
                            setActiveSubTab('directory');
                          }}
                          className="h-7 text-[11px]"
                        >
                          Filter Group
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Client Create / Edit Modal */}
      <ClientFormModal
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) setEditingClient(null);
        }}
        initialClient={editingClient}
        onSaved={(saved) => {
          if (!editingClient) navigate(`/clients/${saved.id}`);
        }}
      />

      {/* AUM Range & Classification Configurator Modal */}
      <AumConfigModal open={configOpen} onOpenChange={setConfigOpen} />

      {/* Excel / CSV Import Modal */}
      <ExcelImportModal
        open={importOpen}
        onOpenChange={setImportOpen}
        defaultModule="Clients"
      />

      {/* Delete Client Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Client?"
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
                if (!deleteTarget) return;
                const name = deleteTarget.fullName;
                const id = deleteTarget.id;
                deleteClient(id);
                setSelectedIds((prev) => prev.filter((x) => x !== id));
                setDeleteTarget(null);
                toast.success(`Deleted client "${name}" (${id}).`);
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Client
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Permanently delete <strong>{deleteTarget?.fullName}</strong> (<span className="font-mono-num">{deleteTarget?.id}</span>) and all linked investments, goals, tasks, and notes? This cannot be undone.
        </p>
      </ModalDialog>
    </div>
  );
}
