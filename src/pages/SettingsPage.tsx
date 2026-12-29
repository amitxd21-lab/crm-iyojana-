import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Play,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Upload,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import { CRMState } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  PageHeader,
  SemanticStatus,
  Textarea,
  ToggleSwitch,
} from '@/src/components/ui/primitives';
import { ExcelImportModal } from '@/src/components/import/ExcelImportModal';
import { GoogleAccountsSettingsPanel } from '@/src/components/settings/GoogleAccountsSettingsPanel';
import { CloudBackupCard } from '@/src/components/settings/CloudBackupCard';
import { GoogleAgendaWidget } from '@/src/components/google/GoogleAgendaWidget';
import { formatDateTimeIN, formatINRCompact, getTodayISO_IST } from '@/src/lib/formatters';
import { downloadTeamWorkflowGuidePdf } from '@/src/lib/teamGuidePdf';

export default function SettingsPage() {
  const {
    state,
    theme,
    toggleTheme,
    backendConnected,
    activeActor,
    switchActiveEmployee,
    authLocked,
    authEmployees,
    setAuthModalOpen,
    setEmployeePassword,
    logout,
    updateSettings,
    updateBusinessRules,
    toggleEmployeeActive,
    runAutomationRules,
    restoreStateBackup,
    resetDemoData,
    rollbackImportBatch,
    getEmployeeName,
  } = useCRM();

  const [importOpen, setImportOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const [nifDisplayName, setNifDisplayName] = useState(state.settings.nifDisplayName);
  const [nifDefinitionNote, setNifDefinitionNote] = useState(state.settings.nifDefinitionNote);
  const [nifEnabled, setNifEnabled] = useState(state.settings.nifEnabled);
  const [sharedTeamVisibility, setSharedTeamVisibility] = useState(
    Boolean(state.settings.sharedTeamVisibility)
  );
  const [leadSourcesText, setLeadSourcesText] = useState(
    (state.settings.leadSources || []).join(', ')
  );
  const [contactTagsText, setContactTagsText] = useState(
    (state.settings.contactTags || []).join(', ')
  );
  const [monthlyTarget, setMonthlyTarget] = useState(String(state.settings.monthlyCompanyRevenueTarget));
  const [reviewCycle, setReviewCycle] = useState(String(state.settings.defaultReviewCycleDays));

  // Password management state (never hardcoded/prefilled)
  const [pwTargetId, setPwTargetId] = useState('EMP-03');
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [autoLockMins, setAutoLockMins] = useState<string>(() => {
    try {
      return localStorage.getItem('iyojana_idle_autolock_mins') || '30';
    } catch {
      return '30';
    }
  });

  // Configurable Classification Thresholds
  const [hniMinAum, setHniMinAum] = useState(String(state.settings.classificationThresholds.hniMinAum));
  const [hniMinIncome, setHniMinIncome] = useState(
    String(state.settings.classificationThresholds.hniMinAnnualIncome)
  );
  const [ultraMinAum, setUltraMinAum] = useState(
    String(state.settings.classificationThresholds.ultraHniMinAum)
  );
  const [ultraMinIncome, setUltraMinIncome] = useState(
    String(state.settings.classificationThresholds.ultraHniMinAnnualIncome)
  );
  const [autoSuggestTier, setAutoSuggestTier] = useState(
    state.settings.classificationThresholds.autoSuggestOnClientForm
  );

  // Celebration & Milestone Settings
  const cel = state.settings.celebrationConfig;
  const [birthdayLeadDays, setBirthdayLeadDays] = useState(String(cel?.birthdayReminderDays ?? 7));
  const [anniversaryLeadDays, setAnniversaryLeadDays] = useState(
    String(cel?.anniversaryReminderDays ?? 7)
  );
  const [upcomingWindowDays, setUpcomingWindowDays] = useState(
    String(cel?.upcomingWindowDays ?? 30)
  );
  const [requireOfficeApproval, setRequireOfficeApproval] = useState(
    cel?.requireOfficeApprovalBeforeQueue ?? true
  );
  const [birthdayTemplate, setBirthdayTemplate] = useState(
    cel?.defaultBirthdayTemplate ||
      'Warm Birthday Wishes {{name}}! Wishing you and your family good health, peace, and continued prosperity. Warm regards, {{advisorName}}, iYojana Wealth Advisory.'
  );
  const [anniversaryTemplate, setAnniversaryTemplate] = useState(
    cel?.defaultAnniversaryTemplate ||
      'Happy Marriage Anniversary {{name}}! Wishing you many more years of togetherness and financial harmony. Warm regards, {{advisorName}}, iYojana Wealth Advisory.'
  );

  // Target Thresholds
  const th = state.settings.targetThresholds;
  const [needsAttentionMaxPct, setNeedsAttentionMaxPct] = useState(
    String(th?.needsAttentionMaxPct ?? 50)
  );
  const [inProgressMaxPct, setInProgressMaxPct] = useState(String(th?.inProgressMaxPct ?? 80));
  const [nearTargetMaxPct, setNearTargetMaxPct] = useState(String(th?.nearTargetMaxPct ?? 100));
  const [achievedPct, setAchievedPct] = useState(String(th?.achievedPct ?? 100));

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedSources = leadSourcesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedTags = contactTagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    updateSettings({
      ...state.settings,
      nifDisplayName: nifDisplayName.trim() || 'NIF (Configurable Category)',
      nifDefinitionNote: nifDefinitionNote.trim(),
      nifEnabled,
      sharedTeamVisibility,
      leadSources: parsedSources.length > 0 ? parsedSources : state.settings.leadSources,
      contactTags: parsedTags.length > 0 ? parsedTags : state.settings.contactTags,
      monthlyCompanyRevenueTarget: Math.max(100000, Number(monthlyTarget) || 1850000),
      defaultReviewCycleDays: Math.max(30, Number(reviewCycle) || 90),
      classificationThresholds: {
        hniMinAum: Math.max(100000, Number(hniMinAum) || 2500000),
        hniMinAnnualIncome: Math.max(100000, Number(hniMinIncome) || 3500000),
        ultraHniMinAum: Math.max(1000000, Number(ultraMinAum) || 20000000),
        ultraHniMinAnnualIncome: Math.max(500000, Number(ultraMinIncome) || 15000000),
        autoSuggestOnClientForm: autoSuggestTier,
      },
      celebrationConfig: {
        birthdayReminderDays: Math.max(0, Number(birthdayLeadDays) || 7),
        anniversaryReminderDays: Math.max(0, Number(anniversaryLeadDays) || 7),
        upcomingWindowDays: Math.max(1, Number(upcomingWindowDays) || 30),
        requireOfficeApprovalBeforeQueue: requireOfficeApproval,
        defaultBirthdayTemplate: birthdayTemplate.trim(),
        defaultAnniversaryTemplate: anniversaryTemplate.trim(),
      },
      targetThresholds: {
        needsAttentionMaxPct: Math.max(1, Number(needsAttentionMaxPct) || 50),
        inProgressMaxPct: Math.max(1, Number(inProgressMaxPct) || 80),
        nearTargetMaxPct: Math.max(1, Number(nearTargetMaxPct) || 100),
        achievedPct: Math.max(1, Number(achievedPct) || 100),
      },
    });
    toast.success('Saved organization configuration, celebration templates, and target thresholds.');
  };

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwNew.length < 8) {
      toast.error('Password must be at least 8 characters long.');
      return;
    }
    setPwSaving(true);
    try {
      await setEmployeePassword(pwTargetId, pwNew, pwCurrent || undefined);
      toast.success(`Updated SQLite scrypt password for ${getEmployeeName(pwTargetId)}.`);
      setPwNew('');
      setPwCurrent('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setPwSaving(false);
    }
  };

  const handleReset = () => {
    setConfirmClearOpen(true);
  };

  const confirmClear = () => {
    resetDemoData();
    setConfirmClearOpen(false);
    toast.success('All workspace records cleared. Ready for real-world data.');
  };

  const handleExportBackup = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `iyojana_crm_backup_v${state.schemaVersion}_${getTodayISO_IST()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Exported full CRM JSON backup.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as CRMState;
      if (!parsed || !Array.isArray(parsed.clients) || !Array.isArray(parsed.leads)) {
        toast.error('Invalid backup JSON format.');
        return;
      }
      restoreStateBackup(parsed);
      toast.success(`Restored backup with ${parsed.clients.length} client(s).`);
    } catch {
      toast.error('Failed to parse backup JSON.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <PageHeader
        title="Masters & Settings"
        subtitle="Configure NIF taxonomy, Client Classification thresholds, IF/ELSE Business Rules Engine, RBAC role preview, and SQLite/JSON backups."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="accent"
              size="sm"
              onClick={() => {
                downloadTeamWorkflowGuidePdf();
                toast.success('Downloaded Team Workflow Guide PDF.');
              }}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Team Workflow Guide (PDF)
            </Button>
            <SemanticStatus
              label={backendConnected ? 'SQLite Backend Connected' : 'LocalStorage Mode'}
              tone={backendConnected ? 'green' : 'blue'}
            />
          </div>
        }
      />

      <form onSubmit={handleSave} className="space-y-5">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold font-display">
                Configurable NIF Product Category
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                NIF remains organization-configurable until its final internal business definition is confirmed.
              </p>
            </div>
            <ToggleSwitch
              checked={nifEnabled}
              onCheckedChange={setNifEnabled}
              ariaLabel="Enable NIF category"
            />
          </div>
          <div className="grid grid-cols-1 gap-4">
            <div>
              <FieldLabel>NIF Display Name</FieldLabel>
              <Input value={nifDisplayName} onChange={(e) => setNifDisplayName(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Taxonomy Definition Note</FieldLabel>
              <Textarea rows={2} value={nifDefinitionNote} onChange={(e) => setNifDefinitionNote(e.target.value)} />
            </div>
          </div>
        </Card>

        {/* Client Classification Thresholds */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#12A89D]" />
              <div>
                <h2 className="text-sm font-semibold font-display">
                  Client Classification Thresholds (Retail / HNI / Ultra HNI)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Thresholds provide non-binding tier suggestions on the Client Master form; manual advisor override is always allowed.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={autoSuggestTier}
              onCheckedChange={setAutoSuggestTier}
              ariaLabel="Auto-suggest classification on client form"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div>
              <FieldLabel>HNI Min AUM (₹)</FieldLabel>
              <Input type="number" value={hniMinAum} onChange={(e) => setHniMinAum(e.target.value)} />
              <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                {formatINRCompact(Number(hniMinAum) || 0)}
              </div>
            </div>
            <div>
              <FieldLabel>HNI Min Annual Income (₹)</FieldLabel>
              <Input type="number" value={hniMinIncome} onChange={(e) => setHniMinIncome(e.target.value)} />
              <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                {formatINRCompact(Number(hniMinIncome) || 0)}
              </div>
            </div>
            <div>
              <FieldLabel>Ultra HNI Min AUM (₹)</FieldLabel>
              <Input type="number" value={ultraMinAum} onChange={(e) => setUltraMinAum(e.target.value)} />
              <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                {formatINRCompact(Number(ultraMinAum) || 0)}
              </div>
            </div>
            <div>
              <FieldLabel>Ultra HNI Min Annual Income (₹)</FieldLabel>
              <Input type="number" value={ultraMinIncome} onChange={(e) => setUltraMinIncome(e.target.value)} />
              <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                {formatINRCompact(Number(ultraMinIncome) || 0)}
              </div>
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold font-display">Firm Benchmarks &amp; Locale</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel>Monthly Company Revenue Target (₹)</FieldLabel>
              <Input type="number" min={100000} value={monthlyTarget} onChange={(e) => setMonthlyTarget(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Default Client Review Cycle (Days)</FieldLabel>
              <Input type="number" min={30} value={reviewCycle} onChange={(e) => setReviewCycle(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Currency Standard</FieldLabel>
              <Input value={state.settings.currencyLabel} disabled />
            </div>
            <div>
              <FieldLabel>Timezone &amp; Date Standard</FieldLabel>
              <Input value={`${state.settings.timezone} · ${state.settings.dateFormat}`} disabled />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="sm:col-span-2 flex items-center justify-between gap-3 py-1">
              <div>
                <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                  Shared 3-Member Team Visibility (Supriya / Aditya / Devashree)
                </div>
                <p className="text-[11px] text-slate-500">
                  When enabled, active Advisors (Aditya &amp; Devashree) can view shared office clients &amp; contacts while sensitive financials still obey RM masking.
                </p>
              </div>
              <ToggleSwitch
                checked={sharedTeamVisibility}
                onCheckedChange={setSharedTeamVisibility}
                ariaLabel="Toggle shared team visibility"
              />
            </div>
            <div>
              <FieldLabel>Configurable Lead Sources (comma-separated)</FieldLabel>
              <Textarea rows={2} value={leadSourcesText} onChange={(e) => setLeadSourcesText(e.target.value)} />
            </div>
            <div>
              <FieldLabel>Configurable Smart Contact Tags (comma-separated)</FieldLabel>
              <Textarea rows={2} value={contactTagsText} onChange={(e) => setContactTagsText(e.target.value)} />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-[#14243A] dark:text-white">
                  Family Celebrations &amp; Milestone Greeting Templates
                </h3>
                <p className="text-[11px] text-slate-500">
                  Configure reminder lead days and message templates supporting {'{{name}}'} and {'{{advisorName}}'} tokens.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>Require Approval</span>
                <ToggleSwitch
                  checked={requireOfficeApproval}
                  onCheckedChange={setRequireOfficeApproval}
                  ariaLabel="Require office approval before queueing celebration messages"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <FieldLabel>Birthday Reminder Lead (Days)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  value={birthdayLeadDays}
                  onChange={(e) => setBirthdayLeadDays(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>Anniversary Reminder Lead (Days)</FieldLabel>
                <Input
                  type="number"
                  min={0}
                  value={anniversaryLeadDays}
                  onChange={(e) => setAnniversaryLeadDays(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>Upcoming Window (Days)</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  value={upcomingWindowDays}
                  onChange={(e) => setUpcomingWindowDays(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <FieldLabel>Default Birthday Greeting Template</FieldLabel>
                <Textarea
                  rows={2}
                  value={birthdayTemplate}
                  onChange={(e) => setBirthdayTemplate(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>Default Marriage Anniversary Template</FieldLabel>
                <Textarea
                  rows={2}
                  value={anniversaryTemplate}
                  onChange={(e) => setAnniversaryTemplate(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-[#14243A] dark:text-white">
                Employee Target Achievement Status Thresholds (%)
              </h3>
              <p className="text-[11px] text-slate-500">
                Used to classify Fortnightly and Employee KPI Targets across Needs Attention, In Progress, Near Target, Achieved, and Exceeded.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <FieldLabel>Needs Attention Max (%)</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  value={needsAttentionMaxPct}
                  onChange={(e) => setNeedsAttentionMaxPct(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>In Progress Max (%)</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  value={inProgressMaxPct}
                  onChange={(e) => setInProgressMaxPct(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>Near Target Max (%)</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  value={nearTargetMaxPct}
                  onChange={(e) => setNearTargetMaxPct(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>Achieved Benchmark (%)</FieldLabel>
                <Input
                  type="number"
                  min={1}
                  value={achievedPct}
                  onChange={(e) => setAchievedPct(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button type="submit" variant="accent" size="sm">
              <Save className="w-3.5 h-3.5" />
              Save Settings
            </Button>
          </div>
        </Card>
      </form>

      {/* Declarative IF/ELSE Business Rules Engine */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold font-display">
              Client Master Business Rules Engine ({state.businessRules.filter((r) => r.enabled).length}/{state.businessRules.length} active)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Idempotent IF / ELSE IF / ELSE conditional workflow rules using deterministic automation keys.
            </p>
          </div>
          <Button
            variant="accent"
            size="sm"
            onClick={() => {
              const count = runAutomationRules();
              toast.success(
                count > 0
                  ? `Firm-wide rule evaluation created ${count} new task(s).`
                  : 'All client rules evaluated — zero new duplicate tasks required.'
              );
            }}
          >
            <Play className="w-3.5 h-3.5" />
            Run Rules Evaluation
          </Button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {state.businessRules.map((rule) => (
            <div key={rule.id} className="py-3 flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="font-semibold text-[#14243A] dark:text-white">
                  {rule.name}{' '}
                  <span className="font-mono-num text-[11px] font-normal text-slate-400">
                    ({rule.id} · {rule.category})
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-300">{rule.description}</div>
              </div>
              <ToggleSwitch
                checked={rule.enabled}
                onCheckedChange={(checked) => {
                  updateBusinessRules(
                    state.businessRules.map((r) => (r.id === rule.id ? { ...r, enabled: checked } : r))
                  );
                  toast.success(`${rule.name} ${checked ? 'enabled' : 'disabled'}.`);
                }}
                ariaLabel={`Toggle ${rule.name}`}
              />
            </div>
          ))}
        </div>
      </Card>

      {/* Integrations → Google Accounts (Gmail & Google Calendar) */}
      <GoogleAccountsSettingsPanel />
      <GoogleAgendaWidget title="My Google Calendar Agenda (Next 7 Days)" maxResults={6} compact />

      {/* Team Credentials, Passwords & RBAC */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#12A89D]" />
            <div>
              <h2 className="text-sm font-semibold font-display">
                {state.employees.length} Active Office Members · Credentials &amp; RBAC
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Active session: <strong>{activeActor.name}</strong> ({activeActor.accessRole}) · Password lock:{' '}
                <strong>{authLocked ? 'Enabled (Scrypt)' : 'Not yet activated'}</strong>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Idle auto-lock timeout"
              value={autoLockMins}
              onChange={(e) => {
                const v = e.target.value;
                setAutoLockMins(v);
                try {
                  localStorage.setItem('iyojana_idle_autolock_mins', v);
                  window.dispatchEvent(new Event('iyojana-autolock-updated'));
                } catch {
                  // ignore
                }
                toast.success(v === '0' ? 'Idle auto-lock disabled.' : `Idle auto-lock set to ${v} minutes.`);
              }}
              className="h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1929] px-2 text-xs"
            >
              <option value="15">Auto-lock: 15 min</option>
              <option value="30">Auto-lock: 30 min</option>
              <option value="60">Auto-lock: 60 min</option>
              <option value="0">Auto-lock: Off</option>
            </select>
            <Button variant="outline" size="sm" onClick={() => setAuthModalOpen(true)}>
              <KeyRound className="w-3.5 h-3.5" />
              {authLocked ? 'Switch User (Login)' : 'Claim Team Passwords'}
            </Button>
            {authLocked && (
              <Button variant="outline" size="sm" onClick={() => void logout()}>
                <Lock className="w-3.5 h-3.5" />
                Sign Out
              </Button>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {state.employees.map((emp) => {
            const isCurrent = emp.id === activeActor.employeeId;
            const hasPw = authEmployees.find((a) => a.id === emp.id)?.hasPassword;
            return (
              <div key={emp.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-[#14243A] dark:text-white">
                    {emp.name} <span className="font-mono-num text-slate-400 font-normal">({emp.id})</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {emp.role} · RBAC: <strong>{emp.accessRole}</strong> · {emp.email} ·{' '}
                    <span className={hasPw ? 'text-emerald-600 font-medium' : 'text-amber-600'}>
                      {hasPw ? 'Password Set' : 'No Password Claimed'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {!authLocked && (
                    <Button
                      variant={isCurrent ? 'accent' : 'outline'}
                      size="sm"
                      onClick={async () => {
                        await switchActiveEmployee(emp.id);
                        toast.success(`Switched active RBAC actor to ${emp.name} (${emp.accessRole}).`);
                      }}
                    >
                      <Shield className="w-3.5 h-3.5" />
                      {isCurrent ? 'Active Session' : `Preview Role (${emp.accessRole})`}
                    </Button>
                  )}
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <ToggleSwitch
                      checked={emp.isActive !== false}
                      onCheckedChange={(checked) => {
                        toggleEmployeeActive(emp.id, checked);
                        toast.info(`${emp.name} marked ${checked ? 'Active' : 'Inactive'}.`);
                      }}
                      ariaLabel={`Toggle active status for ${emp.name}`}
                    />
                    <span className="text-[11px] w-14">
                      {emp.isActive !== false ? 'Active' : 'Inactive'}
                    </span>
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        {(activeActor.accessRole === 'Admin' || pwTargetId === activeActor.employeeId) && (
          <form
            onSubmit={handleSetPassword}
            className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs"
          >
            <div>
              <FieldLabel>Set / Reset Password For</FieldLabel>
              <select
                value={pwTargetId}
                onChange={(e) => setPwTargetId(e.target.value)}
                disabled={activeActor.accessRole !== 'Admin'}
                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1929] px-2.5 text-xs"
              >
                {state.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.accessRole})
                  </option>
                ))}
              </select>
            </div>
            {activeActor.accessRole !== 'Admin' && (
              <div>
                <FieldLabel>Current Password</FieldLabel>
                <Input
                  type="password"
                  value={pwCurrent}
                  onChange={(e) => setPwCurrent(e.target.value)}
                  placeholder="Current password"
                />
              </div>
            )}
            <div>
              <FieldLabel>New Password (min 8 chars)</FieldLabel>
              <Input
                type="password"
                minLength={8}
                value={pwNew}
                onChange={(e) => setPwNew(e.target.value)}
                placeholder="Enter new strong password"
              />
            </div>
            <div>
              <Button type="submit" variant="primary" size="sm" disabled={pwSaving} className="w-full">
                <KeyRound className="w-3.5 h-3.5" />
                {pwSaving ? 'Updating...' : 'Save Password'}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Data Import Center */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold font-display flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#12A89D]" />
              <span>Data Import Center (Excel &amp; CSV)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Import multi-sheet .xlsx, .xls, or .csv workbooks into Clients, Investments, or Leads with anomaly inspection and Admin/Manager rollback.
            </p>
          </div>
          <Button variant="accent" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="w-3.5 h-3.5" />
            Open Excel / CSV Importer
          </Button>
        </div>

        {(state.importBatches || []).length === 0 ? (
          <div className="text-xs text-slate-500 py-2">
            No Excel or CSV imports have been executed yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {(state.importBatches || []).slice(0, 5).map((batch) => {
              const canRollback =
                (activeActor.accessRole === 'Admin' || activeActor.accessRole === 'Manager') &&
                !batch.rolledBackAt;
              return (
                <div key={batch.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[#14243A] dark:text-white">
                      {batch.fileName} <span className="font-normal text-slate-400">({batch.targetModule} · {batch.id})</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
                      {formatDateTimeIN(batch.importedAt)} · By {getEmployeeName(batch.importedById)} · +{batch.insertedIds.length} inserted, {batch.updatedIds.length} updated
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <SemanticStatus
                      label={batch.rolledBackAt ? 'Rolled Back' : 'Applied'}
                      tone={batch.rolledBackAt ? 'neutral' : 'green'}
                    />
                    {canRollback && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          try {
                            await rollbackImportBatch(batch.id);
                            toast.success(`Rolled back import batch ${batch.id}.`);
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : 'Rollback failed.');
                          }
                        }}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Rollback
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Free Cloud Backup & Restore (Firebase Firestore) */}
      <CloudBackupCard />

      {/* Schema Version, JSON Backup/Restore & Theme/Reset Controls */}
      <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold font-display flex items-center gap-2">
            <Database className="w-4 h-4 text-[#12A89D]" />
            <span>Schema v{state.schemaVersion} · Backup, Theme &amp; Reset</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Export or restore full CRM state as JSON, toggle theme, or clear all operational records for a fresh start.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button variant="outline" size="sm" onClick={handleExportBackup}>
            <Download className="w-3.5 h-3.5" />
            Backup JSON
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleRestoreFile}
            className="hidden"
          />
          <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-3.5 h-3.5" />
            Restore JSON
          </Button>
          <Button variant="outline" size="sm" onClick={toggleTheme}>
            Theme: {theme === 'light' ? 'Light Mode' : 'Dark Mode'}
          </Button>
          <Button variant="danger" size="sm" onClick={handleReset}>
            <RotateCcw className="w-3.5 h-3.5" />
            Clear All Data
          </Button>
        </div>
      </Card>

      <ModalDialog
        open={confirmClearOpen}
        onOpenChange={setConfirmClearOpen}
        title="Clear All Workspace Data?"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmClearOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmClear}>
              Clear All Data
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          This permanently removes all clients, leads, investments, insurance proposals, meetings, goals, revenues, tasks, and contacts from this workspace. Your {state.employees.length} team member accounts, organization settings, automation rules, document templates, partner platforms, and mutual fund scheme catalog will be preserved.
        </p>
      </ModalDialog>

      <ExcelImportModal open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}
