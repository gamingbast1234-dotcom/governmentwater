import { Check, CheckCircle2, Copy, Database, RefreshCw, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { RLS_POLICIES_SQL } from '../constants/rlsSql.ts';
import { hasBrowserSupabaseConfig } from '../lib/supabase.ts';
import type { DatabaseConnectionStatus } from '../types/complaint.ts';

export function DatabaseConnectionView() {
  const [status, setStatus] = useState<DatabaseConnectionStatus | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const browserClientConfigured = hasBrowserSupabaseConfig();

  const runConnectionTest = useCallback(async () => {
    setTesting(true);
    setTestError(null);
    try {
      const res = await fetch('/api/health/db');
      const data = (await res.json()) as DatabaseConnectionStatus;
      setStatus(data);
    } catch {
      setTestError('Unable to reach backend connection test endpoint.');
    } finally {
      setTesting(false);
    }
  }, []);

  useEffect(() => {
    void runConnectionTest();
  }, [runConnectionTest]);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(RLS_POLICIES_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  };

  return (
    <section aria-labelledby="database-heading" className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-medium text-sky-800">
            Supabase Connectivity &amp; Row Level Security
          </p>
          <h1
            id="database-heading"
            className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]"
          >
            Database Connection &amp; RLS Verification
          </h1>
          <p className="text-base leading-relaxed text-slate-600">
            Verify live connectivity to <span className="font-mono text-sm">public.complaints</span>,
            audit server-side credential boundaries, and apply non-destructive Row Level Security policies.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void runConnectionTest()}
          disabled={testing}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-sky-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-900 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-4 w-4 ${testing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{testing ? 'Testing Connection...' : 'Test Database Connection'}</span>
        </button>
      </div>

      {testError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {testError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Live Connection Diagnostics */}
        <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-sky-800 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Supabase Connection Diagnostic
              </h2>
            </div>
            {status && (
              <span
                data-testid="db-connection-badge"
                className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  status.connected ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {status.connected ? (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{status.connected ? 'Connected' : 'Configuration Required'}</span>
              </span>
            )}
          </div>

          {status ? (
            <div className="mt-5 space-y-5">
              <p className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-800">
                {status.message}
              </p>

              <dl className="divide-y divide-slate-100 text-sm">
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Existing Target Table</dt>
                  <dd className="font-mono font-medium text-slate-900">{status.table}</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">SUPABASE_URL (https://...supabase.co)</dt>
                  <dd className="font-medium text-slate-900">
                    {status.urlValid ? 'Valid URL' : status.urlConfigured ? 'Invalid Format' : 'Not Set'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Publishable Key (sb_publishable_...)</dt>
                  <dd className="font-medium text-slate-900">
                    {status.publishableKeyConfigured ? 'Configured' : 'Not Set'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Backend Service Role Secret</dt>
                  <dd className="font-medium text-slate-900">
                    {status.serviceRoleConfigured ? 'Server-Only Ready' : 'Not Set'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Browser JS Client Ready</dt>
                  <dd className="font-medium text-slate-900">
                    {browserClientConfigured ? 'Initialized' : 'Awaiting VITE_ Env'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Gemini AI Translation (Server)</dt>
                  <dd className="font-medium text-slate-900">
                    {status.geminiConfigured ? 'Server-Only Ready' : 'Not Set'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Accessible Supabase Records</dt>
                  <dd className="font-mono font-medium text-slate-900 tabular-nums">
                    {status.connected && status.rowCount !== null ? status.rowCount : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Query Latency</dt>
                  <dd className="font-mono font-medium text-slate-900 tabular-nums">
                    {status.latencyMs !== null ? `${status.latencyMs} ms` : '—'}
                  </dd>
                </div>
              </dl>

              <div className="border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-600">
                <p className="font-semibold text-slate-800">Environment Secrets Checklist</p>
                <p className="mt-1">
                  Configure <span className="font-mono">SUPABASE_URL</span> (your{' '}
                  <span className="font-mono">https://&lt;project-ref&gt;.supabase.co</span> API
                  URL), <span className="font-mono">SUPABASE_PUBLISHABLE_KEY</span>, and{' '}
                  <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> in Secrets. Note
                  that <span className="font-mono">sb_publishable_...</span> is a publishable API
                  key, not a Project URL.
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              <div className="h-10 w-full animate-pulse rounded bg-slate-100" />
              <div className="h-40 w-full animate-pulse rounded bg-slate-100" />
            </div>
          )}
        </div>

        {/* Right: Non-Destructive RLS SQL Policy Script */}
        <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-sky-800" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Non-Destructive Row Level Security Policies
                </h2>
                <p className="text-xs text-slate-500">
                  Enables RLS on existing <span className="font-mono">public.complaints</span>{' '}
                  without dropping or recreating your table.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {copiedSql ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Copied SQL</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy SQL</span>
                </>
              )}
            </button>
          </div>

          <pre className="mt-4 max-h-[420px] overflow-auto rounded-md border border-slate-200 bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100">
            <code>{RLS_POLICIES_SQL}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}
