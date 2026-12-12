# InvoiceIQ — AI Invoice & Receipt Extraction and Validation Platform

InvoiceIQ is a full-stack invoice and receipt processing platform that combines **server-side Gemini AI multimodal extraction**, an **independent rule-based financial validation engine**, a **side-by-side human review & editing workspace**, **SQLite persistence**, **CSV/JSON exports**, and **ground-truth accuracy analytics**.

---

## Core Architecture

1. **Frontend (React 19 + Vite + TypeScript + Tailwind CSS + Recharts)**
   - **Dashboard**: Real-time KPI summary cards, processing activity area chart, validation outcome breakdown, and recent invoice ledger.
   - **Upload Invoice**: Drag-and-drop PDF/PNG/JPG upload (with client + server magic-byte validation) or raw invoice text pasting with staged extraction progress.
   - **Side-by-Side Review Workspace**: Zoomable original PDF/image/text viewer alongside editable invoice metadata, line items, per-field confidence indicators, prominent financial audit banners, live revalidation, and one-click CSV/Line-Items CSV/JSON exports.
   - **Sample Invoices Benchmark**: 15 pre-generated synthetic test PDFs (`samples/pdfs/SAMPLE-01.pdf` – `SAMPLE-15.pdf`) — 10 valid invoices and 5 deliberate error cases — paired with `samples/ground_truth.json` for measuring real field-level extraction accuracy.
   - **Invoice History**: Searchable, filterable (by validation status and source), sortable ledger with CSV/JSON exports and delete confirmation.
   - **Analytics**: Distinguishes **Extraction Accuracy** (exact matches against ground truth on sample runs) from **Financial Validation Pass Rate**, plus error category distributions and processing latency metrics.
   - **Settings**: Light/dark mode toggle, configurable rounding tolerance, optional external FastAPI backend URL override, and live `/api/health` diagnostics.

2. **Live Node.js + Express + SQLite Runtime (`server.ts`, `server/*`)**
   - Serves both the React SPA and all `/api/*` endpoints on port `3000`.
   - Calls `@google/genai` strictly server-side using `process.env.GEMINI_API_KEY` with a fixed structured `responseSchema`.
   - Persists records in SQLite (`data/invoiceiq.db`) using Node's built-in `node:sqlite` with parameterized queries.

3. **Deployable Python FastAPI + Pydantic v2 Backend (`backend/*`)**
   - Full feature-parity Python implementation using FastAPI, Pydantic v2, PyMuPDF (`fitz`), `google-genai`, SQLite, and Pandas CSV export.
   - Ready for deployment to Render via `render.yaml` and Vercel frontend deployment via `vercel.json`.

---

## Independent Financial Validation Rules

Gemini extracts values **verbatim without silently correcting arithmetic**. The deterministic validation engine (`server/validation.ts` and `backend/validation.py`) audits every invoice independently:

- **Line Items**: `quantity × unit_price = amount` (within configurable tolerance, default `±0.01`).
- **Subtotal**: `sum(line_items.amount) = subtotal`.
- **Grand Total**: `subtotal + tax - discount = total`.
- **Calendar Dates**: Valid `YYYY-MM-DD` calendar dates and `due_date >= invoice_date`.
- **Mandatory Fields**: Flags missing `vendor_name`, `invoice_number`, `invoice_date`, `total`, or `line_items` (and warns on missing `subtotal` or `tax`).
- **Confidence Thresholds**: Flags fields or line items with extraction confidence `< 0.70` for human review.

Validation statuses:
- `VALIDATED` — All math, date, required field, and confidence checks pass.
- `REVIEW_REQUIRED` — Missing fields, date anomalies, or low-confidence values need verification.
- `MISMATCH_DETECTED` — One or more line-item, subtotal, or grand total arithmetic errors detected.

---

## Quick Start (Local Development)

### Node.js + React Runtime (Default)

```bash
npm install
cp .env.example .env
# Add your GEMINI_API_KEY in .env
npm run dev
```

The app and API will be served at `http://localhost:3000`.

### Useful Scripts

```bash
npm run build             # Production Vite build into dist/
npm run lint              # TypeScript type-check (tsc --noEmit)
npm test                  # Run automated validation, benchmark & CSV security tests
npm run generate-samples  # Regenerate the 15 sample PDFs and ground_truth.json
```

### Python FastAPI Backend (Optional Standalone / Render Deployment)

```bash
pip install -r requirements.txt
export GEMINI_API_KEY="your-key"
uvicorn main:app --app-dir backend --host 0.0.0.0 --port 8000
```

To connect the frontend to the standalone FastAPI service, set `VITE_API_BASE_URL=http://localhost:8000` or enter the URL under **Settings -> Backend API & Validation Engine**.

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Runtime status, database info, Gemini config check |
| `GET` | `/api/samples` | List the 15 generated sample invoices and ground truth |
| `GET` | `/api/samples/:sampleId/file` | Serve a sample invoice PDF |
| `POST` | `/api/invoices/extract` | Extract from multipart file upload, JSON `{ text }`, or `{ sample_id }` |
| `POST` | `/api/invoices/validate` | Run standalone rule-based validation on an invoice JSON payload |
| `GET` | `/api/invoices` | List, search, filter, and sort persisted invoices |
| `GET` | `/api/invoices/:id` | Retrieve a single persisted invoice record |
| `GET` | `/api/invoices/:id/file` | Serve or download the original uploaded/sample document |
| `PUT` | `/api/invoices/:id` | Save human edits, revalidate, and recompute sample accuracy |
| `DELETE` | `/api/invoices/:id` | Delete an invoice record and clean up uploaded file |
| `GET` | `/api/invoices/:id/export/csv` | Export Summary CSV (or `?type=line_items` for Line Items CSV) |
| `GET` | `/api/invoices/:id/export/json` | Export structured invoice JSON |
| `GET` | `/api/invoices/export/all-csv` | Export all persisted invoices as Summary CSV |
| `GET` | `/api/analytics` | Live aggregated metrics, field accuracy, and chart series |

---

## Security Controls

- **Server-Only Secrets**: `GEMINI_API_KEY` is read strictly on the backend and never exposed to browser JavaScript.
- **Upload Validation**: Enforces file extension, MIME type, 10 MB size limit, and binary magic bytes (`%PDF`, PNG, JPEG) plus path confinement for file serving/cleanup.
- **SQL & CSV Safety**: Parameterized SQLite bindings throughout; CSV exports neutralize leading spreadsheet formula characters (`=`, `+`, `-`, `@`).
