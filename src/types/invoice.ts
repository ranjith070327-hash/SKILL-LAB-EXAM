export interface LineItem {
  description: string;
  quantity: number | null;
  unit_price: number | null;
  amount: number | null;
  confidence: number | null;
}

export interface InvoiceData {
  vendor_name: string | null;
  vendor_address: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  due_date: string | null;
  currency: string;
  customer_name: string | null;
  customer_address: string | null;
  line_items: LineItem[];
  subtotal: number | null;
  tax: number | null;
  discount: number | null;
  total: number | null;
  payment_terms: string | null;
  field_confidence: Record<string, number>;
}

export type ValidationStatus = 'VALIDATED' | 'REVIEW_REQUIRED' | 'MISMATCH_DETECTED';

export interface ValidationIssue {
  code: string;
  category: 'FINANCIAL' | 'MISSING_FIELD' | 'DATE' | 'CONFIDENCE' | 'LINE_ITEM';
  field: string;
  message: string;
  expected?: number | string | null;
  actual?: number | string | null;
  difference?: number | null;
}

export interface ValidationResult {
  is_valid: boolean;
  status: ValidationStatus;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  expected_subtotal: number | null;
  actual_subtotal: number | null;
  subtotal_difference: number | null;
  expected_total: number | null;
  actual_total: number | null;
  difference: number | null;
  low_confidence_fields: string[];
  tolerance: number;
}

export interface FieldComparison {
  field: string;
  label: string;
  expected: string;
  extracted: string;
  matched: boolean;
}

export interface AccuracyReport {
  sample_id: string;
  matched_fields: number;
  total_fields: number;
  accuracy_percentage: number;
  comparisons: FieldComparison[];
}

export interface InvoiceRecord {
  id: string;
  source_type: 'UPLOAD' | 'TEXT' | 'SAMPLE';
  sample_id: string | null;
  original_filename: string | null;
  mime_type: string | null;
  file_size: number | null;
  original_text: string | null;
  has_file: boolean;
  extraction_status: 'EXTRACTED' | 'FAILED';
  validation_status: ValidationStatus;
  processing_time_ms: number;
  invoice_data: InvoiceData;
  validation_result: ValidationResult;
  accuracy_report: AccuracyReport | null;
  created_at: string;
  updated_at: string;
}

export interface SampleInvoiceMeta {
  id: string;
  title: string;
  category: 'VALID' | 'ERROR';
  layout_style: string;
  expected_error_summary: string | null;
  filename: string;
  file_url: string;
  raw_text: string;
  ground_truth: InvoiceData;
}

export interface AnalyticsSummary {
  total_invoices: number;
  real_invoices: number;
  sample_runs: number;
  validated_count: number;
  review_required_count: number;
  mismatch_count: number;
  missing_fields_count: number;
  avg_processing_time_ms: number;
  extraction_accuracy: {
    evaluated_samples: number;
    overall_percentage: number | null;
    by_field: Array<{
      field: string;
      label: string;
      matched: number;
      total: number;
      accuracy: number;
    }>;
  };
  validation_rate_percentage: number | null;
  activity_series: Array<{
    date: string;
    processed: number;
    validated: number;
    flagged: number;
  }>;
  status_distribution: Array<{
    name: string;
    key: ValidationStatus;
    value: number;
  }>;
  error_categories: Array<{
    category: string;
    count: number;
  }>;
}
