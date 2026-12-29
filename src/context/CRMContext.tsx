import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityLog,
  AIAgentProposalAction,
  AIGoalPlanRecord,
  ApprovedBasketRecord,
  BusinessGoal,
  BusinessRule,
  Client,
  ClientDocumentRecord,
  ClientHistoryEntry,
  ClientReview,
  ClientStatus,
  CommunicationChannel,
  CommunicationLogEntry,
  ConsolidatedOverdueActivity,
  CRMState,
  DocumentationChecklistTemplate,
  EmployeeTargetRecord,
  FinancialGoal,
  FortnightlyReportSnapshot,
  ImportBatchRecord,
  ImportDuplicatePolicy,
  ImportTargetModule,
  Investment,
  Lead,
  MeetingRecord,
  MeetingRescheduleRequest,
  OrganizationSettings,
  PartnerOnboardingRecord,
  PartnerRecord,
  Product,
  RevenueRecord,
  Segment,
  SmartContact,
  SystemAccessRole,
  TargetKpiCategory,
  TaskItem,
} from '@/src/types/crm';
import { createCleanProductionState } from '@/src/data/cleanState';
import { createMfSchemesSeed } from '@/src/data/mfSchemesSeed';
import { getTodayISO_IST, sortTasksPriorityFirst } from '@/src/lib/formatters';
import { migrateCRMState, normalizeClientRecord } from '@/src/lib/migrations';
import { evaluateAutoSegmentFromAum, evaluateClientAutomation } from '@/src/lib/clientRules';
import { computeClientAumMetrics } from '@/src/lib/clientAum';
import { buildClientFullName, normalizeSegment } from '@/src/lib/validators';
import { findDuplicateLead, validateLeadManualUpdate } from '@/src/lib/leadWorkflow';
import { computeAIGoalPlan, type AIGoalPlanInput } from '@/src/lib/aiGoalPlanner';
import { detectMeetingRisks, generateAvailableMeetingSlots } from '@/src/lib/meetingRescheduling';
import { generateFortnightlyReport, type FortnightMode } from '@/src/lib/employeePerformance';
import type { InsuranceMasterConfig } from '@/src/types/insurance';
import type { MFScheme } from '@/src/types/mutualFund';

const STORAGE_KEY = 'iyojana_crm_live_state_v1';
const LEGACY_STORAGE_KEYS = ['iyojana_crm_demo_state_v4', 'iyojana_crm_demo_state_v3'];
const THEME_KEY = 'iyojana_crm_theme';

export interface ActiveActor {
  employeeId: string;
  name: string;
  accessRole: SystemAccessRole;
  branch: string;
}

export interface ConvertLeadPayload {
  leadId: string;
  mode: 'create' | 'link';
  existingClientId?: string;
  city: string;
  dob: string;
  panMasked: string;
  investmentHeadId: string;
  checklist: {
    kycVerified: boolean;
    documentsCollected: boolean;
    goalAlignmentReviewed: boolean;
    rmAssigned: boolean;
    clientConsentConfirmed: boolean;
  };
}

export interface AuthEmployeeSummary {
  id: string;
  name: string;
  role: string;
  accessRole: SystemAccessRole;
  email: string;
  branch: string;
  isActive: boolean;
  hasPassword: boolean;
}

export interface IntegrationsStatusSummary {
  whatsappConfigured: boolean;
  emailConfigured: boolean;
  smsConfigured: boolean;
  googleCalendarConfigured: boolean;
  geminiConfigured: boolean;
  schedulerMode: string;
}

export interface AIAgentClientResponse {
  auditId: string;
  actionLevel: 'Read' | 'Prepare' | 'Execute';
  provider: 'Gemini' | 'Ollama' | 'Rule Engine';
  answer: string;
  links: { label: string; route: string; meta?: string }[];
  whatsappDraft?: string;
  proposedAction?: AIAgentProposalAction;
  missingSteps: string[];
  complianceNote?: string;
  blocked?: boolean;
}

interface CRMContextValue {
  state: CRMState;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  resetDemoData: () => void;
  backendConnected: boolean;
  activeActor: ActiveActor;
  switchActiveEmployee: (employeeId: string) => Promise<void>;
  authLocked: boolean;
  authChecking: boolean;
  commonLoginEnabled: boolean;
  needsAuthSetup: boolean;
  isAuthenticated: boolean;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  authEmployees: AuthEmployeeSummary[];
  loginWithCommonCredentials: (
    username: string,
    password: string,
    employeeId?: string
  ) => Promise<void>;
  loginWithPassword: (identifier: string, password: string) => Promise<{ mustChangePassword?: boolean }>;
  setupInitialCredentials: (
    credentials: Array<{ employeeId: string; password: string }>,
    setupPasscode?: string
  ) => Promise<void>;
  setEmployeePassword: (
    employeeId: string,
    newPassword: string,
    currentPassword?: string,
    mustChangePassword?: boolean
  ) => Promise<void>;
  logout: () => Promise<void>;
  privacyMaskEnabled: boolean;
  togglePrivacyMask: () => void;
  authorizedFetch: (url: string, init?: RequestInit) => Promise<Response>;
  refreshFromServer: () => Promise<void>;
  mfSchemes: MFScheme[];
  insuranceConfig?: InsuranceMasterConfig;

  // Derived helpers
  getClientPortfolioSummary: (clientId: string) => {
    invested: number;
    currentValue: number;
    currentValueNullable: number | null;
    hasMissingValuation: boolean;
    gainLoss: number;
    returnPct: number;
    count: number;
  };
  getEmployeeName: (employeeId: string) => string;
  getClientName: (clientId: string) => string;
  getLeadName: (leadId: string) => string;
  sortedTasks: TaskItem[];
  sortedPendingTasks: TaskItem[];

  // Lead actions
  addLead: (lead: Omit<Lead, 'id' | 'createdAt' | 'activities'>) => Lead;
  updateLead: (lead: Lead, activityNote?: string) => void;
  archiveLead: (leadId: string, reason?: string) => void;
  restoreLead: (leadId: string) => void;
  deleteLead: (leadId: string) => void;
  addLeadActivity: (leadId: string, activity: Omit<ActivityLog, 'id'>) => void;
  findMatchingClientForLead: (lead: Lead) => Client | undefined;
  convertLeadToClient: (
    payload: ConvertLeadPayload
  ) => { client: Client; goalsTransferred: number; activitiesTransferred: number };

  // Client Master actions
  addClient: (client: Partial<Client> & { fullName?: string; firstName?: string }) => Client;
  updateClient: (client: Client, historyNote?: string, historyCategory?: ClientHistoryEntry['category']) => void;
  archiveClient: (clientId: string) => void;
  deleteClient: (clientId: string) => void;
  addClientActivity: (clientId: string, activity: Omit<ActivityLog, 'id'>) => void;
  uploadClientDocument: (
    clientId: string,
    doc: Omit<ClientDocumentRecord, 'id' | 'clientId' | 'uploadedAt' | 'uploadedById'>
  ) => void;
  bulkUpdateClients: (
    clientIds: string[],
    action: 'assignRm' | 'updateStatus' | 'updateClassification',
    value: string
  ) => number;
  runAutomationRules: () => number;

  // Goal actions
  addGoal: (goal: Omit<FinancialGoal, 'id'>) => FinancialGoal;
  updateGoal: (goal: FinancialGoal) => void;
  deleteGoal: (goalId: string) => void;

  // Investment actions
  addInvestment: (inv: Omit<Investment, 'id'>) => Investment;
  updateInvestment: (inv: Investment) => void;
  deleteInvestment: (invId: string) => void;

  // Revenue actions
  addRevenue: (rev: Omit<RevenueRecord, 'id'>) => RevenueRecord;
  updateRevenue: (rev: RevenueRecord) => void;

  // Product actions
  addProduct: (prod: Omit<Product, 'id'>) => Product;
  updateProduct: (prod: Product) => void;
  deleteProduct: (productId: string) => Promise<void>;

  // Business Goal actions
  addBusinessGoal: (goal: Omit<BusinessGoal, 'id'>) => BusinessGoal;
  updateBusinessGoal: (goal: BusinessGoal) => void;

  // Task actions
  addTask: (task: Omit<TaskItem, 'id'>) => TaskItem;
  updateTask: (task: TaskItem) => void;

  // Review actions
  addReview: (review: Omit<ClientReview, 'id'>) => ClientReview;
  updateReview: (review: ClientReview) => void;

  // Settings, Rules, Employees, Backup
  updateSettings: (settings: OrganizationSettings) => void;
  updateBusinessRules: (rules: BusinessRule[]) => void;
  toggleEmployeeActive: (employeeId: string, isActive: boolean) => void;
  restoreStateBackup: (backup: CRMState) => void;

  // Consolidated Overdue Activity Actions
  completeOverdueActivity: (activity: ConsolidatedOverdueActivity) => void;
  rescheduleOverdueActivity: (activity: ConsolidatedOverdueActivity, newDateISO: string) => void;
  reassignOverdueActivity: (activity: ConsolidatedOverdueActivity, newEmployeeId: string) => void;

  // Smart Contacts, Partners, Approved Baskets & Doc Templates
  addContact: (
    contact: Omit<SmartContact, 'id' | 'createdAt' | 'updatedAt' | 'conversionStatus'> & {
      allowDuplicateOverride?: boolean;
    }
  ) => Promise<SmartContact>;
  updateContact: (contact: SmartContact) => Promise<void>;
  deleteContact: (contactId: string) => Promise<void>;
  convertContactToLead: (
    contactId: string,
    opts?: {
      productInterest?: Lead['productInterest'];
      clientNeed?: string;
      segment?: Segment;
      priority?: Lead['priority'];
      nextFollowUpDate?: string;
      leadOwnerId?: string;
    }
  ) => Promise<Lead>;
  upsertPartner: (partner: PartnerRecord) => Promise<void>;
  deletePartner: (partnerId: string) => Promise<void>;
  upsertPartnerOnboarding: (po: PartnerOnboardingRecord) => Promise<void>;
  upsertApprovedBasket: (basket: ApprovedBasketRecord) => Promise<void>;
  deleteApprovedBasket: (basketId: string) => Promise<void>;
  upsertDocTemplate: (tpl: DocumentationChecklistTemplate) => Promise<void>;
  deleteDocTemplate: (templateId: string) => Promise<void>;

  // Connected AI Assistant
  askAIAgent: (prompt: string, contextRoute?: string, contextEntityId?: string) => Promise<AIAgentClientResponse>;
  executeAIAction: (params: {
    auditId?: string;
    actionType: AIAgentProposalAction['actionType'];
    payload: Record<string, unknown>;
    confirmExecute: boolean;
  }) => Promise<{ executed: boolean; summary: string }>;

  // Excel / CSV Import & Rollback
  executeDataImport: (payload: {
    targetModule: ImportTargetModule;
    fileName: string;
    sheetName: string;
    duplicatePolicy: ImportDuplicatePolicy;
    totalRows: number;
    validRows: number;
    warningRows: number;
    errorRows: number;
    skippedRows: number;
    validationIssues: ImportBatchRecord['validationIssues'];
    clients: Client[];
    investments: Investment[];
    leads: Lead[];
    contacts?: SmartContact[];
  }) => Promise<ImportBatchRecord>;
  rollbackImportBatch: (batchId: string) => Promise<boolean>;

  // Integration Status
  integrationsStatus: IntegrationsStatusSummary;

  // AI Goal Planner
  saveAiGoalPlan: (
    payload: AIGoalPlanInput & {
      id?: string;
      advisorApproved?: boolean;
      advisorNotes?: string;
      linkToFinancialGoals?: boolean;
    }
  ) => Promise<{ plan: AIGoalPlanRecord; linkedGoalId?: string }>;
  approveAiGoalPlan: (planId: string, advisorNotes?: string) => Promise<AIGoalPlanRecord>;
  deleteAiGoalPlan: (planId: string) => Promise<void>;

  // Communications & Celebrations
  sendOrLogCommunication: (payload: {
    clientId: string;
    familyMemberId?: string;
    meetingId?: string;
    category: CommunicationLogEntry['category'];
    channel: CommunicationChannel;
    recipientName: string;
    recipientContact: string;
    subject?: string;
    messageBody: string;
    dedupeKey?: string;
    allowDuplicate?: boolean;
  }) => Promise<CommunicationLogEntry>;
  retryCommunication: (logId: string) => Promise<CommunicationLogEntry>;

  // Meetings & Rescheduling
  addMeeting: (
    payload: Partial<MeetingRecord> & {
      clientId: string;
      title: string;
      meetingDate: string;
      startTime: string;
      endTime: string;
    }
  ) => Promise<MeetingRecord>;
  updateMeeting: (meeting: MeetingRecord) => Promise<MeetingRecord>;
  runMeetingRiskDetection: () => Promise<{ meetings: MeetingRecord[]; flaggedCount: number }>;
  requestMeetingReschedule: (
    meetingId: string,
    channel?: CommunicationChannel
  ) => Promise<{
    rescheduleRequest: MeetingRescheduleRequest;
    meeting: MeetingRecord;
    communicationLog: CommunicationLogEntry;
    reschedulePath: string;
    rescheduleUrl: string;
  }>;

  // Employee Targets & Fortnightly Reports
  upsertEmployeeTarget: (
    target: Partial<EmployeeTargetRecord> & {
      employeeId: string;
      kpiCategory: TargetKpiCategory;
      kpiName: string;
      targetValue: number;
    }
  ) => Promise<EmployeeTargetRecord>;
  deleteEmployeeTarget: (targetId: string) => Promise<void>;
  generateFortnightlyReportSnapshot: (params: {
    employeeId: string;
    mode: FortnightMode;
    monthYYYYMM?: string;
    customStartISO?: string;
    generationMode?: 'Manual' | 'Scheduled';
  }) => Promise<FortnightlyReportSnapshot>;
}

const CRMContext = createContext<CRMContextValue | undefined>(undefined);

function loadInitialState(): CRMState {
  const today = getTodayISO_IST();
  try {
    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(legacyKey);
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CRMState>;
      if (parsed && Array.isArray(parsed.leads) && Array.isArray(parsed.clients)) {
        const migrated = migrateCRMState(parsed);
        return {
          ...migrated,
          tasks: sortTasksPriorityFirst(migrated.tasks, today),
        };
      }
    }
  } catch {
    // ignore corrupted storage
  }
  const clean = migrateCRMState(createCleanProductionState());
  return {
    ...clean,
    tasks: sortTasksPriorityFirst(clean.tasks, today),
  };
}

function nowTimeIST(): string {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(new Date());
}

export function CRMProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<CRMState>(loadInitialState);
  const [mfSchemes, setMfSchemes] = useState<MFScheme[]>(() => createMfSchemesSeed(getTodayISO_IST()));
  const [insuranceConfig, setInsuranceConfig] = useState<InsuranceMasterConfig | undefined>(undefined);
  const [backendConnected, setBackendConnected] = useState(false);
  const [privacyMaskEnabled, setPrivacyMaskEnabled] = useState(true);
  const [authLocked, setAuthLocked] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [commonLoginEnabled, setCommonLoginEnabled] = useState(false);
  const [needsAuthSetup, setNeedsAuthSetup] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authEmployees, setAuthEmployees] = useState<AuthEmployeeSummary[]>([]);
  // Bearer token stays strictly in JS memory (never in localStorage/sessionStorage)
  const sessionTokenRef = useRef<string | null>(null);
  const [activeActor, setActiveActor] = useState<ActiveActor>(() => {
    const first = state.employees.find((e) => e.id === 'EMP-03') || state.employees[0];
    return {
      employeeId: first?.id || 'EMP-03',
      name: first?.name || 'Supriya Rajan Kubal',
      accessRole: first?.accessRole || 'Admin',
      branch: first?.branch || 'Mumbai — BKC',
    };
  });

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const apiFetch = useCallback(async (url: string, init?: RequestInit) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (sessionTokenRef.current) {
      headers['Authorization'] = `Bearer ${sessionTokenRef.current}`;
    }
    return fetch(url, { ...init, headers });
  }, []);

  const [integrationsStatus, setIntegrationsStatus] = useState<IntegrationsStatusSummary>({
    whatsappConfigured: false,
    emailConfigured: false,
    smsConfigured: false,
    googleCalendarConfigured: false,
    geminiConfigured: false,
    schedulerMode: 'On-Demand & Request-Time Trigger (No external OS cron daemon in container)',
  });

  const hydrateCatalogs = useCallback(async (token: string) => {
    try {
      const [mfRes, insRes, intRes] = await Promise.all([
        fetch('/api/mf-selection/catalog', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/insurance/overview', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/integrations/status', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (mfRes.ok) {
        const mfData = (await mfRes.json()) as { schemes?: MFScheme[] };
        if (Array.isArray(mfData.schemes) && mfData.schemes.length > 0) {
          setMfSchemes(mfData.schemes);
        }
      }
      if (insRes.ok) {
        const insData = (await insRes.json()) as { config?: InsuranceMasterConfig };
        if (insData.config) {
          setInsuranceConfig(insData.config);
        }
      }
      if (intRes.ok) {
        const intData = (await intRes.json()) as IntegrationsStatusSummary;
        if (intData && typeof intData.whatsappConfigured === 'boolean') {
          setIntegrationsStatus(intData);
        }
      }
    } catch {
      // keep fallback seed catalog
    }
  }, []);

  const hydrateAuthorizedState = useCallback(
    async (token: string) => {
      const stateRes = await fetch('/api/state', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!stateRes.ok) return false;
      const payload = (await stateRes.json()) as { state: CRMState };
      if (!payload.state) return false;
      const migrated = migrateCRMState(payload.state);
      setState({
        ...migrated,
        tasks: sortTasksPriorityFirst(migrated.tasks, getTodayISO_IST()),
      });
      setBackendConnected(true);
      setIsAuthenticated(true);
      void hydrateCatalogs(token);
      return true;
    },
    [hydrateCatalogs]
  );

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status');
      if (!res.ok) return null;
      const data = (await res.json()) as {
        authLocked: boolean;
        commonLoginEnabled?: boolean;
        needsSetup: boolean;
        employees: AuthEmployeeSummary[];
      };
      setAuthLocked(Boolean(data.authLocked));
      setCommonLoginEnabled(Boolean(data.commonLoginEnabled));
      setNeedsAuthSetup(Boolean(data.needsSetup));
      if (Array.isArray(data.employees)) {
        setAuthEmployees(data.employees);
      }
      return data;
    } catch {
      return null;
    }
  }, []);

  const refreshFromServer = useCallback(async () => {
    try {
      const status = await refreshAuthStatus();
      if (!sessionTokenRef.current) {
        if (status?.authLocked) {
          setAuthModalOpen(true);
          return;
        }
        const sessRes = await fetch('/api/session');
        if (!sessRes.ok) return;
        const sessData = (await sessRes.json()) as { actor: ActiveActor; token: string };
        sessionTokenRef.current = sessData.token;
        setActiveActor(sessData.actor);
      }
      if (sessionTokenRef.current) {
        await hydrateAuthorizedState(sessionTokenRef.current);
      }
    } catch {
      // ignore if offline
    }
  }, [hydrateAuthorizedState, refreshAuthStatus]);

  // Hydrate from Express SQLite API on initial mount when running full-stack server
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status = await refreshAuthStatus();
        if (cancelled) return;
        if (status?.authLocked) {
          setBackendConnected(true);
          if (!status.commonLoginEnabled) {
            setAuthModalOpen(true);
          }
          return;
        }
        const sessRes = await fetch('/api/session');
        if (!sessRes.ok) return;
        const sessData = (await sessRes.json()) as { actor: ActiveActor; token: string };
        if (cancelled) return;
        sessionTokenRef.current = sessData.token;
        setActiveActor(sessData.actor);
        await hydrateAuthorizedState(sessData.token);
      } catch {
        // Offline / pure Vite preview fallback silently stays active
      } finally {
        if (!cancelled) {
          setAuthChecking(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrateAuthorizedState, refreshAuthStatus]);

  useEffect(() => {
    if (backendConnected) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state, backendConnected]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  const togglePrivacyMask = () => setPrivacyMaskEnabled((prev) => !prev);

  const loginWithCommonCredentials = async (
    username: string,
    password: string,
    employeeId?: string
  ) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, employeeId }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      actor?: ActiveActor;
      token?: string;
    };
    if (!res.ok || !data.token || !data.actor) {
      throw new Error(data.error || 'Invalid username or password.');
    }
    sessionTokenRef.current = data.token;
    setActiveActor(data.actor);
    setAuthModalOpen(false);
    await hydrateAuthorizedState(data.token);
    await refreshAuthStatus();
  };

  const loginWithPassword = async (identifier: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        identifier.includes('@')
          ? { email: identifier, password }
          : { employeeId: identifier, password }
      ),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      actor?: ActiveActor;
      token?: string;
      mustChangePassword?: boolean;
    };
    if (!res.ok || !data.token || !data.actor) {
      throw new Error(data.error || 'Authentication failed.');
    }
    sessionTokenRef.current = data.token;
    setActiveActor(data.actor);
    setAuthModalOpen(false);
    await hydrateAuthorizedState(data.token);
    await refreshAuthStatus();
    return { mustChangePassword: data.mustChangePassword };
  };

  const setupInitialCredentials = async (
    credentials: Array<{ employeeId: string; password: string }>,
    setupPasscode?: string
  ) => {
    const res = await fetch('/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credentials, setupPasscode }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      actor?: ActiveActor;
      token?: string;
    };
    if (!res.ok || !data.token || !data.actor) {
      throw new Error(data.error || 'Initial credential setup failed.');
    }
    sessionTokenRef.current = data.token;
    setActiveActor(data.actor);
    setAuthLocked(true);
    setNeedsAuthSetup(false);
    setAuthModalOpen(false);
    await hydrateAuthorizedState(data.token);
    await refreshAuthStatus();
  };

  const setEmployeePassword = async (
    employeeId: string,
    newPassword: string,
    currentPassword?: string,
    mustChangePassword?: boolean
  ) => {
    const res = await apiFetch('/api/auth/set-password', {
      method: 'POST',
      body: JSON.stringify({ employeeId, newPassword, currentPassword, mustChangePassword }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Unable to update password.');
    }
    setAuthLocked(true);
    setNeedsAuthSetup(false);
    await refreshAuthStatus();
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    sessionTokenRef.current = null;
    setIsAuthenticated(false);
    if (!commonLoginEnabled) {
      setAuthModalOpen(true);
    }
  };

  useEffect(() => {
    if (!authLocked || !isAuthenticated) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const readMinutes = () => {
      try {
        const raw = Number(localStorage.getItem('iyojana_idle_autolock_mins') || '30');
        return Number.isFinite(raw) && raw >= 0 ? raw : 30;
      } catch {
        return 30;
      }
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      const mins = readMinutes();
      if (mins <= 0) return;
      timer = setTimeout(() => {
        void logout();
      }, mins * 60 * 1000);
    };
    const events = ['mousemove', 'keydown', 'click', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, schedule, { passive: true }));
    window.addEventListener('iyojana-autolock-updated', schedule);
    schedule();
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, schedule));
      window.removeEventListener('iyojana-autolock-updated', schedule);
    };
  }, [authLocked, isAuthenticated]);

  const switchActiveEmployee = async (employeeId: string) => {
    const emp = state.employees.find((e) => e.id === employeeId);
    if (!emp) return;
    if (authLocked) {
      setAuthModalOpen(true);
      return;
    }
    const nextActor: ActiveActor = {
      employeeId: emp.id,
      name: emp.name,
      accessRole: emp.accessRole,
      branch: emp.branch,
    };
    setActiveActor(nextActor);

    try {
      const res = await apiFetch('/api/session', {
        method: 'POST',
        body: JSON.stringify({ employeeId }),
      });
      if (res.ok) {
        const data = (await res.json()) as { actor: ActiveActor; token: string };
        sessionTokenRef.current = data.token;
        setActiveActor(data.actor);
        await hydrateAuthorizedState(data.token);
      } else if (res.status === 401) {
        setAuthLocked(true);
        setAuthModalOpen(true);
      }
    } catch {
      // client fallback
    }
  };

  const resetDemoData = () => {
    const rawFresh = migrateCRMState(createCleanProductionState());
    const fresh: CRMState = {
      ...rawFresh,
      tasks: sortTasksPriorityFirst(rawFresh.tasks, getTodayISO_IST()),
    };
    setState(fresh);
    try {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        localStorage.removeItem(legacyKey);
      }
      if (backendConnected) {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      }
    } catch {
      // ignore
    }
    void apiFetch('/api/workspace/clear', { method: 'POST' })
      .then(async (res) => {
        if (res.ok) {
          const data = (await res.json()) as { state?: CRMState };
          if (data.state) {
            const migrated = migrateCRMState(data.state);
            setState({
              ...migrated,
              tasks: sortTasksPriorityFirst(migrated.tasks, getTodayISO_IST()),
            });
          }
        }
      })
      .catch(() => undefined);
  };

  const sortedTasks = useMemo(
    () => sortTasksPriorityFirst(state.tasks, getTodayISO_IST()),
    [state.tasks]
  );

  const sortedPendingTasks = useMemo(
    () => sortedTasks.filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled'),
    [sortedTasks]
  );

  const getClientPortfolioSummary = useMemo(() => {
    return (clientId: string) => {
      const seen = new Set<string>();
      const holdings = state.investments.filter((i) => {
        if (i.clientId !== clientId) return false;
        if (i.transactionStatus === 'Cancelled' || i.transactionStatus === 'Rejected') return false;
        if (seen.has(i.id)) return false;
        seen.add(i.id);
        return true;
      });
      const invested = holdings.reduce((sum, i) => sum + (Number(i.investedAmount) || 0), 0);
      const valuedHoldings = holdings.filter(
        (i) => i.valuationStatus !== 'Missing' && i.currentValue !== null && i.currentValue !== undefined && Number.isFinite(Number(i.currentValue))
      );
      const hasMissingValuation = valuedHoldings.length < holdings.length;
      const currentValueNullable =
        holdings.length === 0
          ? 0
          : valuedHoldings.length === 0
          ? null
          : valuedHoldings.reduce((sum, i) => sum + (Number(i.currentValue) || 0), 0);
      const currentValue = currentValueNullable ?? 0;
      const gainLoss = currentValueNullable === null ? 0 : currentValue - invested;
      const returnPct = invested > 0 && currentValueNullable !== null ? (gainLoss / invested) * 100 : 0;
      return {
        invested,
        currentValue,
        currentValueNullable,
        hasMissingValuation,
        gainLoss,
        returnPct,
        count: holdings.length,
      };
    };
  }, [state.investments]);

  const getEmployeeName = (employeeId: string) => {
    if (!employeeId || employeeId === 'UNASSIGNED') return 'Unassigned';
    return state.employees.find((e) => e.id === employeeId)?.name ?? 'Unassigned';
  };

  const getClientName = (clientId: string) =>
    state.clients.find((c) => c.id === clientId)?.fullName ?? 'Unknown Client';

  const getLeadName = (leadId: string) =>
    state.leads.find((l) => l.id === leadId)?.fullName ?? 'Unknown Lead';

  const addLead = (leadInput: Omit<Lead, 'id' | 'createdAt' | 'activities'>): Lead => {
    const dup = findDuplicateLead(state.leads, {
      mobile: leadInput.mobile,
      email: leadInput.email,
    });
    if (dup) {
      throw new Error(
        `Duplicate lead blocked: ${dup.existingLead.fullName} (${dup.existingLead.id}) already uses this ${dup.matchedBy}.`
      );
    }
    const today = getTodayISO_IST();
    const maxNum = state.leads.reduce((max, l) => {
      const n = parseInt(l.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 1015);
    const newLead: Lead = {
      ...leadInput,
      segment: normalizeSegment(leadInput.segment),
      id: `LD-${maxNum + 1}`,
      createdAt: today,
      activities: [
        {
          id: `ACT-${Date.now()}`,
          date: today,
          time: nowTimeIST(),
          type: 'Stage Update',
          summary: `Lead created at stage "${leadInput.workingStage}" (${leadInput.leadStatus}).`,
          actor: getEmployeeName(leadInput.leadOwnerId),
        },
      ],
    };
    setState((prev) => {
      let nextTasks = prev.tasks;
      if (newLead.nextFollowUpDate && newLead.leadStatus !== 'CLOSED') {
        const autoKey = `lead-followup-${newLead.id}-${newLead.nextFollowUpDate}`;
        if (!prev.tasks.some((t) => t.automationKey === autoKey && t.status !== 'Cancelled')) {
          const maxTask = prev.tasks.reduce((max, t) => {
            const n = parseInt(t.id.replace(/\D/g, ''), 10);
            return Number.isNaN(n) ? max : Math.max(max, n);
          }, 709);
          const autoTask: TaskItem = {
            id: `TSK-${maxTask + 1}`,
            title: `Lead Follow-up: ${newLead.fullName} (${newLead.productInterest || 'Advisory'})`,
            relatedType: 'Lead',
            relatedId: newLead.id,
            assignedToId: newLead.leadOwnerId || activeActor.employeeId,
            dueDate: newLead.nextFollowUpDate,
            dueTime: '11:00 AM',
            type: 'Follow-up',
            priority: newLead.priority || 'Medium',
            status: newLead.nextFollowUpDate < today ? 'Overdue' : 'Pending',
            automationKey: autoKey,
            isAutoGenerated: true,
            notes: `Auto-scheduled from Lead ${newLead.id} next follow-up date.`,
          };
          nextTasks = sortTasksPriorityFirst([autoTask, ...prev.tasks], today);
        }
      }
      return { ...prev, leads: [newLead, ...prev.leads], tasks: nextTasks };
    });
    void apiFetch('/api/leads', { method: 'POST', body: JSON.stringify(newLead) }).catch(() => undefined);
    return newLead;
  };

  const updateLead = (updated: Lead, activityNote?: string) => {
    const today = getTodayISO_IST();
    const normalized = { ...updated, segment: normalizeSegment(updated.segment) };
    setState((prev) => {
      const existingLead = prev.leads.find((l) => l.id === normalized.id);
      if (
        existingLead &&
        !existingLead.convertedClientId &&
        (normalized.closureOutcome === 'Converted' || normalized.workingStage === 'Converted to Client')
      ) {
        return prev;
      }
      if (existingLead && !existingLead.convertedClientId && validateLeadManualUpdate(normalized)) {
        return prev;
      }
      const nextLeads = prev.leads.map((l) => {
        if (l.id !== normalized.id) return l;
        const activities = [...normalized.activities];
        if (activityNote) {
          activities.unshift({
            id: `ACT-${Date.now()}`,
            date: today,
            time: nowTimeIST(),
            type: 'Stage Update',
            summary: activityNote,
            actor: getEmployeeName(normalized.leadOwnerId),
          });
        }
        const finalLead = { ...normalized, activities };
        void apiFetch(`/api/leads/${finalLead.id}`, {
          method: 'PUT',
          body: JSON.stringify(finalLead),
        }).catch(() => undefined);
        return finalLead;
      });
      let nextTasks = prev.tasks;
      if (
        normalized.leadStatus !== 'CLOSED' &&
        normalized.nextFollowUpDate &&
        normalized.nextFollowUpDate !== existingLead?.nextFollowUpDate
      ) {
        const autoKey = `lead-followup-${normalized.id}-${normalized.nextFollowUpDate}`;
        if (!prev.tasks.some((t) => t.automationKey === autoKey && t.status !== 'Cancelled')) {
          const maxTask = prev.tasks.reduce((max, t) => {
            const n = parseInt(t.id.replace(/\D/g, ''), 10);
            return Number.isNaN(n) ? max : Math.max(max, n);
          }, 709);
          const autoTask: TaskItem = {
            id: `TSK-${maxTask + 1}`,
            title: `Lead Follow-up: ${normalized.fullName} (${normalized.productInterest || 'Advisory'})`,
            relatedType: 'Lead',
            relatedId: normalized.id,
            assignedToId: normalized.leadOwnerId || activeActor.employeeId,
            dueDate: normalized.nextFollowUpDate,
            dueTime: '11:00 AM',
            type: 'Follow-up',
            priority: normalized.priority || 'Medium',
            status: normalized.nextFollowUpDate < today ? 'Overdue' : 'Pending',
            automationKey: autoKey,
            isAutoGenerated: true,
            notes: `Auto-scheduled from Lead ${normalized.id} follow-up update.`,
          };
          nextTasks = sortTasksPriorityFirst([autoTask, ...prev.tasks], today);
        }
      }
      return { ...prev, leads: nextLeads, tasks: nextTasks };
    });
  };

  const archiveLead = (leadId: string, reason?: string) => {
    const today = getTodayISO_IST();
    setState((prev) => ({
      ...prev,
      leads: prev.leads.map((l) =>
        l.id === leadId
          ? {
              ...l,
              isArchived: true,
              archivedAt: today,
              activities: [
                {
                  id: `ACT-${Date.now()}`,
                  date: today,
                  time: nowTimeIST(),
                  type: 'Stage Update',
                  summary: `Lead archived${reason ? `: ${reason}` : '.'}`,
                  actor: activeActor.name,
                },
                ...l.activities,
              ],
            }
          : l
      ),
    }));
    void apiFetch(`/api/leads/${leadId}/archive`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }).catch(() => undefined);
  };

  const restoreLead = (leadId: string) => {
    const today = getTodayISO_IST();
    setState((prev) => ({
      ...prev,
      leads: prev.leads.map((l) =>
        l.id === leadId
          ? {
              ...l,
              isArchived: false,
              archivedAt: undefined,
              activities: [
                {
                  id: `ACT-${Date.now()}`,
                  date: today,
                  time: nowTimeIST(),
                  type: 'Stage Update',
                  summary: 'Lead restored from archive.',
                  actor: activeActor.name,
                },
                ...l.activities,
              ],
            }
          : l
      ),
    }));
    void apiFetch(`/api/leads/${leadId}/restore`, { method: 'POST' }).catch(() => undefined);
  };

  const deleteLead = (leadId: string) => {
    const existing = state.leads.find((l) => l.id === leadId);
    if (existing && (existing.convertedClientId || existing.closureOutcome === 'Converted')) {
      throw new Error('Converted leads cannot be deleted to preserve Client Master audit traceability.');
    }
    setState((prev) => ({
      ...prev,
      leads: prev.leads.filter((l) => l.id !== leadId),
      tasks: prev.tasks.filter((t) => !(t.relatedType === 'Lead' && t.relatedId === leadId)),
    }));
    void apiFetch(`/api/leads/${leadId}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const addLeadActivity = (leadId: string, activity: Omit<ActivityLog, 'id'>) => {
    setState((prev) => ({
      ...prev,
      leads: prev.leads.map((l) => {
        if (l.id !== leadId) return l;
        const updated = { ...l, activities: [{ ...activity, id: `ACT-${Date.now()}` }, ...l.activities] };
        void apiFetch(`/api/leads/${leadId}`, { method: 'PUT', body: JSON.stringify(updated) }).catch(
          () => undefined
        );
        return updated;
      }),
    }));
  };

  const findMatchingClientForLead = (lead: Lead): Client | undefined => {
    const cleanPhone = (p: string) => p.replace(/\D/g, '').slice(-10);
    const leadPhone = cleanPhone(lead.mobile);
    const leadEmail = lead.email.trim().toLowerCase();
    return state.clients.find(
      (c) =>
        !c.isArchived &&
        ((leadPhone.length >= 10 && cleanPhone(c.mobile) === leadPhone) ||
          (leadEmail && c.email.trim().toLowerCase() === leadEmail))
    );
  };

  const convertLeadToClient = (payload: ConvertLeadPayload) => {
    const lead = state.leads.find((l) => l.id === payload.leadId);
    if (!lead) {
      throw new Error('Lead not found');
    }
    if (lead.convertedClientId || lead.closureOutcome === 'Converted') {
      throw new Error(`Lead ${lead.id} is already converted (${lead.convertedClientId || 'Converted'}).`);
    }
    const today = getTodayISO_IST();
    const conversionActivity: ActivityLog = {
      id: `ACT-CONV-${Date.now()}`,
      date: today,
      time: nowTimeIST(),
      type: 'Conversion',
      summary: `Converted from Lead ${lead.id} (${lead.productInterest}${
        lead.insuranceSubCategory ? ` · ${lead.insuranceSubCategory}` : ''
      }).`,
      actor: getEmployeeName(lead.leadOwnerId),
    };

    const linkedGoals = state.goals.filter((g) => g.linkedType === 'Lead' && g.linkedId === lead.id);
    const activitiesCount = lead.activities.length;

    let resultingClient: Client;

    if (payload.mode === 'link' && payload.existingClientId) {
      const existing = state.clients.find((c) => c.id === payload.existingClientId);
      if (!existing) throw new Error('Target existing client not found');
      resultingClient = normalizeClientRecord({
        ...existing,
        activities: [conversionActivity, ...lead.activities, ...existing.activities],
        history: [
          {
            id: `HIS-CONV-${Date.now()}`,
            timestamp: new Date().toISOString(),
            date: today,
            actorId: activeActor.employeeId,
            actorName: activeActor.name,
            actorRole: activeActor.accessRole,
            category: 'Conversion',
            summary: `Linked converted Lead ${lead.id} into existing Client ${existing.id}.`,
          },
          ...existing.history,
        ],
        notes: existing.notes ? `${existing.notes}\nLinked Lead ${lead.id}: ${lead.notes}` : lead.notes,
      });
    } else {
      const maxClientNum = state.clients.reduce((max, c) => {
        const n = parseInt(c.id.replace(/\D/g, ''), 10);
        return Number.isNaN(n) ? max : Math.max(max, n);
      }, 2006);
      const nextReviewDate = (() => {
        const [y, m, d] = today.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d + state.settings.defaultReviewCycleDays));
        return dt.toISOString().slice(0, 10);
      })();

      resultingClient = normalizeClientRecord({
        id: `CL-${maxClientNum + 1}`,
        fullName: lead.fullName,
        mobile: lead.mobile,
        email: lead.email,
        dob: payload.dob,
        city: payload.city,
        panMasked: payload.panMasked || '',
        segment: normalizeSegment(lead.segment),
        relationshipManagerId: lead.leadOwnerId || 'EMP-03',
        investmentHeadId: payload.investmentHeadId || 'EMP-03',
        clientStatus: 'New',
        kycStatus: payload.checklist.kycVerified ? 'Verified' : 'Documents Requested',
        accountOpeningStatus: lead.accountOpeningStatus === 'Opened' ? 'Opened' : 'Application Started',
        onboardedDate: today,
        clientSince: today,
        nextClientReview: nextReviewDate,
        sourceLeadId: lead.id,
        sourceOfClient: lead.leadSource,
        documents: {
          panVerified: payload.checklist.documentsCollected,
          ckycCompleted: payload.checklist.kycVerified,
          aadhaarLinked: payload.checklist.kycVerified,
          bankMandateVerified: payload.checklist.documentsCollected,
          nomineeUpdated: payload.checklist.goalAlignmentReviewed,
          fatcaSigned: payload.checklist.clientConsentConfirmed,
        },
        activities: [conversionActivity, ...lead.activities],
        history: [
          {
            id: `HIS-CONV-${Date.now()}`,
            timestamp: new Date().toISOString(),
            date: today,
            actorId: activeActor.employeeId,
            actorName: activeActor.name,
            actorRole: activeActor.accessRole,
            category: 'Conversion',
            summary: `Converted from Lead ${lead.id} (${linkedGoals.length} goals & ${activitiesCount} activities transferred).`,
          },
        ],
        notes: lead.notes,
      });
    }

    setState((prev) => {
      const updatedClients =
        payload.mode === 'link'
          ? prev.clients.map((c) => (c.id === resultingClient.id ? resultingClient : c))
          : [resultingClient, ...prev.clients];

      const updatedLeads = prev.leads.map((l) =>
        l.id === lead.id
          ? {
              ...l,
              leadStatus: 'CLOSED' as const,
              closureOutcome: 'Converted' as const,
              convertedClientId: resultingClient.id,
              workingStage: 'Ready for Conversion' as const,
              conversionReadiness: 'Ready for Conversion' as const,
              activities: [conversionActivity, ...l.activities],
            }
          : l
      );

      const updatedGoals = prev.goals.map((g) =>
        g.linkedType === 'Lead' && g.linkedId === lead.id
          ? { ...g, linkedType: 'Client' as const, linkedId: resultingClient.id }
          : g
      );

      const updatedTasks = sortTasksPriorityFirst(
        prev.tasks.map((t) =>
          t.relatedType === 'Lead' && t.relatedId === lead.id
            ? { ...t, relatedType: 'Client' as const, relatedId: resultingClient.id }
            : t
        ),
        today
      );

      return {
        ...prev,
        clients: updatedClients,
        leads: updatedLeads,
        goals: updatedGoals,
        tasks: updatedTasks,
      };
    });

    void apiFetch(`/api/leads/${lead.id}/convert`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).catch(() => undefined);

    return {
      client: resultingClient,
      goalsTransferred: linkedGoals.length,
      activitiesTransferred: activitiesCount,
    };
  };

  const addClient = (clientInput: Partial<Client> & { fullName?: string; firstName?: string }): Client => {
    const today = getTodayISO_IST();
    const maxNum = state.clients.reduce((max, c) => {
      const n = parseInt(c.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 2006);
    const fullName =
      clientInput.fullName?.trim() ||
      buildClientFullName(clientInput.firstName || 'Client', clientInput.middleName, clientInput.lastName);

    const newClient = normalizeClientRecord({
      ...clientInput,
      id: `CL-${maxNum + 1}`,
      fullName,
      onboardedDate: clientInput.onboardedDate || today,
      clientSince: clientInput.clientSince || today,
      activities: [
        {
          id: `ACT-${Date.now()}`,
          date: today,
          time: nowTimeIST(),
          type: 'Review',
          summary: 'Client profile created in Client Master.',
          actor: activeActor.name,
        },
      ],
      history: [
        {
          id: `HIS-${Date.now()}`,
          timestamp: new Date().toISOString(),
          date: today,
          actorId: activeActor.employeeId,
          actorName: activeActor.name,
          actorRole: activeActor.accessRole,
          category: 'Profile',
          summary: `Created Client Master record (${clientInput.clientType || 'Individual'}).`,
        },
      ],
    });

    setState((prev) => {
      const auto = evaluateClientAutomation(
        newClient,
        prev.businessRules,
        prev.investments,
        prev.tasks,
        prev.employees,
        today
      );
      let maxTask = prev.tasks.reduce((max, t) => {
        const n = parseInt(t.id.replace(/\D/g, ''), 10);
        return Number.isNaN(n) ? max : Math.max(max, n);
      }, 709);
      const newTasks: TaskItem[] = auto.newTasks.map((t) => {
        maxTask += 1;
        return { ...t, id: `TSK-${maxTask}` };
      });
      return {
        ...prev,
        clients: [newClient, ...prev.clients],
        tasks: sortTasksPriorityFirst([...newTasks, ...prev.tasks], today),
      };
    });

    void apiFetch('/api/clients', {
      method: 'POST',
      body: JSON.stringify({ ...newClient, allowDuplicateOverride: true }),
    }).catch(() => undefined);

    return newClient;
  };

  const updateClient = (
    updatedInput: Client,
    historyNote?: string,
    historyCategory: ClientHistoryEntry['category'] = 'Profile'
  ) => {
    const today = getTodayISO_IST();
    setState((prev) => {
      const existing = prev.clients.find((c) => c.id === updatedInput.id);
      const mergedRaw: Client = {
        ...updatedInput,
        // Guarantee family records are preserved even if maritalStatus or hasChildren changed
        familyMembers: updatedInput.familyMembers ?? existing?.familyMembers ?? [],
        nominees: updatedInput.nominees ?? existing?.nominees ?? [],
      };
      const normalized = normalizeClientRecord(mergedRaw);

      if (existing) {
        const extraHistory: ClientHistoryEntry[] = [];
        if (historyNote) {
          extraHistory.push({
            id: `HIS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            timestamp: new Date().toISOString(),
            date: today,
            actorId: activeActor.employeeId,
            actorName: activeActor.name,
            actorRole: activeActor.accessRole,
            category: historyCategory,
            summary: historyNote,
          });
        } else {
          if (existing.clientStatus !== normalized.clientStatus) {
            extraHistory.push({
              id: `HIS-ST-${Date.now()}`,
              timestamp: new Date().toISOString(),
              date: today,
              actorId: activeActor.employeeId,
              actorName: activeActor.name,
              actorRole: activeActor.accessRole,
              category: 'Status Change',
              summary: `Status updated from "${existing.clientStatus}" to "${normalized.clientStatus}".`,
              previousValue: existing.clientStatus,
              newValue: normalized.clientStatus,
            });
          }
          if (existing.segment !== normalized.segment) {
            extraHistory.push({
              id: `HIS-SG-${Date.now()}`,
              timestamp: new Date().toISOString(),
              date: today,
              actorId: activeActor.employeeId,
              actorName: activeActor.name,
              actorRole: activeActor.accessRole,
              category: 'Classification Change',
              summary: `Classification updated from "${existing.segment}" to "${normalized.segment}".`,
              previousValue: existing.segment,
              newValue: normalized.segment,
            });
          }
          if (existing.kycDetails.kycStatus !== normalized.kycDetails.kycStatus) {
            extraHistory.push({
              id: `HIS-KY-${Date.now()}`,
              timestamp: new Date().toISOString(),
              date: today,
              actorId: activeActor.employeeId,
              actorName: activeActor.name,
              actorRole: activeActor.accessRole,
              category: 'KYC & Account',
              summary: `KYC Status updated from "${existing.kycDetails.kycStatus}" to "${normalized.kycDetails.kycStatus}".`,
              previousValue: existing.kycDetails.kycStatus,
              newValue: normalized.kycDetails.kycStatus,
            });
          }
        }
        if (extraHistory.length > 0) {
          normalized.history = [...extraHistory, ...normalized.history];
        }
      }

      const auto = evaluateClientAutomation(
        normalized,
        prev.businessRules,
        prev.investments,
        prev.tasks,
        prev.employees,
        today
      );
      let maxTask = prev.tasks.reduce((max, t) => {
        const n = parseInt(t.id.replace(/\D/g, ''), 10);
        return Number.isNaN(n) ? max : Math.max(max, n);
      }, 709);
      const newTasks: TaskItem[] = auto.newTasks.map((t) => {
        maxTask += 1;
        return { ...t, id: `TSK-${maxTask}` };
      });

      void apiFetch(`/api/clients/${normalized.id}`, {
        method: 'PUT',
        body: JSON.stringify(normalized),
      }).catch(() => undefined);

      return {
        ...prev,
        clients: prev.clients.map((c) => (c.id === normalized.id ? normalized : c)),
        tasks: sortTasksPriorityFirst([...newTasks, ...prev.tasks], today),
      };
    });
  };

  const archiveClient = (clientId: string) => {
    const today = getTodayISO_IST();
    setState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId
          ? {
              ...c,
              isArchived: true,
              archivedAt: today,
              clientStatus: 'Inactive',
              history: [
                {
                  id: `HIS-ARC-${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  date: today,
                  actorId: activeActor.employeeId,
                  actorName: activeActor.name,
                  actorRole: activeActor.accessRole,
                  category: 'Status Change',
                  summary: `Client ${clientId} archived.`,
                },
                ...c.history,
              ],
            }
          : c
      ),
    }));
    void apiFetch(`/api/clients/${clientId}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const deleteClient = (clientId: string) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== clientId),
      investments: prev.investments.filter((i) => i.clientId !== clientId),
      revenues: prev.revenues.filter((r) => r.clientId !== clientId),
      goals: prev.goals.filter((g) => !(g.linkedType === 'Client' && g.linkedId === clientId)),
      tasks: prev.tasks.filter((t) => !(t.relatedType === 'Client' && t.relatedId === clientId)),
      reviews: prev.reviews.filter((r) => r.clientId !== clientId),
      partnerOnboardings: (prev.partnerOnboardings || []).filter((p) => p.clientId !== clientId),
      approvedBaskets: (prev.approvedBaskets || []).filter((b) => b.clientId !== clientId),
      aiGoalPlans: (prev.aiGoalPlans || []).filter((a) => a.clientId !== clientId),
      meetings: (prev.meetings || []).filter((m) => m.clientId !== clientId),
      communicationLogs: (prev.communicationLogs || []).filter((l) => l.clientId !== clientId),
      googleEventLinks: (prev.googleEventLinks || []).filter((l) => l.clientId !== clientId),
      riskAssessments: (prev.riskAssessments || []).filter((r) => r.clientId !== clientId),
      sipProposals: (prev.sipProposals || []).filter((s) => s.clientId !== clientId),
    }));
    void apiFetch(`/api/clients/${clientId}?permanent=true`, { method: 'DELETE' }).catch(() => undefined);
  };

  const addClientActivity = (clientId: string, activity: Omit<ActivityLog, 'id'>) => {
    setState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => {
        if (c.id !== clientId) return c;
        const updated = { ...c, activities: [{ ...activity, id: `ACT-${Date.now()}` }, ...c.activities] };
        void apiFetch(`/api/clients/${clientId}`, { method: 'PUT', body: JSON.stringify(updated) }).catch(
          () => undefined
        );
        return updated;
      }),
    }));
  };

  const uploadClientDocument = (
    clientId: string,
    docInput: Omit<ClientDocumentRecord, 'id' | 'clientId' | 'uploadedAt' | 'uploadedById'>
  ) => {
    const today = getTodayISO_IST();
    const doc: ClientDocumentRecord = {
      ...docInput,
      id: `DOC-${Date.now()}`,
      clientId,
      uploadedAt: today,
      uploadedById: activeActor.employeeId,
    };
    setState((prev) => ({
      ...prev,
      clients: prev.clients.map((c) =>
        c.id === clientId
          ? {
              ...c,
              documentRecords: [doc, ...c.documentRecords],
              history: [
                {
                  id: `HIS-DOC-${Date.now()}`,
                  timestamp: new Date().toISOString(),
                  date: today,
                  actorId: activeActor.employeeId,
                  actorName: activeActor.name,
                  actorRole: activeActor.accessRole,
                  category: 'Document',
                  summary: `Uploaded document "${doc.title}" (${doc.category}).`,
                },
                ...c.history,
              ],
            }
          : c
      ),
    }));
    void apiFetch(`/api/clients/${clientId}/documents`, {
      method: 'POST',
      body: JSON.stringify(docInput),
    }).catch(() => undefined);
  };

  const bulkUpdateClients = (
    clientIds: string[],
    action: 'assignRm' | 'updateStatus' | 'updateClassification',
    value: string
  ): number => {
    const today = getTodayISO_IST();
    const idSet = new Set(clientIds);
    let count = 0;

    setState((prev) => {
      const updatedClients = prev.clients.map((c) => {
        if (!idSet.has(c.id)) return c;
        count += 1;
        if (action === 'assignRm') {
          const empName = getEmployeeName(value);
          return normalizeClientRecord({
            ...c,
            relationshipManagerId: value,
            assignments: { ...c.assignments, primaryRmId: value },
            history: [
              {
                id: `HIS-BLK-${Date.now()}-${c.id}`,
                timestamp: new Date().toISOString(),
                date: today,
                actorId: activeActor.employeeId,
                actorName: activeActor.name,
                actorRole: activeActor.accessRole,
                category: 'Assignment',
                summary: `Bulk reassigned Primary RM to ${empName}.`,
                previousValue: c.relationshipManagerId,
                newValue: value,
              },
              ...c.history,
            ],
          });
        }
        if (action === 'updateStatus') {
          const nextStatus = value as ClientStatus;
          return normalizeClientRecord({
            ...c,
            clientStatus: nextStatus,
            history: [
              {
                id: `HIS-BLK-${Date.now()}-${c.id}`,
                timestamp: new Date().toISOString(),
                date: today,
                actorId: activeActor.employeeId,
                actorName: activeActor.name,
                actorRole: activeActor.accessRole,
                category: 'Status Change',
                summary: `Bulk updated Client Status to "${nextStatus}".`,
                previousValue: c.clientStatus,
                newValue: nextStatus,
              },
              ...c.history,
            ],
          });
        }
        const nextSeg = normalizeSegment(value) as Segment;
        return normalizeClientRecord({
          ...c,
          segment: nextSeg,
          history: [
            {
              id: `HIS-BLK-${Date.now()}-${c.id}`,
              timestamp: new Date().toISOString(),
              date: today,
              actorId: activeActor.employeeId,
              actorName: activeActor.name,
              actorRole: activeActor.accessRole,
              category: 'Classification Change',
              summary: `Bulk updated Classification to "${nextSeg}".`,
              previousValue: c.segment,
              newValue: nextSeg,
            },
            ...c.history,
          ],
        });
      });
      return { ...prev, clients: updatedClients };
    });

    void apiFetch('/api/clients/bulk', {
      method: 'POST',
      body: JSON.stringify({ clientIds, action, value }),
    }).catch(() => undefined);

    return count || clientIds.length;
  };

  const runAutomationRules = (): number => {
    const today = getTodayISO_IST();
    let createdCount = 0;
    setState((prev) => {
      let maxTask = prev.tasks.reduce((max, t) => {
        const n = parseInt(t.id.replace(/\D/g, ''), 10);
        return Number.isNaN(n) ? max : Math.max(max, n);
      }, 709);
      const accumulated = [...prev.tasks];
      const added: TaskItem[] = [];

      for (const client of prev.clients) {
        const auto = evaluateClientAutomation(
          client,
          prev.businessRules,
          prev.investments,
          accumulated,
          prev.employees,
          today
        );
        for (const t of auto.newTasks) {
          maxTask += 1;
          const item: TaskItem = { ...t, id: `TSK-${maxTask}` };
          accumulated.push(item);
          added.push(item);
        }
      }
      createdCount = added.length;
      if (added.length === 0) return prev;
      return {
        ...prev,
        tasks: sortTasksPriorityFirst([...added, ...prev.tasks], today),
      };
    });

    void apiFetch('/api/rules/run-automation', { method: 'POST' }).catch(() => undefined);
    return createdCount;
  };

  const addGoal = (goalInput: Omit<FinancialGoal, 'id'>): FinancialGoal => {
    const maxNum = state.goals.reduce((max, g) => {
      const n = parseInt(g.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 3011);
    const newGoal: FinancialGoal = { ...goalInput, id: `GL-${maxNum + 1}` };
    setState((prev) => ({ ...prev, goals: [newGoal, ...prev.goals] }));
    void apiFetch('/api/goals', { method: 'POST', body: JSON.stringify(newGoal) }).catch(() => undefined);
    return newGoal;
  };

  const updateGoal = (updated: FinancialGoal) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === updated.id ? updated : g)),
    }));
    void apiFetch(`/api/goals/${updated.id}`, { method: 'PUT', body: JSON.stringify(updated) }).catch(
      () => undefined
    );
  };

  const deleteGoal = (goalId: string) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== goalId),
    }));
    void apiFetch(`/api/goals/${goalId}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const recalcClientSegmentInState = (
    prevClients: Client[],
    clientId: string,
    nextInvestments: Investment[],
    reviews: ClientReview[],
    tasks: TaskItem[],
    settings: OrganizationSettings
  ): Client[] => {
    const today = getTodayISO_IST();
    return prevClients.map((c) => {
      if (c.id !== clientId) return c;
      const metrics = computeClientAumMetrics(c, nextInvestments, reviews, tasks, today);
      const evalSeg = evaluateAutoSegmentFromAum(c, metrics.currentAum, settings.classificationThresholds);
      if (!evalSeg.changed) return c;
      return normalizeClientRecord({
        ...c,
        segment: evalSeg.nextSegment,
        history: [
          {
            id: `HIS-SEG-${Date.now()}`,
            timestamp: new Date().toISOString(),
            date: today,
            actorId: activeActor.employeeId,
            actorName: activeActor.name,
            actorRole: activeActor.accessRole,
            category: 'Classification Change',
            summary: `Auto-classified from "${c.segment}" to "${evalSeg.nextSegment}" based on portfolio AUM.`,
            previousValue: c.segment,
            newValue: evalSeg.nextSegment,
          },
          ...c.history,
        ],
      });
    });
  };

  const addInvestment = (invInput: Omit<Investment, 'id'>): Investment => {
    const maxNum = state.investments.reduce((max, i) => {
      const n = parseInt(i.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 4011);
    const newInv: Investment = { ...invInput, id: `INV-${maxNum + 1}` };
    setState((prev) => {
      const nextInvestments = [newInv, ...prev.investments];
      const nextClients = recalcClientSegmentInState(
        prev.clients,
        newInv.clientId,
        nextInvestments,
        prev.reviews,
        prev.tasks,
        prev.settings
      );
      return { ...prev, investments: nextInvestments, clients: nextClients };
    });
    void apiFetch('/api/investments', { method: 'POST', body: JSON.stringify(newInv) }).catch(() => undefined);
    return newInv;
  };

  const updateInvestment = (updated: Investment) => {
    setState((prev) => {
      const nextInvestments = prev.investments.map((i) => (i.id === updated.id ? updated : i));
      const nextClients = recalcClientSegmentInState(
        prev.clients,
        updated.clientId,
        nextInvestments,
        prev.reviews,
        prev.tasks,
        prev.settings
      );
      return { ...prev, investments: nextInvestments, clients: nextClients };
    });
    void apiFetch(`/api/investments/${updated.id}`, { method: 'PUT', body: JSON.stringify(updated) }).catch(
      () => undefined
    );
  };

  const deleteInvestment = (invId: string) => {
    const target = state.investments.find((i) => i.id === invId);
    setState((prev) => {
      const nextInvestments = prev.investments.filter((i) => i.id !== invId);
      const nextClients = target
        ? recalcClientSegmentInState(
            prev.clients,
            target.clientId,
            nextInvestments,
            prev.reviews,
            prev.tasks,
            prev.settings
          )
        : prev.clients;
      return { ...prev, investments: nextInvestments, clients: nextClients };
    });
    void apiFetch(`/api/investments/${invId}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const addRevenue = (revInput: Omit<RevenueRecord, 'id'>): RevenueRecord => {
    const maxNum = state.revenues.reduce((max, r) => {
      const n = parseInt(r.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 5008);
    const newRev: RevenueRecord = { ...revInput, id: `REV-${maxNum + 1}` };
    setState((prev) => ({ ...prev, revenues: [newRev, ...prev.revenues] }));
    void apiFetch('/api/revenues', { method: 'POST', body: JSON.stringify(newRev) }).catch(() => undefined);
    return newRev;
  };

  const updateRevenue = (updated: RevenueRecord) => {
    setState((prev) => ({
      ...prev,
      revenues: prev.revenues.map((r) => (r.id === updated.id ? updated : r)),
    }));
    void apiFetch(`/api/revenues/${updated.id}`, { method: 'PUT', body: JSON.stringify(updated) }).catch(
      () => undefined
    );
  };

  const addProduct = (prodInput: Omit<Product, 'id'>): Product => {
    const maxNum = state.products.reduce((max, p) => {
      const n = parseInt(p.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 7);
    const newProd: Product = { ...prodInput, id: `PRD-${String(maxNum + 1).padStart(2, '0')}` };
    setState((prev) => ({ ...prev, products: [newProd, ...prev.products] }));
    void apiFetch('/api/products', { method: 'POST', body: JSON.stringify(newProd) }).catch(() => undefined);
    return newProd;
  };

  const updateProduct = (updated: Product) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === updated.id ? updated : p)),
    }));
    void apiFetch(`/api/products/${updated.id}`, { method: 'PUT', body: JSON.stringify(updated) }).catch(
      () => undefined
    );
  };

  const deleteProduct: CRMContextValue['deleteProduct'] = async (productId) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/products/${productId}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to delete product.');
    }
    setState((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== productId),
    }));
  };

  const addBusinessGoal = (goalInput: Omit<BusinessGoal, 'id'>): BusinessGoal => {
    const maxNum = state.businessGoals.reduce((max, b) => {
      const n = parseInt(b.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 11);
    const newBg: BusinessGoal = { ...goalInput, id: `BG-${String(maxNum + 1).padStart(2, '0')}` };
    setState((prev) => ({ ...prev, businessGoals: [newBg, ...prev.businessGoals] }));
    void apiFetch('/api/business-goals', { method: 'POST', body: JSON.stringify(newBg) }).catch(() => undefined);
    return newBg;
  };

  const updateBusinessGoal = (updated: BusinessGoal) => {
    setState((prev) => ({
      ...prev,
      businessGoals: prev.businessGoals.map((b) => (b.id === updated.id ? updated : b)),
    }));
    void apiFetch(`/api/business-goals/${updated.id}`, { method: 'PUT', body: JSON.stringify(updated) }).catch(
      () => undefined
    );
  };

  const addTask = (taskInput: Omit<TaskItem, 'id'>): TaskItem => {
    const maxNum = state.tasks.reduce((max, t) => {
      const n = parseInt(t.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 709);
    const newTask: TaskItem = { ...taskInput, id: `TSK-${maxNum + 1}` };
    setState((prev) => ({
      ...prev,
      tasks: sortTasksPriorityFirst([newTask, ...prev.tasks], getTodayISO_IST()),
    }));
    void apiFetch('/api/tasks', { method: 'POST', body: JSON.stringify(newTask) }).catch(() => undefined);
    return newTask;
  };

  const updateTask = (updated: TaskItem) => {
    const today = getTodayISO_IST();
    setState((prev) => {
      const existing = prev.tasks.find((t) => t.id === updated.id);
      const stamped: TaskItem = {
        ...updated,
        completionDate:
          updated.status === 'Completed' ? updated.completionDate || today : updated.completionDate,
        activityHistory:
          existing && (existing.status !== updated.status || existing.dueDate !== updated.dueDate)
            ? [
                {
                  timestamp: new Date().toISOString(),
                  actor: activeActor.name,
                  summary:
                    updated.status === 'Cancelled'
                      ? `Cancelled: ${updated.cancelledReason || 'No reason provided'}`
                      : updated.dueDate !== existing.dueDate
                      ? `Rescheduled ${existing.dueDate} -> ${updated.dueDate}`
                      : `Status ${existing.status} -> ${updated.status}`,
                },
                ...(existing.activityHistory || []),
              ].slice(0, 30)
            : updated.activityHistory ?? existing?.activityHistory,
      };
      void apiFetch(`/api/tasks/${stamped.id}`, { method: 'PUT', body: JSON.stringify(stamped) }).catch(
        () => undefined
      );
      return {
        ...prev,
        tasks: sortTasksPriorityFirst(
          prev.tasks.map((t) => (t.id === stamped.id ? stamped : t)),
          today
        ),
      };
    });
  };

  const addReview = (revInput: Omit<ClientReview, 'id'>): ClientReview => {
    const maxNum = state.reviews.reduce((max, r) => {
      const n = parseInt(r.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 804);
    const newRev: ClientReview = { ...revInput, id: `REVW-${maxNum + 1}` };
    setState((prev) => ({ ...prev, reviews: [newRev, ...prev.reviews] }));
    void apiFetch('/api/reviews', { method: 'POST', body: JSON.stringify(newRev) }).catch(() => undefined);
    return newRev;
  };

  const updateReview = (updated: ClientReview) => {
    setState((prev) => ({
      ...prev,
      reviews: prev.reviews.map((r) => (r.id === updated.id ? updated : r)),
    }));
    void apiFetch(`/api/reviews/${updated.id}`, { method: 'PUT', body: JSON.stringify(updated) }).catch(
      () => undefined
    );
  };

  const updateSettings = (settings: OrganizationSettings) => {
    setState((prev) => ({ ...prev, settings }));
    void apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify(settings) }).catch(() => undefined);
  };

  const updateBusinessRules = (businessRules: BusinessRule[]) => {
    setState((prev) => ({ ...prev, businessRules }));
    void apiFetch('/api/rules', { method: 'PUT', body: JSON.stringify({ rules: businessRules }) }).catch(
      () => undefined
    );
  };

  const toggleEmployeeActive = (employeeId: string, isActive: boolean) => {
    setState((prev) => ({
      ...prev,
      employees: prev.employees.map((e) => (e.id === employeeId ? { ...e, isActive } : e)),
    }));
    void apiFetch(`/api/employees/${employeeId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ isActive }),
    }).catch(() => undefined);
  };

  const restoreStateBackup = (backup: CRMState) => {
    const migrated = migrateCRMState(backup);
    setState({
      ...migrated,
      tasks: sortTasksPriorityFirst(migrated.tasks, getTodayISO_IST()),
    });
    void apiFetch('/api/demo/restore', {
      method: 'POST',
      body: JSON.stringify({ state: migrated }),
    }).catch(() => undefined);
  };

  const addDaysHelper = (iso: string, days: number) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
  };

  const completeOverdueActivity = (activity: ConsolidatedOverdueActivity) => {
    const today = getTodayISO_IST();
    if (activity.sourceKind === 'task') {
      const task = state.tasks.find((t) => t.id === activity.sourceId);
      if (task) updateTask({ ...task, status: 'Completed' });
      return;
    }
    if (activity.sourceKind === 'review') {
      const rev = state.reviews.find((r) => r.id === activity.sourceId);
      if (rev) {
        updateReview({
          ...rev,
          status: 'Completed',
          nextReviewDate: addDaysHelper(today, state.settings.defaultReviewCycleDays || 90),
        });
      }
      return;
    }
    const client = state.clients.find((c) => c.id === activity.relatedId);
    if (!client) return;
    if (activity.sourceKind === 'kyc') {
      updateClient(
        {
          ...client,
          kycStatus: 'Verified',
          kycDetails: {
            ...client.kycDetails,
            kycStatus: 'Verified',
            verifiedDate: today,
            verifiedByEmployeeId: activeActor.employeeId,
            reverificationDueDate: addDaysHelper(today, 365),
          },
        },
        'Marked overdue KYC reverification as Verified from Overdue Activities.',
        'KYC & Account'
      );
      return;
    }
    if (activity.sourceKind === 'client_review_due') {
      updateClient(
        {
          ...client,
          clientStatus: client.clientStatus === 'Review Due' ? 'Active' : client.clientStatus,
          nextClientReview: addDaysHelper(today, state.settings.defaultReviewCycleDays || 90),
        },
        'Marked portfolio review completed from Overdue Activities.',
        'Profile'
      );
    }
  };

  const rescheduleOverdueActivity = (activity: ConsolidatedOverdueActivity, newDateISO: string) => {
    if (!newDateISO) return;
    if (activity.sourceKind === 'task') {
      const task = state.tasks.find((t) => t.id === activity.sourceId);
      if (task) {
        const today = getTodayISO_IST();
        updateTask({
          ...task,
          dueDate: newDateISO,
          status: newDateISO >= today ? 'Pending' : 'Overdue',
        });
      }
      return;
    }
    if (activity.sourceKind === 'review') {
      const rev = state.reviews.find((r) => r.id === activity.sourceId);
      if (rev) {
        updateReview({
          ...rev,
          reviewDate: newDateISO,
          status: 'Rescheduled',
        });
      }
      return;
    }
    const client = state.clients.find((c) => c.id === activity.relatedId);
    if (!client) return;
    if (activity.sourceKind === 'kyc') {
      updateClient(
        {
          ...client,
          kycDetails: { ...client.kycDetails, reverificationDueDate: newDateISO },
        },
        `Rescheduled KYC reverification due date to ${newDateISO}.`,
        'KYC & Account'
      );
      return;
    }
    if (activity.sourceKind === 'client_review_due') {
      updateClient(
        { ...client, nextClientReview: newDateISO },
        `Rescheduled next portfolio review to ${newDateISO}.`,
        'Profile'
      );
    }
  };

  const reassignOverdueActivity = (activity: ConsolidatedOverdueActivity, newEmployeeId: string) => {
    if (activity.sourceKind === 'task') {
      const task = state.tasks.find((t) => t.id === activity.sourceId);
      if (task) updateTask({ ...task, assignedToId: newEmployeeId });
      return;
    }
    if (activity.sourceKind === 'review') {
      const rev = state.reviews.find((r) => r.id === activity.sourceId);
      if (rev) updateReview({ ...rev, advisorId: newEmployeeId });
      return;
    }
    const client = state.clients.find((c) => c.id === activity.relatedId);
    if (!client) return;
    const empName = getEmployeeName(newEmployeeId);
    if (activity.sourceKind === 'kyc') {
      updateClient(
        {
          ...client,
          assignments: { ...client.assignments, kycReviewerId: newEmployeeId },
        },
        `Reassigned KYC reviewer to ${empName}.`,
        'Assignment'
      );
      return;
    }
    if (activity.sourceKind === 'client_review_due') {
      updateClient(
        {
          ...client,
          relationshipManagerId: newEmployeeId,
          assignments: { ...client.assignments, primaryRmId: newEmployeeId },
        },
        `Reassigned Primary RM for portfolio review to ${empName}.`,
        'Assignment'
      );
    }
  };

  const addContact: CRMContextValue['addContact'] = async (contactInput) => {
    const today = getTodayISO_IST();
    if (backendConnected) {
      const res = await apiFetch('/api/contacts', {
        method: 'POST',
        body: JSON.stringify(contactInput),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; contact?: SmartContact };
      if (!res.ok || !data.contact) {
        throw new Error(data.error || 'Failed to save Smart Contact.');
      }
      setState((prev) => ({ ...prev, contacts: [data.contact!, ...(prev.contacts || [])] }));
      return data.contact;
    }
    const maxNum = (state.contacts || []).reduce((max, c) => {
      const n = parseInt(c.id.replace(/\D/g, ''), 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 100);
    const localContact: SmartContact = {
      ...contactInput,
      id: `CNT-${maxNum + 1}`,
      conversionStatus: 'Contact Only',
      createdAt: today,
      updatedAt: today,
    };
    setState((prev) => ({ ...prev, contacts: [localContact, ...(prev.contacts || [])] }));
    return localContact;
  };

  const updateContact: CRMContextValue['updateContact'] = async (contact) => {
    const updated = { ...contact, updatedAt: getTodayISO_IST() };
    setState((prev) => ({
      ...prev,
      contacts: (prev.contacts || []).map((c) => (c.id === updated.id ? updated : c)),
    }));
    if (backendConnected) {
      await apiFetch(`/api/contacts/${updated.id}`, {
        method: 'PUT',
        body: JSON.stringify(updated),
      }).catch(() => undefined);
    }
  };

  const deleteContact: CRMContextValue['deleteContact'] = async (contactId) => {
    setState((prev) => ({
      ...prev,
      contacts: (prev.contacts || []).filter((c) => c.id !== contactId),
    }));
    if (backendConnected) {
      await apiFetch(`/api/contacts/${contactId}`, { method: 'DELETE' }).catch(() => undefined);
    }
  };

  const convertContactToLead: CRMContextValue['convertContactToLead'] = async (contactId, opts) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/contacts/${contactId}/convert-to-lead`, {
        method: 'POST',
        body: JSON.stringify(opts || {}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        contact?: SmartContact;
        lead?: Lead;
      };
      if (!res.ok || !data.lead || !data.contact) {
        throw new Error(data.error || 'Failed to convert contact to lead.');
      }
      setState((prev) => ({
        ...prev,
        contacts: (prev.contacts || []).map((c) => (c.id === data.contact!.id ? data.contact! : c)),
        leads: [data.lead!, ...prev.leads],
      }));
      return data.lead;
    }
    const contact = (state.contacts || []).find((c) => c.id === contactId);
    if (!contact) throw new Error('Smart Contact not found.');
    const lead = addLead({
      fullName: contact.fullName,
      mobile: contact.mobile,
      altMobile: contact.altMobile,
      email: contact.email || 'contact@iyojana.demo',
      company: contact.company,
      designation: contact.designation,
      city: contact.city,
      address: contact.address,
      leadSource: 'Visiting card',
      productInterest: opts?.productInterest || contact.preferredProduct || 'Mutual Funds',
      interestedProducts: [opts?.productInterest || contact.preferredProduct || 'Mutual Funds'],
      financialRequirements: opts?.clientNeed || contact.clientNeed || undefined,
      financialGoalsSummary: opts?.clientNeed || contact.clientNeed || undefined,
      segment: opts?.segment || 'Retail',
      priority: opts?.priority || 'Medium',
      workingStage: 'Initial Contact',
      leadStatus: 'OPEN',
      leadOwnerId: opts?.leadOwnerId || contact.ownerId || activeActor.employeeId,
      nextFollowUpDate: opts?.nextFollowUpDate || getTodayISO_IST(),
      expectedInvestment: 0,
      meetingStatus: 'Not Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      sourceContactId: contact.id,
      notes: [
        opts?.clientNeed || contact.clientNeed ? `Client Need: ${opts?.clientNeed || contact.clientNeed}` : '',
        contact.notes || '',
      ]
        .filter(Boolean)
        .join(' · '),
    });
    await updateContact({
      ...contact,
      conversionStatus: 'Converted to Lead',
      convertedLeadId: lead.id,
    });
    return lead;
  };

  const upsertPartner: CRMContextValue['upsertPartner'] = async (partner) => {
    const exists = (state.partners || []).some((p) => p.id === partner.id);
    if (backendConnected) {
      const res = await apiFetch(exists ? `/api/partners/${partner.id}` : '/api/partners', {
        method: exists ? 'PUT' : 'POST',
        body: JSON.stringify(partner),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; partner?: PartnerRecord };
      if (!res.ok || !data.partner) throw new Error(data.error || 'Failed to save partner.');
      setState((prev) => ({
        ...prev,
        partners: exists
          ? (prev.partners || []).map((p) => (p.id === data.partner!.id ? data.partner! : p))
          : [...(prev.partners || []), data.partner!],
      }));
      return;
    }
    setState((prev) => ({
      ...prev,
      partners: exists
        ? (prev.partners || []).map((p) => (p.id === partner.id ? partner : p))
        : [...(prev.partners || []), partner],
    }));
  };

  const upsertPartnerOnboarding: CRMContextValue['upsertPartnerOnboarding'] = async (po) => {
    const exists = (state.partnerOnboardings || []).some((x) => x.id === po.id);
    if (backendConnected) {
      const res = await apiFetch(exists ? `/api/partner-onboardings/${po.id}` : '/api/partner-onboardings', {
        method: exists ? 'PUT' : 'POST',
        body: JSON.stringify(po),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        onboarding?: PartnerOnboardingRecord;
      };
      if (!res.ok || !data.onboarding) throw new Error(data.error || 'Failed to save partner onboarding.');
      setState((prev) => ({
        ...prev,
        partnerOnboardings: exists
          ? (prev.partnerOnboardings || []).map((x) => (x.id === data.onboarding!.id ? data.onboarding! : x))
          : [data.onboarding!, ...(prev.partnerOnboardings || [])],
      }));
      return;
    }
    setState((prev) => ({
      ...prev,
      partnerOnboardings: exists
        ? (prev.partnerOnboardings || []).map((x) => (x.id === po.id ? po : x))
        : [po, ...(prev.partnerOnboardings || [])],
    }));
  };

  const upsertApprovedBasket: CRMContextValue['upsertApprovedBasket'] = async (basket) => {
    const exists = (state.approvedBaskets || []).some((x) => x.id === basket.id);
    if (backendConnected) {
      const res = await apiFetch(exists ? `/api/baskets/${basket.id}` : '/api/baskets', {
        method: exists ? 'PUT' : 'POST',
        body: JSON.stringify(basket),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        basket?: ApprovedBasketRecord;
      };
      if (!res.ok || !data.basket) throw new Error(data.error || 'Failed to save approved basket.');
      setState((prev) => ({
        ...prev,
        approvedBaskets: exists
          ? (prev.approvedBaskets || []).map((x) => (x.id === data.basket!.id ? data.basket! : x))
          : [data.basket!, ...(prev.approvedBaskets || [])],
      }));
      return;
    }
    setState((prev) => ({
      ...prev,
      approvedBaskets: exists
        ? (prev.approvedBaskets || []).map((x) => (x.id === basket.id ? basket : x))
        : [basket, ...(prev.approvedBaskets || [])],
    }));
  };

  const upsertDocTemplate: CRMContextValue['upsertDocTemplate'] = async (tpl) => {
    const exists = (state.docTemplates || []).some((x) => x.id === tpl.id);
    if (backendConnected) {
      const res = await apiFetch(exists ? `/api/doc-templates/${tpl.id}` : '/api/doc-templates', {
        method: exists ? 'PUT' : 'POST',
        body: JSON.stringify(tpl),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        template?: DocumentationChecklistTemplate;
      };
      if (!res.ok || !data.template) throw new Error(data.error || 'Failed to save checklist template.');
      setState((prev) => ({
        ...prev,
        docTemplates: exists
          ? (prev.docTemplates || []).map((x) => (x.id === data.template!.id ? data.template! : x))
          : [...(prev.docTemplates || []), data.template!],
      }));
      return;
    }
    setState((prev) => ({
      ...prev,
      docTemplates: exists
        ? (prev.docTemplates || []).map((x) => (x.id === tpl.id ? tpl : x))
        : [...(prev.docTemplates || []), tpl],
    }));
  };

  const deletePartner: CRMContextValue['deletePartner'] = async (partnerId) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/partners/${partnerId}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to delete partner.');
    }
    setState((prev) => ({
      ...prev,
      partners: (prev.partners || []).filter((p) => p.id !== partnerId),
    }));
  };

  const deleteApprovedBasket: CRMContextValue['deleteApprovedBasket'] = async (basketId) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/baskets/${basketId}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to delete basket.');
    }
    setState((prev) => ({
      ...prev,
      approvedBaskets: (prev.approvedBaskets || []).filter((b) => b.id !== basketId),
    }));
  };

  const deleteDocTemplate: CRMContextValue['deleteDocTemplate'] = async (templateId) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/doc-templates/${templateId}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to delete checklist template.');
    }
    setState((prev) => ({
      ...prev,
      docTemplates: (prev.docTemplates || []).filter((d) => d.id !== templateId),
    }));
  };

  const askAIAgent: CRMContextValue['askAIAgent'] = async (prompt, contextRoute, contextEntityId) => {
    const res = await apiFetch('/api/ai/agent', {
      method: 'POST',
      body: JSON.stringify({ prompt, contextRoute, contextEntityId }),
    });
    const data = (await res.json().catch(() => ({}))) as AIAgentClientResponse & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'AI Assistant could not process the request.');
    }
    void refreshFromServer();
    return data;
  };

  const executeAIAction: CRMContextValue['executeAIAction'] = async (params) => {
    const res = await apiFetch('/api/ai/execute', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      executed: boolean;
      summary: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'AI action confirmation failed.');
    }
    await refreshFromServer();
    return { executed: data.executed, summary: data.summary };
  };

  const localImportSnapshotRef = useRef<
    Map<string, { clients: Client[]; investments: Investment[]; leads: Lead[]; contacts: SmartContact[] }>
  >(new Map());

  const executeDataImport: CRMContextValue['executeDataImport'] = async (payload) => {
    const mergeById = <T extends { id: string }>(existing: T[], incoming: T[]): T[] => {
      const map = new Map(existing.map((item) => [item.id, item]));
      for (const item of incoming) map.set(item.id, item);
      return Array.from(map.values());
    };

    const existingIdSet = new Set(
      payload.targetModule === 'Clients'
        ? state.clients.map((c) => c.id)
        : payload.targetModule === 'Investments'
        ? state.investments.map((i) => i.id)
        : payload.targetModule === 'Leads'
        ? state.leads.map((l) => l.id)
        : (state.contacts || []).map((ct) => ct.id)
    );
    const affected =
      payload.targetModule === 'Clients'
        ? payload.clients
        : payload.targetModule === 'Investments'
        ? payload.investments
        : payload.targetModule === 'Leads'
        ? payload.leads
        : payload.contacts || [];
    const insertedIds = affected.filter((r) => !existingIdSet.has(r.id)).map((r) => r.id);
    const updatedIds = affected.filter((r) => existingIdSet.has(r.id)).map((r) => r.id);

    let finalBatch: ImportBatchRecord = {
      id: `IMP-${Date.now()}`,
      targetModule: payload.targetModule,
      fileName: payload.fileName,
      sheetName: payload.sheetName,
      duplicatePolicy: payload.duplicatePolicy,
      importedAt: new Date().toISOString(),
      importedById: activeActor.employeeId,
      totalRows: payload.totalRows,
      validRows: payload.validRows,
      warningRows: payload.warningRows,
      errorRows: payload.errorRows,
      skippedRows: payload.skippedRows,
      insertedIds,
      updatedIds,
      validationIssues: payload.validationIssues,
    };

    if (backendConnected) {
      const res = await apiFetch('/api/imports/execute', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Import failed on server.');
      }
      const data = (await res.json()) as { batch: ImportBatchRecord };
      finalBatch = data.batch;
    }

    localImportSnapshotRef.current.set(finalBatch.id, {
      clients: state.clients,
      investments: state.investments,
      leads: state.leads,
      contacts: state.contacts || [],
    });

    setState((prev) => ({
      ...prev,
      clients: mergeById(prev.clients, payload.clients),
      investments: mergeById(prev.investments, payload.investments),
      leads: mergeById(prev.leads, payload.leads),
      contacts: mergeById(prev.contacts || [], payload.contacts || []),
      importBatches: [finalBatch, ...(prev.importBatches || [])],
    }));

    return finalBatch;
  };

  const rollbackImportBatch = async (batchId: string): Promise<boolean> => {
    if (backendConnected) {
      const res = await apiFetch(`/api/imports/${batchId}/rollback`, { method: 'POST' });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Rollback failed on server.');
      }
      const stateRes = await apiFetch('/api/state');
      if (stateRes.ok) {
        const payload = (await stateRes.json()) as { state: CRMState };
        if (payload.state) {
          const migrated = migrateCRMState(payload.state);
          setState({
            ...migrated,
            tasks: sortTasksPriorityFirst(migrated.tasks, getTodayISO_IST()),
          });
          return true;
        }
      }
    }

    const batch = (state.importBatches || []).find((b) => b.id === batchId);
    if (!batch || batch.rolledBackAt) return false;
    const snap = localImportSnapshotRef.current.get(batchId);
    const insertedSet = new Set(batch.insertedIds);

    setState((prev) => ({
      ...prev,
      clients:
        snap && batch.targetModule === 'Clients'
          ? snap.clients
          : batch.targetModule === 'Clients'
          ? prev.clients.filter((c) => !insertedSet.has(c.id))
          : prev.clients,
      investments:
        snap && batch.targetModule === 'Investments'
          ? snap.investments
          : batch.targetModule === 'Investments'
          ? prev.investments.filter((i) => !insertedSet.has(i.id))
          : prev.investments,
      leads:
        snap && batch.targetModule === 'Leads'
          ? snap.leads
          : batch.targetModule === 'Leads'
          ? prev.leads.filter((l) => !insertedSet.has(l.id))
          : prev.leads,
      contacts:
        snap && batch.targetModule === 'Contacts'
          ? snap.contacts
          : batch.targetModule === 'Contacts'
          ? (prev.contacts || []).filter((ct) => !insertedSet.has(ct.id))
          : prev.contacts,
      importBatches: (prev.importBatches || []).map((b) =>
        b.id === batchId
          ? { ...b, rolledBackAt: new Date().toISOString(), rolledBackById: activeActor.employeeId }
          : b
      ),
    }));
    return true;
  };

  const saveAiGoalPlan: CRMContextValue['saveAiGoalPlan'] = async (payload) => {
    if (backendConnected) {
      const res = await apiFetch('/api/ai-goal-plans', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        plan?: AIGoalPlanRecord;
        linkedGoalId?: string;
      };
      if (!res.ok || !data.plan) {
        throw new Error(data.error || 'Failed to save AI Goal Plan.');
      }
      await refreshFromServer();
      return { plan: data.plan, linkedGoalId: data.linkedGoalId };
    }
    const client = state.clients.find((c) => c.id === payload.clientId);
    const computed = computeAIGoalPlan(payload, client);
    const nowIso = new Date().toISOString();
    const id = payload.id || `AIGP-${Date.now()}`;
    const plan: AIGoalPlanRecord = {
      ...computed,
      id,
      advisorApproved: Boolean(payload.advisorApproved),
      advisorNotes: payload.advisorNotes,
      createdById: activeActor.employeeId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setState((prev) => ({
      ...prev,
      aiGoalPlans: [plan, ...(prev.aiGoalPlans || []).filter((p) => p.id !== plan.id)],
    }));
    return { plan, linkedGoalId: plan.linkedGoalId };
  };

  const approveAiGoalPlan: CRMContextValue['approveAiGoalPlan'] = async (planId, advisorNotes) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/ai-goal-plans/${planId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ advisorNotes }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; plan?: AIGoalPlanRecord };
      if (!res.ok || !data.plan) {
        throw new Error(data.error || 'Failed to approve AI Goal Plan.');
      }
      await refreshFromServer();
      return data.plan;
    }
    const existing = (state.aiGoalPlans || []).find((p) => p.id === planId);
    if (!existing) throw new Error('AI Goal Plan not found.');
    const updated: AIGoalPlanRecord = {
      ...existing,
      advisorApproved: true,
      advisorApprovedById: activeActor.employeeId,
      advisorApprovedAt: getTodayISO_IST(),
      advisorNotes: advisorNotes ?? existing.advisorNotes,
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      aiGoalPlans: (prev.aiGoalPlans || []).map((p) => (p.id === planId ? updated : p)),
    }));
    return updated;
  };

  const deleteAiGoalPlan: CRMContextValue['deleteAiGoalPlan'] = async (planId) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/ai-goal-plans/${planId}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Failed to delete AI Goal Plan.');
      }
    }
    setState((prev) => ({
      ...prev,
      aiGoalPlans: (prev.aiGoalPlans || []).filter((p) => p.id !== planId),
    }));
  };

  const sendOrLogCommunication: CRMContextValue['sendOrLogCommunication'] = async (payload) => {
    if (backendConnected) {
      const res = await apiFetch('/api/communications', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        communicationLog?: CommunicationLogEntry;
      };
      if (!res.ok || !data.communicationLog) {
        throw new Error(data.error || 'Failed to log communication.');
      }
      await refreshFromServer();
      return data.communicationLog;
    }
    if (payload.dedupeKey && !payload.allowDuplicate) {
      const dup = (state.communicationLogs || []).some((l) => l.dedupeKey === payload.dedupeKey);
      if (dup) throw new Error('Greeting already queued or logged for this person & year.');
    }
    const nowIso = new Date().toISOString();
    const entry: CommunicationLogEntry = {
      id: `COM-${Date.now()}`,
      ...payload,
      deliveryStatus: payload.channel === 'Manual' ? 'Manual Copy Required' : 'Demo Logged',
      providerConfigured: false,
      errorMessage: `${payload.channel} credentials not configured; logged in Demo / Manual Copy mode.`,
      retryCount: 0,
      approvedById: activeActor.employeeId,
      createdById: activeActor.employeeId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setState((prev) => ({
      ...prev,
      communicationLogs: [entry, ...(prev.communicationLogs || [])],
    }));
    return entry;
  };

  const retryCommunication: CRMContextValue['retryCommunication'] = async (logId) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/communications/${logId}/retry`, { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        communicationLog?: CommunicationLogEntry;
      };
      if (!res.ok || !data.communicationLog) {
        throw new Error(data.error || 'Failed to retry communication.');
      }
      await refreshFromServer();
      return data.communicationLog;
    }
    const existing = (state.communicationLogs || []).find((c) => c.id === logId);
    if (!existing) throw new Error('Communication log entry not found.');
    const updated: CommunicationLogEntry = {
      ...existing,
      retryCount: (existing.retryCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      communicationLogs: (prev.communicationLogs || []).map((c) => (c.id === logId ? updated : c)),
    }));
    return updated;
  };

  const addMeeting: CRMContextValue['addMeeting'] = async (payload) => {
    if (backendConnected) {
      const res = await apiFetch('/api/meetings', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; meeting?: MeetingRecord };
      if (!res.ok || !data.meeting) {
        throw new Error(data.error || 'Failed to schedule meeting.');
      }
      await refreshFromServer();
      return data.meeting;
    }
    const nowIso = new Date().toISOString();
    const mtg: MeetingRecord = {
      id: `MTG-${Date.now()}`,
      advisorId: activeActor.employeeId,
      durationMinutes: 45,
      mode: 'Video Call',
      purpose: 'Advisory consultation',
      status: 'Scheduled',
      clientConfirmed: false,
      gracePeriodMinutes: 15,
      riskFlagged: false,
      riskReasons: [],
      googleCalendarSyncStatus: 'Not Configured',
      createdById: activeActor.employeeId,
      createdAt: nowIso,
      updatedAt: nowIso,
      ...payload,
    };
    const evaluated = detectMeetingRisks({
      meetings: [...(state.meetings || []), mtg],
      availabilityRules: state.settings.employeeAvailability,
    });
    const saved = evaluated.find((m) => m.id === mtg.id) || mtg;
    setState((prev) => ({ ...prev, meetings: evaluated }));
    return saved;
  };

  const updateMeeting: CRMContextValue['updateMeeting'] = async (meeting) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/meetings/${meeting.id}`, {
        method: 'PUT',
        body: JSON.stringify(meeting),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; meeting?: MeetingRecord };
      if (!res.ok || !data.meeting) {
        throw new Error(data.error || 'Failed to update meeting.');
      }
      await refreshFromServer();
      return data.meeting;
    }
    const evaluated = detectMeetingRisks({
      meetings: (state.meetings || []).map((m) => (m.id === meeting.id ? meeting : m)),
      availabilityRules: state.settings.employeeAvailability,
    });
    setState((prev) => ({ ...prev, meetings: evaluated }));
    return evaluated.find((m) => m.id === meeting.id) || meeting;
  };

  const runMeetingRiskDetection: CRMContextValue['runMeetingRiskDetection'] = async () => {
    if (backendConnected) {
      const res = await apiFetch('/api/meetings/detect-risks', { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        meetings?: MeetingRecord[];
        flaggedCount?: number;
      };
      if (!res.ok || !data.meetings) {
        throw new Error(data.error || 'Failed to run meeting risk detection.');
      }
      await refreshFromServer();
      return { meetings: data.meetings, flaggedCount: data.flaggedCount || 0 };
    }
    const evaluated = detectMeetingRisks({
      meetings: state.meetings || [],
      availabilityRules: state.settings.employeeAvailability,
    });
    setState((prev) => ({ ...prev, meetings: evaluated }));
    return {
      meetings: evaluated,
      flaggedCount: evaluated.filter((m) => m.riskFlagged || m.status === 'At Risk').length,
    };
  };

  const requestMeetingReschedule: CRMContextValue['requestMeetingReschedule'] = async (meetingId, channel) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/meetings/${meetingId}/request-reschedule`, {
        method: 'POST',
        body: JSON.stringify({ channel }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        rescheduleRequest?: MeetingRescheduleRequest;
        meeting?: MeetingRecord;
        communicationLog?: CommunicationLogEntry;
        reschedulePath?: string;
        rescheduleUrl?: string;
      };
      if (!res.ok || !data.rescheduleRequest || !data.meeting || !data.communicationLog) {
        throw new Error(data.error || 'Failed to generate meeting reschedule link.');
      }
      await refreshFromServer();
      return {
        rescheduleRequest: data.rescheduleRequest,
        meeting: data.meeting,
        communicationLog: data.communicationLog,
        reschedulePath: data.reschedulePath || `/reschedule/${data.rescheduleRequest.token}`,
        rescheduleUrl: data.rescheduleUrl || `/reschedule/${data.rescheduleRequest.token}`,
      };
    }
    const meeting = (state.meetings || []).find((m) => m.id === meetingId);
    if (!meeting) throw new Error('Meeting not found.');
    const slots = generateAvailableMeetingSlots({
      advisorId: meeting.advisorId,
      durationMinutes: meeting.durationMinutes || 45,
      existingMeetings: state.meetings || [],
      availabilityRules: state.settings.employeeAvailability,
      fromDateISO: getTodayISO_IST(),
      excludeMeetingId: meeting.id,
      desiredCount: 4,
    });
    const token = `offline-${Date.now()}`;
    const reqRec: MeetingRescheduleRequest = {
      id: `RSR-${Date.now()}`,
      meetingId: meeting.id,
      clientId: meeting.clientId,
      advisorId: meeting.advisorId,
      token,
      proposedSlots: slots,
      status: 'Pending Client Selection',
      expiresAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
      createdById: activeActor.employeeId,
      createdAt: new Date().toISOString(),
    };
    const updatedMeeting: MeetingRecord = { ...meeting, status: 'Rescheduling Requested', rescheduleTokenId: reqRec.id };
    const commLog: CommunicationLogEntry = {
      id: `COM-${Date.now()}`,
      clientId: meeting.clientId,
      meetingId: meeting.id,
      category: 'Reschedule Link',
      channel: channel || 'WhatsApp',
      recipientName: getClientName(meeting.clientId),
      recipientContact: '',
      messageBody: `Reschedule link: /reschedule/${token}`,
      deliveryStatus: 'Demo Logged',
      providerConfigured: false,
      retryCount: 0,
      createdById: activeActor.employeeId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      rescheduleRequests: [reqRec, ...(prev.rescheduleRequests || [])],
      meetings: (prev.meetings || []).map((m) => (m.id === meeting.id ? updatedMeeting : m)),
      communicationLogs: [commLog, ...(prev.communicationLogs || [])],
    }));
    return {
      rescheduleRequest: reqRec,
      meeting: updatedMeeting,
      communicationLog: commLog,
      reschedulePath: `/reschedule/${token}`,
      rescheduleUrl: `/reschedule/${token}`,
    };
  };

  const upsertEmployeeTarget: CRMContextValue['upsertEmployeeTarget'] = async (target) => {
    if (backendConnected) {
      const res = await apiFetch('/api/targets', {
        method: 'POST',
        body: JSON.stringify(target),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; target?: EmployeeTargetRecord };
      if (!res.ok || !data.target) {
        throw new Error(data.error || 'Failed to save employee target.');
      }
      await refreshFromServer();
      return data.target;
    }
    const saved: EmployeeTargetRecord = {
      id: target.id || `TGT-${Date.now()}`,
      periodType: target.periodType || 'Fortnightly',
      periodKey: target.periodKey || getTodayISO_IST().slice(0, 7),
      periodStart: target.periodStart || getTodayISO_IST(),
      periodEnd: target.periodEnd || getTodayISO_IST(),
      unit: target.unit || 'INR',
      attributionPct: target.attributionPct ?? 100,
      updatedById: activeActor.employeeId,
      updatedAt: new Date().toISOString(),
      ...target,
    };
    setState((prev) => ({
      ...prev,
      employeeTargets: [saved, ...(prev.employeeTargets || []).filter((t) => t.id !== saved.id)],
    }));
    return saved;
  };

  const deleteEmployeeTarget: CRMContextValue['deleteEmployeeTarget'] = async (targetId) => {
    if (backendConnected) {
      const res = await apiFetch(`/api/targets/${targetId}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Failed to delete employee target.');
      }
    }
    setState((prev) => ({
      ...prev,
      employeeTargets: (prev.employeeTargets || []).filter((t) => t.id !== targetId),
    }));
  };

  const generateFortnightlyReportSnapshot: CRMContextValue['generateFortnightlyReportSnapshot'] = async (params) => {
    if (backendConnected) {
      const res = await apiFetch('/api/reports/fortnightly/generate', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        report?: FortnightlyReportSnapshot;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error || 'Failed to generate fortnightly report.');
      }
      await refreshFromServer();
      return data.report;
    }
    const report = generateFortnightlyReport({
      state,
      employeeId: params.employeeId,
      mode: params.mode,
      monthYYYYMM: params.monthYYYYMM,
      customStartISO: params.customStartISO,
      todayISO: getTodayISO_IST(),
      generatedById: activeActor.employeeId,
      generationMode: params.generationMode || 'Manual',
    });
    setState((prev) => ({
      ...prev,
      fortnightlyReports: [report, ...(prev.fortnightlyReports || [])],
    }));
    return report;
  };

  return (
    <CRMContext.Provider
      value={{
        state,
        theme,
        toggleTheme,
        resetDemoData,
        backendConnected,
        activeActor,
        switchActiveEmployee,
        authLocked,
        authChecking,
        commonLoginEnabled,
        needsAuthSetup,
        isAuthenticated,
        authModalOpen,
        setAuthModalOpen,
        authEmployees,
        loginWithCommonCredentials,
        loginWithPassword,
        setupInitialCredentials,
        setEmployeePassword,
        logout,
        privacyMaskEnabled,
        togglePrivacyMask,
        authorizedFetch: apiFetch,
        refreshFromServer,
        mfSchemes,
        insuranceConfig,
        getClientPortfolioSummary,
        getEmployeeName,
        getClientName,
        getLeadName,
        sortedTasks,
        sortedPendingTasks,
        addLead,
        updateLead,
        archiveLead,
        restoreLead,
        deleteLead,
        addLeadActivity,
        findMatchingClientForLead,
        convertLeadToClient,
        addClient,
        updateClient,
        archiveClient,
        deleteClient,
        addClientActivity,
        uploadClientDocument,
        bulkUpdateClients,
        runAutomationRules,
        addGoal,
        updateGoal,
        deleteGoal,
        addInvestment,
        updateInvestment,
        deleteInvestment,
        addRevenue,
        updateRevenue,
        addProduct,
        updateProduct,
        deleteProduct,
        addBusinessGoal,
        updateBusinessGoal,
        addTask,
        updateTask,
        addReview,
        updateReview,
        updateSettings,
        updateBusinessRules,
        toggleEmployeeActive,
        restoreStateBackup,
        completeOverdueActivity,
        rescheduleOverdueActivity,
        reassignOverdueActivity,
        addContact,
        updateContact,
        deleteContact,
        convertContactToLead,
        upsertPartner,
        deletePartner,
        upsertPartnerOnboarding,
        upsertApprovedBasket,
        deleteApprovedBasket,
        upsertDocTemplate,
        deleteDocTemplate,
        askAIAgent,
        executeAIAction,
        executeDataImport,
        rollbackImportBatch,
        integrationsStatus,
        saveAiGoalPlan,
        approveAiGoalPlan,
        deleteAiGoalPlan,
        sendOrLogCommunication,
        retryCommunication,
        addMeeting,
        updateMeeting,
        runMeetingRiskDetection,
        requestMeetingReschedule,
        upsertEmployeeTarget,
        deleteEmployeeTarget,
        generateFortnightlyReportSnapshot,
      }}
    >
      {children}
    </CRMContext.Provider>
  );
}

export function useCRM() {
  const ctx = useContext(CRMContext);
  if (!ctx) throw new Error('useCRM must be used within a CRMProvider');
  return ctx;
}
