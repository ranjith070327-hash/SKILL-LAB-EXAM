import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { InvoiceData, InvoiceRecord, SampleInvoiceMeta } from '../src/types/invoice.ts';
import {
  computeSampleAccuracy,
  isValidIsoDate,
  parseStrictInvoiceData,
  validateInvoice,
} from '../server/validation.ts';
import { buildLineItemsCsv, buildSummaryCsv } from '../server/export.ts';

function makeValidInvoice(overrides: Partial<InvoiceData> = {}): InvoiceData {
  return {
    vendor_name: 'Apex Precision Components Pvt Ltd',
    vendor_address: '44 Industrial Estate, Pune 411018',
    invoice_number: 'APC-2026-0412',
    invoice_date: '2026-03-10',
    due_date: '2026-04-09',
    currency: 'INR',
    customer_name: 'Meridian Robotics Ltd',
    customer_address: '88 Tech Park, Bengaluru 560103',
    line_items: [
      { description: 'CNC Machined Bracket', quantity: 4, unit_price: 250.0, amount: 1000.0, confidence: 0.98 },
      { description: 'Titanium Fastener Kit', quantity: 2, unit_price: 150.0, amount: 300.0, confidence: 0.96 },
    ],
    subtotal: 1300.0,
    tax: 234.0,
    discount: 50.0,
    total: 1484.0,
    payment_terms: 'Net 30',
    field_confidence: {
      vendor_name: 0.99,
      invoice_number: 0.98,
      invoice_date: 0.97,
      due_date: 0.95,
      subtotal: 0.99,
      tax: 0.96,
      discount: 0.95,
      total: 0.99,
    },
    ...overrides,
  };
}

describe('InvoiceIQ Strict Schema Parser', () => {
  it('parses a valid invoice payload and normalizes currency', () => {
    const parsed = parseStrictInvoiceData({
      ...makeValidInvoice(),
      currency: ' usd ',
    });
    assert.equal(parsed.currency, 'USD');
    assert.equal(parsed.line_items.length, 2);
    assert.equal(parsed.total, 1484.0);
  });

  it('rejects non-object payloads and invalid field types', () => {
    assert.throws(() => parseStrictInvoiceData(null), /expected a JSON object/i);
    assert.throws(() => parseStrictInvoiceData([]), /expected a JSON object/i);
    assert.throws(
      () => parseStrictInvoiceData({ ...makeValidInvoice(), total: 'not-a-number' }),
      /Malformed field "total"/i
    );
    assert.throws(
      () =>
        parseStrictInvoiceData({
          ...makeValidInvoice(),
          field_confidence: { total: 1.5 },
        }),
      /must be between 0 and 1/i
    );
  });
});

describe('InvoiceIQ Independent Rule-Based Validation Engine', () => {
  it('validates a mathematically and structurally sound invoice', () => {
    const res = validateInvoice(makeValidInvoice());
    assert.equal(res.is_valid, true);
    assert.equal(res.status, 'VALIDATED');
    assert.equal(res.errors.length, 0);
    assert.equal(res.warnings.length, 0);
    assert.equal(res.expected_subtotal, 1300.0);
    assert.equal(res.expected_total, 1484.0);
    assert.equal(res.difference, 0);
  });

  it('detects grand total mismatch without altering extracted values', () => {
    const cafeInvoice = makeValidInvoice({
      vendor_name: 'GreenLeaf Cafe & Roasters',
      invoice_number: 'GLC-2026-118',
      currency: 'INR',
      line_items: [
        { description: 'Filter Coffee Cup', quantity: 2, unit_price: 15, amount: 30, confidence: 0.97 },
        { description: 'Sourdough Croissant', quantity: 1, unit_price: 25, amount: 25, confidence: 0.96 },
      ],
      subtotal: 55.0,
      tax: 5.5,
      discount: 0,
      total: 62.0,
    });

    const res = validateInvoice(cafeInvoice);
    assert.equal(res.is_valid, false);
    assert.equal(res.status, 'MISMATCH_DETECTED');
    assert.equal(res.expected_total, 60.5);
    assert.equal(res.actual_total, 62.0);
    assert.equal(res.difference, 1.5);
    assert.ok(res.errors.some((e) => e.code === 'TOTAL_MISMATCH'));
    // Ensure input object was never mutated
    assert.equal(cafeInvoice.total, 62.0);
  });

  it('detects line-item multiplication discrepancies and subtotal mismatches', () => {
    const badLineInvoice = makeValidInvoice({
      line_items: [
        { description: 'Widget A', quantity: 3, unit_price: 100, amount: 350, confidence: 0.95 },
      ],
      subtotal: 300,
      tax: 30,
      discount: 0,
      total: 330,
    });

    const res = validateInvoice(badLineInvoice);
    assert.equal(res.status, 'MISMATCH_DETECTED');
    assert.ok(res.errors.some((e) => e.code === 'LINE_ITEM_MISMATCH'));
    assert.ok(res.errors.some((e) => e.code === 'SUBTOTAL_MISMATCH'));
  });

  it('respects configurable rounding tolerance', () => {
    const nearInvoice = makeValidInvoice({
      total: 1484.02, // 0.02 difference from expected 1484.00
    });

    const strictRes = validateInvoice(nearInvoice, 0.01);
    assert.equal(strictRes.status, 'MISMATCH_DETECTED');

    const relaxedRes = validateInvoice(nearInvoice, 0.05);
    assert.equal(relaxedRes.status, 'VALIDATED');
  });

  it('catches invalid calendar dates and due date earlier than invoice date', () => {
    assert.equal(isValidIsoDate('2026-02-28'), true);
    assert.equal(isValidIsoDate('2026-02-30'), false);
    assert.equal(isValidIsoDate('10/03/2026'), false);

    const badDateInvoice = makeValidInvoice({
      invoice_date: '2026-05-20',
      due_date: '2026-05-10',
    });
    const res = validateInvoice(badDateInvoice);
    assert.equal(res.status, 'REVIEW_REQUIRED');
    assert.ok(res.errors.some((e) => e.code === 'DUE_DATE_BEFORE_INVOICE_DATE'));

    const impossibleDate = makeValidInvoice({
      invoice_date: '2026-02-30',
      due_date: '2026-03-15',
    });
    const res2 = validateInvoice(impossibleDate);
    assert.ok(res2.errors.some((e) => e.code === 'INVALID_INVOICE_DATE'));
  });

  it('flags missing mandatory fields and low-confidence extractions as REVIEW_REQUIRED', () => {
    const missingFields = makeValidInvoice({
      vendor_name: null,
      invoice_number: null,
      tax: null,
      total: 1250.0,
      discount: 50.0,
      field_confidence: { vendor_name: 0.42, total: 0.65 },
    });

    const res = validateInvoice(missingFields);
    assert.equal(res.status, 'REVIEW_REQUIRED');
    assert.ok(res.errors.some((e) => e.code === 'MISSING_VENDOR_NAME'));
    assert.ok(res.errors.some((e) => e.code === 'MISSING_INVOICE_NUMBER'));
    assert.ok(res.warnings.some((w) => w.code === 'MISSING_TAX'));
    assert.ok(res.low_confidence_fields.includes('vendor_name'));
    assert.ok(res.low_confidence_fields.includes('total'));
  });
});

describe('Sample Benchmark Ground Truth & Accuracy Formula', () => {
  it('separates extraction accuracy from financial validity', () => {
    const erroneousGroundTruth = makeValidInvoice({
      total: 1500.0, // Deliberate error in document (expected 1484.00)
    });
    const validation = validateInvoice(erroneousGroundTruth);
    const accuracy = computeSampleAccuracy('SAMPLE-ERR', erroneousGroundTruth, erroneousGroundTruth);

    assert.equal(validation.status, 'MISMATCH_DETECTED');
    assert.equal(accuracy.accuracy_percentage, 100);
    assert.equal(accuracy.matched_fields, 7);
    assert.equal(accuracy.total_fields, 7);
  });

  it('validates all 15 generated sample ground-truth records against their expected category', () => {
    const manifestPath = path.resolve(process.cwd(), 'samples', 'ground_truth.json');
    const samples = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as SampleInvoiceMeta[];

    assert.equal(samples.length, 15);
    const validSamples = samples.filter((s) => s.category === 'VALID');
    const errorSamples = samples.filter((s) => s.category === 'ERROR');
    assert.equal(validSamples.length, 10);
    assert.equal(errorSamples.length, 5);

    for (const sample of validSamples) {
      const pdfPath = path.resolve(process.cwd(), 'samples', 'pdfs', sample.filename);
      assert.equal(fs.existsSync(pdfPath), true, `Missing PDF for ${sample.id}`);
      const res = validateInvoice(sample.ground_truth);
      assert.equal(
        res.status,
        'VALIDATED',
        `Expected ${sample.id} to be VALIDATED, got ${res.status}: ${JSON.stringify(res.errors)}`
      );
    }

    for (const sample of errorSamples) {
      const pdfPath = path.resolve(process.cwd(), 'samples', 'pdfs', sample.filename);
      assert.equal(fs.existsSync(pdfPath), true, `Missing PDF for ${sample.id}`);
      const res = validateInvoice(sample.ground_truth);
      assert.notEqual(
        res.status,
        'VALIDATED',
        `Expected error sample ${sample.id} to fail validation`
      );
    }
  });
});

describe('CSV Export & Formula Injection Defense', () => {
  it('escapes commas/quotes and neutralizes leading spreadsheet formula characters', () => {
    const data = makeValidInvoice({
      vendor_name: '=CMD("calc"), Corp',
      line_items: [
        { description: '+HYPERLINK("http://evil")', quantity: 1, unit_price: 100, amount: 100, confidence: 0.99 },
      ],
      subtotal: 100,
      tax: 0,
      discount: 0,
      total: 100,
    });
    const validation = validateInvoice(data);
    const rec: InvoiceRecord = {
      id: 'test-1',
      source_type: 'TEXT',
      sample_id: null,
      original_filename: 'test.txt',
      mime_type: null,
      file_size: null,
      original_text: 'raw',
      has_file: false,
      extraction_status: 'EXTRACTED',
      validation_status: validation.status,
      processing_time_ms: 120,
      invoice_data: data,
      validation_result: validation,
      accuracy_report: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const summaryCsv = buildSummaryCsv([rec]);
    assert.match(summaryCsv, /^Vendor,Invoice Number,Invoice Date,Customer,Currency,Subtotal,Tax,Discount,Total,Validation Status/);
    assert.ok(summaryCsv.includes(`"'=CMD(""calc""), Corp"`));

    const itemsCsv = buildLineItemsCsv(rec);
    assert.ok(itemsCsv.includes(`"'+HYPERLINK(""http://evil"")"`));
  });
});
