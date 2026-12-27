import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';
import { useCRM } from '@/src/context/CRMContext';

export function LoginPage() {
  const { authEmployees, state, loginWithCommonCredentials } = useCRM();

  const employees =
    authEmployees.length > 0
      ? authEmployees.filter((e) => e.isActive)
      : state.employees
          .filter((e) => e.isActive)
          .map((e) => ({
            id: e.id,
            name: e.name,
            role: e.role,
            accessRole: e.accessRole,
            email: e.email,
            branch: e.branch,
            isActive: e.isActive,
            hasPassword: false,
          }));

  const defaultEmpId =
    employees.find((e) => e.id === 'EMP-08')?.id ||
    employees.find((e) => e.accessRole === 'Admin')?.id ||
    employees[0]?.id ||
    'EMP-08';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(defaultEmpId);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!employees.some((e) => e.id === selectedEmployeeId) && defaultEmpId) {
      setSelectedEmployeeId(defaultEmpId);
    }
  }, [defaultEmpId, employees, selectedEmployeeId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError('Please enter both username and password.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await loginWithCommonCredentials(cleanUser, password, selectedEmployeeId);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F4F7FB] dark:bg-[#0B1320] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121E31] shadow-xl overflow-hidden">
        {/* Brand Header */}
        <div className="px-7 pt-8 pb-6 bg-[#14243A] text-white text-center space-y-2.5">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#12A89D]/20 border border-[#12A89D]/40 flex items-center justify-center text-[#12A89D]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold font-display tracking-tight">
              iYojana CRM
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              Sign in with your team username and password
            </p>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-7 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 font-medium"
            >
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="iyojana-login-username"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="iyojana-login-username"
                type="text"
                autoComplete="username"
                autoFocus
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1320] text-sm text-[#14243A] dark:text-white focus:outline-none focus:border-[#12A89D] focus:ring-2 focus:ring-[#12A89D]/20"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="iyojana-login-password"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="iyojana-login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full h-10 pl-9 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1320] text-sm text-[#14243A] dark:text-white focus:outline-none focus:border-[#12A89D] focus:ring-2 focus:ring-[#12A89D]/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {employees.length > 0 && (
            <div className="space-y-1.5">
              <label
                htmlFor="iyojana-login-member"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Working As
              </label>
              <select
                id="iyojana-login-member"
                value={selectedEmployeeId}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1320] text-xs font-medium text-[#14243A] dark:text-white focus:outline-none focus:border-[#12A89D] focus:ring-2 focus:ring-[#12A89D]/20"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-10 rounded-lg bg-[#12A89D] hover:bg-[#0F8F85] disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer mt-2"
          >
            <Lock className="w-4 h-4" />
            <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
          </button>

          <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 pt-1">
            Protected team workspace · Authorized iYojana members only
          </p>
        </form>
      </div>
    </div>
  );
}
