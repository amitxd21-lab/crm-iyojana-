import React, { Component, useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Cloud,
  CloudUpload,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCRM } from '@/src/context/CRMContext';
import {
  formatCloudBackupErrorMessage,
  getFirebaseAuthInstance,
  getQuotaUpgradeUrl,
  isAuthorizedAdminEmail,
  isAuthorizedTeamEmail,
  isFirebaseCloudConfigured,
  isQuotaExceededError,
  signInForCloudBackup,
  signOutFromCloudBackup,
} from '@/src/lib/firebaseClient';
import {
  type CloudBackupSummary,
  deleteCrmBackupFromCloud,
  listCrmBackupsFromCloud,
  restoreCrmBackupFromCloud,
  saveCrmBackupToCloud,
} from '@/src/lib/cloudBackup';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  ModalDialog,
} from '@/src/components/ui/primitives';
import { formatDateTimeIN } from '@/src/lib/formatters';

interface BoundaryState {
  hasError: boolean;
  message: string;
}

class CloudBackupErrorBoundary extends Component<
  { children: React.ReactNode },
  BoundaryState
> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      message: formatCloudBackupErrorMessage(error),
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <Card className="p-5 border-red-200 dark:border-red-900/50">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold font-display text-red-700 dark:text-red-300 flex items-center gap-2">
                <Cloud className="w-4 h-4" />
                <span>Cloud Backup Temporarily Unavailable</span>
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {this.state.message || 'An unexpected error occurred in the Cloud Backup panel.'} Your local SQLite database and JSON Backup/Restore continue to work normally.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              Retry
            </Button>
          </div>
        </Card>
      );
    }
    return this.props.children;
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function CloudBackupCardInner() {
  const { state, activeActor, restoreStateBackup } = useCRM();

  const [authReady, setAuthReady] = useState(false);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [backups, setBackups] = useState<CloudBackupSummary[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState(false);

  const [restoreTarget, setRestoreTarget] = useState<CloudBackupSummary | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CloudBackupSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isTeamAuthorized = isAuthorizedTeamEmail(googleUser?.email) && Boolean(googleUser?.emailVerified);
  const isCloudAdmin = isAuthorizedAdminEmail(googleUser?.email) && Boolean(googleUser?.emailVerified);

  useEffect(() => {
    if (!isFirebaseCloudConfigured) {
      setAuthReady(true);
      return;
    }
    const auth = getFirebaseAuthInstance();
    const unsub = onAuthStateChanged(auth, (user) => {
      setGoogleUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadBackups = useCallback(async () => {
    if (!googleUser || !isTeamAuthorized) {
      setBackups([]);
      return;
    }
    setLoadingList(true);
    setErrorMsg(null);
    setQuotaError(false);
    try {
      const rows = await listCrmBackupsFromCloud();
      setBackups(rows);
    } catch (err) {
      setQuotaError(isQuotaExceededError(err));
      setErrorMsg(formatCloudBackupErrorMessage(err));
    } finally {
      setLoadingList(false);
    }
  }, [googleUser, isTeamAuthorized]);

  useEffect(() => {
    if (authReady && googleUser && isTeamAuthorized) {
      void loadBackups();
    } else if (authReady) {
      setBackups([]);
    }
  }, [authReady, googleUser, isTeamAuthorized, loadBackups]);

  const handleSignIn = async () => {
    setErrorMsg(null);
    setQuotaError(false);
    try {
      const actorEmail = state.employees.find((emp) => emp.id === activeActor.employeeId)?.email;
      const user = await signInForCloudBackup(actorEmail || undefined);
      if (!user.emailVerified || !isAuthorizedTeamEmail(user.email)) {
        setErrorMsg(
          `Signed in as ${user.email || 'unknown account'}, which is not on the authorized iYojana team list. Please switch to Amit, Supriya, Aditya, or Devashree's verified Google account.`
        );
        return;
      }
      toast.success(`Signed in to Cloud Backup as ${user.email}.`);
    } catch (err) {
      setErrorMsg(formatCloudBackupErrorMessage(err));
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutFromCloudBackup();
      setBackups([]);
      setErrorMsg(null);
      setQuotaError(false);
      toast.success('Signed out from Cloud Backup.');
    } catch (err) {
      toast.error(formatCloudBackupErrorMessage(err));
    }
  };

  const handleSaveBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleUser || !isTeamAuthorized) {
      toast.error('Please sign in with an authorized iYojana Google account first.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setQuotaError(false);
    setProgressText('Preparing snapshot...');
    try {
      const summary = await saveCrmBackupToCloud(state, {
        label: label.trim() || undefined,
        note: note.trim() || undefined,
        onProgress: (done, total) => setProgressText(`Saving ${done}/${total} parts...`),
      });
      setLabel('');
      setNote('');
      setBackups((prev) => [summary, ...prev.filter((b) => b.id !== summary.id)]);
      toast.success(
        `Cloud backup saved (${summary.clientCount} clients, ${summary.leadCount} leads).`
      );
    } catch (err) {
      setQuotaError(isQuotaExceededError(err));
      const msg = formatCloudBackupErrorMessage(err);
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
      setProgressText('');
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    setErrorMsg(null);
    setQuotaError(false);
    try {
      const restored = await restoreCrmBackupFromCloud(restoreTarget.id);
      restoreStateBackup(restored);
      toast.success(
        `Restored "${restoreTarget.label}" (${restored.clients.length} client(s), ${restored.leads.length} lead(s)).`
      );
      setRestoreTarget(null);
    } catch (err) {
      setQuotaError(isQuotaExceededError(err));
      const msg = formatCloudBackupErrorMessage(err);
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setRestoring(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setErrorMsg(null);
    setQuotaError(false);
    try {
      await deleteCrmBackupFromCloud(deleteTarget.id);
      setBackups((prev) => prev.filter((b) => b.id !== deleteTarget.id));
      toast.success(`Deleted cloud backup "${deleteTarget.label}".`);
      setDeleteTarget(null);
    } catch (err) {
      setQuotaError(isQuotaExceededError(err));
      const msg = formatCloudBackupErrorMessage(err);
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold font-display flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#12A89D]" />
            <span>Free Cloud Backup &amp; Restore (Firebase Firestore)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            Save a safe copy of your CRM in the cloud so your client data stays recoverable even if this app is republished or remixed. Your local database and JSON Backup/Restore below continue to work as before.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isFirebaseCloudConfigured ? (
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 rounded border border-amber-200 dark:border-amber-800">
              Cloud not configured
            </span>
          ) : !authReady ? (
            <span className="text-xs text-slate-400">Checking sign-in...</span>
          ) : googleUser ? (
            <>
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#12A89D]" />
                {googleUser.email}
              </span>
              <Button variant="outline" size="sm" onClick={handleSignOut}>
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </Button>
            </>
          ) : (
            <Button variant="accent" size="sm" onClick={handleSignIn}>
              <LogIn className="w-3.5 h-3.5" />
              Sign in with Google
            </Button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg px-3 py-2.5 space-y-1">
          <p>{errorMsg}</p>
          {quotaError && (
            <p className="text-[11px]">
              Database console:{' '}
              <a
                href={getQuotaUpgradeUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-medium"
              >
                Open Firestore Usage &amp; Quota
              </a>
            </p>
          )}
        </div>
      )}

      {authReady && googleUser && isTeamAuthorized && (
        <>
          <form
            onSubmit={handleSaveBackup}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1 border-t border-slate-100 dark:border-slate-800"
          >
            <div className="md:col-span-4">
              <FieldLabel>Backup Label (Optional)</FieldLabel>
              <Input
                value={label}
                maxLength={100}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g., Before handover / Weekly save"
              />
            </div>
            <div className="md:col-span-5">
              <FieldLabel>Note (Optional)</FieldLabel>
              <Input
                value={note}
                maxLength={400}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., After updating client portfolios"
              />
            </div>
            <div className="md:col-span-3 flex items-end gap-2">
              <Button
                type="submit"
                variant="accent"
                size="sm"
                disabled={saving}
                className="w-full"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {saving ? progressText || 'Saving...' : 'Save to Cloud Now'}
              </Button>
            </div>
          </form>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Saved Cloud Backups ({backups.length})
              </h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadBackups()}
                disabled={loadingList}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>

            {loadingList && backups.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">Loading saved cloud backups...</p>
            ) : backups.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3 bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg px-3">
                No cloud backups yet. Click <strong>Save to Cloud Now</strong> above to store your first safe backup.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                {backups.map((b) => {
                  const canDelete = isCloudAdmin || b.ownerUid === googleUser.uid;
                  return (
                    <div
                      key={b.id}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900/40"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {b.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {b.createdAtMs ? formatDateTimeIN(new Date(b.createdAtMs).toISOString()) : 'Just saved'}
                          {' · '}
                          {b.clientCount} clients, {b.leadCount} leads, {b.investmentCount} investments
                          {' · '}
                          {formatBytes(b.approxBytes)}
                          {' · '}
                          by {b.ownerEmail}
                        </p>
                        {b.note && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 italic mt-0.5 truncate">
                            {b.note}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setRestoreTarget(b)}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore
                        </Button>
                        {canDelete && (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => setDeleteTarget(b)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Restore Confirmation Modal */}
      <ModalDialog
        open={Boolean(restoreTarget)}
        onOpenChange={(open) => !open && setRestoreTarget(null)}
        title="Restore From Cloud Backup?"
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={restoring}
              onClick={() => setRestoreTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="accent"
              size="sm"
              disabled={restoring}
              onClick={() => void handleConfirmRestore()}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {restoring ? 'Restoring...' : 'Restore Backup'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          This will replace the current workspace records with{' '}
          <strong>{restoreTarget?.label}</strong> ({restoreTarget?.clientCount ?? 0} clients,{' '}
          {restoreTarget?.leadCount ?? 0} leads, {restoreTarget?.investmentCount ?? 0}{' '}
          investments, {restoreTarget?.productCount ?? 0} products,{' '}
          {restoreTarget?.partnerCount ?? 0} partners). Consider saving a backup first if you have newer unsaved changes.
        </p>
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Cloud Backup?"
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deleting ? 'Deleting...' : 'Delete Backup'}
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Permanently remove <strong>{deleteTarget?.label}</strong> from Firebase Firestore? Your current live CRM records inside the workspace will not be affected.
        </p>
      </ModalDialog>
    </Card>
  );
}

export function CloudBackupCard() {
  return (
    <CloudBackupErrorBoundary>
      <CloudBackupCardInner />
    </CloudBackupErrorBoundary>
  );
}
