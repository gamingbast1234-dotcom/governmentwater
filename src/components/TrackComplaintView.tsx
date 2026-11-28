import { Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { TrackedComplaint } from '../types/complaint.ts';
import { getStatusStepIndex } from '../utils/complaints.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

interface TrackComplaintViewProps {
  initialComplaintNumber?: string;
  recentNumbers: string[];
}

const TIMELINE_STEPS = [
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Resolved',
] as const;

const SAMPLE_NUMBERS = [
  'GW-20261126-4108',
  'GW-20261126-2914',
  'GW-20261125-7731',
];

export function TrackComplaintView({
  initialComplaintNumber = '',
  recentNumbers,
}: TrackComplaintViewProps) {
  const [query, setQuery] = useState(initialComplaintNumber);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<TrackedComplaint | null>(null);

  const performLookup = async (complaintNumber: string) => {
    const trimmed = complaintNumber.trim();
    if (!trimmed) {
      setError('Enter a complaint number such as GW-20261126-4108.');
      setTracked(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/complaints/track?number=${encodeURIComponent(trimmed)}`,
      );
      const payload = (await response.json()) as {
        complaint?: TrackedComplaint;
        error?: string;
      };

      if (!response.ok || !payload.complaint) {
        setTracked(null);
        setError(payload.error || `No complaint found matching "${trimmed}".`);
        return;
      }

      setTracked(payload.complaint);
    } catch {
      setTracked(null);
      setError('Unable to reach complaint tracking service. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialComplaintNumber) {
      setQuery(initialComplaintNumber);
      void performLookup(initialComplaintNumber);
    }
  }, [initialComplaintNumber]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void performLookup(query);
  };

  const quickNumbers = Array.from(new Set([...recentNumbers, ...SAMPLE_NUMBERS])).slice(0, 4);
  const activeStepIndex = tracked ? getStatusStepIndex(tracked.status) : 0;

  return (
    <section aria-labelledby="track-heading" className="space-y-8">
      <div className="max-w-2xl space-y-2">
        <p className="text-xs font-medium text-sky-800">
          Public Grievance Status Lookup
        </p>
        <h1
          id="track-heading"
          className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]"
        >
          Track Your Water Complaint
        </h1>
        <p className="text-base leading-relaxed text-slate-600">
          Enter your issued complaint number to inspect current review stage, assigned
          engineering unit, and field resolution updates.
        </p>
      </div>

      {/* Search Bar Card */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="track-complaint-number"
              className="block text-sm font-medium text-slate-800"
            >
              Complaint Reference Number
            </label>
            <input
              id="track-complaint-number"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g., GW-20261126-4108"
              className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-700/20"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md bg-sky-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-sky-900 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{loading ? 'Searching...' : 'Track Complaint'}</span>
          </button>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>Quick lookup:</span>
          {quickNumbers.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => {
                setQuery(num);
                void performLookup(num);
              }}
              className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-medium text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-900 whitespace-nowrap shrink-0"
            >
              {num}
            </button>
          ))}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
          <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-72 animate-pulse rounded bg-slate-100" />
          <div className="h-20 w-full animate-pulse rounded bg-slate-100" />
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {/* Empty Initial State */}
      {!loading && !error && !tracked && (
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            No complaint selected yet
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Enter a complaint reference number above or pick one of the quick lookup references.
          </p>
        </div>
      )}

      {/* Tracked Result */}
      {!loading && tracked && (
        <div
          data-testid="tracked-complaint-result"
          className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                {tracked.complaint_number}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{tracked.village}</span>
                <span aria-hidden="true">·</span>
                <span>{tracked.complaint_type}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  Filed {new Date(tracked.created_at).toLocaleDateString()}
                </span>
              </div>
            </div>
            <StatusIndicator status={tracked.status} />
          </div>

          {/* 5-Stage Progress Stepper */}
          <div className="py-6">
            <h2 className="text-xs font-semibold text-slate-600">
              Resolution Progress
            </h2>
            <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5">
              {TIMELINE_STEPS.map((step, index) => {
                const completed = index <= activeStepIndex;
                const isCurrent = index === activeStepIndex;
                return (
                  <li
                    key={step}
                    className={`rounded-md border px-3.5 py-3 text-sm ${
                      isCurrent
                        ? 'border-sky-700 bg-sky-50/70 text-sky-950'
                        : completed
                          ? 'border-emerald-200 bg-emerald-50/40 text-emerald-900'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <p className="font-mono text-xs tabular-nums">
                      0{index + 1}
                    </p>
                    <p className="mt-0.5 font-medium">{step}</p>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Structured Details */}
          <dl className="grid grid-cols-1 gap-x-8 gap-y-4 border-t border-slate-100 pt-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Resident Name</dt>
              <dd className="mt-1 font-medium text-slate-900">{tracked.resident_name}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Verified Contact (Masked)</dt>
              <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                {tracked.masked_phone}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Assigned Authority Unit</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {tracked.assigned_authority || 'Unassigned'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Village / Ward</dt>
              <dd className="mt-1 font-medium text-slate-900">{tracked.village}</dd>
            </div>
            {(tracked.address || (tracked.latitude !== null && tracked.longitude !== null)) && (
              <div className="sm:col-span-2">
                <dt className="text-slate-500">Pinned Location</dt>
                <dd className="mt-1 text-slate-800">
                  {tracked.address ? <span>{tracked.address}</span> : null}
                  {tracked.latitude !== null && tracked.longitude !== null && (
                    <span className="ml-2 font-mono text-xs text-slate-500 tabular-nums">
                      ({tracked.latitude.toFixed(5)}, {tracked.longitude.toFixed(5)})
                    </span>
                  )}
                </dd>
              </div>
            )}
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Grievance Description</dt>
              <dd className="mt-1 leading-relaxed text-slate-800">{tracked.description}</dd>
            </div>
            {tracked.voice_transcript && (
              <div className="sm:col-span-2 rounded-md border border-slate-200 bg-slate-50 p-3.5">
                <dt className="text-xs font-medium text-slate-600">
                  Original {tracked.original_language || 'Hindi'} Transcript (
                  {tracked.input_method || 'voice'})
                </dt>
                <dd className="mt-1 text-sm text-slate-900">{tracked.voice_transcript}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </section>
  );
}
