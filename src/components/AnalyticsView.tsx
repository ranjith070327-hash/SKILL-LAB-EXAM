import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import type { AnalyticsSummary } from '../types/invoice';
import { formatDuration } from '../lib/format';

interface AnalyticsViewProps {
  analytics: AnalyticsSummary | null;
  loading: boolean;
  isDark: boolean;
  onNavigateSamples: () => void;
}

const STATUS_COLORS: Record<string, string> = {
  VALIDATED: '#16A34A',
  REVIEW_REQUIRED: '#D97706',
  MISMATCH_DETECTED: '#DC2626',
};

export function AnalyticsView({
  analytics,
  loading,
  isDark,
  onNavigateSamples,
}: AnalyticsViewProps) {
  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const axisTick = isDark ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
    border: `1px solid ${isDark ? '#1E293B' : '#E2E8F0'}`,
    borderRadius: '10px',
    fontSize: '12px',
    color: isDark ? '#F1F5F9' : '#171923',
  };

  if (loading || !analytics) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-72 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800" />
          <div className="h-72 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800" />
        </div>
      </div>
    );
  }

  const hasRecords = analytics.total_invoices > 0;
  const hasAccuracyData = analytics.extraction_accuracy.evaluated_samples > 0;

  return (
    <div className="space-y-6">
      {/* 6 Core Analytics Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Processed</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#171923] dark:text-white">
            {analytics.total_invoices}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Validated</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {analytics.validated_count}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Mismatches</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-red-600 dark:text-red-400">
            {analytics.mismatch_count}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Missing Fields</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {analytics.missing_fields_count}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Extraction Accuracy</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#5145E5] dark:text-indigo-400">
            {analytics.extraction_accuracy.overall_percentage !== null
              ? `${analytics.extraction_accuracy.overall_percentage.toFixed(1)}%`
              : 'N/A'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg Latency</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#171923] dark:text-white">
            {formatDuration(analytics.avg_processing_time_ms)}
          </p>
        </div>
      </div>

      {/* Explicit Distinction Banner: Extraction Accuracy vs Validation Accuracy */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
          <p className="font-semibold text-[#171923] dark:text-slate-100">
            Extraction Accuracy vs. Financial Validation Rate
          </p>
          <p>
            <strong>Extraction Accuracy</strong> (
            <span className="font-mono tabular-nums text-[#5145E5] dark:text-indigo-400">
              {analytics.extraction_accuracy.overall_percentage !== null
                ? `${analytics.extraction_accuracy.overall_percentage.toFixed(1)}%`
                : 'Not yet evaluated'}
            </span>
            ) measures exact field matches against ground-truth sample PDFs using{' '}
            <span className="font-mono">Correctly extracted fields / Total expected fields × 100</span>.{' '}
            <strong>Validation Pass Rate</strong> (
            <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {analytics.validation_rate_percentage !== null
                ? `${analytics.validation_rate_percentage.toFixed(1)}%`
                : 'N/A'}
            </span>
            ) reflects how many invoices passed arithmetic and date rules. An erroneous sample invoice can achieve 100% extraction accuracy while correctly failing financial validation.
          </p>
        </div>
        {!hasAccuracyData && (
          <button
            type="button"
            onClick={onNavigateSamples}
            className="px-3.5 py-2 rounded-lg bg-[#5145E5] hover:bg-[#4338CA] text-white text-xs font-medium whitespace-nowrap cursor-pointer shrink-0"
          >
            Run Ground-Truth Samples
          </button>
        )}
      </div>

      {/* 4 Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Field-Level Extraction Accuracy */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
              Field-Level Extraction Accuracy
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Measured strictly against processed ground-truth sample invoices (never fabricated)
            </p>
          </div>
          {!hasAccuracyData ? (
            <div className="h-64 flex flex-col items-center justify-center text-center px-4">
              <BarChart3 className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-sm font-medium text-[#171923] dark:text-slate-200">
                No ground-truth samples evaluated yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                Process sample invoices in the Sample Invoices tab to calculate real accuracy across vendor, invoice number, date, line items, subtotal, tax, and total.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.extraction_accuracy.by_field}
                  margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: axisTick, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fill: axisTick, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [`${v}%`, 'Accuracy']} />
                  <Bar dataKey="accuracy" fill="#5145E5" radius={[6, 6, 0, 0]} barSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2. Error Categories Breakdown */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
              Validation Error & Warning Categories
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Frequency of issues caught by the independent rule engine
            </p>
          </div>
          {!hasRecords ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              Process invoices to see real rule-engine error frequencies.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.error_categories}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 20, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: axisTick, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="category" width={120} tick={{ fill: axisTick, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="count" name="Occurrences" fill="#14B8A6" radius={[0, 6, 6, 0]} barSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 3. Validation Status Distribution */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
              Validation Status Distribution
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Share of validated, review-required, and mismatch invoices
            </p>
          </div>
          {!hasRecords ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              No records in database yet.
            </div>
          ) : (
            <div className="h-64 w-full flex items-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.status_distribution.filter((d) => d.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {analytics.status_distribution
                      .filter((d) => d.value > 0)
                      .map((entry) => (
                        <Cell key={entry.key} fill={STATUS_COLORS[entry.key] || '#5145E5'} />
                      ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 4. Processing Activity Timeline */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
              Invoice Processing Activity
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Daily counts of processed vs. flagged invoices
            </p>
          </div>
          {!hasRecords ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              No processing activity recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={analytics.activity_series}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: axisTick, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: axisTick, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="processed" name="Total" stroke="#5145E5" fill="#5145E5" fillOpacity={0.14} strokeWidth={2} />
                  <Area type="monotone" dataKey="flagged" name="Flagged" stroke="#DC2626" fill="#DC2626" fillOpacity={0.12} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
