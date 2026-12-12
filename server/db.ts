import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AccuracyReport,
  AnalyticsSummary,
  InvoiceData,
  InvoiceRecord,
  ValidationResult,
  ValidationStatus,
} from '../src/types/invoice.ts';
import { round2 } from './validation.ts';

const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/invoiceiq.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    source_type TEXT NOT NULL,
    sample_id TEXT,
    original_filename TEXT,
    stored_file_path TEXT,
    mime_type TEXT,
    file_size INTEGER,
    original_text TEXT,
    extraction_status TEXT NOT NULL,
    validation_status TEXT NOT NULL,
    processing_time_ms INTEGER NOT NULL,
    invoice_data_json TEXT NOT NULL,
    validation_result_json TEXT NOT NULL,
    accuracy_report_json TEXT,
    vendor_name TEXT,
    invoice_number TEXT,
    invoice_date TEXT,
    total_amount REAL,
    currency TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_invoices_created_at ON invoices(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_invoices_validation_status ON invoices(validation_status);
`);

interface RawRow {
  id: string;
  source_type: 'UPLOAD' | 'TEXT' | 'SAMPLE';
  sample_id: string | null;
  original_filename: string | null;
  stored_file_path: string | null;
  mime_type: string | null;
  file_size: number | null;
  original_text: string | null;
  extraction_status: 'EXTRACTED' | 'FAILED';
  validation_status: ValidationStatus;
  processing_time_ms: number;
  invoice_data_json: string;
  validation_result_json: string;
  accuracy_report_json: string | null;
  created_at: string;
  updated_at: string;
}

function rowToRecord(row: RawRow): InvoiceRecord {
  return {
    id: row.id,
    source_type: row.source_type,
    sample_id: row.sample_id,
    original_filename: row.original_filename,
    mime_type: row.mime_type,
    file_size: row.file_size,
    original_text: row.original_text,
    has_file: Boolean(row.stored_file_path) || Boolean(row.sample_id),
    extraction_status: row.extraction_status,
    validation_status: row.validation_status,
    processing_time_ms: row.processing_time_ms,
    invoice_data: JSON.parse(row.invoice_data_json) as InvoiceData,
    validation_result: JSON.parse(row.validation_result_json) as ValidationResult,
    accuracy_report: row.accuracy_report_json
      ? (JSON.parse(row.accuracy_report_json) as AccuracyReport)
      : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export interface InsertInvoiceParams {
  id: string;
  source_type: 'UPLOAD' | 'TEXT' | 'SAMPLE';
  sample_id: string | null;
  original_filename: string | null;
  stored_file_path: string | null;
  mime_type: string | null;
  file_size: number | null;
  original_text: string | null;
  extraction_status: 'EXTRACTED' | 'FAILED';
  processing_time_ms: number;
  invoice_data: InvoiceData;
  validation_result: ValidationResult;
  accuracy_report: AccuracyReport | null;
}

export function insertInvoice(params: InsertInvoiceParams): InvoiceRecord {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO invoices (
      id, source_type, sample_id, original_filename, stored_file_path,
      mime_type, file_size, original_text, extraction_status, validation_status,
      processing_time_ms, invoice_data_json, validation_result_json, accuracy_report_json,
      vendor_name, invoice_number, invoice_date, total_amount, currency,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    params.id,
    params.source_type,
    params.sample_id,
    params.original_filename,
    params.stored_file_path,
    params.mime_type,
    params.file_size,
    params.original_text,
    params.extraction_status,
    params.validation_result.status,
    params.processing_time_ms,
    JSON.stringify(params.invoice_data),
    JSON.stringify(params.validation_result),
    params.accuracy_report ? JSON.stringify(params.accuracy_report) : null,
    params.invoice_data.vendor_name,
    params.invoice_data.invoice_number,
    params.invoice_data.invoice_date,
    params.invoice_data.total,
    params.invoice_data.currency,
    now,
    now
  );

  return getInvoiceById(params.id)!;
}

export function listInvoices(filters?: {
  search?: string;
  status?: string;
  source?: string;
  sortBy?: string;
  sortDir?: string;
}): InvoiceRecord[] {
  const where: string[] = [];
  const args: Array<string | number> = [];

  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    where.push(
      '(LOWER(COALESCE(vendor_name, "")) LIKE ? OR LOWER(COALESCE(invoice_number, "")) LIKE ? OR LOWER(COALESCE(original_filename, "")) LIKE ?)'
    );
    args.push(q, q, q);
  }

  if (filters?.status && filters.status !== 'ALL') {
    where.push('validation_status = ?');
    args.push(filters.status);
  }

  if (filters?.source && filters.source !== 'ALL') {
    if (filters.source === 'REAL') {
      where.push("source_type IN ('UPLOAD', 'TEXT')");
    } else {
      where.push('source_type = ?');
      args.push(filters.source);
    }
  }

  const allowedSortCols: Record<string, string> = {
    created_at: 'created_at',
    invoice_date: 'invoice_date',
    total: 'total_amount',
    vendor: 'vendor_name',
    status: 'validation_status',
  };
  const sortCol = allowedSortCols[filters?.sortBy || 'created_at'] || 'created_at';
  const sortDir = filters?.sortDir === 'asc' ? 'ASC' : 'DESC';

  const sql = `
    SELECT * FROM invoices
    ${where.length > 0 ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${sortCol} ${sortDir}
  `;
  const rows = db.prepare(sql).all(...args) as unknown as RawRow[];
  return rows.map(rowToRecord);
}

export function getInvoiceById(id: string): InvoiceRecord | null {
  const row = db
    .prepare('SELECT * FROM invoices WHERE id = ?')
    .get(id) as unknown as RawRow | undefined;
  return row ? rowToRecord(row) : null;
}

export function getInvoiceFileMeta(id: string): {
  stored_file_path: string | null;
  sample_id: string | null;
  mime_type: string | null;
  original_filename: string | null;
} | null {
  const row = db
    .prepare(
      'SELECT stored_file_path, sample_id, mime_type, original_filename FROM invoices WHERE id = ?'
    )
    .get(id) as
    | {
        stored_file_path: string | null;
        sample_id: string | null;
        mime_type: string | null;
        original_filename: string | null;
      }
    | undefined;
  return row ?? null;
}

export function updateInvoiceRecord(
  id: string,
  invoiceData: InvoiceData,
  validationResult: ValidationResult,
  accuracyReport: AccuracyReport | null
): InvoiceRecord | null {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    UPDATE invoices
    SET invoice_data_json = ?,
        validation_result_json = ?,
        validation_status = ?,
        accuracy_report_json = ?,
        vendor_name = ?,
        invoice_number = ?,
        invoice_date = ?,
        total_amount = ?,
        currency = ?,
        updated_at = ?
    WHERE id = ?
  `);

  const info = stmt.run(
    JSON.stringify(invoiceData),
    JSON.stringify(validationResult),
    validationResult.status,
    accuracyReport ? JSON.stringify(accuracyReport) : null,
    invoiceData.vendor_name,
    invoiceData.invoice_number,
    invoiceData.invoice_date,
    invoiceData.total,
    invoiceData.currency,
    now,
    id
  );

  if (info.changes === 0) return null;
  return getInvoiceById(id);
}

export function deleteInvoiceRecord(id: string): { deleted: boolean; storedFilePath: string | null } {
  const meta = getInvoiceFileMeta(id);
  if (!meta) return { deleted: false, storedFilePath: null };
  db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
  return { deleted: true, storedFilePath: meta.stored_file_path };
}

export function getAnalyticsSummary(): AnalyticsSummary {
  const records = listInvoices();
  const total = records.length;
  const realInvoices = records.filter((r) => r.source_type !== 'SAMPLE').length;
  const sampleRuns = records.filter((r) => r.source_type === 'SAMPLE').length;

  let validatedCount = 0;
  let reviewCount = 0;
  let mismatchCount = 0;
  let missingFieldsCount = 0;
  let totalProcMs = 0;

  const errorCategoryCounts: Record<string, number> = {
    'Financial Mismatch': 0,
    'Line Item Error': 0,
    'Missing Field': 0,
    'Date Anomaly': 0,
    'Low Confidence': 0,
  };

  const dayBuckets = new Map<string, { processed: number; validated: number; flagged: number }>();

  // Ground-truth field accuracy accumulators
  const fieldAccMap = new Map<string, { label: string; matched: number; total: number }>();
  let evaluatedSamples = 0;
  let totalMatchedFields = 0;
  let totalExpectedFields = 0;

  for (const rec of records) {
    totalProcMs += rec.processing_time_ms;
    if (rec.validation_status === 'VALIDATED') validatedCount++;
    else if (rec.validation_status === 'REVIEW_REQUIRED') reviewCount++;
    else if (rec.validation_status === 'MISMATCH_DETECTED') mismatchCount++;

    const allIssues = [...rec.validation_result.errors, ...rec.validation_result.warnings];
    for (const issue of allIssues) {
      if (issue.category === 'FINANCIAL') errorCategoryCounts['Financial Mismatch']++;
      else if (issue.category === 'LINE_ITEM') errorCategoryCounts['Line Item Error']++;
      else if (issue.category === 'MISSING_FIELD') {
        errorCategoryCounts['Missing Field']++;
        missingFieldsCount++;
      } else if (issue.category === 'DATE') errorCategoryCounts['Date Anomaly']++;
      else if (issue.category === 'CONFIDENCE') errorCategoryCounts['Low Confidence']++;
    }

    const dayKey = rec.created_at.slice(0, 10);
    const bucket = dayBuckets.get(dayKey) || { processed: 0, validated: 0, flagged: 0 };
    bucket.processed++;
    if (rec.validation_status === 'VALIDATED') bucket.validated++;
    else bucket.flagged++;
    dayBuckets.set(dayKey, bucket);

    if (rec.accuracy_report) {
      evaluatedSamples++;
      totalMatchedFields += rec.accuracy_report.matched_fields;
      totalExpectedFields += rec.accuracy_report.total_fields;
      for (const comp of rec.accuracy_report.comparisons) {
        const entry = fieldAccMap.get(comp.field) || { label: comp.label, matched: 0, total: 0 };
        entry.total++;
        if (comp.matched) entry.matched++;
        fieldAccMap.set(comp.field, entry);
      }
    }
  }

  const activitySeries = Array.from(dayBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, stats]) => ({ date, ...stats }));

  const byField = Array.from(fieldAccMap.entries()).map(([field, stats]) => ({
    field,
    label: stats.label,
    matched: stats.matched,
    total: stats.total,
    accuracy: stats.total > 0 ? round2((stats.matched / stats.total) * 100) : 0,
  }));

  return {
    total_invoices: total,
    real_invoices: realInvoices,
    sample_runs: sampleRuns,
    validated_count: validatedCount,
    review_required_count: reviewCount,
    mismatch_count: mismatchCount,
    missing_fields_count: missingFieldsCount,
    avg_processing_time_ms: total > 0 ? Math.round(totalProcMs / total) : 0,
    extraction_accuracy: {
      evaluated_samples: evaluatedSamples,
      overall_percentage:
        totalExpectedFields > 0 ? round2((totalMatchedFields / totalExpectedFields) * 100) : null,
      by_field: byField,
    },
    validation_rate_percentage: total > 0 ? round2((validatedCount / total) * 100) : null,
    activity_series: activitySeries,
    status_distribution: [
      { name: 'Validated', key: 'VALIDATED', value: validatedCount },
      { name: 'Review Required', key: 'REVIEW_REQUIRED', value: reviewCount },
      { name: 'Mismatch Detected', key: 'MISMATCH_DETECTED', value: mismatchCount },
    ],
    error_categories: Object.entries(errorCategoryCounts).map(([category, count]) => ({
      category,
      count,
    })),
  };
}
