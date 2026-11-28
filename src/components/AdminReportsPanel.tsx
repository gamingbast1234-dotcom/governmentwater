import { Download } from 'lucide-react';
import { useMemo } from 'react';
import type { ComplaintRecord } from '../types/complaint.ts';
import { buildComplaintsCsv } from '../utils/complaints.ts';

interface AdminReportsPanelProps {
  allComplaints: ComplaintRecord[];
  filteredComplaints: ComplaintRecord[];
}

function triggerCsvDownload(filename: string, csvText: string) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function AdminReportsPanel({
  allComplaints,
  filteredComplaints,
}: AdminReportsPanelProps) {
  const coverage = useMemo(() => {
    const total = allComplaints.length;
    const geocoded = allComplaints.filter(
      (c) => typeof c.latitude === 'number' && typeof c.longitude === 'number',
    ).length;
    const voice = allComplaints.filter((c) => c.input_method === 'voice').length;
    const translated = allComplaints.filter(
      (c) => Boolean(c.translated_description && c.translated_description.trim().length > 0),
    ).length;
    const unassigned = allComplaints.filter(
      (c) => !c.assigned_authority || c.assigned_authority === 'Unassigned',
    ).length;

    const byCategoryMap = new Map<string, number>();
    for (const item of allComplaints) {
      byCategoryMap.set(
        item.complaint_type,
        (byCategoryMap.get(item.complaint_type) || 0) + 1,
      );
    }

    const categories = Array.from(byCategoryMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    return { total, geocoded, voice, translated, unassigned, categories };
  }, [allComplaints]);

  const dateStamp = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Registry Export &amp; Intake Audit
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Download sanitized CSV snapshots for district review or inspect voice and map intake coverage.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={filteredComplaints.length === 0}
              onClick={() =>
                triggerCsvDownload(
                  `governmentwater-filtered-${dateStamp}.csv`,
                  buildComplaintsCsv(filteredComplaints),
                )
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Filtered ({filteredComplaints.length})</span>
            </button>

            <button
              type="button"
              disabled={allComplaints.length === 0}
              onClick={() =>
                triggerCsvDownload(
                  `governmentwater-all-${dateStamp}.csv`,
                  buildComplaintsCsv(allComplaints),
                )
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-sky-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-900 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export All Registry ({allComplaints.length})</span>
            </button>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border border-slate-200 p-4">
            <dt className="text-xs font-medium text-slate-500">Unassigned Backlog</dt>
            <dd className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">
              {coverage.unassigned}
            </dd>
          </div>
          <div className="rounded-md border border-slate-200 p-4">
            <dt className="text-xs font-medium text-slate-500">Mapped with GPS / Pin</dt>
            <dd className="mt-1.5 font-mono text-2xl font-bold text-sky-800 tabular-nums">
              {coverage.geocoded}
            </dd>
          </div>
          <div className="rounded-md border border-slate-200 p-4">
            <dt className="text-xs font-medium text-slate-500">Voice Submissions</dt>
            <dd className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {coverage.voice}
            </dd>
          </div>
          <div className="rounded-md border border-slate-200 p-4">
            <dt className="text-xs font-medium text-slate-500">AI Translated Records</dt>
            <dd className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {coverage.translated}
            </dd>
          </div>
        </dl>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h3 className="text-sm font-semibold text-slate-900">
          Complaint Volume by Category
        </h3>
        {coverage.categories.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No complaints recorded yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5 text-right">Count</th>
                  <th className="px-4 py-2.5 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {coverage.categories.map((row) => {
                  const pct =
                    coverage.total === 0
                      ? 0
                      : Math.round((row.count / coverage.total) * 100);
                  return (
                    <tr key={row.category} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {row.category}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-900 tabular-nums">
                        {row.count}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
