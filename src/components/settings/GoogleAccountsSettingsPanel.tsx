import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Mail,
  RefreshCw,
  Shield,
  Unlink,
  Pencil,
  Save,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import type { GoogleAccountConfig, GoogleServiceStatus } from '@/src/types/crm';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
  SemanticStatus,
} from '@/src/components/ui/primitives';
import { formatDateTimeIN } from '@/src/lib/formatters';
import {
  clearGoogleSessionForEmployee,
  connectEmployeeGoogleAccount,
  getGoogleSessionForEmployee,
  GOOGLE_CALENDAR_OPEN_URL,
  GOOGLE_MAIL_OPEN_URL,
  isGoogleSessionExpired,
  isGoogleWorkspaceConfigAvailable,
  syncRecordBirthdayToRmCalendar,
} from '@/src/lib/googleWorkspace';
import { getTodayISO_IST } from '@/src/lib/formatters';

function statusTone(status: GoogleServiceStatus): 'green' | 'amber' | 'red' | 'neutral' {
  switch (status) {
    case 'Connected':
      return 'green';
    case 'Authentication Required':
    case 'Connection Expired':
      return 'amber';
    case 'Synchronisation Error':
      return 'red';
    default:
      return 'neutral';
  }
}

export function GoogleAccountsSettingsPanel() {
  const { activeActor, authorizedFetch, state } = useCRM();
  const [accounts, setAccounts] = useState<GoogleAccountConfig[]>([]);
  const [googleOAuthReady, setGoogleOAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [editingMappingId, setEditingMappingId] = useState<string | null>(null);
  const [editingEmail, setEditingEmail] = useState('');
  const [disconnectTarget, setDisconnectTarget] = useState<GoogleAccountConfig | null>(null);
  const [liveTokenTick, setLiveTokenTick] = useState(0);
  const [syncingBirthdays, setSyncingBirthdays] = useState(false);

  const isAdmin = activeActor.accessRole === 'Admin';

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authorizedFetch('/api/google-accounts');
      if (!res.ok) throw new Error('Unable to load Google account configurations.');
      const data = (await res.json()) as {
        googleOAuthReady: boolean;
        accounts: GoogleAccountConfig[];
      };
      setGoogleOAuthReady(Boolean(data.googleOAuthReady));
      setAccounts(data.accounts || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load Google accounts.');
    } finally {
      setLoading(false);
    }
  }, [authorizedFetch]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts, activeActor.employeeId]);

  const handleConnect = async (account: GoogleAccountConfig) => {
    if (activeActor.employeeId !== account.employeeId) {
      toast.error('Each employee must individually sign in and authorize their own Google account.');
      return;
    }
    if (!isGoogleWorkspaceConfigAvailable()) {
      toast.info(
        'Google Workspace setup is pending completion. Approve the Gmail & Google Calendar setup card first to enable sign-in pop-ups.'
      );
      return;
    }
    setConnectingId(account.employeeId);
    try {
      const session = await connectEmployeeGoogleAccount({
        employeeId: account.employeeId,
        expectedEmail: account.registeredEmail,
      });
      const nowIso = new Date().toISOString();
      const gmailConnected = session.gmailSendGranted || session.gmailReadGranted;
      const calConnected = session.calendarGranted;

      const res = await authorizedFetch(`/api/google-accounts/${account.employeeId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          verifiedGoogleEmail: session.googleEmail,
          gmailStatus: gmailConnected ? 'Connected' : 'Authentication Required',
          calendarStatus: calConnected ? 'Connected' : 'Authentication Required',
          gmailGranted: gmailConnected,
          calendarGranted: calConnected,
          lastGmailSyncAt: gmailConnected ? nowIso : undefined,
          lastCalendarSyncAt: calConnected ? nowIso : undefined,
          lastError: null,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save connection status.');
      }
      setLiveTokenTick((t) => t + 1);
      await loadAccounts();
      toast.success(`Connected ${session.googleEmail} for ${account.employeeName}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed or was cancelled.';
      toast.error(msg);
      await authorizedFetch(`/api/google-accounts/${account.employeeId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gmailStatus: 'Synchronisation Error',
          calendarStatus: 'Synchronisation Error',
          lastError: msg.slice(0, 260),
        }),
      }).catch(() => {});
      await loadAccounts();
    } finally {
      setConnectingId(null);
    }
  };

  const confirmDisconnect = async () => {
    if (!disconnectTarget) return;
    try {
      clearGoogleSessionForEmployee(disconnectTarget.employeeId);
      const res = await authorizedFetch(`/api/google-accounts/${disconnectTarget.employeeId}/disconnect`, {
        method: 'POST',
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Disconnect failed.');
      }
      setLiveTokenTick((t) => t + 1);
      toast.success(`Disconnected Google account metadata for ${disconnectTarget.employeeName}.`);
      setDisconnectTarget(null);
      await loadAccounts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Disconnect failed.');
    }
  };

  const handleSaveMapping = async (employeeId: string) => {
    const trimmed = editingEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      toast.error('Enter a valid Gmail / Google Workspace email address.');
      return;
    }
    try {
      const res = await authorizedFetch(`/api/google-accounts/${employeeId}/mapping`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registeredEmail: trimmed }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to update mapping.');
      }
      toast.success('Updated employee Google account mapping. Re-authorization is required if email changed.');
      setEditingMappingId(null);
      await loadAccounts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Mapping update failed.');
    }
  };

  const needsAttentionCount = accounts.filter(
    (a) =>
      a.gmailStatus === 'Connection Expired' ||
      a.gmailStatus === 'Synchronisation Error' ||
      a.calendarStatus === 'Connection Expired' ||
      a.calendarStatus === 'Synchronisation Error'
  ).length;

  const handleSyncBirthdays = async (allTeamRms: boolean) => {
    const sess = getGoogleSessionForEmployee(activeActor.employeeId);
    if (!sess || isGoogleSessionExpired(sess) || !sess.calendarGranted) {
      toast.info('Please sign in with Google Calendar first using your own row below.');
      return;
    }
    const targetClients = state.clients.filter(
      (c) =>
        !c.isArchived &&
        Boolean(c.dob && /^\d{4}-\d{2}-\d{2}$/.test(c.dob)) &&
        (allTeamRms || c.relationshipManagerId === activeActor.employeeId)
    );
    const targetLeads = state.leads.filter(
      (l) =>
        !l.isArchived &&
        !l.convertedClientId &&
        l.closureOutcome !== 'Converted' &&
        Boolean(l.dob && /^\d{4}-\d{2}-\d{2}$/.test(l.dob)) &&
        (allTeamRms || l.leadOwnerId === activeActor.employeeId)
    );

    const totalRecords = targetClients.length + targetLeads.length;
    if (totalRecords === 0) {
      toast.info(
        allTeamRms
          ? 'No active clients or leads with a saved Date of Birth found yet.'
          : 'No active clients or leads with a saved Date of Birth are assigned to you yet.'
      );
      return;
    }

    setSyncingBirthdays(true);
    try {
      const currentYear = getTodayISO_IST().slice(0, 4);
      let createdCount = 0;
      let updatedCount = 0;

      const lookupRm = (empId: string) => {
        const emp = state.employees.find((e) => e.id === empId);
        const mapped = accounts.find((a) => a.employeeId === empId)?.registeredEmail;
        return { name: emp?.name || empId, email: mapped || emp?.email };
      };

      for (const client of targetClients) {
        const rm = lookupRm(client.assignments.primaryRmId || client.relationshipManagerId);
        const res = await syncRecordBirthdayToRmCalendar({
          activeEmployeeId: activeActor.employeeId,
          recordType: 'Client',
          recordId: client.id,
          recordName: client.fullName,
          recordMobile: client.mobile,
          dob: client.dob,
          assignedRmName: rm.name,
          assignedRmEmail: rm.email,
          year: currentYear,
          authorizedFetch,
        });
        if (res.status === 'created') createdCount += 1;
        if (res.status === 'updated') updatedCount += 1;
      }

      for (const lead of targetLeads) {
        const rm = lookupRm(lead.leadOwnerId);
        const res = await syncRecordBirthdayToRmCalendar({
          activeEmployeeId: activeActor.employeeId,
          recordType: 'Lead',
          recordId: lead.id,
          recordName: lead.fullName,
          recordMobile: lead.mobile,
          dob: lead.dob,
          assignedRmName: rm.name,
          assignedRmEmail: rm.email,
          year: currentYear,
          authorizedFetch,
        });
        if (res.status === 'created') createdCount += 1;
        if (res.status === 'updated') updatedCount += 1;
      }

      toast.success(
        `Synced ${createdCount} new and updated ${updatedCount} birthday reminder(s) (${targetClients.length} client(s), ${targetLeads.length} lead(s)).`
      );
      await loadAccounts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Birthday sync failed.';
      toast.error(msg === 'GOOGLE_TOKEN_EXPIRED' ? 'Your Google Calendar session expired. Please reconnect.' : msg);
    } finally {
      setSyncingBirthdays(false);
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold font-display flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#12A89D]" />
            <span>Integrations · Google Accounts (Gmail &amp; Google Calendar)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
            Individual employee Google Workspace connections using least-privilege permissions. Access tokens stay strictly in memory during your active session — never stored in browser storage or database. Admins see connection health only, never private emails or calendar contents.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={loadAccounts} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Status
          </Button>
          <a
            href={GOOGLE_MAIL_OPEN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#14243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A2B44]"
          >
            <Mail className="w-3.5 h-3.5" />
            Open Gmail
            <ExternalLink className="w-3 h-3 opacity-60" />
          </a>
          <Button
            variant="accent"
            size="sm"
            onClick={() => void handleSyncBirthdays(false)}
            disabled={syncingBirthdays}
            title="Adds your assigned clients' and leads' birthdays as yearly Google Calendar events with Email & Popup reminders"
          >
            <Calendar className="w-3.5 h-3.5" />
            {syncingBirthdays ? 'Syncing Birthdays...' : 'Sync My Birthdays'}
          </Button>
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleSyncBirthdays(true)}
              disabled={syncingBirthdays}
              title="Creates or updates yearly birthday alerts for all active clients and leads and invites each record's assigned RM email"
            >
              <Calendar className="w-3.5 h-3.5" />
              Send to All RMs
            </Button>
          )}
          <a
            href={GOOGLE_CALENDAR_OPEN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-[#14243A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1A2B44]"
          >
            <Calendar className="w-3.5 h-3.5" />
            Open Calendar
            <ExternalLink className="w-3 h-3 opacity-60" />
          </a>
        </div>
      </div>

      {/* Setup readiness banner */}
      {!googleOAuthReady && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <strong>Google Workspace OAuth setup is not finalized yet.</strong> All four employee account mappings are preconfigured below, and no accounts are auto-authenticated. Complete the Google Workspace setup card to activate live Gmail &amp; Calendar sign-in pop-ups.
          </div>
        </div>
      )}

      {/* Admin Summary Strip */}
      {isAdmin && needsAttentionCount > 0 && (
        <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg px-3 py-2">
          <Shield className="w-4 h-4 shrink-0" />
          <span>
            <strong>{needsAttentionCount}</strong> employee Google account(s) report an expired connection or synchronisation error and need reconnection by the respective owner.
          </span>
        </div>
      )}

      {/* Accounts Table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F1929] text-[11px] font-semibold text-slate-500">
              <th className="py-2.5 px-3">Employee</th>
              <th className="py-2.5 px-3">Registered Google Email</th>
              <th className="py-2.5 px-3">Gmail Status</th>
              <th className="py-2.5 px-3">Calendar Status</th>
              <th className="py-2.5 px-3">Last Sync</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {accounts.map((acc) => {
              // force live token awareness
              void liveTokenTick;
              const liveSess = getGoogleSessionForEmployee(acc.employeeId);
              const sessionExpired = liveSess ? isGoogleSessionExpired(liveSess) : false;
              const isSelf = activeActor.employeeId === acc.employeeId;

              // Reflect live in-memory token expiry honestly
              const effectiveGmailStatus: GoogleServiceStatus =
                acc.gmailStatus === 'Connected' && isSelf && (!liveSess || sessionExpired)
                  ? 'Connection Expired'
                  : acc.gmailStatus;
              const effectiveCalendarStatus: GoogleServiceStatus =
                acc.calendarStatus === 'Connected' && isSelf && (!liveSess || sessionExpired)
                  ? 'Connection Expired'
                  : acc.calendarStatus;

              const empRole = state.employees.find((e) => e.id === acc.employeeId)?.accessRole;
              const canDisconnect = isSelf || isAdmin;
              const isEditingThis = editingMappingId === acc.employeeId;

              return (
                <tr key={acc.employeeId} className="hover:bg-slate-50/60 dark:hover:bg-[#1A2B44]/40">
                  <td className="py-3 px-3">
                    <div className="font-semibold text-[#14243A] dark:text-white">
                      {acc.employeeName}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      {acc.employeeId} {empRole ? `· ${empRole}` : ''}
                      {isSelf && <span className="ml-1 text-[#12A89D] font-sans font-medium">(You)</span>}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    {isEditingThis ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={editingEmail}
                          onChange={(e) => setEditingEmail(e.target.value)}
                          className="h-7 text-xs w-52"
                          placeholder="employee@iyojana.com"
                        />
                        <Button
                          variant="accent"
                          size="sm"
                          onClick={() => handleSaveMapping(acc.employeeId)}
                        >
                          <Save className="w-3 h-3" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingMappingId(null)}
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-slate-700 dark:text-slate-200">
                          {acc.registeredEmail}
                        </span>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMappingId(acc.employeeId);
                              setEditingEmail(acc.registeredEmail);
                            }}
                            title="Edit Google email mapping"
                            className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-400 hover:text-[#12A89D]"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                    {acc.lastError && (
                      <div className="text-[10px] text-red-600 dark:text-red-400 mt-0.5 max-w-[240px] truncate" title={acc.lastError}>
                        {acc.lastError}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <SemanticStatus
                      label={effectiveGmailStatus}
                      tone={statusTone(effectiveGmailStatus)}
                    />
                  </td>
                  <td className="py-3 px-3">
                    <SemanticStatus
                      label={effectiveCalendarStatus}
                      tone={statusTone(effectiveCalendarStatus)}
                    />
                  </td>
                  <td className="py-3 px-3 text-[11px] text-slate-500 font-mono-num">
                    <div>Mail: {acc.lastGmailSyncAt ? formatDateTimeIN(acc.lastGmailSyncAt) : '—'}</div>
                    <div>Cal: {acc.lastCalendarSyncAt ? formatDateTimeIN(acc.lastCalendarSyncAt) : '—'}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {isSelf && (
                        <button
                          type="button"
                          onClick={() => handleConnect(acc)}
                          disabled={connectingId === acc.employeeId}
                          className="inline-flex items-center gap-2 h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0F1929] hover:bg-slate-50 dark:hover:bg-[#1A2B44] text-[11px] font-medium text-[#1F1F1F] dark:text-white shadow-xs transition disabled:opacity-50"
                        >
                          <svg viewBox="0 0 48 48" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                          </svg>
                          {connectingId === acc.employeeId
                            ? 'Connecting...'
                            : effectiveGmailStatus === 'Connected' && effectiveCalendarStatus === 'Connected'
                            ? 'Reconnect'
                            : 'Sign in with Google'}
                        </button>
                      )}
                      {canDisconnect && (acc.gmailStatus !== 'Not Connected' || acc.calendarStatus !== 'Not Connected') && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDisconnectTarget(acc)}
                          title="Disconnect Google account"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                          Disconnect
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!loading && accounts.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-500">
                  No Google account mappings available for your role.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Honest WhatsApp / SMTP note */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-[11px]">
        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0F1929]/50">
          <div className="font-semibold text-[#14243A] dark:text-white flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#12A89D]" />
            <span>WhatsApp Click-to-Chat (Active)</span>
          </div>
          <p className="text-slate-500 mt-1">
            Client profiles open pre-filled WhatsApp conversations via official deep links (<span className="font-mono-num">wa.me</span>) with zero API cost. Automated Business API messaging remains disabled until approved Meta credentials are configured.
          </p>
        </div>
        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0F1929]/50">
          <div className="font-semibold text-[#14243A] dark:text-white flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[#12A89D]" />
            <span>How RM Birthday Email Alerts Work</span>
          </div>
          <p className="text-slate-500 mt-1">
            Click <strong>Sync My Birthdays</strong> to add your assigned <strong>clients and leads</strong> as yearly Google Calendar events with Email + Popup alerts. Admins can click <strong>Send to All RMs</strong> to invite each record&apos;s assigned RM directly—and changing an RM on a Client or Lead updates the birthday invite automatically.
          </p>
        </div>
      </div>

      <ModalDialog
        open={Boolean(disconnectTarget)}
        onOpenChange={(open) => !open && setDisconnectTarget(null)}
        title="Disconnect Google Account?"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDisconnectTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmDisconnect}>
              Disconnect
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          This clears the active session token and marks <strong>{disconnectTarget?.employeeName}</strong> ({disconnectTarget?.registeredEmail}) as <strong>Not Connected</strong> for Gmail and Google Calendar. Existing CRM records and client history remain intact.
        </p>
        <div className="mt-3">
          <FieldLabel>Note</FieldLabel>
          <p className="text-[11px] text-slate-500">
            To revoke access permanently at the Google account level, visit your Google Account Security → Third-party access settings.
          </p>
        </div>
      </ModalDialog>
    </Card>
  );
}
