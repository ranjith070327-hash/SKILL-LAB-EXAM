import { useMemo, useState } from 'react';
import {
  Search,
  ArrowUpDown,
  Eye,
  Trash2,
  FileSpreadsheet,
  FileJson,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
} from 'lucide-react';
import type { InvoiceRecord } from '../types/invoice';
import { deleteInvoice, triggerDownload } from '../lib/api';
import { formatMoney, formatStatusLabel } from '../lib/format';

interface HistoryViewProps {
  invoices: InvoiceRecord[];
  loading: boolean;
  onSelectInvoice: (record: InvoiceRecord) => void;
  onDeleted: (id: string) => void;
  onNavigateUpload: () => void;
  onToast: (type: 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

type SortKey = 'created_at' | 'invoice_date' | 'total' | 'vendor';

export function HistoryView({
  invoices,
  loading,
  onSelectInvoice,
  onDeleted,
  onNavigateUpload,
  onToast,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'VALIDATED' | 'REVIEW_REQUIRED' | 'MISMATCH_DETECTED'>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'REAL' | 'SAMPLE'>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices
      .filter((rec) => {
        if (statusFilter !== 'ALL' && rec.validation_status !== statusFilter) return false;
        if (sourceFilter === 'REAL' && rec.source_type === 'SAMPLE') return false;
        if (sourceFilter === 'SAMPLE' && rec.source_type !== 'SAMPLE') return false;
        if (!q) return true;
        return (
          (rec.invoice_data.vendor_name || '').toLowerCase().includes(q) ||
          (rec.invoice_data.invoice_number || '').toLowerCase().includes(q) ||
          (rec.original_filename || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortBy === 'created_at') {
          cmp = a.created_at.localeCompare(b.created_at);
        } else if (sortBy === 'invoice_date') {
          cmp = (a.invoice_data.invoice_date || '').localeCompare(b.invoice_data.invoice_date || '');
        } else if (sortBy === 'total') {
          cmp = (a.invoice_data.total ?? 0) - (b.invoice_data.total ?? 0);
        } else if (sortBy === 'vendor') {
          cmp = (a.invoice_data.vendor_name || '').localeCompare(b.invoice_data.vendor_name || '');
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [invoices, search, statusFilter, sourceFilter, sortBy, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('desc');
    }
  }

  async function handleConfirmDelete(id: string) {
    setDeletingId(id);
    try {
      await deleteInvoice(id);
      setConfirmDeleteId(null);
      onDeleted(id);
      onToast('success', 'Invoice Deleted', 'Record removed from SQLite database.');
    } catch (err: unknown) {
      onToast('error', 'Delete Failed', err instanceof Error ? err.message : 'Unable to delete record.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vendor, invoice #, filename..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#171923] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
            />
          </div>

          {/* Interactive Status Filter Tabs */}
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
            {(
              [
                ['ALL', 'All'],
                ['VALIDATED', 'Validated'],
                ['REVIEW_REQUIRED', 'Review'],
                ['MISMATCH_DETECTED', 'Mismatch'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === val
                    ? 'bg-white dark:bg-[#111827] text-[#171923] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#171923] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
            {(
              [
                ['ALL', 'All Sources'],
                ['REAL', 'Uploaded / Text'],
                ['SAMPLE', 'Sample Runs'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSourceFilter(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sourceFilter === val
                    ? 'bg-white dark:bg-[#111827] text-[#171923] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#171923] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={invoices.length === 0}
          onClick={() =>
            triggerDownload('/api/invoices/export/all-csv', 'invoiceiq_all_invoices.csv')
              .then(() => onToast('success', 'Exported All Invoices CSV'))
              .catch((e) => onToast('error', 'Export Failed', String(e)))
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap self-start lg:self-auto"
        >
          <Download className="w-3.5 h-3.5 text-[#14B8A6]" />
          Export All CSV
        </button>
      </div>

      {/* Records Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm font-medium text-[#171923] dark:text-slate-200">
              {invoices.length === 0
                ? 'No invoices persisted in SQLite yet'
                : 'No invoices match your search or filter criteria'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {invoices.length === 0
                ? 'Upload an invoice or process a sample invoice to build your history.'
                : 'Clear filters or search with a different invoice number or vendor name.'}
            </p>
            {invoices.length === 0 && (
              <button
                type="button"
                onClick={onNavigateUpload}
                className="mt-4 px-4 py-2 rounded-lg bg-[#5145E5] hover:bg-[#4338CA] text-white text-xs font-medium cursor-pointer"
              >
                Upload Invoice
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40">
                  <th className="py-3 px-5">Invoice #</th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('vendor')}
                      className="inline-flex items-center gap-1 hover:text-[#171923] dark:hover:text-white cursor-pointer"
                    >
                      Vendor <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('invoice_date')}
                      className="inline-flex items-center gap-1 hover:text-[#171923] dark:hover:text-white cursor-pointer"
                    >
                      Date <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('total')}
                      className="inline-flex items-center gap-1 hover:text-[#171923] dark:hover:text-white cursor-pointer ml-auto"
                    >
                      Total <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Extraction</th>
                  <th className="py-3 px-4">Validation</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filtered.map((rec) => {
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
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-5 font-mono tabular-nums text-xs font-medium text-[#171923] dark:text-slate-100">
                        {rec.invoice_data.invoice_number || 'Missing #'}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-sm font-medium text-[#171923] dark:text-slate-200">
                          {rec.invoice_data.vendor_name || 'Unknown Vendor'}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {rec.source_type === 'SAMPLE'
                            ? `Sample · ${rec.sample_id}`
                            : rec.original_filename || 'Pasted Text'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                        {rec.invoice_data.invoice_date || '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-sm font-medium text-right text-[#171923] dark:text-slate-100">
                        {formatMoney(rec.invoice_data.total, rec.invoice_data.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {rec.extraction_status === 'EXTRACTED' ? 'Extracted' : 'Failed'}
                        {rec.accuracy_report && (
                          <span className="font-mono tabular-nums text-[#5145E5] dark:text-indigo-400">
                            {' '}· {rec.accuracy_report.accuracy_percentage.toFixed(0)}%
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusColor}`}>
                          <StatusIcon className="w-3.5 h-3.5" />
                          {formatStatusLabel(rec.validation_status)}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {confirmDeleteId === rec.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === rec.id}
                              onClick={() => handleConfirmDelete(rec.id)}
                              className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer"
                            >
                              {deletingId === rec.id ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="Review & Edit"
                              onClick={() => onSelectInvoice(rec)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-[#5145E5] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Export Summary CSV"
                              onClick={() =>
                                triggerDownload(`/api/invoices/${rec.id}/export/csv`, 'invoice.csv')
                                  .then(() => onToast('success', 'CSV Exported'))
                                  .catch((e) => onToast('error', 'Export Failed', String(e)))
                              }
                              className="p-1.5 rounded-md text-slate-500 hover:text-[#14B8A6] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <FileSpreadsheet className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Export JSON"
                              onClick={() =>
                                triggerDownload(`/api/invoices/${rec.id}/export/json`, 'invoice.json')
                                  .then(() => onToast('success', 'JSON Exported'))
                                  .catch((e) => onToast('error', 'Export Failed', String(e)))
                              }
                              className="p-1.5 rounded-md text-slate-500 hover:text-[#5145E5] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <FileJson className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Delete Record"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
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
