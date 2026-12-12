import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  Save,
  RefreshCw,
  FileJson,
  FileSpreadsheet,
  Plus,
  Trash2,
  Loader2,
} from 'lucide-react';
import type { InvoiceData, InvoiceRecord, LineItem, ValidationResult } from '../types/invoice';
import {
  apiUrl,
  saveInvoiceChanges,
  triggerDownload,
  validateInvoiceData,
} from '../lib/api';
import {
  confidenceTier,
  formatDuration,
  formatFileSize,
  formatMoney,
} from '../lib/format';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface ReviewViewProps {
  record: InvoiceRecord;
  onBack: () => void;
  onRecordUpdated: (updated: InvoiceRecord) => void;
  onToast: (type: 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

export function ReviewView({
  record,
  onBack,
  onRecordUpdated,
  onToast,
}: ReviewViewProps) {
  const [draft, setDraft] = useState<InvoiceData>(() => structuredClone(record.invoice_data));
  const [validation, setValidation] = useState<ValidationResult>(record.validation_result);
  const [zoom, setZoom] = useState<number>(100);
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [docTab, setDocTab] = useState<'document' | 'text'>(
    record.has_file ? 'document' : 'text'
  );

  useEffect(() => {
    setDraft(structuredClone(record.invoice_data));
    setValidation(record.validation_result);
    setHasUnsaved(false);
    setDocTab(record.has_file ? 'document' : 'text');
  }, [record.id, record.updated_at]);

  function updateField<K extends keyof InvoiceData>(key: K, value: InvoiceData[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setHasUnsaved(true);
  }

  function parseNumericInput(raw: string): number | null {
    const trimmed = raw.trim();
    if (trimmed === '') return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  }

  function updateLineItem(idx: number, patch: Partial<LineItem>) {
    setDraft((prev) => {
      const next = [...prev.line_items];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, line_items: next };
    });
    setHasUnsaved(true);
  }

  function addLineItem() {
    setDraft((prev) => ({
      ...prev,
      line_items: [
        ...prev.line_items,
        { description: '', quantity: 1, unit_price: 0, amount: 0, confidence: 1.0 },
      ],
    }));
    setHasUnsaved(true);
  }

  function removeLineItem(idx: number) {
    setDraft((prev) => ({
      ...prev,
      line_items: prev.line_items.filter((_, i) => i !== idx),
    }));
    setHasUnsaved(true);
  }

  async function handleRevalidate() {
    setValidating(true);
    try {
      const res = await validateInvoiceData(draft);
      setValidation(res);
      if (res.status === 'VALIDATED') {
        onToast('success', 'Validation Passed', 'All line items, totals, dates, and required fields match.');
      } else if (res.status === 'MISMATCH_DETECTED') {
        onToast('error', 'Financial Mismatch Still Present', `${res.errors.length} error(s) found.`);
      } else {
        onToast('warning', 'Review Required', `${res.errors.length} error(s), ${res.warnings.length} warning(s).`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Validation request failed.';
      onToast('error', 'Revalidation Failed', msg);
    } finally {
      setValidating(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const updated = await saveInvoiceChanges(record.id, draft);
      setDraft(structuredClone(updated.invoice_data));
      setValidation(updated.validation_result);
      setHasUnsaved(false);
      onRecordUpdated(updated);
      onToast(
        updated.validation_status === 'VALIDATED' ? 'success' : 'warning',
        'Changes Saved & Revalidated',
        'Latest values persisted to SQLite and will be used in CSV/JSON exports.'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save changes.';
      onToast('error', 'Save Failed', msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleExport(kind: 'csv' | 'line_items' | 'json') {
    if (hasUnsaved) {
      onToast('warning', 'Unsaved Edits', 'Save your changes first so the export contains the latest values.');
      return;
    }
    try {
      if (kind === 'csv') {
        await triggerDownload(`/api/invoices/${record.id}/export/csv`, 'invoice_summary.csv');
        onToast('success', 'Summary CSV Exported');
      } else if (kind === 'line_items') {
        await triggerDownload(`/api/invoices/${record.id}/export/csv?type=line_items`, 'invoice_line_items.csv');
        onToast('success', 'Line Items CSV Exported');
      } else {
        await triggerDownload(`/api/invoices/${record.id}/export/json`, 'invoice.json');
        onToast('success', 'Structured JSON Exported');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      onToast('error', 'Export Failed', msg);
    }
  }

  const fileUrl = apiUrl(`/api/invoices/${encodeURIComponent(record.id)}/file`);
  const isPdf = record.mime_type === 'application/pdf' || record.sample_id !== null;
  const totalMismatchError = validation.errors.find((e) => e.code === 'TOTAL_MISMATCH');

  const bannerTheme =
    validation.status === 'VALIDATED'
      ? {
          wrap: 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30',
          title: 'text-emerald-800 dark:text-emerald-300',
          text: 'text-emerald-700 dark:text-emerald-400',
          Icon: CheckCircle2,
          heading: 'VALIDATED — ALL CHECKS PASSED',
        }
      : validation.status === 'REVIEW_REQUIRED'
        ? {
            wrap: 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30',
            title: 'text-amber-800 dark:text-amber-300',
            text: 'text-amber-700 dark:text-amber-400',
            Icon: AlertTriangle,
            heading: 'REVIEW REQUIRED — HUMAN VERIFICATION NEEDED',
          }
        : {
            wrap: 'border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/35',
            title: 'text-red-800 dark:text-red-300',
            text: 'text-red-700 dark:text-red-400',
            Icon: XCircle,
            heading: totalMismatchError ? 'TOTAL MISMATCH DETECTED' : 'FINANCIAL MISMATCH DETECTED',
          };

  const BannerIcon = bannerTheme.Icon;

  function renderConfidenceLabel(fieldKey: string) {
    const score = draft.field_confidence?.[fieldKey];
    if (score === undefined || score === null) return null;
    const tier = confidenceTier(score);
    return (
      <span className={`font-mono tabular-nums text-[11px] font-medium ${tier.colorClass}`}>
        {Math.round(score * 100)}% {tier.label}
      </span>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#171923] dark:text-white truncate">
              {draft.vendor_name || record.original_filename || 'Invoice Review'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {draft.invoice_number ? `Invoice ${draft.invoice_number}` : 'Missing Invoice #'} ·{' '}
              {record.source_type === 'SAMPLE' ? `Sample ${record.sample_id}` : record.source_type} ·{' '}
              Processed in {formatDuration(record.processing_time_ms)}
              {hasUnsaved ? ' · Unsaved edits' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={validating}
            onClick={handleRevalidate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${validating ? 'animate-spin' : ''}`} />
            Revalidate
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5145E5] hover:bg-[#4338CA] disabled:opacity-60 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Changes
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#14B8A6]" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('line_items')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
            Line Items CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('json')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5 text-[#5145E5]" />
            Export JSON
          </button>
        </div>
      </div>

      {/* Split-Screen Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Original Document / Pasted Text Preview */}
        <div className="xl:col-span-5 xl:sticky xl:top-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden flex flex-col">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              {record.has_file && record.original_text ? (
                <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => setDocTab('document')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                      docTab === 'document'
                        ? 'bg-white dark:bg-[#111827] text-[#171923] dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Original Document
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocTab('text')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                      docTab === 'text'
                        ? 'bg-white dark:bg-[#111827] text-[#171923] dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Source Text
                  </button>
                </div>
              ) : (
                <span className="text-xs font-semibold text-[#171923] dark:text-slate-100 truncate">
                  {record.has_file ? 'Original Document' : 'Original Pasted Text'}
                </span>
              )}
              {record.file_size && (
                <span className="text-xs text-slate-400 font-mono tabular-nums hidden sm:inline">
                  · {formatFileSize(record.file_size)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {docTab === 'document' && record.has_file && (
                <>
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setZoom((z) => Math.max(50, z - 20))}
                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 w-10 text-center">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setZoom((z) => Math.min(200, z + 20))}
                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Reset zoom"
                    onClick={() => setZoom(100)}
                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Download original"
                    onClick={() =>
                      triggerDownload(
                        `/api/invoices/${encodeURIComponent(record.id)}/file?download=1`,
                        record.original_filename || 'invoice.pdf'
                      ).catch((e) => onToast('error', 'Download Failed', String(e)))
                    }
                    className="p-1.5 rounded-md text-slate-500 hover:text-[#5145E5] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="bg-slate-100/80 dark:bg-slate-950/70 h-[680px] overflow-auto">
            {docTab === 'document' && record.has_file ? (
              isPdf ? (
                <PdfCanvasViewer url={fileUrl} zoom={zoom} />
              ) : (
                <div className="p-4 flex items-start justify-center min-h-full">
                  <img
                    src={fileUrl}
                    alt={record.original_filename || 'Original invoice'}
                    style={{ width: `${zoom}%`, maxWidth: 'none' }}
                    className="rounded shadow-sm"
                  />
                </div>
              )
            ) : (
              <pre className="p-5 text-xs font-mono leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                {record.original_text || 'No text content available.'}
              </pre>
            )}
          </div>
        </div>

        {/* RIGHT: Validation Audit + Editable Form */}
        <div className="xl:col-span-7 space-y-5">
          {/* Prominent Validation Results Banner */}
          <div className={`rounded-xl border p-5 ${bannerTheme.wrap}`}>
            <div className="flex items-start gap-3">
              <BannerIcon className={`w-5 h-5 shrink-0 mt-0.5 ${bannerTheme.title}`} />
              <div className="flex-1 min-w-0 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className={`text-sm font-bold tracking-tight ${bannerTheme.title}`}>
                    {bannerTheme.heading}
                  </h3>
                  <span className={`text-xs font-mono tabular-nums ${bannerTheme.text}`}>
                    Tolerance: ±{validation.tolerance.toFixed(2)} {draft.currency}
                  </span>
                </div>

                {/* Explicit Arithmetic Breakdown Box */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Subtotal</p>
                    <p className="font-mono tabular-nums font-semibold text-[#171923] dark:text-white mt-0.5">
                      {formatMoney(draft.subtotal, draft.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Tax / Discount</p>
                    <p className="font-mono tabular-nums font-semibold text-[#171923] dark:text-white mt-0.5">
                      +{formatMoney(draft.tax ?? 0, draft.currency)} / -{formatMoney(draft.discount ?? 0, draft.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Expected Total</p>
                    <p className="font-mono tabular-nums font-semibold text-[#171923] dark:text-white mt-0.5">
                      {formatMoney(validation.expected_total, draft.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Invoice Total</p>
                    <p
                      className={`font-mono tabular-nums font-semibold mt-0.5 ${
                        totalMismatchError
                          ? 'text-red-700 dark:text-red-300'
                          : 'text-[#171923] dark:text-white'
                      }`}
                    >
                      {formatMoney(validation.actual_total, draft.currency)}
                    </p>
                  </div>
                </div>

                {validation.errors.length > 0 && (
                  <ul className="space-y-1.5 pt-2 border-t border-black/5 dark:border-white/10">
                    {validation.errors.map((err, i) => (
                      <li key={`${err.code}-${i}`} className="text-xs font-medium text-red-700 dark:text-red-300">
                        • {err.message}
                      </li>
                    ))}
                  </ul>
                )}

                {validation.warnings.length > 0 && (
                  <ul className="space-y-1.5 pt-2 border-t border-black/5 dark:border-white/10">
                    {validation.warnings.map((warn, i) => (
                      <li key={`${warn.code}-${i}`} className="text-xs text-amber-800 dark:text-amber-300">
                        • {warn.message}
                      </li>
                    ))}
                  </ul>
                )}

                {validation.errors.length === 0 && validation.warnings.length === 0 && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Line-item products, subtotal sum, grand total formula, calendar dates, and required fields are all verified.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Ground-Truth Comparison (only for Sample Invoices) */}
          {record.accuracy_report && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
                    Ground-Truth Extraction Accuracy ({record.accuracy_report.sample_id})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Extraction accuracy measures fidelity to the document — separate from whether the invoice math itself is valid.
                  </p>
                </div>
                <span className="font-mono tabular-nums text-base font-bold text-[#5145E5] dark:text-indigo-400">
                  {record.accuracy_report.accuracy_percentage.toFixed(1)}% ({record.accuracy_report.matched_fields}/{record.accuracy_report.total_fields})
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-5">Field</th>
                      <th className="py-2.5 px-4">Expected Ground Truth</th>
                      <th className="py-2.5 px-4">Extracted</th>
                      <th className="py-2.5 px-5 text-right">Match</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {record.accuracy_report.comparisons.map((c) => (
                      <tr key={c.field}>
                        <td className="py-2.5 px-5 font-medium text-[#171923] dark:text-slate-200">
                          {c.label}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                          {c.expected}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[#171923] dark:text-slate-200">
                          {c.extracted}
                        </td>
                        <td className="py-2.5 px-5 text-right font-medium">
                          {c.matched ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Exact</span>
                          ) : (
                            <span className="text-red-600 dark:text-red-400">Differs</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Invoice Details Section */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
              Invoice Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Vendor Name
                  </label>
                  {renderConfidenceLabel('vendor_name')}
                </div>
                <input
                  type="text"
                  value={draft.vendor_name ?? ''}
                  onChange={(e) => updateField('vendor_name', e.target.value || null)}
                  placeholder="Missing vendor name"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Invoice Number
                  </label>
                  {renderConfidenceLabel('invoice_number')}
                </div>
                <input
                  type="text"
                  value={draft.invoice_number ?? ''}
                  onChange={(e) => updateField('invoice_number', e.target.value || null)}
                  placeholder="Missing invoice number"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm font-mono text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Invoice Date (YYYY-MM-DD)
                  </label>
                  {renderConfidenceLabel('invoice_date')}
                </div>
                <input
                  type="text"
                  value={draft.invoice_date ?? ''}
                  onChange={(e) => updateField('invoice_date', e.target.value || null)}
                  placeholder="YYYY-MM-DD"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm font-mono tabular-nums text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Due Date (YYYY-MM-DD)
                  </label>
                  {renderConfidenceLabel('due_date')}
                </div>
                <input
                  type="text"
                  value={draft.due_date ?? ''}
                  onChange={(e) => updateField('due_date', e.target.value || null)}
                  placeholder="YYYY-MM-DD"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm font-mono tabular-nums text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Currency
                </label>
                <input
                  type="text"
                  value={draft.currency}
                  onChange={(e) => updateField('currency', e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm font-mono text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Vendor Address
                </label>
                <input
                  type="text"
                  value={draft.vendor_address ?? ''}
                  onChange={(e) => updateField('vendor_address', e.target.value || null)}
                  placeholder="Optional vendor address"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
                />
              </div>
            </div>
          </div>

          {/* Line Items Section */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
                  Line Items ({draft.line_items.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Formula check: Quantity × Unit Price = Line Amount
                </p>
              </div>
              <button
                type="button"
                onClick={addLineItem}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Item
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40">
                    <th className="py-2.5 px-4">Description</th>
                    <th className="py-2.5 px-2 w-20 text-right">Qty</th>
                    <th className="py-2.5 px-2 w-28 text-right">Unit Price</th>
                    <th className="py-2.5 px-2 w-28 text-right">Amount</th>
                    <th className="py-2.5 px-3 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {draft.line_items.map((item, idx) => {
                    const calc =
                      item.quantity !== null && item.unit_price !== null
                        ? Math.round(item.quantity * item.unit_price * 100) / 100
                        : null;
                    const rowMismatch =
                      calc !== null &&
                      item.amount !== null &&
                      Math.abs(item.amount - calc) > validation.tolerance;

                    return (
                      <tr key={idx} className={rowMismatch ? 'bg-red-50/40 dark:bg-red-950/20' : ''}>
                        <td className="py-2.5 px-4">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) => updateLineItem(idx, { description: e.target.value })}
                            placeholder="Item description"
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-2.5 py-1.5 text-xs text-[#171923] dark:text-slate-100 focus:outline-none focus:border-[#5145E5]"
                          />
                          {rowMismatch && calc !== null && (
                            <p className="text-[11px] text-red-600 dark:text-red-400 mt-1 font-mono tabular-nums">
                              Qty × Unit Price = {formatMoney(calc, draft.currency)}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="number"
                            step="any"
                            value={item.quantity ?? ''}
                            onChange={(e) =>
                              updateLineItem(idx, { quantity: parseNumericInput(e.target.value) })
                            }
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-2 py-1.5 text-xs font-mono tabular-nums text-right text-[#171923] dark:text-slate-100 focus:outline-none focus:border-[#5145E5]"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="number"
                            step="any"
                            value={item.unit_price ?? ''}
                            onChange={(e) =>
                              updateLineItem(idx, { unit_price: parseNumericInput(e.target.value) })
                            }
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-2 py-1.5 text-xs font-mono tabular-nums text-right text-[#171923] dark:text-slate-100 focus:outline-none focus:border-[#5145E5]"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="number"
                            step="any"
                            value={item.amount ?? ''}
                            onChange={(e) =>
                              updateLineItem(idx, { amount: parseNumericInput(e.target.value) })
                            }
                            className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-2 py-1.5 text-xs font-mono tabular-nums text-right text-[#171923] dark:text-slate-100 focus:outline-none focus:border-[#5145E5]"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            aria-label="Remove line item"
                            onClick={() => removeLineItem(idx)}
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Financial Details & Additional Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3.5">
              <h3 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
                Financial Details
              </h3>

              {(
                [
                  ['subtotal', 'Subtotal'],
                  ['tax', 'Tax / GST / VAT'],
                  ['discount', 'Discount'],
                  ['total', 'Grand Total'],
                ] as const
              ).map(([fieldKey, label]) => (
                <div key={fieldKey}>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      {label}
                    </label>
                    {renderConfidenceLabel(fieldKey)}
                  </div>
                  <input
                    type="number"
                    step="any"
                    value={draft[fieldKey] ?? ''}
                    onChange={(e) => updateField(fieldKey, parseNumericInput(e.target.value))}
                    placeholder="null"
                    className={`w-full rounded-lg border px-3 py-2 text-sm font-mono tabular-nums text-right focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5] ${
                      fieldKey === 'total'
                        ? 'font-semibold border-slate-300 dark:border-slate-600 bg-slate-50/70 dark:bg-slate-900/60 text-[#171923] dark:text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-[#171923] dark:text-slate-100'
                    }`}
                  />
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3.5">
              <h3 className="text-sm font-semibold text-[#171923] dark:text-slate-100">
                Customer & Terms
              </h3>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={draft.customer_name ?? ''}
                  onChange={(e) => updateField('customer_name', e.target.value || null)}
                  placeholder="Bill-to customer"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Customer Address
                </label>
                <input
                  type="text"
                  value={draft.customer_address ?? ''}
                  onChange={(e) => updateField('customer_address', e.target.value || null)}
                  placeholder="Optional customer address"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Payment Terms
                </label>
                <input
                  type="text"
                  value={draft.payment_terms ?? ''}
                  onChange={(e) => updateField('payment_terms', e.target.value || null)}
                  placeholder="e.g. Net 30, Due on Receipt"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 px-3 py-2 text-sm text-[#171923] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5]"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
