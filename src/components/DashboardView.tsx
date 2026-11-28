import {
  BarChart3,
  ClipboardList,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AUTHORITY_UNITS,
  COMPLAINT_STATUSES,
  COMPLAINT_TYPES,
  type ComplaintRecord,
} from '../types/complaint.ts';
import {
  computeAuthorityWorkloads,
  computeComplaintMetrics,
  filterComplaints,
  getStatusChartData,
} from '../utils/complaints.ts';
import { AdminReportsPanel } from './AdminReportsPanel.tsx';
import { AdminWorkloadPanel } from './AdminWorkloadPanel.tsx';
import { ComplaintSummaryWidget } from './ComplaintSummaryWidget.tsx';
import { StatusIndicator } from './StatusIndicator.tsx';

interface DashboardViewProps {
  authorityToken: string | null;
  onSetAuthorityToken: (token: string | null) => void;
}

type AdminSubSection = 'queue' | 'units' | 'reports';

const STATUS_FILTER_TABS = [
  'All',
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Resolved',
] as const;

export function DashboardView({
  authorityToken,
  onSetAuthorityToken,
}: DashboardViewProps) {
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [passcodeConfigured, setPasscodeConfigured] = useState(true);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [sessionRole, setSessionRole] = useState<'admin' | 'operator' | null>(null);
  const [sessionPermissions, setSessionPermissions] = useState<string[]>([]);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<AdminSubSection>('queue');
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [dataMode, setDataMode] = useState<'supabase' | 'preview'>('preview');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [villageFilter, setVillageFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [authorityFilter, setAuthorityFilter] = useState<string>('All');

  // Multi-row Admin Selection for bulk dispatch
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<string>('');
  const [bulkAuthority, setBulkAuthority] = useState<string>('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Single-row Inspector
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<string>('Submitted');
  const [editAuthority, setEditAuthority] = useState<string>('Unassigned');
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const fetchAuthStatus = useCallback(async () => {
    setAuthStatusLoading(true);
    try {
      const res = await fetch('/api/authority/status');
      const data = (await res.json()) as { configured?: boolean };
      setPasscodeConfigured(Boolean(data.configured));
    } catch {
      setPasscodeConfigured(true);
    } finally {
      setAuthStatusLoading(false);
    }
  }, []);

  const fetchComplaints = useCallback(async () => {
    if (!authorityToken) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/complaints', {
        headers: { Authorization: `Bearer ${authorityToken}` },
      });
      if (res.status === 401) {
        onSetAuthorityToken(null);
        return;
      }
      const data = (await res.json()) as {
        complaints?: ComplaintRecord[];
        mode?: 'supabase' | 'preview';
        error?: string;
      };
      if (!res.ok || !data.complaints) {
        setLoadError(data.error || 'Failed to load complaints.');
        return;
      }
      setComplaints(data.complaints);
      setDataMode(data.mode || 'preview');
    } catch {
      setLoadError('Network error while loading complaints.');
    } finally {
      setLoading(false);
    }
  }, [authorityToken, onSetAuthorityToken]);

  const verifyActiveSession = useCallback(async () => {
    if (!authorityToken) return;
    try {
      const res = await fetch('/api/authority/session', {
        headers: { Authorization: `Bearer ${authorityToken}` },
      });
      if (res.status === 401) {
        setSessionRole(null);
        setSessionPermissions([]);
        setSessionExpiresAt(null);
        onSetAuthorityToken(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        role?: 'admin' | 'operator';
        permissions?: string[];
        expiresAt?: string;
      };
      if (data.role) setSessionRole(data.role);
      if (Array.isArray(data.permissions)) setSessionPermissions(data.permissions);
      if (data.expiresAt) setSessionExpiresAt(data.expiresAt);
    } catch {
      // Keep existing in-memory session state if network hiccups
    }
  }, [authorityToken, onSetAuthorityToken]);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    if (authorityToken) {
      void verifyActiveSession();
      void fetchComplaints();
    }
  }, [authorityToken, verifyActiveSession, fetchComplaints]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);

    const endpoint = passcodeConfigured ? '/api/authority/login' : '/api/authority/setup';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json()) as {
        token?: string;
        role?: 'admin' | 'operator';
        permissions?: string[];
        expiresAt?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setPasscode('');
      setPasscodeConfigured(true);
      setSessionRole(data.role || 'admin');
      setSessionPermissions(
        Array.isArray(data.permissions)
          ? data.permissions
          : ['complaints:read', 'complaints:update', 'complaints:bulk_update', 'complaints:export'],
      );
      setSessionExpiresAt(data.expiresAt || null);
      onSetAuthorityToken(data.token);
    } catch {
      setAuthError('Unable to reach admin authentication service.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    const token = authorityToken;
    onSetAuthorityToken(null);
    setSessionRole(null);
    setSessionPermissions([]);
    setSessionExpiresAt(null);
    setSelectedId(null);
    setSelectedIds([]);
    setActiveSection('queue');
    if (token) {
      try {
        await fetch('/api/authority/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Session already cleared from React memory
      }
    }
  };

  const villages = useMemo(() => {
    const unique = Array.from(new Set(complaints.map((c) => c.village))).sort();
    return ['All', ...unique];
  }, [complaints]);

  const canBulkUpdate =
    sessionRole === null || sessionPermissions.includes('complaints:bulk_update');
  const canExport =
    sessionRole === null || sessionPermissions.includes('complaints:export');

  const metrics = useMemo(() => computeComplaintMetrics(complaints), [complaints]);
  const chartData = useMemo(() => getStatusChartData(complaints), [complaints]);
  const workloads = useMemo(() => computeAuthorityWorkloads(complaints), [complaints]);

  const filteredComplaints = useMemo(
    () =>
      filterComplaints(complaints, {
        search: searchQuery,
        status: statusFilter,
        village: villageFilter,
        category: categoryFilter,
        authority: authorityFilter,
      }),
    [complaints, searchQuery, statusFilter, villageFilter, categoryFilter, authorityFilter],
  );

  const selectedComplaint = useMemo(
    () => complaints.find((c) => c.id === selectedId) || null,
    [complaints, selectedId],
  );

  const filteredIdSet = useMemo(
    () => new Set(filteredComplaints.map((c) => c.id)),
    [filteredComplaints],
  );

  const selectedFilteredCount = useMemo(
    () => selectedIds.filter((id) => filteredIdSet.has(id)).length,
    [selectedIds, filteredIdSet],
  );

  const allFilteredSelected =
    filteredComplaints.length > 0 && selectedFilteredCount === filteredComplaints.length;

  const toggleSelectAllFiltered = () => {
    setBulkFeedback(null);
    if (allFilteredSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIdSet.has(id)));
    } else {
      setSelectedIds((prev) => {
        const merged = new Set(prev);
        for (const item of filteredComplaints) {
          merged.add(item.id);
        }
        return Array.from(merged);
      });
    }
  };

  const toggleRowSelection = (id: string) => {
    setBulkFeedback(null);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((existing) => existing !== id) : [...prev, id],
    );
  };

  const handleBulkApply = async (e: FormEvent) => {
    e.preventDefault();
    if (!authorityToken || selectedIds.length === 0) return;

    if (!bulkStatus && !bulkAuthority) {
      setBulkFeedback({
        type: 'error',
        message: 'Choose a status or authority unit to apply.',
      });
      return;
    }

    setBulkSubmitting(true);
    setBulkFeedback(null);

    try {
      const payload: {
        ids: string[];
        status?: string;
        assigned_authority?: string;
      } = { ids: selectedIds };
      if (bulkStatus) payload.status = bulkStatus;
      if (bulkAuthority) payload.assigned_authority = bulkAuthority;

      const res = await fetch('/api/complaints/bulk-update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authorityToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.status === 401) {
        onSetAuthorityToken(null);
        return;
      }

      const data = (await res.json()) as {
        complaints?: ComplaintRecord[];
        count?: number;
        error?: string;
      };

      if (!res.ok || !data.complaints) {
        setBulkFeedback({
          type: 'error',
          message: data.error || 'Failed to apply bulk update.',
        });
        return;
      }

      const updatedMap = new Map(data.complaints.map((row) => [row.id, row]));
      setComplaints((prev) => prev.map((row) => updatedMap.get(row.id) || row));

      if (selectedId && updatedMap.has(selectedId)) {
        const refreshed = updatedMap.get(selectedId)!;
        setEditStatus(refreshed.status);
        setEditAuthority(refreshed.assigned_authority || 'Unassigned');
      }

      setBulkFeedback({
        type: 'success',
        message: `Updated ${data.count ?? data.complaints.length} selected complaint(s).`,
      });
      setSelectedIds([]);
      setBulkStatus('');
      setBulkAuthority('');
    } catch {
      setBulkFeedback({
        type: 'error',
        message: 'Network error while applying bulk dispatch.',
      });
    } finally {
      setBulkSubmitting(false);
    }
  };

  const handleSelectRow = (record: ComplaintRecord) => {
    setSelectedId(record.id);
    setEditStatus(record.status);
    setEditAuthority(record.assigned_authority || 'Unassigned');
    setSaveFeedback(null);
  };

  const handleSaveUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedComplaint || !authorityToken) return;

    setSavingUpdate(true);
    setSaveFeedback(null);

    try {
      const res = await fetch(`/api/complaints/${encodeURIComponent(selectedComplaint.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authorityToken}`,
        },
        body: JSON.stringify({
          status: editStatus,
          assigned_authority: editAuthority,
        }),
      });
      if (res.status === 401) {
        onSetAuthorityToken(null);
        return;
      }
      const data = (await res.json()) as {
        complaint?: ComplaintRecord;
        error?: string;
      };
      if (!res.ok || !data.complaint) {
        setSaveFeedback(data.error || 'Failed to save changes.');
        return;
      }
      setComplaints((prev) =>
        prev.map((item) => (item.id === data.complaint!.id ? data.complaint! : item)),
      );
      setSaveFeedback('Complaint status and authority assignment updated.');
    } catch {
      setSaveFeedback('Network error while saving update.');
    } finally {
      setSavingUpdate(false);
    }
  };

  if (!authorityToken) {
    return (
      <section aria-labelledby="authority-auth-heading" className="mx-auto max-w-lg py-6">
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-2.5 text-sky-800">
            <Lock className="h-5 w-5" aria-hidden="true" />
            <span className="text-xs font-semibold">Protected Admin Console</span>
          </div>

          <h1
            id="authority-auth-heading"
            className="mt-3 text-2xl font-bold text-slate-900"
          >
            {authStatusLoading
              ? 'Checking Admin Access...'
              : passcodeConfigured
                ? 'Admin Section Sign-In'
                : 'Claim Initial Admin Passcode'}
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {passcodeConfigured
              ? 'Resident contact numbers, bulk selection dispatch, and field unit management require admin verification. Sign in to open the Admin Section.'
              : 'No AUTHORITY_PASSCODE secret is configured yet. Set a temporary admin passcode (minimum 6 characters) to unlock the Admin Section for this session.'}
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="authority-passcode"
                className="block text-sm font-medium text-slate-800"
              >
                {passcodeConfigured ? 'Admin Passcode' : 'Create Admin Passcode'}
              </label>
              <input
                id="authority-passcode"
                type="password"
                required
                minLength={6}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={
                  passcodeConfigured ? 'Enter admin passcode' : 'Minimum 6 characters'
                }
                className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/20"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting || authStatusLoading}
              className="inline-flex min-h-[42px] w-full items-center justify-center rounded-md bg-sky-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-900 disabled:opacity-60"
            >
              {authSubmitting
                ? 'Verifying...'
                : passcodeConfigured
                  ? 'Unlock Admin Section'
                  : 'Set Passcode & Open Admin Section'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="dashboard-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-sky-800">
            Admin Section / District Water Authority ·{' '}
            {dataMode === 'supabase' ? 'Connected to Supabase' : 'Local Preview Store'}
          </p>
          <h1
            id="dashboard-heading"
            className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
          >
            Water Grievance Admin Console
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchComplaints()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Admin Workspace Layout: Sidebar Navigation + Main Content */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <aside
          aria-label="Admin workspace sections"
          className="rounded-lg border border-slate-200 bg-white p-2 lg:col-span-3 xl:col-span-2"
        >
          <nav className="flex flex-row gap-1 overflow-x-auto lg:flex-col">
            <button
              type="button"
              onClick={() => setActiveSection('queue')}
              className={`flex min-h-[40px] items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'queue'
                  ? 'bg-sky-50 font-semibold text-sky-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Complaint Selection</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('units')}
              className={`flex min-h-[40px] items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeSection === 'units'
                  ? 'bg-sky-50 font-semibold text-sky-900'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Field Units</span>
            </button>

            {canExport && (
              <button
                type="button"
                onClick={() => setActiveSection('reports')}
                className={`flex min-h-[40px] items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeSection === 'reports'
                    ? 'bg-sky-50 font-semibold text-sky-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Audit &amp; Export</span>
              </button>
            )}
          </nav>

          <div className="mt-3 hidden border-t border-slate-100 px-3 pt-3 text-xs text-slate-500 lg:block">
            <div className="flex items-center justify-between py-1">
              <span>Role</span>
              <span className="font-mono font-semibold text-sky-900 capitalize">
                {sessionRole || 'admin'}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span>Total Records</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {metrics.total}
              </span>
            </div>
            {canBulkUpdate && (
              <div className="flex items-center justify-between py-1">
                <span>Selected Rows</span>
                <span className="font-mono font-semibold text-sky-800 tabular-nums">
                  {selectedIds.length}
                </span>
              </div>
            )}
            {sessionExpiresAt && (
              <div className="flex items-center justify-between py-1">
                <span>Session Ends</span>
                <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                  {new Date(sessionExpiresAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            )}
          </div>
        </aside>

        <div className="space-y-6 lg:col-span-9 xl:col-span-10">
          {loadError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {loadError}
            </div>
          )}

          {activeSection === 'units' && (
            <AdminWorkloadPanel
              workloads={workloads}
              onInspectUnitQueue={(unit) => {
                setAuthorityFilter(unit);
                setStatusFilter('All');
                setActiveSection('queue');
              }}
            />
          )}

          {activeSection === 'reports' && (
            <AdminReportsPanel
              allComplaints={complaints}
              filteredComplaints={filteredComplaints}
            />
          )}

          {activeSection === 'queue' && (
            <>
              {/* Summary Stats & Recharts Status Breakdown Widget */}
              <ComplaintSummaryWidget
                metrics={metrics}
                chartData={chartData}
                loading={loading}
              />

              {/* Filter & Search Bar */}
              <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                  <div
                    role="group"
                    aria-label="Filter complaints by status"
                    className="flex flex-wrap items-center gap-1 rounded-md bg-slate-100 p-1"
                  >
                    {STATUS_FILTER_TABS.map((status) => {
                      const active = statusFilter === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setStatusFilter(status)}
                          className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {status}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative flex-1 xl:max-w-xs">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      aria-label="Search complaints"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search number, resident, village..."
                      className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                  <select
                    aria-label="Filter by village"
                    value={villageFilter}
                    onChange={(e) => setVillageFilter(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
                  >
                    {villages.map((v) => (
                      <option key={v} value={v}>
                        {v === 'All' ? 'All Villages' : v}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
                  >
                    <option value="All">All Categories</option>
                    {COMPLAINT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by assigned authority"
                    value={authorityFilter}
                    onChange={(e) => setAuthorityFilter(e.target.value)}
                    className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
                  >
                    <option value="All">All Authority Units</option>
                    {AUTHORITY_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>

                  {(statusFilter !== 'All' ||
                    villageFilter !== 'All' ||
                    categoryFilter !== 'All' ||
                    authorityFilter !== 'All' ||
                    searchQuery.trim() !== '') && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('All');
                        setVillageFilter('All');
                        setCategoryFilter('All');
                        setAuthorityFilter('All');
                        setSearchQuery('');
                      }}
                      className="text-xs font-medium text-sky-800 hover:underline whitespace-nowrap"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
              </div>

              {/* Bulk Selection Dispatch Bar (Admin role only) */}
              {canBulkUpdate && (selectedIds.length > 0 || bulkFeedback) && (
                <form
                  onSubmit={handleBulkApply}
                  data-testid="bulk-dispatch-bar"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-xs font-semibold text-sky-900 tabular-nums">
                      {selectedIds.length} selected
                    </span>

                    <select
                      aria-label="Bulk update status"
                      value={bulkStatus}
                      onChange={(e) => setBulkStatus(e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      <option value="">Status: No change</option>
                      {COMPLAINT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          Set status: {s}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Bulk assign authority unit"
                      value={bulkAuthority}
                      onChange={(e) => setBulkAuthority(e.target.value)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      <option value="">Unit: No change</option>
                      {AUTHORITY_UNITS.map((unit) => (
                        <option key={unit} value={unit}>
                          Assign: {unit}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {bulkFeedback && (
                      <span
                        role="status"
                        className={`text-xs font-medium ${
                          bulkFeedback.type === 'error' ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {bulkFeedback.message}
                      </span>
                    )}
                    {selectedIds.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIds([]);
                            setBulkFeedback(null);
                          }}
                          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          Clear
                        </button>
                        <button
                          type="submit"
                          disabled={bulkSubmitting}
                          className="rounded-md bg-sky-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-900 disabled:opacity-60 whitespace-nowrap"
                        >
                          {bulkSubmitting ? 'Applying...' : 'Apply Selection'}
                        </button>
                      </>
                    )}
                  </div>
                </form>
              )}

              {/* Main Split: High-Density Table + Inspector Drawer */}
              <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
                <div
                  className={`overflow-hidden rounded-lg border border-slate-200 bg-white ${
                    selectedComplaint ? 'xl:col-span-8' : 'xl:col-span-12'
                  }`}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                          {canBulkUpdate && (
                            <th className="w-10 px-3 py-3">
                              <input
                                type="checkbox"
                                aria-label="Select all visible complaints"
                                checked={allFilteredSelected}
                                onChange={toggleSelectAllFiltered}
                                className="h-4 w-4 rounded border-slate-300 text-sky-800 focus:ring-sky-700"
                              />
                            </th>
                          )}
                          <th className="px-3 py-3">Complaint</th>
                          <th className="px-3 py-3">Resident &amp; Village</th>
                          <th className="px-3 py-3">Category</th>
                          <th className="px-3 py-3">Status</th>
                          <th
                            className={`px-3 py-3 ${selectedComplaint ? 'hidden 2xl:table-cell' : ''}`}
                          >
                            Assigned Authority
                          </th>
                          <th className="px-3 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {loading && complaints.length === 0 ? (
                          Array.from({ length: 4 }).map((_, idx) => (
                            <tr key={idx} className="h-11">
                              <td colSpan={canBulkUpdate ? 7 : 6} className="px-4 py-2">
                                <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
                              </td>
                            </tr>
                          ))
                        ) : filteredComplaints.length === 0 ? (
                          <tr>
                            <td
                              colSpan={canBulkUpdate ? 7 : 6}
                              className="px-4 py-10 text-center text-sm text-slate-500"
                            >
                              No complaints match the current filter criteria.
                            </td>
                          </tr>
                        ) : (
                          filteredComplaints.map((item) => {
                            const isSelectedRow = item.id === selectedId;
                            const isChecked = selectedIds.includes(item.id);
                            return (
                              <tr
                                key={item.id}
                                className={`transition-colors ${
                                  isSelectedRow
                                    ? 'bg-sky-50/70'
                                    : isChecked
                                      ? 'bg-slate-50'
                                      : 'hover:bg-slate-50'
                                }`}
                              >
                                {canBulkUpdate && (
                                  <td className="px-3 py-2.5">
                                    <input
                                      type="checkbox"
                                      aria-label={`Select ${item.complaint_number}`}
                                      checked={isChecked}
                                      onChange={() => toggleRowSelection(item.id)}
                                      className="h-4 w-4 rounded border-slate-300 text-sky-800 focus:ring-sky-700"
                                    />
                                  </td>
                                )}
                                <td className="px-3 py-2.5 whitespace-nowrap">
                                  <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                                    {item.complaint_number}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                                    {new Date(item.created_at).toLocaleDateString()}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5">
                                  <div className="font-medium text-slate-900">
                                    {item.resident_name}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    {item.village} · <span className="font-mono">{item.phone}</span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-slate-700">
                                  {item.complaint_type}
                                </td>
                                <td className="px-3 py-2.5 whitespace-nowrap">
                                  <StatusIndicator status={item.status} />
                                </td>
                                <td
                                  className={`px-3 py-2.5 text-xs text-slate-600 ${
                                    selectedComplaint ? 'hidden 2xl:table-cell' : ''
                                  }`}
                                >
                                  {item.assigned_authority || 'Unassigned'}
                                </td>
                                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    aria-label={`Manage ${item.complaint_number}`}
                                    onClick={() => handleSelectRow(item)}
                                    className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:text-sky-900"
                                  >
                                    Manage
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Selected Complaint Inspector */}
                {selectedComplaint && (
                  <div
                    data-testid="complaint-editor-panel"
                    className="rounded-lg border border-slate-200 bg-white p-6 xl:col-span-4"
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {selectedComplaint.complaint_number}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {selectedComplaint.resident_name} · {selectedComplaint.village}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedId(null)}
                        className="text-xs font-medium text-slate-500 hover:text-slate-900"
                      >
                        Close
                      </button>
                    </div>

                    <div className="mt-4 space-y-3 text-sm">
                      <div>
                        <p className="text-xs font-medium text-slate-500">Category</p>
                        <p className="mt-0.5 font-medium text-slate-900">
                          {selectedComplaint.complaint_type}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-500">Contact Phone</p>
                        <p className="mt-0.5 font-mono text-slate-900 tabular-nums">
                          {selectedComplaint.phone}
                        </p>
                      </div>
                      {(selectedComplaint.address ||
                        (typeof selectedComplaint.latitude === 'number' &&
                          typeof selectedComplaint.longitude === 'number')) && (
                        <div>
                          <p className="text-xs font-medium text-slate-500">Pinned Location</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
                            {selectedComplaint.address || 'Map Pin'}
                            {typeof selectedComplaint.latitude === 'number' &&
                              typeof selectedComplaint.longitude === 'number' && (
                                <span className="ml-1 font-mono text-slate-500 tabular-nums">
                                  ({selectedComplaint.latitude.toFixed(5)},{' '}
                                  {selectedComplaint.longitude.toFixed(5)})
                                </span>
                              )}
                          </p>
                        </div>
                      )}
                      <div>
                        <p className="text-xs font-medium text-slate-500">Description</p>
                        <p className="mt-0.5 leading-relaxed text-slate-700">
                          {selectedComplaint.description}
                        </p>
                      </div>
                      {selectedComplaint.voice_transcript && (
                        <div>
                          <p className="text-xs font-medium text-slate-500">
                            Original {selectedComplaint.original_language || 'Hindi'} Transcript (
                            {selectedComplaint.input_method || 'voice'})
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
                            {selectedComplaint.voice_transcript}
                          </p>
                        </div>
                      )}
                    </div>

                    <form
                      onSubmit={handleSaveUpdate}
                      className="mt-6 space-y-4 border-t border-slate-100 pt-5"
                    >
                      <div>
                        <label
                          htmlFor="edit-status"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Update Status
                        </label>
                        <select
                          id="edit-status"
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value)}
                          className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                        >
                          {COMPLAINT_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="edit-authority"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Assign Field Authority
                        </label>
                        <select
                          id="edit-authority"
                          value={editAuthority}
                          onChange={(e) => setEditAuthority(e.target.value)}
                          className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                        >
                          {AUTHORITY_UNITS.map((unit) => (
                            <option key={unit} value={unit}>
                              {unit}
                            </option>
                          ))}
                        </select>
                      </div>

                      {saveFeedback && (
                        <p className="text-xs font-medium text-emerald-700">{saveFeedback}</p>
                      )}

                      <button
                        type="submit"
                        disabled={savingUpdate}
                        className="inline-flex min-h-[40px] w-full items-center justify-center rounded-md bg-sky-800 px-4 py-2 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-900 disabled:opacity-60"
                      >
                        {savingUpdate ? 'Saving Changes...' : 'Save Dispatch Update'}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
