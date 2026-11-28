import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ComplaintMetrics, StatusChartDatum } from '../utils/complaints.ts';

interface ComplaintSummaryWidgetProps {
  metrics: ComplaintMetrics;
  chartData: StatusChartDatum[];
  loading?: boolean;
}

export function ComplaintSummaryWidget({
  metrics,
  chartData,
  loading = false,
}: ComplaintSummaryWidgetProps) {
  return (
    <div
      data-testid="complaint-summary-widget"
      className="rounded-lg border border-slate-200 bg-white"
    >
      {/* Top Row: Total, Status Counts, and Percentage Resolved */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Complaints</p>
          <p
            data-testid="summary-total"
            className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums"
          >
            {metrics.total}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Pending</p>
          <p
            data-testid="summary-pending"
            className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums"
          >
            {metrics.pending}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">In Progress</p>
          <p
            data-testid="summary-in-progress"
            className="mt-1.5 font-mono text-2xl font-bold text-sky-800 tabular-nums"
          >
            {metrics.inProgress}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Resolved</p>
          <p
            data-testid="summary-resolved"
            className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums"
          >
            {metrics.resolved}
          </p>
        </div>
        <div className="col-span-2 p-5 sm:col-span-1">
          <p className="text-xs font-medium text-slate-500">Resolved Rate</p>
          <p
            data-testid="summary-resolved-percentage"
            className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums"
          >
            {metrics.resolvedPercentage}%
          </p>
        </div>
      </div>

      {/* Recharts Status Distribution Bar Chart */}
      <div className="border-t border-slate-200 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Complaints by Resolution Stage
            </h2>
            <p className="text-xs text-slate-500">
              Live status distribution across pending, active dispatch, and resolved cases
            </p>
          </div>
          <p className="font-mono text-xs font-medium text-slate-600 tabular-nums">
            {metrics.resolved} of {metrics.total} resolved ({metrics.resolvedPercentage}%)
          </p>
        </div>

        <div className="mt-3 h-44 w-full" data-testid="summary-recharts-container">
          {loading && metrics.total === 0 ? (
            <div className="h-full w-full animate-pulse rounded bg-slate-100" />
          ) : metrics.total === 0 ? (
            <div className="flex h-full items-center justify-center rounded border border-dashed border-slate-200 text-xs text-slate-500">
              No complaint records available to chart yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 6, right: 24, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#64748B' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={92}
                  tick={{ fontSize: 12, fill: '#0F172A', fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F8FAFC' }}
                  contentStyle={{
                    borderRadius: '6px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                    boxShadow: 'none',
                  }}
                  formatter={(value) => [`${value ?? 0} complaints`, 'Count']}
                />
                <Bar dataKey="count" barSize={22} radius={[0, 4, 4, 0]}>
                  {chartData.map((entry) => (
                    <Cell key={entry.key} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
