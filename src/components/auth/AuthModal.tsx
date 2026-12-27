import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck, UserCheck, X } from 'lucide-react';
import { useCRM } from '@/src/context/CRMContext';

export function AuthModal() {
  const {
    state,
    authLocked,
    commonLoginEnabled,
    needsAuthSetup,
    isAuthenticated,
    authModalOpen,
    setAuthModalOpen,
    authEmployees,
    activeActor,
    loginWithCommonCredentials,
    loginWithPassword,
    setupInitialCredentials,
  } = useCRM();

  const employees =
    authEmployees.length > 0
      ? authEmployees
      : state.employees.map((e) => ({
          id: e.id,
          name: e.name,
          role: e.role,
          accessRole: e.accessRole,
          email: e.email,
          branch: e.branch,
          isActive: e.isActive,
          hasPassword: false,
        }));

  const [mode, setMode] = useState<'login' | 'setup'>(
    needsAuthSetup && !authLocked && !commonLoginEnabled ? 'setup' : 'login'
  );
  const [selectedId, setSelectedId] = useState<string>(activeActor.employeeId || employees[0]?.id || 'EMP-08');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [setupPasscode, setSetupPasscode] = useState('');
  const [setupPasswords, setSetupPasswords] = useState<Record<string, string>>(() =>
    Object.fromEntries(employees.map((e) => [e.id, '']))
  );
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!authModalOpen) return null;

  const canClose = !authLocked || isAuthenticated;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (commonLoginEnabled) {
        await loginWithCommonCredentials(username.trim(), password, selectedId);
        setUsername('');
        setPassword('');
      } else {
        await loginWithPassword(selectedId, password);
        setPassword('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const entries = Object.entries(setupPasswords)
      .filter(([, pw]) => pw.trim().length > 0)
      .map(([employeeId, pw]) => ({ employeeId, password: pw }));

    if (entries.length === 0) {
      setError('Set at least one password (8+ characters) for an Admin or active team member.');
      return;
    }
    const adminIds = new Set(employees.filter((em) => em.accessRole === 'Admin').map((em) => em.id));
    if (!entries.some((x) => adminIds.has(x.employeeId))) {
      setError('At least one Administrator password (Amit Adkar or Supriya Rajan Kubal) is required during initial setup.');
      return;
    }

    setLoading(true);
    try {
      await setupInitialCredentials(entries, setupPasscode || undefined);
      setSetupPasswords(Object.fromEntries(employees.map((em) => [em.id, ''])));
      setSetupPasscode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credential setup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-600/15 text-amber-700 dark:text-amber-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                iYojana CRM — {commonLoginEnabled ? 'Switch Team Member' : 'Team Access & Security'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {commonLoginEnabled
                  ? 'Select who is working and enter the common team login.'
                  : `${employees.length} Active Office Members`}
              </p>
            </div>
          </div>
          {canClose && (
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Close authentication modal"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          {!authLocked && needsAuthSetup && (
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 p-1 bg-slate-50 dark:bg-slate-800/50 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode('setup');
                  setError('');
                }}
                className={`flex-1 py-1.5 rounded-md transition-colors ${
                  mode === 'setup'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                First-Run Password Setup
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 py-1.5 rounded-md transition-colors ${
                  mode === 'login'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Sign In with Password
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {mode === 'setup' && !authLocked ? (
            <form onSubmit={handleSetup} className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                One-click initial setup: claim individual logins (minimum 8 characters) for all {employees.length} active office members. Passwords are stored strictly as salted <code className="text-[11px]">scrypt</code> hashes in SQLite.
              </p>
              {employees.map((emp) => (
                <div
                  key={emp.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-1.5 bg-slate-50/70 dark:bg-slate-800/30"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {emp.name}
                    </span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                      {emp.role} · {emp.accessRole}
                    </span>
                  </div>
                  <input
                    type="password"
                    minLength={8}
                    placeholder={`Set password for ${emp.name.split(' ')[0]} (min 8 chars)`}
                    value={setupPasswords[emp.id] || ''}
                    onChange={(e) =>
                      setSetupPasswords((prev) => ({ ...prev, [emp.id]: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              ))}
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Server ADMIN_PASSCODE (only if configured in environment)
                </label>
                <input
                  type="password"
                  placeholder="Leave blank unless ADMIN_PASSCODE env is set"
                  value={setupPasscode}
                  onChange={(e) => setSetupPasscode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold py-2.5 transition-colors"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Securing Workspace...' : 'Activate Passwords & Enter CRM'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Team Member
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {employees.map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => setSelectedId(emp.id)}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-colors ${
                        selectedId === emp.id
                          ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-amber-600" />
                        <div>
                          <p className="text-xs font-semibold">{emp.name}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {emp.role} · {emp.email}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                        {emp.accessRole}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {commonLoginEnabled && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter common login username"
                    autoComplete="username"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={commonLoginEnabled ? 'Enter common login password' : 'Enter your individual CRM password'}
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold py-2.5 transition-colors"
              >
                <Lock className="w-4 h-4" />
                {loading ? 'Signing In...' : commonLoginEnabled ? 'Switch & Sign In' : 'Sign In to iYojana CRM'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
