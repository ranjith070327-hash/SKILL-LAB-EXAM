import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Image as ImageIcon,
  X,
  CheckCircle2,
  Loader2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import type { InvoiceRecord } from '../types/invoice';
import { extractInvoiceFile, extractInvoiceText } from '../lib/api';
import { formatFileSize } from '../lib/format';
import { PdfCanvasViewer } from './PdfCanvasViewer';

interface UploadViewProps {
  onExtracted: (record: InvoiceRecord) => void;
  onToast: (type: 'success' | 'warning' | 'error', title: string, description?: string) => void;
}

const PROCESSING_STAGES = [
  'Reading document',
  'Extracting information',
  'Identifying line items',
  'Validating financial values',
  'Preparing results',
];

const ACCEPTED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];
const ACCEPTED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg'];
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

const SAMPLE_PASTE_TEXT = `GreenLeaf Cafe & Roasters
12 Church Street, Bengaluru 560001, India

INVOICE
Invoice Number: GLC-2026-118
Invoice Date: 2026-03-03
Due Date: 2026-03-03
Currency: INR
Payment Terms: Due on Receipt

Bill To: Walk-in Corporate Account

Items:
1. Filter Coffee Cup | Qty: 2 | Unit Price: 15.00 | Amount: 30.00
2. Sourdough Croissant | Qty: 1 | Unit Price: 25.00 | Amount: 25.00

Subtotal: 55.00
Tax (10%): 5.50
Discount: 0.00
Grand Total: 62.00`;

export function UploadView({ onExtracted, onToast }: UploadViewProps) {
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  useEffect(() => {
    if (!submitting) {
      setStageIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setStageIndex((prev) => (prev < PROCESSING_STAGES.length - 1 ? prev + 1 : prev));
    }, 950);
    return () => window.clearInterval(timer);
  }, [submitting]);

  function validateAndSetFile(file: File | undefined | null) {
    setErrorMessage(null);
    if (!file) return;
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!ACCEPTED_TYPES.includes(file.type) && !ACCEPTED_EXTENSIONS.includes(ext)) {
      setErrorMessage('Unsupported file format. Please select a PDF, PNG, JPG, or JPEG invoice.');
      return;
    }
    if (file.size === 0) {
      setErrorMessage('The selected file is empty.');
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setErrorMessage('File exceeds the 10 MB security size limit.');
      return;
    }
    setSelectedFile(file);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    validateAndSetFile(file);
  }

  async function handleExtract() {
    setErrorMessage(null);

    if (mode === 'file' && !selectedFile) {
      setErrorMessage('Select or drop a PDF, PNG, JPG, or JPEG invoice first.');
      return;
    }
    if (mode === 'text' && pastedText.trim().length < 10) {
      setErrorMessage('Paste complete invoice text (at least 10 characters) before extracting.');
      return;
    }

    setSubmitting(true);
    setStageIndex(0);

    try {
      const record =
        mode === 'file' && selectedFile
          ? await extractInvoiceFile(selectedFile)
          : await extractInvoiceText(pastedText.trim());

      setStageIndex(PROCESSING_STAGES.length - 1);

      if (record.validation_status === 'VALIDATED') {
        onToast(
          'success',
          'Invoice Extracted & Validated',
          `${record.invoice_data.vendor_name || 'Document'} passed all financial and date checks.`
        );
      } else if (record.validation_status === 'MISMATCH_DETECTED') {
        onToast(
          'error',
          'Financial Mismatch Detected',
          'Extraction completed, and the rule-based validator flagged an arithmetic discrepancy.'
        );
      } else {
        onToast(
          'warning',
          'Review Required',
          'Extraction completed with missing fields, date anomalies, or low-confidence values.'
        );
      }
      onExtracted(record);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invoice extraction failed.';
      setErrorMessage(msg);
      onToast('error', 'Extraction Failed', msg);
    } finally {
      setSubmitting(false);
    }
  }

  const isPdf = selectedFile?.type === 'application/pdf' || selectedFile?.name.toLowerCase().endsWith('.pdf');

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#171923] dark:text-white">
            Extract Invoice Data
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Upload a PDF or receipt image, or paste raw invoice text. Gemini extracts structured JSON and the independent rule engine audits every total.
          </p>
        </div>

        {/* Interactive Mode Switcher */}
        <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 self-start">
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setMode('file');
              setErrorMessage(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'file'
                ? 'bg-white dark:bg-[#111827] text-[#171923] dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#171923] dark:hover:text-white'
            }`}
          >
            Upload File (PDF / Image)
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setMode('text');
              setErrorMessage(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'text'
                ? 'bg-white dark:bg-[#111827] text-[#171923] dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#171923] dark:hover:text-white'
            }`}
          >
            Paste Invoice Text
          </button>
        </div>
      </div>

      {/* Main Input Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        {mode === 'file' ? (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                validateAndSetFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {!selectedFile ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => !submitting && fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-xl border-2 border-dashed p-10 text-center transition-colors cursor-pointer ${
                  dragActive
                    ? 'border-[#5145E5] bg-[#5145E5]/[0.04] dark:bg-[#5145E5]/10'
                    : 'border-slate-300 dark:border-slate-700 hover:border-[#5145E5]/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                }`}
              >
                <div className="w-11 h-11 rounded-xl bg-[#5145E5]/10 text-[#5145E5] dark:text-indigo-400 flex items-center justify-center mx-auto mb-3.5">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-[#171923] dark:text-slate-100">
                  Drop an invoice here, or click to browse files
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                  PDF, PNG, JPG, JPEG · Maximum 10 MB · Magic-byte verified on server
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 px-4 py-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-[#5145E5]/10 text-[#5145E5] dark:text-indigo-400 flex items-center justify-center shrink-0">
                      {isPdf ? <FileText className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#171923] dark:text-slate-100 truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                        {selectedFile.type || 'Document'} · {formatFileSize(selectedFile.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setSelectedFile(null);
                      setErrorMessage(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Remove
                  </button>
                </div>

                {/* Live File Preview */}
                {(isPdf || previewUrl) && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100/70 dark:bg-slate-950/60">
                    {isPdf ? (
                      <div className="h-80">
                        <PdfCanvasViewer file={selectedFile} zoom={100} />
                      </div>
                    ) : (
                      previewUrl && (
                        <div className="p-4 flex justify-center max-h-72 overflow-auto">
                          <img
                            src={previewUrl}
                            alt="Selected invoice preview"
                            className="max-h-64 object-contain rounded"
                          />
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label
                htmlFor="invoice-text-input"
                className="text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Raw Invoice or Receipt Text
              </label>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setPastedText(SAMPLE_PASTE_TEXT);
                  setErrorMessage(null);
                }}
                className="text-xs font-medium text-[#5145E5] dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Insert Example Mismatch Invoice
              </button>
            </div>
            <textarea
              id="invoice-text-input"
              rows={11}
              disabled={submitting}
              value={pastedText}
              onChange={(e) => {
                setPastedText(e.target.value);
                setErrorMessage(null);
              }}
              placeholder="Paste vendor name, invoice number, dates, line items, subtotal, tax, discount, and grand total..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/50 px-4 py-3 text-sm font-mono text-[#171923] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#5145E5]/30 focus:border-[#5145E5] resize-y"
            />
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Preserves exact printed figures without auto-correcting arithmetic</span>
              <span className="font-mono tabular-nums">{pastedText.length.toLocaleString()} chars</span>
            </div>
          </div>
        )}

        {/* Real Error State */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold">Unable to complete extraction</p>
              <p className="mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Processing Stages Pipeline */}
        {submitting && (
          <div className="rounded-xl border border-[#5145E5]/20 bg-[#5145E5]/[0.03] dark:bg-[#5145E5]/10 p-5">
            <div className="flex items-center justify-between mb-3.5">
              <p className="text-xs font-semibold text-[#171923] dark:text-slate-100">
                Processing Pipeline Running
              </p>
              <span className="text-xs font-mono tabular-nums text-[#5145E5] dark:text-indigo-400">
                Stage {stageIndex + 1} of {PROCESSING_STAGES.length}
              </span>
            </div>
            <div className="space-y-2.5">
              {PROCESSING_STAGES.map((label, idx) => {
                const done = idx < stageIndex;
                const active = idx === stageIndex;
                return (
                  <div key={label} className="flex items-center gap-3 text-xs">
                    {done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : active ? (
                      <Loader2 className="w-4 h-4 text-[#5145E5] dark:text-indigo-400 animate-spin shrink-0" />
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700 shrink-0" />
                    )}
                    <span
                      className={
                        active
                          ? 'font-medium text-[#171923] dark:text-white'
                          : done
                            ? 'text-slate-600 dark:text-slate-400'
                            : 'text-slate-400 dark:text-slate-500'
                      }
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Action Row */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Server-side Gemini API · Fixed JSON schema · Independent rule-based validation
          </p>
          <button
            type="button"
            disabled={submitting || (mode === 'file' ? !selectedFile : pastedText.trim().length === 0)}
            onClick={handleExtract}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#5145E5] hover:bg-[#4338CA] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Extracting...
              </>
            ) : (
              <>
                Extract & Validate
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
