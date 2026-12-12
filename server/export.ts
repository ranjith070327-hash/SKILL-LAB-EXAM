import type { InvoiceRecord } from '../src/types/invoice.ts';

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV formula injection when opened in spreadsheet software
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates Summary CSV with exact columns required by Part 13:
 * Vendor, Invoice Number, Invoice Date, Customer, Subtotal, Tax, Discount, Total, Validation Status
 */
export function buildSummaryCsv(records: InvoiceRecord[]): string {
  const headers = [
    'Vendor',
    'Invoice Number',
    'Invoice Date',
    'Customer',
    'Currency',
    'Subtotal',
    'Tax',
    'Discount',
    'Total',
    'Validation Status',
  ];

  const rows = records.map((rec) => {
    const d = rec.invoice_data;
    return [
      csvCell(d.vendor_name),
      csvCell(d.invoice_number),
      csvCell(d.invoice_date),
      csvCell(d.customer_name),
      csvCell(d.currency),
      csvCell(d.subtotal !== null ? d.subtotal.toFixed(2) : ''),
      csvCell(d.tax !== null ? d.tax.toFixed(2) : ''),
      csvCell(d.discount !== null ? d.discount.toFixed(2) : ''),
      csvCell(d.total !== null ? d.total.toFixed(2) : ''),
      csvCell(rec.validation_status),
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

/**
 * Generates separate Line-Items CSV export as required by Part 13.
 */
export function buildLineItemsCsv(record: InvoiceRecord): string {
  const d = record.invoice_data;
  const headers = [
    'Invoice Number',
    'Vendor',
    'Line #',
    'Description',
    'Quantity',
    'Unit Price',
    'Amount',
    'Currency',
    'Confidence',
  ];

  const rows = d.line_items.map((item, idx) =>
    [
      csvCell(d.invoice_number),
      csvCell(d.vendor_name),
      csvCell(idx + 1),
      csvCell(item.description),
      csvCell(item.quantity),
      csvCell(item.unit_price !== null ? item.unit_price.toFixed(2) : ''),
      csvCell(item.amount !== null ? item.amount.toFixed(2) : ''),
      csvCell(d.currency),
      csvCell(item.confidence !== null ? item.confidence.toFixed(2) : ''),
    ].join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}
