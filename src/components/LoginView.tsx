import React, { useEffect, useState } from 'react';
import { Lock, Mail, KeyRound, ShieldCheck, ArrowRight, Sun, Moon } from 'lucide-react';
import { apiRequest, setCsrfToken } from '../lib/api.ts';
import { signInWithGoogle } from '../lib/firebase.ts';
import type { AuthUser } from '../types/erp.ts';

interface DemoAccountInfo {
  email: string;
  name: string;
  role: string;
}

export function LoginView({
  onAuthenticated,
  darkMode,
  onToggleTheme,
}: {
  onAuthenticated: (user: AuthUser) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaStep, setMfaStep] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [bootstrapped, setBootstrapped] = useState<boolean | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountInfo[]>([]);
  const [setupPassword, setSetupPassword] = useState('');
  const [setupBusy, setSetupBusy] = useState(false);

  const loadBootstrap = async () => {
    try {
      const res = await apiRequest<{ bootstrapped: boolean; demoAccounts: DemoAccountInfo[] }>(
        '/api/auth/bootstrap-status',
      );
      setBootstrapped(res.bootstrapped);
      setDemoAccounts(res.demoAccounts);
      if (res.bootstrapped && !email && res.demoAccounts[0]) {
        setEmail(res.demoAccounts[0].email);
      }
    } catch {
      setBootstrapped(true);
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSetupBusy(true);
    try {
      const res = await apiRequest<{ bootstrapped: boolean; demoAccounts: DemoAccountInfo[] }>(
        '/api/auth/bootstrap-demo',
        {
          method: 'POST',
          body: JSON.stringify({ password: setupPassword }),
        },
      );
      setBootstrapped(res.bootstrapped);
      setDemoAccounts(res.demoAccounts);
      setPassword(setupPassword);
      if (res.demoAccounts[0]) setEmail(res.demoAccounts[0].email);
      setSetupPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workspace initialization failed');
    } finally {
      setSetupBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ mfaRequired?: boolean; csrfToken?: string; user?: AuthUser }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            totpCode: mfaStep ? totpCode.trim() : undefined,
          }),
        },
      );
      if (res.mfaRequired) {
        setMfaStep(true);
        return;
      }
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      if (res.user) onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithGoogle();
      const idToken = await cred.user.getIdToken();
      const res = await apiRequest<{ csrfToken: string; user: AuthUser }>(
        '/api/auth/firebase-session',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        },
      );
      setCsrfToken(res.csrfToken);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="flex items-center justify-between px-6 sm:px-10 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
          Aurora Campus ERP
        </span>
        <div className="flex items-center gap-4">
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
            Aurora Institute of Technology · Academic Cycle 2026–27
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle color theme"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <section className="lg:col-span-6 space-y-6">
          <div>
            <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
              Enterprise Student Academic Management System
            </p>
            <h1 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
              Unified Academic, Finance & Library Governance
            </h1>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Role-isolated dashboards backed by PostgreSQL, HttpOnly server sessions, CSRF protection,
              and auditable institutional workflows across seven campus roles.
            </p>
          </div>

          {bootstrapped === false && (
            <form
              onSubmit={handleBootstrap}
              className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span>First-Run Setup: Initialize Institutional Data & Demo Accounts</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Choose an institutional password (min. 8 characters) to seed all departments, students,
                faculty, courses, timetables, finance ledgers, and seven role accounts into PostgreSQL.
                This setup locks permanently once completed.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="password"
                  required
                  minLength={8}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Set password for demo accounts (min 8 chars)"
                  className="flex-1 px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
                <button
                  type="submit"
                  disabled={setupBusy}
                  className="px-5 py-2.5 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
                >
                  {setupBusy ? 'Seeding Database...' : 'Initialize Workspace'}
                </button>
              </div>
            </form>
          )}

          {bootstrapped && demoAccounts.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Demo Role Directory
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Click any row to fill email
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setMfaStep(false);
                      setError('');
                    }}
                    className="w-full px-5 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {acc.name}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {acc.email}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                      {acc.role.replace(/_/g, ' ')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="lg:col-span-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 max-w-md mx-auto">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Sign in to Campus Portal
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Authenticate with institutional credentials or Google SSO.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 p-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Institutional Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@aurora.edu"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>
              </div>

              {mfaStep && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    6-Digit Authenticator Code (2FA)
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      placeholder="000000"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              >
                <span>{loading ? 'Verifying Session...' : mfaStep ? 'Verify 2FA & Sign In' : 'Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span className="text-xs text-slate-400">or</span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Continue with Google SSO
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
