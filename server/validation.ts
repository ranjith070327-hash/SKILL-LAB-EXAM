import type {
  AccuracyReport,
  FieldComparison,
  InvoiceData,
  LineItem,
  ValidationIssue,
  ValidationResult,
  ValidationStatus,
} from '../src/types/invoice.ts';

export const DEFAULT_ROUNDING_TOLERANCE = Number(process.env.ROUNDING_TOLERANCE ?? '0.01') || 0.01;
export const HIGH_CONFIDENCE_THRESHOLD = 0.9;
export const MEDIUM_CONFIDENCE_THRESHOLD = 0.7;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function isValidIsoDate(dateStr: string | null | undefined): boolean {
  if (!dateStr || typeof dateStr !== 'string') return false;
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function currencySymbol(currency: string): string {
  switch ((currency || '').toUpperCase()) {
    case 'INR':
      return '₹';
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    default:
      return `${currency || ''} `;
  }
}

function fmtAmount(currency: string, amount: number): string {
  return `${currencySymbol(currency)}${amount.toFixed(2)}`;
}

/**
 * Strictly parses and validates an untrusted JSON object (e.g., from Gemini or a PUT request)
 * against the fixed InvoiceIQ schema. Rejects malformed payloads rather than inventing values.
 */
export function parseStrictInvoiceData(raw: unknown): InvoiceData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Malformed invoice payload: expected a JSON object.');
  }
  const obj = raw as Record<string, unknown>;

  const optStr = (key: string): string | null => {
    const val = obj[key];
    if (val === undefined || val === null || val === '') return null;
    if (typeof val !== 'string') {
      throw new Error(`Malformed field "${key}": expected string or null.`);
    }
    return val.trim() || null;
  };

  const optNum = (key: string): number | null => {
    const val = obj[key];
    if (val === undefined || val === null || val === '') return null;
    const num = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(num)) {
      throw new Error(`Malformed field "${key}": expected a valid number or null.`);
    }
    return num;
  };

  const currencyRaw = obj.currency;
  const currency =
    typeof currencyRaw === 'string' && currencyRaw.trim().length > 0
      ? currencyRaw.trim().toUpperCase().slice(0, 10)
      : 'INR';

  if (obj.line_items !== undefined && !Array.isArray(obj.line_items)) {
    throw new Error('Malformed field "line_items": expected an array.');
  }

  const rawItems = Array.isArray(obj.line_items) ? obj.line_items : [];
  const line_items: LineItem[] = rawItems.map((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`Malformed line item at index ${idx}.`);
    }
    const item = entry as Record<string, unknown>;
    const desc =
      typeof item.description === 'string' ? item.description.trim() : '';

    const parseItemNum = (k: string): number | null => {
      const v = item[k];
      if (v === undefined || v === null || v === '') return null;
      const n = typeof v === 'number' ? v : Number(v);
      if (!Number.isFinite(n)) {
        throw new Error(`Malformed line_items[${idx}].${k}: expected number.`);
      }
      return n;
    };

    const confidence = parseItemNum('confidence');
    if (confidence !== null && (confidence < 0 || confidence > 1)) {
      throw new Error(
        `Malformed line_items[${idx}].confidence: must be between 0 and 1.`
      );
    }

    return {
      description: desc,
      quantity: parseItemNum('quantity'),
      unit_price: parseItemNum('unit_price'),
      amount: parseItemNum('amount'),
      confidence,
    };
  });

  const field_confidence: Record<string, number> = {};
  if (obj.field_confidence !== undefined && obj.field_confidence !== null) {
    if (typeof obj.field_confidence !== 'object' || Array.isArray(obj.field_confidence)) {
      throw new Error('Malformed field "field_confidence": expected object.');
    }
    for (const [k, v] of Object.entries(obj.field_confidence as Record<string, unknown>)) {
      if (v === null || v === undefined) continue;
      const num = typeof v === 'number' ? v : Number(v);
      if (!Number.isFinite(num) || num < 0 || num > 1) {
        throw new Error(`Malformed field_confidence["${k}"]: must be between 0 and 1.`);
      }
      field_confidence[k] = round2(num);
    }
  }

  return {
    vendor_name: optStr('vendor_name'),
    vendor_address: optStr('vendor_address'),
    invoice_number: optStr('invoice_number'),
    invoice_date: optStr('invoice_date'),
    due_date: optStr('due_date'),
    currency,
    customer_name: optStr('customer_name'),
    customer_address: optStr('customer_address'),
    line_items,
    subtotal: optNum('subtotal'),
    tax: optNum('tax'),
    discount: optNum('discount'),
    total: optNum('total'),
    payment_terms: optStr('payment_terms'),
    field_confidence,
  };
}

/**
 * Independent Rule-Based Validation Engine (exact parity with backend/validation.py).
 * Never silently alters invoice values.
 */
export function validateInvoice(
  invoice: InvoiceData,
  tolerance: number = DEFAULT_ROUNDING_TOLERANCE
): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const lowConfidenceFields: string[] = [];
  const curr = invoice.currency || 'INR';

  // ---------------- E. Missing field validation ----------------
  if (!invoice.vendor_name || !invoice.vendor_name.trim()) {
    errors.push({
      code: 'MISSING_VENDOR_NAME',
      category: 'MISSING_FIELD',
      field: 'vendor_name',
      message: 'Vendor name is missing and required for accounts payable verification.',
    });
  }
  if (!invoice.invoice_number || !invoice.invoice_number.trim()) {
    errors.push({
      code: 'MISSING_INVOICE_NUMBER',
      category: 'MISSING_FIELD',
      field: 'invoice_number',
      message: 'Invoice number is missing. Cannot prevent duplicate billing without an invoice number.',
    });
  }
  if (!invoice.invoice_date || !invoice.invoice_date.trim()) {
    errors.push({
      code: 'MISSING_INVOICE_DATE',
      category: 'MISSING_FIELD',
      field: 'invoice_date',
      message: 'Invoice date is missing.',
    });
  }
  if (invoice.total === null || invoice.total === undefined) {
    errors.push({
      code: 'MISSING_TOTAL',
      category: 'MISSING_FIELD',
      field: 'total',
      message: 'Grand total amount is missing.',
    });
  }
  if (!invoice.line_items || invoice.line_items.length === 0) {
    errors.push({
      code: 'MISSING_LINE_ITEMS',
      category: 'MISSING_FIELD',
      field: 'line_items',
      message: 'No line items were found on this invoice.',
    });
  }

  // ---------------- D. Date validation ----------------
  const invoiceDateValid = invoice.invoice_date ? isValidIsoDate(invoice.invoice_date) : false;
  if (invoice.invoice_date && !invoiceDateValid) {
    errors.push({
      code: 'INVALID_INVOICE_DATE',
      category: 'DATE',
      field: 'invoice_date',
      message: `Invoice date "${invoice.invoice_date}" is not a valid YYYY-MM-DD calendar date.`,
      actual: invoice.invoice_date,
    });
  }

  const dueDateValid = invoice.due_date ? isValidIsoDate(invoice.due_date) : false;
  if (invoice.due_date && !dueDateValid) {
    errors.push({
      code: 'INVALID_DUE_DATE',
      category: 'DATE',
      field: 'due_date',
      message: `Due date "${invoice.due_date}" is not a valid YYYY-MM-DD calendar date.`,
      actual: invoice.due_date,
    });
  }

  if (invoiceDateValid && dueDateValid && invoice.invoice_date && invoice.due_date) {
    if (invoice.due_date < invoice.invoice_date) {
      errors.push({
        code: 'DUE_DATE_BEFORE_INVOICE_DATE',
        category: 'DATE',
        field: 'due_date',
        message: `Due date (${invoice.due_date}) is earlier than invoice date (${invoice.invoice_date}).`,
        expected: `>= ${invoice.invoice_date}`,
        actual: invoice.due_date,
      });
    }
  }

  // ---------------- A. Line item validation ----------------
  let lineItemsSum = 0;
  let hasLineAmounts = false;

  invoice.line_items.forEach((item, index) => {
    if (item.amount !== null && item.amount !== undefined) {
      lineItemsSum += item.amount;
      hasLineAmounts = true;
    }

    if (
      item.quantity !== null &&
      item.unit_price !== null &&
      item.amount !== null
    ) {
      const calculated = round2(item.quantity * item.unit_price);
      const diff = round2(item.amount - calculated);
      if (Math.abs(diff) > tolerance) {
        errors.push({
          code: 'LINE_ITEM_MISMATCH',
          category: 'LINE_ITEM',
          field: `line_items[${index}].amount`,
          message: `Line item ${index + 1} ("${item.description || 'Unnamed'}"): Expected ${fmtAmount(curr, calculated)} (${item.quantity} × ${fmtAmount(curr, item.unit_price)}) but reports ${fmtAmount(curr, item.amount)}. Difference: ${fmtAmount(curr, Math.abs(diff))}.`,
          expected: calculated,
          actual: item.amount,
          difference: diff,
        });
      }
    }

    if (item.confidence !== null && item.confidence < MEDIUM_CONFIDENCE_THRESHOLD) {
      const fieldKey = `line_items[${index}]`;
      lowConfidenceFields.push(fieldKey);
      warnings.push({
        code: 'LOW_CONFIDENCE_LINE_ITEM',
        category: 'CONFIDENCE',
        field: fieldKey,
        message: `Line item ${index + 1} has low extraction confidence (${Math.round(item.confidence * 100)}%). Human review recommended.`,
        actual: item.confidence,
      });
    }
  });

  // ---------------- B. Subtotal validation ----------------
  const expectedSubtotal = hasLineAmounts ? round2(lineItemsSum) : null;
  const actualSubtotal = invoice.subtotal !== null ? round2(invoice.subtotal) : null;
  let subtotalDifference: number | null = null;

  if (expectedSubtotal !== null && actualSubtotal !== null) {
    subtotalDifference = round2(actualSubtotal - expectedSubtotal);
    if (Math.abs(subtotalDifference) > tolerance) {
      errors.push({
        code: 'SUBTOTAL_MISMATCH',
        category: 'FINANCIAL',
        field: 'subtotal',
        message: `Subtotal mismatch: Line items sum to ${fmtAmount(curr, expectedSubtotal)} but the invoice reports ${fmtAmount(curr, actualSubtotal)}. Difference: ${fmtAmount(curr, Math.abs(subtotalDifference))}.`,
        expected: expectedSubtotal,
        actual: actualSubtotal,
        difference: subtotalDifference,
      });
    }
  } else if (actualSubtotal === null && expectedSubtotal !== null) {
    warnings.push({
      code: 'MISSING_SUBTOTAL',
      category: 'MISSING_FIELD',
      field: 'subtotal',
      message: `Subtotal field is missing on the invoice (line items sum to ${fmtAmount(curr, expectedSubtotal)}).`,
      expected: expectedSubtotal,
    });
  }

  // ---------------- C. Total validation ----------------
  const baseSubtotal = actualSubtotal ?? expectedSubtotal;
  const taxValue = invoice.tax ?? 0;
  const discountValue = invoice.discount ?? 0;

  if (invoice.tax === null) {
    warnings.push({
      code: 'MISSING_TAX',
      category: 'MISSING_FIELD',
      field: 'tax',
      message: 'Tax amount is missing (null). Verify whether this invoice is tax-exempt or missing a tax line.',
    });
  }

  const expectedTotal =
    baseSubtotal !== null ? round2(baseSubtotal + taxValue - discountValue) : null;
  const actualTotal = invoice.total !== null ? round2(invoice.total) : null;
  let totalDifference: number | null = null;

  if (expectedTotal !== null && actualTotal !== null) {
    totalDifference = round2(actualTotal - expectedTotal);
    if (Math.abs(totalDifference) > tolerance) {
      errors.push({
        code: 'TOTAL_MISMATCH',
        category: 'FINANCIAL',
        field: 'total',
        message: `Expected ${fmtAmount(curr, expectedTotal)} but the invoice reports ${fmtAmount(curr, actualTotal)}. Difference: ${fmtAmount(curr, Math.abs(totalDifference))}.`,
        expected: expectedTotal,
        actual: actualTotal,
        difference: totalDifference,
      });
    }
  }

  // ---------------- F. Confidence validation ----------------
  for (const [field, score] of Object.entries(invoice.field_confidence || {})) {
    if (score < MEDIUM_CONFIDENCE_THRESHOLD) {
      lowConfidenceFields.push(field);
      warnings.push({
        code: 'LOW_CONFIDENCE_FIELD',
        category: 'CONFIDENCE',
        field,
        message: `Field "${field.replace(/_/g, ' ')}" has low extraction confidence (${Math.round(score * 100)}%). Verify against the original document.`,
        actual: score,
      });
    }
  }

  // ---------------- G. Determine overall status ----------------
  const hasFinancialError = errors.some(
    (e) => e.category === 'FINANCIAL' || e.category === 'LINE_ITEM'
  );
  const hasOtherError = errors.some(
    (e) => e.category !== 'FINANCIAL' && e.category !== 'LINE_ITEM'
  );
  const hasWarnings = warnings.length > 0;

  let status: ValidationStatus = 'VALIDATED';
  if (hasFinancialError) {
    status = 'MISMATCH_DETECTED';
  } else if (hasOtherError || hasWarnings) {
    status = 'REVIEW_REQUIRED';
  }

  return {
    is_valid: status === 'VALIDATED',
    status,
    errors,
    warnings,
    expected_subtotal: expectedSubtotal,
    actual_subtotal: actualSubtotal,
    subtotal_difference: subtotalDifference,
    expected_total: expectedTotal,
    actual_total: actualTotal,
    difference: totalDifference,
    low_confidence_fields: Array.from(new Set(lowConfidenceFields)),
    tolerance,
  };
}

function normStr(val: string | null | undefined): string {
  return (val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function numsEqual(a: number | null | undefined, b: number | null | undefined, tol = 0.01): boolean {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  return Math.abs(a - b) <= tol;
}

/**
 * Evaluates actual field-level extraction accuracy against ground truth for sample invoices.
 * Formula: Correctly extracted fields / Total expected fields * 100
 * Evaluates the 7 mandatory fields: vendor_name, invoice_number, invoice_date, line_items, subtotal, tax, total.
 */
export function computeSampleAccuracy(
  sampleId: string,
  extracted: InvoiceData,
  groundTruth: InvoiceData
): AccuracyReport {
  const lineItemsMatched = (() => {
    if (extracted.line_items.length !== groundTruth.line_items.length) return false;
    return groundTruth.line_items.every((gtItem, idx) => {
      const exItem = extracted.line_items[idx];
      if (!exItem) return false;
      return (
        numsEqual(exItem.quantity, gtItem.quantity) &&
        numsEqual(exItem.unit_price, gtItem.unit_price) &&
        numsEqual(exItem.amount, gtItem.amount)
      );
    });
  })();

  const comparisons: FieldComparison[] = [
    {
      field: 'vendor_name',
      label: 'Vendor Name',
      expected: groundTruth.vendor_name ?? 'null',
      extracted: extracted.vendor_name ?? 'null',
      matched: normStr(extracted.vendor_name) === normStr(groundTruth.vendor_name),
    },
    {
      field: 'invoice_number',
      label: 'Invoice Number',
      expected: groundTruth.invoice_number ?? 'null',
      extracted: extracted.invoice_number ?? 'null',
      matched: normStr(extracted.invoice_number) === normStr(groundTruth.invoice_number),
    },
    {
      field: 'invoice_date',
      label: 'Invoice Date',
      expected: groundTruth.invoice_date ?? 'null',
      extracted: extracted.invoice_date ?? 'null',
      matched: normStr(extracted.invoice_date) === normStr(groundTruth.invoice_date),
    },
    {
      field: 'line_items',
      label: 'Line Items',
      expected: `${groundTruth.line_items.length} items`,
      extracted: `${extracted.line_items.length} items`,
      matched: lineItemsMatched,
    },
    {
      field: 'subtotal',
      label: 'Subtotal',
      expected: groundTruth.subtotal !== null ? groundTruth.subtotal.toFixed(2) : 'null',
      extracted: extracted.subtotal !== null ? extracted.subtotal.toFixed(2) : 'null',
      matched: numsEqual(extracted.subtotal, groundTruth.subtotal),
    },
    {
      field: 'tax',
      label: 'Tax',
      expected: groundTruth.tax !== null ? groundTruth.tax.toFixed(2) : 'null',
      extracted: extracted.tax !== null ? extracted.tax.toFixed(2) : 'null',
      matched: numsEqual(extracted.tax, groundTruth.tax),
    },
    {
      field: 'total',
      label: 'Grand Total',
      expected: groundTruth.total !== null ? groundTruth.total.toFixed(2) : 'null',
      extracted: extracted.total !== null ? extracted.total.toFixed(2) : 'null',
      matched: numsEqual(extracted.total, groundTruth.total),
    },
  ];

  const matchedCount = comparisons.filter((c) => c.matched).length;
  const totalFields = comparisons.length;
  const accuracyPercentage = round2((matchedCount / totalFields) * 100);

  return {
    sample_id: sampleId,
    matched_fields: matchedCount,
    total_fields: totalFields,
    accuracy_percentage: accuracyPercentage,
    comparisons,
  };
}
