import {
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Upload,
  FileSpreadsheet,
  Info,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsSummary, InvoiceRecord } from '../types/invoice';
import { formatDuration, formatMoney, formatStatusLabel } from '../lib/format';

interface DashboardViewProps {
  analytics: AnalyticsSummary | null;
  recentInvoices: InvoiceRecord[];
  loading: boolean;
  isDark: boolean;
  onNavigate: (page: 'upload' | 'history' | 'samples' | 'analytics') => void;
  onSelectInvoice: (record: InvoiceRecord) => void;
}

const INITIAL_DEMO_ACTIVITY = [
  { date: 'Day 1', processed: 4, validated: 3, flagged: 1 },
  { date: 'Day 2', processed: 7, validated: 6, flagged: 1 },
  { date: 'Day 3', processed: 5, validated: 4, flagged: 1 },
  { date: 'Day 4', processed: 9, validated: 7, flagged: 2 },
  { date: 'Day 5', processed: 6, validated: 5, flagged: 1 },
  { date: 'Day 6', processed: 8, validated: 7, flagged: 1 },
];

const INITIAL_DEMO_STATUS = [
  { name: 'Validated', value: 10, color: '#16A34A' },
  { name: 'Review Required', value: 2, color: '#D97706' },
  { name: 'Mismatch Detected', value: 3, color: '#DC2626' },
];

export function DashboardView({
  analytics,
  recentInvoices,
  loading,
  isDark,
  onNavigate,
  onSelectInvoice,
}: DashboardViewProps) {
  const hasRealData = (analytics?.total_invoices ?? 0) > 0;

  const kpiTotal = hasRealData ? analytics!.total_invoices : 15;
  const kpiValidated = hasRealData ? analytics!.validated_count : 10;
  const kpiMismatches = hasRealData ? analytics!.mismatch_count : 3;
  const kpiAccuracy = hasRealData
    ? analytics!.extraction_accuracy.overall_percentage !== null
      ? `${analytics!.extraction_accuracy.overall_percentage.toFixed(1)}%`
      : 'No samples yet'
    : 'Demo Preview';

  const activityData = hasRealData
    ? analytics!.activity_series
    : INITIAL_DEMO_ACTIVITY;

  const statusData = hasRealData
    ? [
        { name: 'Validated', value: analytics!.validated_count, color: '#16A34A' },
        { name: 'Review Required', value: analytics!.review_required_count, color: '#D97706' },
        { name: 'Mismatch Detected', value: analytics!.mismatch_count, color: '#DC2626' },
      ]
    : INITIAL_DEMO_STATUS;

  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const axisTick = isDark ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
    border: `1px solid ${isDark ? '#1E293B' : '#E2E8F0'}`,
    borderRadius: '10px',
    fontSize: '12px',
    color: isDark ? '#F1F5F9' : '#171923',
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 h-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]" />
          <div className="h-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Demo Preview Notice when DB has no processed invoices yet */}
      {!hasRealData && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[#5145E5]/25 bg-[#5145E5]/[0.04] dark:bg-[#5145E5]/10 px-5 py-4">
          <div className="flex items-start gap-3">
            <Info className="w-4 h-4 text-[#5145E5] dark:text-indigo-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#171923] dark:text-slate-100">
                Showing Initial Dashboard Example Metrics
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                No invoices have been processed in SQLite yet. Upload an invoice or process any of the 15 generated sample invoices to compute live metrics.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('samples')}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              Test 15 Samples
            </button>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#5145E5] hover:bg-[#4338CA] text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Upload Invoice
            </button>
          </div>
        </div>
      )}

      {/* 4 Primary KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Invoices Processed
          </p>
          <p className="mt-2.5 text-3xl font-semibold tracking-tight font-mono tabular-nums text-[#171923] dark:text-white">
            {kpiTotal}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {hasRealData
              ? `${analytics!.real_invoices} uploaded · ${analytics!.sample_runs} sample runs`
              : 'Example preview · 15 samples ready'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Successfully Validated
          </p>
          <p className="mt-2.5 text-3xl font-semibold tracking-tight font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {kpiValidated}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {hasRealData && analytics!.validation_rate_percentage !== null
              ? `${analytics!.validation_rate_percentage}% passed all math & date rules`
              : 'Passed line-item, subtotal & total rules'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Mismatches Detected
          </p>
          <p className="mt-2.5 text-3xl font-semibold tracking-tight font-mono tabular-nums text-red-600 dark:text-red-400">
            {kpiMismatches}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {hasRealData
              ? `${analytics!.review_required_count} additional flagged for review`
              : 'Flagged by rule-based validator'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Average Extraction Accuracy
          </p>
          <p className="mt-2.5 text-3xl font-semibold tracking-tight font-mono tabular-nums text-[#5145E5] dark:text-indigo-400">
            {kpiAccuracy}
          </p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {hasRealData && analytics!.extraction_accuracy.evaluated_samples > 0
              ? `Measured on ${analytics!.extraction_accuracy.evaluated_samples} ground-truth sample(s)`
              : 'Run samples to measure field accuracy'}
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
                Invoice Processing Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {hasRealData
                  ? 'Daily volume of extracted invoices from SQLite history'
                  : 'Example activity series (replaces automatically upon first extraction)'}
              </p>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Processed · Validated
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="indigoFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#5145E5" stopOpacity={0.24} />
                    <stop offset="95%" stopColor="#5145E5" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="tealFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#14B8A6" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#14B8A6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis dataKey="date" tick={{ fill: axisTick, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: axisTick, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="processed"
                  name="Processed"
                  stroke="#5145E5"
                  strokeWidth={2}
                  fill="url(#indigoFill)"
                />
                <Area
                  type="monotone"
                  dataKey="validated"
                  name="Validated"
                  stroke="#14B8A6"
                  strokeWidth={2}
                  fill="url(#tealFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
              Validation Outcomes
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Independent rule-based audit breakdown
            </p>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: axisTick, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={112}
                  tick={{ fill: axisTick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="value" name="Invoices" radius={[0, 6, 6, 0]} barSize={22}>
                  {statusData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-auto pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Avg Processing Time</span>
            <span className="font-mono tabular-nums font-medium text-[#171923] dark:text-slate-200">
              {hasRealData ? formatDuration(analytics!.avg_processing_time_ms) : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Processing Summary + Recent Invoices Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
              Recent Processed Invoices
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any invoice to open the side-by-side audit and editing workspace
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#5145E5] dark:hover:text-indigo-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              View All History
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#5145E5] hover:bg-[#4338CA] text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Quick Upload
            </button>
          </div>
        </div>

        {recentInvoices.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FileSpreadsheet className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-sm font-medium text-[#171923] dark:text-slate-200">
              No processed invoices stored yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
              Upload a PDF/image invoice, paste invoice text, or run any of the 15 sample test documents to populate your audit ledger.
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#5145E5] hover:bg-[#4338CA] text-white transition-colors cursor-pointer"
              >
                Upload First Invoice
              </button>
              <button
                type="button"
                onClick={() => onNavigate('samples')}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Browse 15 Sample Invoices
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40">
                  <th className="py-3 px-5">Invoice #</th>
                  <th className="py-3 px-4">Vendor</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-5 text-right">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {recentInvoices.slice(0, 6).map((rec) => {
                  const statusColor =
                    rec.validation_status === 'VALIDATED'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : rec.validation_status === 'REVIEW_REQUIRED'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400';

                  const StatusIcon =
                    rec.validation_status === 'VALIDATED'
                      ? CheckCircle2
                      : rec.validation_status === 'REVIEW_REQUIRED'
                        ? AlertTriangle
                        : XCircle;

                  return (
                    <tr
                      key={rec.id}
                      onClick={() => onSelectInvoice(rec)}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5 font-mono tabular-nums text-xs font-medium text-[#171923] dark:text-slate-100">
                        {rec.invoice_data.invoice_number || 'Missing #'}
                      </td>
                      <td className="py-3.5 px-4 text-sm text-[#171923] dark:text-slate-200 font-medium">
                        {rec.invoice_data.vendor_name || 'Unknown Vendor'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400">
                        {rec.source_type === 'SAMPLE'
                          ? `Sample (${rec.sample_id})`
                          : rec.source_type === 'TEXT'
                            ? 'Pasted Text'
                            : 'Uploaded File'}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                        {rec.invoice_data.invoice_date || '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-sm font-medium text-right text-[#171923] dark:text-slate-100">
                        {formatMoney(rec.invoice_data.total, rec.invoice_data.currency)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusColor}`}>
                          <StatusIcon className="w-3.5 h-3.5" />
                          {formatStatusLabel(rec.validation_status)}
                        </span>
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
