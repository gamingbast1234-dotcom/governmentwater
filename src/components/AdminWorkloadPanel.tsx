import { ArrowRight } from 'lucide-react';
import type { AuthorityWorkloadRow } from '../utils/complaints.ts';

interface AdminWorkloadPanelProps {
  workloads: AuthorityWorkloadRow[];
  onInspectUnitQueue: (unit: string) => void;
}

export function AdminWorkloadPanel({
  workloads,
  onInspectUnitQueue,
}: AdminWorkloadPanelProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Field Unit Allocation &amp; Workload
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Live grievance distribution across district maintenance teams and unassigned backlog.
            </p>
          </div>
          <p className="font-mono text-xs text-slate-500 tabular-nums">
            {workloads.length} active units tracked
          </p>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Authority Unit</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Pending</th>
                <th className="px-4 py-3 text-right">In Progress</th>
                <th className="px-4 py-3 text-right">Resolved</th>
                <th className="px-4 py-3 text-right">Completion</th>
                <th className="px-4 py-3 text-right">Queue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workloads.map((row) => (
                <tr key={row.unit} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {row.unit}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-900 tabular-nums">
                    {row.total}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-amber-700 tabular-nums">
                    {row.pending}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-sky-800 tabular-nums">
                    {row.inProgress}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">
                    {row.resolved}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                    {row.resolvedPercentage}%
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onInspectUnitQueue(row.unit)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:text-sky-900 whitespace-nowrap"
                    >
                      <span>View Queue</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
