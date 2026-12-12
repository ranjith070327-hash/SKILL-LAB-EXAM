import type {
  AnalyticsSummary,
  InvoiceData,
  InvoiceRecord,
  SampleInvoiceMeta,
  ValidationResult,
} from '../types/invoice';

const API_BASE_KEY = 'invoiceiq_api_base_url';
const TOLERANCE_KEY = 'invoiceiq_rounding_tolerance';

export function getApiBaseUrl(): string {
  const stored = localStorage.getItem(API_BASE_KEY);
  if (stored !== null) return stored.replace(/\/+$/, '');
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  return envBase.replace(/\/+$/, '');
}

export function setApiBaseUrl(url: string): void {
  localStorage.setItem(API_BASE_KEY, url.trim().replace(/\/+$/, ''));
}

export function getRoundingTolerance(): number {
  const raw = localStorage.getItem(TOLERANCE_KEY);
  const parsed = raw !== null ? Number(raw) : 0.01;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0.01;
}

export function setRoundingTolerance(value: number): void {
  localStorage.setItem(TOLERANCE_KEY, String(value));
}

export function apiUrl(path: string): string {
  const base = getApiBaseUrl();
  return `${base}${path}`;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const errMsg =
      (json && typeof json.error === 'string' && json.error) ||
      (json && typeof json.detail === 'string' && json.detail) ||
      `Request failed with status ${res.status}`;
    throw new Error(errMsg);
  }
  return json as T;
}

export interface HealthResponse {
  status: string;
  service: string;
  database: string;
  gemini_configured: boolean;
  rounding_tolerance: number;
  max_upload_mb: number;
  timestamp: string;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(apiUrl('/api/health'));
  return parseResponse<HealthResponse>(res);
}

export async function fetchInvoices(params?: {
  search?: string;
  status?: string;
  source?: string;
  sort_by?: string;
  sort_dir?: string;
}): Promise<{ invoices: InvoiceRecord[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params?.source && params.source !== 'ALL') qs.set('source', params.source);
  if (params?.sort_by) qs.set('sort_by', params.sort_by);
  if (params?.sort_dir) qs.set('sort_dir', params.sort_dir);
  const query = qs.toString();
  const res = await fetch(apiUrl(`/api/invoices${query ? `?${query}` : ''}`));
  return parseResponse<{ invoices: InvoiceRecord[]; total: number }>(res);
}

export async function fetchInvoiceById(id: string): Promise<InvoiceRecord> {
  const res = await fetch(apiUrl(`/api/invoices/${encodeURIComponent(id)}`));
  return parseResponse<InvoiceRecord>(res);
}

export async function extractInvoiceFile(file: File): Promise<InvoiceRecord> {
  const form = new FormData();
  form.append('file', file);
  form.append('tolerance', String(getRoundingTolerance()));
  const res = await fetch(apiUrl('/api/invoices/extract'), {
    method: 'POST',
    body: form,
  });
  return parseResponse<InvoiceRecord>(res);
}

export async function extractInvoiceText(text: string): Promise<InvoiceRecord> {
  const res = await fetch(apiUrl('/api/invoices/extract'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, tolerance: getRoundingTolerance() }),
  });
  return parseResponse<InvoiceRecord>(res);
}

export async function extractSampleInvoice(sampleId: string): Promise<InvoiceRecord> {
  const res = await fetch(apiUrl('/api/invoices/extract'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sample_id: sampleId, tolerance: getRoundingTolerance() }),
  });
  return parseResponse<InvoiceRecord>(res);
}

export async function validateInvoiceData(invoiceData: InvoiceData): Promise<ValidationResult> {
  const res = await fetch(apiUrl('/api/invoices/validate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ invoice_data: invoiceData, tolerance: getRoundingTolerance() }),
  });
  return parseResponse<ValidationResult>(res);
}

export async function saveInvoiceChanges(
  id: string,
  invoiceData: InvoiceData
): Promise<InvoiceRecord> {
  const res = await fetch(apiUrl(`/api/invoices/${encodeURIComponent(id)}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ invoice_data: invoiceData, tolerance: getRoundingTolerance() }),
  });
  return parseResponse<InvoiceRecord>(res);
}

export async function deleteInvoice(id: string): Promise<{ deleted: boolean; id: string }> {
  const res = await fetch(apiUrl(`/api/invoices/${encodeURIComponent(id)}`), {
    method: 'DELETE',
  });
  return parseResponse<{ deleted: boolean; id: string }>(res);
}

export async function fetchSamples(): Promise<SampleInvoiceMeta[]> {
  const res = await fetch(apiUrl('/api/samples'));
  const data = await parseResponse<{ samples: SampleInvoiceMeta[] }>(res);
  return data.samples;
}

export async function fetchAnalytics(): Promise<AnalyticsSummary> {
  const res = await fetch(apiUrl('/api/analytics'));
  return parseResponse<AnalyticsSummary>(res);
}

export async function triggerDownload(urlPath: string, fallbackFilename: string): Promise<void> {
  const res = await fetch(apiUrl(urlPath));
  if (!res.ok) {
    throw new Error(`Export failed with status ${res.status}`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}
