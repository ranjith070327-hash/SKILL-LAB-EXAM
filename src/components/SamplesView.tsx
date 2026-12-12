import { useState } from 'react';
import {
  FileText,
  Play,
  Eye,
  Code2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
} from 'lucide-react';
import type { InvoiceRecord, SampleInvoiceMeta } from '../types/invoice';
import { apiUrl, extractSampleInvoice } from '../lib/api';
import { formatMoney } from '../lib/format';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface SamplesViewProps {
  samples: SampleInvoiceMeta[];
  loading: boolean;
  onExtracted: (record: InvoiceRecord) => void;
  onToast: (type: 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

export function SamplesView({
  samples,
  loading,
  onExtracted,
  onToast,
}: SamplesViewProps) {
  const [filter, setFilter] = useState<'ALL' | 'VALID' | 'ERROR'>('ALL');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [previewSample, setPreviewSample] = useState<SampleInvoiceMeta | null>(null);
  const [truthSample, setTruthSample] = useState<SampleInvoiceMeta | null>(null);

  const visibleSamples = samples.filter((s) =>
    filter === 'ALL' ? true : s.category === filter
  );

  const validCount = samples.filter((s) => s.category === 'VALID').length;
  const errorCount = samples.filter((s) => s.category === 'ERROR').length;

  async function handleProcessSample(sample: SampleInvoiceMeta) {
    setProcessingId(sample.id);
    try {
      const record = await extractSampleInvoice(sample.id);
      const acc = record.accuracy_report
        ? ` · Field Accuracy: ${record.accuracy_report.accuracy_percentage.toFixed(1)}%`
        : '';

      if (record.validation_status === 'VALIDATED') {
        onToast('success', `${sample.id} Extracted & Validated`, `Matched all financial rules${acc}`);
      } else if (record.validation_status === 'MISMATCH_DETECTED') {
        onToast(
          'error',
          `${sample.id}: Mismatch Caught by Validator`,
          `Financial discrepancy detected${acc}`
        );
      } else {
        onToast(
          'warning',
          `${sample.id}: Flagged for Review`,
          `Missing field or date anomaly detected${acc}`
        );
      }
      onExtracted(record);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sample extraction failed.';
      onToast('error', `Failed to Process ${sample.id}`, msg);
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#171923] dark:text-white">
            Generated Sample Invoice Benchmark ({samples.length})
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Clearly labelled synthetic test PDFs ({validCount} valid invoices, {errorCount} deliberately erroneous invoices) with ground-truth JSON for measuring real field-level extraction accuracy.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 self-start">
          {(
            [
              ['ALL', `All (${samples.length})`],
              ['VALID', `Valid (${validCount})`],
              ['ERROR', `Error Cases (${errorCount})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                filter === val
                  ? 'bg-white dark:bg-[#111827] text-[#171923] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#171923] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Sample Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-48 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleSamples.map((sample) => {
            const gt = sample.ground_truth;
            const isBusy = processingId === sample.id;
            const isErrorCase = sample.category === 'ERROR';

            return (
              <div
                key={sample.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {sample.id} · Sample PDF · {sample.layout_style} layout
                      </p>
                      <h3 className="text-sm font-semibold text-[#171923] dark:text-white mt-1 leading-snug">
                        {gt.vendor_name || sample.title}
                      </h3>
                    </div>
                    {isErrorCase ? (
                      <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-1">
                    <span className="font-mono tabular-nums">
                      {gt.invoice_number || 'Missing Invoice #'}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#171923] dark:text-slate-100">
                      {formatMoney(gt.total, gt.currency)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {isErrorCase && sample.expected_error_summary
                      ? sample.expected_error_summary
                      : `${gt.line_items.length} line item(s) · Dated ${gt.invoice_date} · ${gt.payment_terms || 'Standard terms'}`}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPreviewSample(sample)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setTruthSample(sample)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      Truth
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={processingId !== null}
                    onClick={() => handleProcessSample(sample)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5145E5] hover:bg-[#4338CA] disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Running...
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        Extract
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PDF Preview Modal */}
      {previewSample && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-4xl h-[85vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <FileText className="w-4 h-4 text-[#5145E5]" />
                <div>
                  <p className="text-sm font-semibold text-[#171923] dark:text-white">
                    {previewSample.id} — {previewSample.ground_truth.vendor_name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {previewSample.filename} · {previewSample.category === 'ERROR' ? 'Deliberate Error Case' : 'Valid Sample'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={processingId !== null}
                  onClick={() => {
                    const target = previewSample;
                    setPreviewSample(null);
                    handleProcessSample(target);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#5145E5] hover:bg-[#4338CA] text-white text-xs font-medium cursor-pointer"
                >
                  Extract with Gemini
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSample(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <PdfCanvasViewer url={apiUrl(previewSample.file_url)} zoom={100} />
            </div>
          </div>
        </div>
      )}

      {/* Ground Truth JSON Modal */}
      {truthSample && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-sm font-semibold text-[#171923] dark:text-white">
                  Ground-Truth JSON — {truthSample.id}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Reference values used to calculate field-level extraction accuracy
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTruthSample(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-5 text-xs font-mono leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-50/70 dark:bg-slate-950/60">
              {JSON.stringify(truthSample.ground_truth, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
