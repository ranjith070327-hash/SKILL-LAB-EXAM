import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';

import type { SampleInvoiceMeta } from './src/types/invoice.ts';
import { extractInvoiceWithGemini } from './server/gemini.ts';
import {
  computeSampleAccuracy,
  DEFAULT_ROUNDING_TOLERANCE,
  parseStrictInvoiceData,
  validateInvoice,
} from './server/validation.ts';
import {
  deleteInvoiceRecord,
  getAnalyticsSummary,
  getInvoiceById,
  getInvoiceFileMeta,
  insertInvoice,
  listInvoices,
  updateInvoiceRecord,
} from './server/db.ts';
import { buildLineItemsCsv, buildSummaryCsv } from './server/export.ts';

const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 10);
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const SAMPLES_DIR = path.resolve(process.cwd(), 'samples');
const SAMPLE_PDFS_DIR = path.resolve(SAMPLES_DIR, 'pdfs');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg']);

function verifyFileMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  return false;
}

function loadSamplesManifest(): SampleInvoiceMeta[] {
  const manifestPath = path.join(SAMPLES_DIR, 'ground_truth.json');
  if (!fs.existsSync(manifestPath)) return [];
  return JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as SampleInvoiceMeta[];
}

function safeResolveInside(baseDir: string, targetPath: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mime) || !ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Unsupported file format. Only PDF, PNG, JPG, and JPEG files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  const allowedOriginsEnv = process.env.ALLOWED_ORIGINS || '';
  const allowedOrigins = allowedOriginsEnv
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || process.env.NODE_ENV !== 'production' || allowedOrigins.length === 0) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by CORS policy.'));
        }
      },
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
    })
  );

  app.use(express.json({ limit: '2mb' }));

  // ==================== API ROUTES ====================

  app.get('/api/health', (_req, res) => {
    const hasGeminiKey = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY' &&
        process.env.GEMINI_API_KEY !== 'YOUR_GEMINI_API_KEY'
    );
    res.json({
      status: 'ok',
      service: 'InvoiceIQ Live Runtime API',
      database: 'sqlite',
      gemini_configured: hasGeminiKey,
      rounding_tolerance: DEFAULT_ROUNDING_TOLERANCE,
      max_upload_mb: MAX_UPLOAD_MB,
      timestamp: new Date().toISOString(),
    });
  });

  // Sample invoices list
  app.get('/api/samples', (_req, res) => {
    const samples = loadSamplesManifest();
    res.json({ samples });
  });

  // Serve sample PDF safely
  app.get('/api/samples/:sampleId/file', (req, res) => {
    const sampleId = req.params.sampleId;
    if (!/^SAMPLE-\d{2}$/.test(sampleId)) {
      res.status(400).json({ error: 'Invalid sample identifier.' });
      return;
    }
    const target = safeResolveInside(SAMPLE_PDFS_DIR, path.join(SAMPLE_PDFS_DIR, `${sampleId}.pdf`));
    if (!target || !fs.existsSync(target)) {
      res.status(404).json({ error: 'Sample document not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${sampleId}.pdf"`);
    res.sendFile(target);
  });

  // POST /api/invoices/extract — accepts multipart upload OR JSON { text } OR JSON { sample_id }
  app.post('/api/invoices/extract', (req, res) => {
    const contentType = req.headers['content-type'] || '';
    const handleExtraction = async () => {
      const startedAt = Date.now();
      const toleranceRaw = req.body?.tolerance;
      const tolerance =
        toleranceRaw !== undefined && Number.isFinite(Number(toleranceRaw)) && Number(toleranceRaw) >= 0
          ? Number(toleranceRaw)
          : DEFAULT_ROUNDING_TOLERANCE;

      const sampleId = typeof req.body?.sample_id === 'string' ? req.body.sample_id.trim() : null;
      const pastedText = typeof req.body?.text === 'string' ? req.body.text.trim() : null;
      const uploadedFile = req.file;

      let sourceType: 'UPLOAD' | 'TEXT' | 'SAMPLE' = 'UPLOAD';
      let storedFilePath: string | null = null;
      let originalFilename: string | null = null;
      let mimeType: string | null = null;
      let fileSize: number | null = null;
      let originalText: string | null = null;
      let extractBuffer: Buffer | undefined;
      let sampleMeta: SampleInvoiceMeta | undefined;

      if (sampleId) {
        const samples = loadSamplesManifest();
        sampleMeta = samples.find((s) => s.id === sampleId);
        if (!sampleMeta) {
          res.status(404).json({ error: `Sample invoice "${sampleId}" not found.` });
          return;
        }
        const pdfPath = safeResolveInside(SAMPLE_PDFS_DIR, path.join(SAMPLE_PDFS_DIR, sampleMeta.filename));
        if (!pdfPath || !fs.existsSync(pdfPath)) {
          res.status(404).json({ error: 'Sample PDF file is missing on server.' });
          return;
        }
        sourceType = 'SAMPLE';
        originalFilename = sampleMeta.filename;
        mimeType = 'application/pdf';
        extractBuffer = fs.readFileSync(pdfPath);
        fileSize = extractBuffer.length;
        originalText = sampleMeta.raw_text;
      } else if (uploadedFile) {
        if (!uploadedFile.buffer || uploadedFile.buffer.length === 0) {
          res.status(400).json({ error: 'Uploaded file is empty.' });
          return;
        }
        const normalizedMime = uploadedFile.mimetype === 'image/jpg' ? 'image/jpeg' : uploadedFile.mimetype;
        if (!verifyFileMagicBytes(uploadedFile.buffer, normalizedMime)) {
          res.status(400).json({
            error: 'File content does not match its declared type. Upload a valid PDF, PNG, or JPEG file.',
          });
          return;
        }
        sourceType = 'UPLOAD';
        mimeType = normalizedMime;
        fileSize = uploadedFile.size;
        originalFilename = path.basename(uploadedFile.originalname || 'invoice').slice(0, 160);
        extractBuffer = uploadedFile.buffer;
      } else if (pastedText) {
        if (pastedText.length < 10) {
          res.status(400).json({ error: 'Invoice text is too short. Please paste complete invoice details.' });
          return;
        }
        if (pastedText.length > 80_000) {
          res.status(400).json({ error: 'Invoice text exceeds maximum permitted length (80,000 characters).' });
          return;
        }
        sourceType = 'TEXT';
        originalText = pastedText;
        originalFilename = 'Pasted Invoice Text';
      } else {
        res.status(400).json({ error: 'Provide an invoice file (PDF/PNG/JPG), pasted text, or a sample_id.' });
        return;
      }

      const extractedData = await extractInvoiceWithGemini({
        fileBuffer: extractBuffer,
        mimeType: mimeType || undefined,
        text: sourceType === 'TEXT' ? originalText || undefined : undefined,
      });

      const validationResult = validateInvoice(extractedData, tolerance);
      const accuracyReport = sampleMeta
        ? computeSampleAccuracy(sampleMeta.id, extractedData, sampleMeta.ground_truth)
        : null;

      const id = crypto.randomUUID();
      if (sourceType === 'UPLOAD' && extractBuffer && mimeType) {
        const ext =
          mimeType === 'application/pdf' ? '.pdf' : mimeType === 'image/png' ? '.png' : '.jpg';
        const safePath = safeResolveInside(UPLOADS_DIR, path.join(UPLOADS_DIR, `${id}${ext}`));
        if (safePath) {
          fs.writeFileSync(safePath, extractBuffer);
          storedFilePath = safePath;
        }
      }

      const processingTimeMs = Date.now() - startedAt;
      const record = insertInvoice({
        id,
        source_type: sourceType,
        sample_id: sampleMeta?.id ?? null,
        original_filename: originalFilename,
        stored_file_path: storedFilePath,
        mime_type: mimeType,
        file_size: fileSize,
        original_text: originalText,
        extraction_status: 'EXTRACTED',
        processing_time_ms: processingTimeMs,
        invoice_data: extractedData,
        validation_result: validationResult,
        accuracy_report: accuracyReport,
      });

      res.status(201).json(record);
    };

    if (contentType.includes('multipart/form-data')) {
      upload.single('file')(req, res, (err) => {
        if (err) {
          const status = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
          res.status(status).json({ error: err.message });
          return;
        }
        handleExtraction().catch((e: unknown) => {
          const message = e instanceof Error ? e.message : 'Invoice extraction failed.';
          const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
          res.status(status).json({ error: message });
        });
      });
    } else {
      handleExtraction().catch((e: unknown) => {
        const message = e instanceof Error ? e.message : 'Invoice extraction failed.';
        const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
        res.status(status).json({ error: message });
      });
    }
  });

  // POST /api/invoices/validate — standalone rule-based validation endpoint
  app.post('/api/invoices/validate', (req, res) => {
    try {
      const payload = req.body?.invoice_data ?? req.body;
      const toleranceRaw = req.body?.tolerance;
      const tolerance =
        toleranceRaw !== undefined && Number.isFinite(Number(toleranceRaw)) && Number(toleranceRaw) >= 0
          ? Number(toleranceRaw)
          : DEFAULT_ROUNDING_TOLERANCE;
      const parsed = parseStrictInvoiceData(payload);
      const result = validateInvoice(parsed, tolerance);
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid invoice data.';
      res.status(422).json({ error: msg });
    }
  });

  // GET /api/invoices — list/search/filter/sort
  app.get('/api/invoices', (req, res) => {
    const invoices = listInvoices({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      source: typeof req.query.source === 'string' ? req.query.source : undefined,
      sortBy: typeof req.query.sort_by === 'string' ? req.query.sort_by : undefined,
      sortDir: typeof req.query.sort_dir === 'string' ? req.query.sort_dir : undefined,
    });
    res.json({ invoices, total: invoices.length });
  });

  // GET /api/invoices/export/all-csv — export all invoices summary CSV
  app.get('/api/invoices/export/all-csv', (_req, res) => {
    const invoices = listInvoices();
    const csv = buildSummaryCsv(invoices);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="invoiceiq_all_invoices.csv"');
    res.send(csv);
  });

  // GET /api/invoices/:id
  app.get('/api/invoices/:id', (req, res) => {
    const record = getInvoiceById(req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }
    res.json(record);
  });

  // GET /api/invoices/:id/file — confined original document preview/download
  app.get('/api/invoices/:id/file', (req, res) => {
    const meta = getInvoiceFileMeta(req.params.id);
    if (!meta) {
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }

    let filePath: string | null = null;
    if (meta.stored_file_path) {
      filePath = safeResolveInside(UPLOADS_DIR, meta.stored_file_path);
    } else if (meta.sample_id && /^SAMPLE-\d{2}$/.test(meta.sample_id)) {
      filePath = safeResolveInside(SAMPLE_PDFS_DIR, path.join(SAMPLE_PDFS_DIR, `${meta.sample_id}.pdf`));
    }

    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Original document file is not available for this record.' });
      return;
    }

    const download = req.query.download === '1';
    const safeName = (meta.original_filename || 'invoice').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', meta.mime_type || 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${safeName}"`
    );
    res.sendFile(filePath);
  });

  // PUT /api/invoices/:id — save edited fields & revalidate
  app.put('/api/invoices/:id', (req, res) => {
    const existing = getInvoiceById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }

    try {
      const payload = req.body?.invoice_data ?? req.body;
      const toleranceRaw = req.body?.tolerance;
      const tolerance =
        toleranceRaw !== undefined && Number.isFinite(Number(toleranceRaw)) && Number(toleranceRaw) >= 0
          ? Number(toleranceRaw)
          : DEFAULT_ROUNDING_TOLERANCE;
      const parsed = parseStrictInvoiceData(payload);
      const validationResult = validateInvoice(parsed, tolerance);

      let accuracyReport = existing.accuracy_report;
      if (existing.sample_id) {
        const samples = loadSamplesManifest();
        const sampleMeta = samples.find((s) => s.id === existing.sample_id);
        if (sampleMeta) {
          accuracyReport = computeSampleAccuracy(sampleMeta.id, parsed, sampleMeta.ground_truth);
        }
      }

      const updated = updateInvoiceRecord(req.params.id, parsed, validationResult, accuracyReport);
      res.json(updated);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid invoice data.';
      res.status(422).json({ error: msg });
    }
  });

  // DELETE /api/invoices/:id
  app.delete('/api/invoices/:id', (req, res) => {
    const { deleted, storedFilePath } = deleteInvoiceRecord(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }
    if (storedFilePath) {
      const safePath = safeResolveInside(UPLOADS_DIR, storedFilePath);
      if (safePath && fs.existsSync(safePath)) {
        try {
          fs.unlinkSync(safePath);
        } catch {
          // Best-effort cleanup
        }
      }
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // GET /api/invoices/:id/export/csv (?type=line_items for separate line items CSV)
  app.get('/api/invoices/:id/export/csv', (req, res) => {
    const record = getInvoiceById(req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }
    const isLineItems = req.query.type === 'line_items';
    const safeInvNo = (record.invoice_data.invoice_number || record.id.slice(0, 8)).replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    const csv = isLineItems ? buildLineItemsCsv(record) : buildSummaryCsv([record]);
    const filename = isLineItems
      ? `invoice_${safeInvNo}_line_items.csv`
      : `invoice_${safeInvNo}_summary.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  });

  // GET /api/invoices/:id/export/json
  app.get('/api/invoices/:id/export/json', (req, res) => {
    const record = getInvoiceById(req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }
    const safeInvNo = (record.invoice_data.invoice_number || record.id.slice(0, 8)).replace(
      /[^a-zA-Z0-9_-]/g,
      '_'
    );
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="invoice_${safeInvNo}.json"`);
    res.send(JSON.stringify(record.invoice_data, null, 2));
  });

  // GET /api/analytics
  app.get('/api/analytics', (_req, res) => {
    res.json(getAnalyticsSummary());
  });

  // ==================== FRONTEND SERVING ====================
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InvoiceIQ server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start InvoiceIQ server:', err);
  process.exit(1);
});
