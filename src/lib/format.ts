import type { ValidationStatus } from '../types/invoice';

export function currencySymbol(currency: string | null | undefined): string {
  switch ((currency || 'INR').toUpperCase()) {
    case 'INR':
      return '₹';
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    default:
      return `${currency || 'INR'} `;
  }
}

export function formatMoney(
  amount: number | null | undefined,
  currency: string | null | undefined = 'INR'
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }
  const sym = currencySymbol(currency);
  const formatted = Math.abs(amount).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${sym}${formatted}` : `${sym}${formatted}`;
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatStatusLabel(status: ValidationStatus): string {
  switch (status) {
    case 'VALIDATED':
      return 'Validated';
    case 'REVIEW_REQUIRED':
      return 'Review Required';
    case 'MISMATCH_DETECTED':
      return 'Mismatch Detected';
  }
}

export function confidenceTier(score: number | null | undefined): {
  label: 'High' | 'Medium' | 'Low' | 'Unknown';
  colorClass: string;
} {
  if (score === null || score === undefined) {
    return { label: 'Unknown', colorClass: 'text-slate-400 dark:text-slate-500' };
  }
  if (score >= 0.9) {
    return { label: 'High', colorClass: 'text-emerald-600 dark:text-emerald-400' };
  }
  if (score >= 0.7) {
    return { label: 'Medium', colorClass: 'text-amber-600 dark:text-amber-400' };
  }
  return { label: 'Low', colorClass: 'text-red-600 dark:text-red-400' };
}
