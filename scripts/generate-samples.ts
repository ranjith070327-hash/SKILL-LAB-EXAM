import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import type { InvoiceData } from '../src/types/invoice.ts';

export interface SampleSeed {
  id: string;
  title: string;
  category: 'VALID' | 'ERROR';
  layout_style: 'classic' | 'modern' | 'gst' | 'minimal' | 'ledger';
  expected_error_summary: string | null;
  printed_invoice_date?: string; // Allows deliberately malformed date on PDF
  printed_due_date?: string;
  printed_tax_label?: string;
  omit_tax_line?: boolean;
  ground_truth: InvoiceData;
}

const SAMPLE_SEEDS: SampleSeed[] = [
  // ======================== 10 VALID SAMPLE INVOICES ========================
  {
    id: 'SAMPLE-01',
    title: 'Cloud Infrastructure Hosting',
    category: 'VALID',
    layout_style: 'modern',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'Stratos Cloud Technologies Pvt Ltd',
      vendor_address: '42 Outer Ring Road, Bellandur, Bengaluru 560103, India',
      invoice_number: 'SCT-2026-0104',
      invoice_date: '2026-01-12',
      due_date: '2026-02-11',
      currency: 'INR',
      customer_name: 'Meridian FinTech Labs',
      customer_address: '18 MG Road, Indiranagar, Bengaluru 560038, India',
      line_items: [
        { description: 'Managed Kubernetes Cluster (Production)', quantity: 2, unit_price: 12500.0, amount: 25000.0, confidence: 1.0 },
        { description: 'NVMe Block Storage (2 TB)', quantity: 4, unit_price: 2250.0, amount: 9000.0, confidence: 1.0 },
        { description: 'Outbound CDN Data Transfer (5 TB)', quantity: 1, unit_price: 4500.0, amount: 4500.0, confidence: 1.0 },
      ],
      subtotal: 38500.0,
      tax: 6930.0,
      discount: 1500.0,
      total: 43930.0,
      payment_terms: 'Net 30',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-02',
    title: 'Enterprise SaaS License',
    category: 'VALID',
    layout_style: 'classic',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'Northstar Analytics Inc.',
      vendor_address: '548 Market Street, Suite 41200, San Francisco, CA 94104, USA',
      invoice_number: 'NSA-88421',
      invoice_date: '2026-01-18',
      due_date: '2026-02-17',
      currency: 'USD',
      customer_name: 'Harborview Logistics Corp',
      customer_address: '900 Third Avenue, Floor 14, New York, NY 10022, USA',
      line_items: [
        { description: 'Annual Enterprise Seat License', quantity: 15, unit_price: 120.0, amount: 1800.0, confidence: 1.0 },
        { description: 'SSO & Audit Log Security Add-on', quantity: 1, unit_price: 350.0, amount: 350.0, confidence: 1.0 },
      ],
      subtotal: 2150.0,
      tax: 193.5,
      discount: 0.0,
      total: 2343.5,
      payment_terms: 'Net 30',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-03',
    title: 'GST Tax Invoice — Office Hardware',
    category: 'VALID',
    layout_style: 'gst',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'Kaveri Digital Systems LLP',
      vendor_address: '109 Anna Salai, Teynampet, Chennai 600018, Tamil Nadu',
      invoice_number: 'KDS/25-26/0482',
      invoice_date: '2026-01-24',
      due_date: '2026-02-08',
      currency: 'INR',
      customer_name: 'Apex Engineering College',
      customer_address: '75 Sardar Patel Road, Guindy, Chennai 600025, Tamil Nadu',
      line_items: [
        { description: '27-inch 4K IPS Monitor (USB-C)', quantity: 5, unit_price: 28000.0, amount: 140000.0, confidence: 1.0 },
        { description: 'Mechanical Wireless Keyboard', quantity: 5, unit_price: 4200.0, amount: 21000.0, confidence: 1.0 },
        { description: 'Ergonomic Aluminium Monitor Arm', quantity: 5, unit_price: 3600.0, amount: 18000.0, confidence: 1.0 },
      ],
      subtotal: 179000.0,
      tax: 32220.0,
      discount: 4000.0,
      total: 207220.0,
      payment_terms: 'Net 15',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-04',
    title: 'UI/UX Design Consulting Retainer',
    category: 'VALID',
    layout_style: 'minimal',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'Atelier Forma Studio GmbH',
      vendor_address: 'Torstrasse 114, 10119 Berlin, Germany',
      invoice_number: 'AF-2026-019',
      invoice_date: '2026-02-01',
      due_date: '2026-02-15',
      currency: 'EUR',
      customer_name: 'Nordic Mobility AB',
      customer_address: 'Sveavagen 44, 111 34 Stockholm, Sweden',
      line_items: [
        { description: 'Design System Component Architecture (Hours)', quantity: 24, unit_price: 135.0, amount: 3240.0, confidence: 1.0 },
        { description: 'Usability Testing & Synthesis Workshop', quantity: 8, unit_price: 150.0, amount: 1200.0, confidence: 1.0 },
      ],
      subtotal: 4440.0,
      tax: 843.6,
      discount: 240.0,
      total: 5043.6,
      payment_terms: 'Net 14',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-05',
    title: 'Corporate Catering & Event Supply',
    category: 'VALID',
    layout_style: 'ledger',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'Saffron Table Hospitality',
      vendor_address: '214 Linking Road, Bandra West, Mumbai 400050, India',
      invoice_number: 'STH-9021',
      invoice_date: '2026-02-05',
      due_date: '2026-02-12',
      currency: 'INR',
      customer_name: 'Crestline Ventures Pvt Ltd',
      customer_address: 'BKC Tower C, Bandra East, Mumbai 400051, India',
      line_items: [
        { description: 'Executive Working Lunch Buffet (Per Guest)', quantity: 40, unit_price: 650.0, amount: 26000.0, confidence: 1.0 },
        { description: 'Artisanal Coffee & Tea Service Station', quantity: 2, unit_price: 3500.0, amount: 7000.0, confidence: 1.0 },
      ],
      subtotal: 33000.0,
      tax: 1650.0,
      discount: 0.0,
      total: 34650.0,
      payment_terms: 'Due in 7 days',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-06',
    title: 'Freight & Express Logistics',
    category: 'VALID',
    layout_style: 'classic',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'BlueLine Freight & Cargo Ltd',
      vendor_address: 'Unit 8, Heathrow Logistics Park, London TW6 3PF, UK',
      invoice_number: 'BLF-77402',
      invoice_date: '2026-02-10',
      due_date: '2026-03-12',
      currency: 'GBP',
      customer_name: 'Thames Precision Instruments',
      customer_address: '27 Clerkenwell Road, London EC1M 5RN, UK',
      line_items: [
        { description: 'Air Freight Express Pallet (London to Frankfurt)', quantity: 3, unit_price: 410.0, amount: 1230.0, confidence: 1.0 },
        { description: 'Customs Brokerage & Documentation Fee', quantity: 1, unit_price: 185.0, amount: 185.0, confidence: 1.0 },
        { description: 'Transit Cargo Insurance', quantity: 1, unit_price: 95.0, amount: 95.0, confidence: 1.0 },
      ],
      subtotal: 1510.0,
      tax: 302.0,
      discount: 50.0,
      total: 1762.0,
      payment_terms: 'Net 30',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-07',
    title: 'Cybersecurity Penetration Test',
    category: 'VALID',
    layout_style: 'modern',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'Sentinel Shield Security LLC',
      vendor_address: '1200 Congress Ave, Suite 500, Austin, TX 78701, USA',
      invoice_number: 'SSS-2026-311',
      invoice_date: '2026-02-14',
      due_date: '2026-03-16',
      currency: 'USD',
      customer_name: 'Vanguard Health Systems',
      customer_address: '450 Lexington Ave, New York, NY 10017, USA',
      line_items: [
        { description: 'External Web Application Penetration Test', quantity: 1, unit_price: 6800.0, amount: 6800.0, confidence: 1.0 },
        { description: 'API Authentication & OWASP Audit', quantity: 1, unit_price: 3200.0, amount: 3200.0, confidence: 1.0 },
        { description: 'Remediation Verification Re-Test', quantity: 1, unit_price: 1200.0, amount: 1200.0, confidence: 1.0 },
      ],
      subtotal: 11200.0,
      tax: 924.0,
      discount: 500.0,
      total: 11624.0,
      payment_terms: 'Net 30',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-08',
    title: 'Stationery & Print Collateral',
    category: 'VALID',
    layout_style: 'gst',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'Deccan Paper & Print Works',
      vendor_address: '14 Banjara Hills Road No. 2, Hyderabad 500034, India',
      invoice_number: 'DPW-2026-091',
      invoice_date: '2026-02-19',
      due_date: '2026-03-06',
      currency: 'INR',
      customer_name: 'Orion EdTech Academy',
      customer_address: '88 HITEC City Main Road, Hyderabad 500081, India',
      line_items: [
        { description: 'Hardbound Exam Project Dossiers (A4)', quantity: 25, unit_price: 320.0, amount: 8000.0, confidence: 1.0 },
        { description: 'Matte Laminated Presentation Folders', quantity: 100, unit_price: 45.0, amount: 4500.0, confidence: 1.0 },
      ],
      subtotal: 12500.0,
      tax: 1500.0,
      discount: 0.0,
      total: 14000.0,
      payment_terms: 'Net 15',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-09',
    title: 'Legal & IP Trademark Filing',
    category: 'VALID',
    layout_style: 'minimal',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'Chambers & Verma Advocates',
      vendor_address: '302 Connaught Place, Inner Circle, New Delhi 110001, India',
      invoice_number: 'CVA-26-508',
      invoice_date: '2026-02-22',
      due_date: '2026-03-24',
      currency: 'INR',
      customer_name: 'Solaris CleanTech Pvt Ltd',
      customer_address: 'Cyber Hub Tower 9A, Gurugram 122002, India',
      line_items: [
        { description: 'Trademark Clearance Search & Opinion', quantity: 2, unit_price: 7500.0, amount: 15000.0, confidence: 1.0 },
        { description: 'Class 9 & Class 42 Application Filing', quantity: 2, unit_price: 9000.0, amount: 18000.0, confidence: 1.0 },
      ],
      subtotal: 33000.0,
      tax: 5940.0,
      discount: 1000.0,
      total: 37940.0,
      payment_terms: 'Net 30',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-10',
    title: 'Laboratory Equipment Calibration',
    category: 'VALID',
    layout_style: 'ledger',
    expected_error_summary: null,
    ground_truth: {
      vendor_name: 'Helios Metrology Labs',
      vendor_address: '620 Industrial Parkway, Pune 411019, India',
      invoice_number: 'HML-4410',
      invoice_date: '2026-03-01',
      due_date: '2026-03-31',
      currency: 'INR',
      customer_name: 'Deccan Robotics Research',
      customer_address: '45 Hinjewadi Phase 2, Pune 411057, India',
      line_items: [
        { description: 'Digital Oscilloscope ISO Calibration', quantity: 3, unit_price: 4200.0, amount: 12600.0, confidence: 1.0 },
        { description: 'Precision Thermal Chamber Verification', quantity: 1, unit_price: 8400.0, amount: 8400.0, confidence: 1.0 },
      ],
      subtotal: 21000.0,
      tax: 3780.0,
      discount: 0.0,
      total: 24780.0,
      payment_terms: 'Net 30',
      field_confidence: {},
    },
  },

  // ======================== 5 DELIBERATELY INCORRECT SAMPLE INVOICES ========================
  {
    id: 'SAMPLE-11',
    title: 'ERROR: Grand Total Mismatch (₹1.50 Overcharge)',
    category: 'ERROR',
    layout_style: 'modern',
    expected_error_summary: 'Grand total mismatch: Subtotal ₹55.00 + Tax ₹5.50 = Expected ₹60.50, but invoice reports ₹62.00 (difference ₹1.50).',
    ground_truth: {
      vendor_name: 'GreenLeaf Cafe & Roasters',
      vendor_address: '12 Church Street, Bengaluru 560001, India',
      invoice_number: 'GLC-2026-118',
      invoice_date: '2026-03-03',
      due_date: '2026-03-03',
      currency: 'INR',
      customer_name: 'Walk-in Corporate Account',
      customer_address: 'Bengaluru, India',
      line_items: [
        { description: 'Filter Coffee Cup', quantity: 2, unit_price: 15.0, amount: 30.0, confidence: 1.0 },
        { description: 'Sourdough Croissant', quantity: 1, unit_price: 25.0, amount: 25.0, confidence: 1.0 },
      ],
      subtotal: 55.0,
      tax: 5.5,
      discount: 0.0,
      total: 62.0, // Deliberately wrong! Should be 60.50
      payment_terms: 'Due on Receipt',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-12',
    title: 'ERROR: Incorrect Subtotal Calculation',
    category: 'ERROR',
    layout_style: 'classic',
    expected_error_summary: 'Subtotal mismatch: Line items sum to $1,450.00, but invoice prints subtotal $1,300.00 (off by $150.00).',
    ground_truth: {
      vendor_name: 'Summit IT Hardware Supply',
      vendor_address: '890 Tech Center Drive, San Jose, CA 95110, USA',
      invoice_number: 'SIT-5509',
      invoice_date: '2026-03-05',
      due_date: '2026-04-04',
      currency: 'USD',
      customer_name: 'Redwood Data Systems',
      customer_address: '210 Mission St, San Francisco, CA 94105, USA',
      line_items: [
        { description: 'Managed 24-Port Gigabit Switch', quantity: 2, unit_price: 450.0, amount: 900.0, confidence: 1.0 },
        { description: 'Cat6A Shielded Patch Cable Pack (25x)', quantity: 5, unit_price: 110.0, amount: 550.0, confidence: 1.0 },
      ],
      subtotal: 1300.0, // Deliberately wrong! Sum of line items is 1450.00
      tax: 130.0,
      discount: 0.0,
      total: 1430.0,
      payment_terms: 'Net 30',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-13',
    title: 'ERROR: Missing Tax Line & Unreconciled Total',
    category: 'ERROR',
    layout_style: 'gst',
    expected_error_summary: 'Missing tax value (null) while grand total ₹11,800.00 exceeds subtotal ₹10,000.00 by ₹1,800.00.',
    omit_tax_line: true,
    ground_truth: {
      vendor_name: 'Pinnacle Electrical Supplies',
      vendor_address: '77 Commercial Street, Pune 411001, India',
      invoice_number: 'PES-2026-774',
      invoice_date: '2026-03-07',
      due_date: '2026-03-22',
      currency: 'INR',
      customer_name: 'Nova Manufacturing Unit',
      customer_address: 'Plot 19, MIDC Bhosari, Pune 411026, India',
      line_items: [
        { description: 'Industrial Surge Protection Module', quantity: 4, unit_price: 2500.0, amount: 10000.0, confidence: 1.0 },
      ],
      subtotal: 10000.0,
      tax: null, // Deliberately omitted on document!
      discount: 0.0,
      total: 11800.0, // Unexplained ₹1,800 jump without tax listed
      payment_terms: 'Net 15',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-14',
    title: 'ERROR: Due Date Earlier Than Invoice Date',
    category: 'ERROR',
    layout_style: 'minimal',
    expected_error_summary: 'Date anomaly: Due date (2026-02-01) is earlier than invoice date (2026-03-10).',
    ground_truth: {
      vendor_name: 'Cobalt Media Production',
      vendor_address: '150 Fleet Street, London EC4A 2DQ, UK',
      invoice_number: 'CMP-9920',
      invoice_date: '2026-03-10',
      due_date: '2026-02-01', // Deliberately earlier than invoice_date!
      currency: 'GBP',
      customer_name: 'Beacon EdTech Ltd',
      customer_address: '40 Bloomsbury Way, London WC1A 2SE, UK',
      line_items: [
        { description: 'Product Demo Video Editing (4K Master)', quantity: 1, unit_price: 1200.0, amount: 1200.0, confidence: 1.0 },
        { description: 'Voiceover Studio Mastering', quantity: 2, unit_price: 200.0, amount: 400.0, confidence: 1.0 },
      ],
      subtotal: 1600.0,
      tax: 320.0,
      discount: 0.0,
      total: 1920.0,
      payment_terms: 'Net 15',
      field_confidence: {},
    },
  },
  {
    id: 'SAMPLE-15',
    title: 'ERROR: Missing Invoice Number & Line-Item Math Error',
    category: 'ERROR',
    layout_style: 'ledger',
    expected_error_summary: 'Missing required invoice_number (null) and line item 1 reports 3 × $250.00 = $800.00 instead of $750.00.',
    ground_truth: {
      vendor_name: 'Vertex Cloud Advisory',
      vendor_address: '300 Park Avenue, New York, NY 10022, USA',
      invoice_number: null, // Deliberately missing!
      invoice_date: '2026-03-12',
      due_date: '2026-04-11',
      currency: 'USD',
      customer_name: 'Silverline Retail Group',
      customer_address: '800 Boylston St, Boston, MA 02199, USA',
      line_items: [
        { description: 'Cloud FinOps Architecture Review (Hours)', quantity: 3, unit_price: 250.0, amount: 800.0, confidence: 1.0 }, // 3*250 = 750, printed 800!
        { description: 'Executive Cost Report Delivery', quantity: 1, unit_price: 400.0, amount: 400.0, confidence: 1.0 },
      ],
      subtotal: 1200.0,
      tax: 96.0,
      discount: 0.0,
      total: 1296.0,
      payment_terms: 'Net 30',
      field_confidence: {},
    },
  },
];

function currencyPrefix(currency: string): string {
  switch (currency) {
    case 'INR':
      return 'INR ';
    case 'USD':
      return '$';
    case 'EUR':
      return 'EUR ';
    case 'GBP':
      return 'GBP ';
    default:
      return `${currency} `;
  }
}

function fmtMoney(currency: string, val: number | null): string {
  if (val === null || val === undefined) return 'N/A';
  return `${currencyPrefix(currency)}${val.toFixed(2)}`;
}

function buildRawText(seed: SampleSeed): string {
  const d = seed.ground_truth;
  const lines: string[] = [
    `${d.vendor_name ?? ''}`,
    `${d.vendor_address ?? ''}`,
    `--------------------------------------------------`,
    `INVOICE`,
    d.invoice_number ? `Invoice Number: ${d.invoice_number}` : `Invoice Number: [NOT PROVIDED]`,
    `Invoice Date: ${seed.printed_invoice_date ?? d.invoice_date ?? 'N/A'}`,
    `Due Date: ${seed.printed_due_date ?? d.due_date ?? 'N/A'}`,
    `Payment Terms: ${d.payment_terms ?? 'N/A'}`,
    `Currency: ${d.currency}`,
    ``,
    `Bill To:`,
    `${d.customer_name ?? ''}`,
    `${d.customer_address ?? ''}`,
    ``,
    `Line Items:`,
  ];
  for (const item of d.line_items) {
    lines.push(
      `- ${item.description} | Qty: ${item.quantity} | Unit Price: ${fmtMoney(d.currency, item.unit_price)} | Amount: ${fmtMoney(d.currency, item.amount)}`
    );
  }
  lines.push(``);
  lines.push(`Subtotal: ${fmtMoney(d.currency, d.subtotal)}`);
  if (!seed.omit_tax_line && d.tax !== null) {
    lines.push(`Tax: ${fmtMoney(d.currency, d.tax)}`);
  }
  if (d.discount !== null && d.discount > 0) {
    lines.push(`Discount: -${fmtMoney(d.currency, d.discount)}`);
  }
  lines.push(`Grand Total: ${fmtMoney(d.currency, d.total)}`);
  return lines.join('\n');
}

function generateInvoicePdf(seed: SampleSeed, outPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);

    const d = seed.ground_truth;
    const style = seed.layout_style;

    // Color themes per layout style
    const palette: Record<SampleSeed['layout_style'], { primary: string; subtle: string; headerBg: string }> = {
      modern: { primary: '#5145E5', subtle: '#475569', headerBg: '#F1F5F9' },
      classic: { primary: '#0F172A', subtle: '#475569', headerBg: '#E2E8F0' },
      gst: { primary: '#0F766E', subtle: '#334155', headerBg: '#F0FDFA' },
      minimal: { primary: '#1E293B', subtle: '#64748B', headerBg: '#F8FAFC' },
      ledger: { primary: '#3730A3', subtle: '#475569', headerBg: '#EEF2FF' },
    };
    const colors = palette[style];

    // Header bar
    if (style === 'modern' || style === 'gst') {
      doc.rect(0, 0, 595.28, 108).fill(colors.primary);
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text(d.vendor_name ?? 'Vendor', 48, 32);
      doc.fillColor('#E2E8F0').font('Helvetica').fontSize(9.5).text(d.vendor_address ?? '', 48, 60, { width: 320 });
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(22).text(style === 'gst' ? 'TAX INVOICE' : 'INVOICE', 380, 34, { align: 'right', width: 167 });
      doc.fillColor('#E2E8F0').font('Helvetica').fontSize(9.5).text(`Currency: ${d.currency}`, 380, 64, { align: 'right', width: 167 });
      doc.y = 128;
    } else {
      doc.fillColor(colors.primary).font('Helvetica-Bold').fontSize(20).text(d.vendor_name ?? 'Vendor', 48, 46);
      doc.fillColor(colors.subtle).font('Helvetica').fontSize(9.5).text(d.vendor_address ?? '', 48, 72, { width: 300 });
      doc.fillColor(colors.primary).font('Helvetica-Bold').fontSize(24).text('INVOICE', 380, 46, { align: 'right', width: 167 });
      doc.moveTo(48, 106).lineTo(547, 106).strokeColor('#CBD5E1').lineWidth(1).stroke();
      doc.y = 124;
    }

    // Metadata & Bill To two-column block
    const metaTop = doc.y;
    doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(8.5).text('BILL TO', 48, metaTop);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text(d.customer_name ?? 'Customer', 48, metaTop + 14);
    doc.fillColor('#475569').font('Helvetica').fontSize(9.5).text(d.customer_address ?? '', 48, metaTop + 30, { width: 240 });

    // Invoice metadata right side
    const rightLabelX = 335;
    const rightValX = 435;
    const metaRows: Array<[string, string]> = [];
    if (d.invoice_number) {
      metaRows.push(['Invoice Number:', d.invoice_number]);
    }
    metaRows.push(['Invoice Date:', seed.printed_invoice_date ?? d.invoice_date ?? '']);
    metaRows.push(['Due Date:', seed.printed_due_date ?? d.due_date ?? '']);
    metaRows.push(['Payment Terms:', d.payment_terms ?? 'Net 30']);
    metaRows.push(['Currency:', d.currency]);

    let rowY = metaTop;
    for (const [label, val] of metaRows) {
      doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(9).text(label, rightLabelX, rowY, { width: 95 });
      doc.fillColor('#0F172A').font('Helvetica').fontSize(9.5).text(val, rightValX, rowY, { width: 112, align: 'right' });
      rowY += 16;
    }

    // Line items table
    const tableTop = Math.max(metaTop + 86, rowY + 18);
    doc.rect(48, tableTop, 499, 26).fill(colors.headerBg);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9);
    doc.text('DESCRIPTION', 58, tableTop + 8, { width: 235 });
    doc.text('QTY', 300, tableTop + 8, { width: 45, align: 'right' });
    doc.text('UNIT PRICE', 355, tableTop + 8, { width: 90, align: 'right' });
    doc.text('AMOUNT', 452, tableTop + 8, { width: 85, align: 'right' });

    let itemY = tableTop + 36;
    for (const item of d.line_items) {
      doc.fillColor('#0F172A').font('Helvetica').fontSize(9.5);
      doc.text(item.description, 58, itemY, { width: 235 });
      doc.text(String(item.quantity ?? ''), 300, itemY, { width: 45, align: 'right' });
      doc.text(fmtMoney(d.currency, item.unit_price), 355, itemY, { width: 90, align: 'right' });
      doc.text(fmtMoney(d.currency, item.amount), 452, itemY, { width: 85, align: 'right' });

      itemY += 24;
      doc.moveTo(48, itemY - 6).lineTo(547, itemY - 6).strokeColor('#E2E8F0').lineWidth(0.6).stroke();
    }

    // Financial totals block
    let totalsY = itemY + 14;
    const totLabelX = 345;
    const totValX = 445;

    doc.fillColor('#475569').font('Helvetica').fontSize(10).text('Subtotal', totLabelX, totalsY, { width: 95 });
    doc.fillColor('#0F172A').font('Helvetica').fontSize(10).text(fmtMoney(d.currency, d.subtotal), totValX, totalsY, { width: 92, align: 'right' });
    totalsY += 18;

    if (!seed.omit_tax_line && d.tax !== null) {
      doc.fillColor('#475569').font('Helvetica').fontSize(10).text(style === 'gst' ? 'GST / Tax' : 'Tax', totLabelX, totalsY, { width: 95 });
      doc.fillColor('#0F172A').font('Helvetica').fontSize(10).text(fmtMoney(d.currency, d.tax), totValX, totalsY, { width: 92, align: 'right' });
      totalsY += 18;
    }

    if (d.discount !== null && d.discount > 0) {
      doc.fillColor('#475569').font('Helvetica').fontSize(10).text('Discount', totLabelX, totalsY, { width: 95 });
      doc.fillColor('#0F172A').font('Helvetica').fontSize(10).text(`-${fmtMoney(d.currency, d.discount)}`, totValX, totalsY, { width: 92, align: 'right' });
      totalsY += 18;
    }

    totalsY += 6;
    doc.rect(totLabelX - 10, totalsY - 6, 212, 30).fill(colors.headerBg);
    doc.fillColor(colors.primary).font('Helvetica-Bold').fontSize(11).text('GRAND TOTAL', totLabelX, totalsY + 3, { width: 100 });
    doc.fillColor(colors.primary).font('Helvetica-Bold').fontSize(11.5).text(fmtMoney(d.currency, d.total), totValX, totalsY + 3, { width: 92, align: 'right' });

    // Footer note
    doc.fillColor('#94A3B8').font('Helvetica').fontSize(8.5).text(
      `Sample Invoice Document (${seed.id}) — Generated for InvoiceIQ Extraction & Validation Testing.`,
      48,
      748,
      { width: 499, align: 'center' }
    );

    doc.end();
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

async function main() {
  const samplesDir = path.resolve(process.cwd(), 'samples');
  const pdfsDir = path.join(samplesDir, 'pdfs');
  fs.mkdirSync(pdfsDir, { recursive: true });

  const manifest = [];
  for (const seed of SAMPLE_SEEDS) {
    const filename = `${seed.id}.pdf`;
    const pdfPath = path.join(pdfsDir, filename);
    await generateInvoicePdf(seed, pdfPath);

    manifest.push({
      id: seed.id,
      title: seed.title,
      category: seed.category,
      layout_style: seed.layout_style,
      expected_error_summary: seed.expected_error_summary,
      filename,
      file_url: `/api/samples/${seed.id}/file`,
      raw_text: buildRawText(seed),
      ground_truth: seed.ground_truth,
    });
  }

  fs.writeFileSync(
    path.join(samplesDir, 'ground_truth.json'),
    JSON.stringify(manifest, null, 2),
    'utf-8'
  );
  console.log(`Generated ${manifest.length} sample invoice PDFs and samples/ground_truth.json`);
}

main().catch((err) => {
  console.error('Failed to generate samples:', err);
  process.exit(1);
});
