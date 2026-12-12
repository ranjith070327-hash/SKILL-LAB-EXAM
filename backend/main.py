"""
InvoiceIQ FastAPI Backend Server (Deployable Service for Render / Local Python).

Implements all REST API endpoints required in Part 15 with Pydantic validation,
independent rule-based validation, PyMuPDF + Gemini extraction, SQLite persistence,
Pandas CSV exports, and strict security controls.
"""

from __future__ import annotations

import json
import os
import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response

from database import (
    delete_invoice,
    get_invoice_by_id,
    get_invoice_file_meta,
    init_db,
    insert_invoice,
    list_invoices,
    update_invoice,
)
from export_service import build_line_items_csv, build_summary_csv
from gemini_extractor import extract_invoice_with_gemini
from schemas import AccuracyReport, InvoiceData, ValidateRequest
from validation import (
    DEFAULT_ROUNDING_TOLERANCE,
    compute_sample_accuracy,
    validate_invoice,
)

load_dotenv()

ROOT_DIR = Path(__file__).resolve().parent.parent
UPLOADS_DIR = (ROOT_DIR / "uploads").resolve()
SAMPLES_DIR = (ROOT_DIR / "samples").resolve()
SAMPLE_PDFS_DIR = (SAMPLES_DIR / "pdfs").resolve()
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "10"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

ALLOWED_MIME_TYPES = {"application/pdf", "image/png", "image/jpeg", "image/jpg"}
ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}

init_db()

app = FastAPI(
    title="InvoiceIQ API",
    description="AI-powered invoice & receipt data extraction with independent rule-based financial validation.",
    version="1.0.0",
)

allowed_origins = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:5173").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)


def _verify_magic_bytes(data: bytes, mime_type: str) -> bool:
    if len(data) < 4:
        return False
    if mime_type == "application/pdf":
        return data[:4] == b"%PDF"
    if mime_type == "image/png":
        return data[:4] == b"\x89PNG"
    if mime_type in ("image/jpeg", "image/jpg"):
        return data[:3] == b"\xff\xd8\xff"
    return False


def _safe_resolve(base_dir: Path, target: Path) -> Optional[Path]:
    resolved_base = base_dir.resolve()
    resolved_target = target.resolve()
    if resolved_base in resolved_target.parents:
        return resolved_target
    return None


def _load_samples() -> List[Dict[str, Any]]:
    manifest = SAMPLES_DIR / "ground_truth.json"
    if not manifest.exists():
        return []
    return json.loads(manifest.read_text(encoding="utf-8"))


@app.get("/api/health")
def health_check() -> Dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    configured = bool(api_key and api_key not in ("MY_GEMINI_API_KEY", "YOUR_GEMINI_API_KEY"))
    return {
        "status": "ok",
        "service": "InvoiceIQ FastAPI + Pydantic Backend",
        "database": "sqlite",
        "gemini_configured": configured,
        "rounding_tolerance": DEFAULT_ROUNDING_TOLERANCE,
        "max_upload_mb": MAX_UPLOAD_MB,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/samples")
def get_samples() -> Dict[str, Any]:
    return {"samples": _load_samples()}


@app.get("/api/samples/{sample_id}/file")
def get_sample_file(sample_id: str) -> FileResponse:
    if not re.match(r"^SAMPLE-\d{2}$", sample_id):
        raise HTTPException(status_code=400, detail="Invalid sample identifier.")
    target = _safe_resolve(SAMPLE_PDFS_DIR, SAMPLE_PDFS_DIR / f"{sample_id}.pdf")
    if not target or not target.exists():
        raise HTTPException(status_code=404, detail="Sample document not found.")
    return FileResponse(str(target), media_type="application/pdf", filename=f"{sample_id}.pdf")


@app.post("/api/invoices/extract", status_code=201)
async def extract_invoice(
    request: Request,
    file: Optional[UploadFile] = File(default=None),
    text: Optional[str] = Form(default=None),
    sample_id: Optional[str] = Form(default=None),
    tolerance: float = Form(default=DEFAULT_ROUNDING_TOLERANCE),
) -> Dict[str, Any]:
    started = time.perf_counter()

    # Also support JSON body for pasted text / sample_id extraction
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        body = await request.json()
        text = body.get("text")
        sample_id = body.get("sample_id")
        tolerance = float(body.get("tolerance", DEFAULT_ROUNDING_TOLERANCE))

    source_type = "UPLOAD"
    stored_path: Optional[str] = None
    original_filename: Optional[str] = None
    mime_type: Optional[str] = None
    file_size: Optional[int] = None
    original_text: Optional[str] = None
    file_bytes: Optional[bytes] = None
    sample_meta: Optional[Dict[str, Any]] = None

    if sample_id:
        samples = _load_samples()
        sample_meta = next((s for s in samples if s["id"] == sample_id), None)
        if not sample_meta:
            raise HTTPException(status_code=404, detail=f'Sample invoice "{sample_id}" not found.')
        pdf_path = _safe_resolve(SAMPLE_PDFS_DIR, SAMPLE_PDFS_DIR / sample_meta["filename"])
        if not pdf_path or not pdf_path.exists():
            raise HTTPException(status_code=404, detail="Sample PDF missing on disk.")
        source_type = "SAMPLE"
        original_filename = sample_meta["filename"]
        mime_type = "application/pdf"
        file_bytes = pdf_path.read_bytes()
        file_size = len(file_bytes)
        original_text = sample_meta.get("raw_text")
    elif file is not None:
        ext = Path(file.filename or "").suffix.lower()
        declared_mime = (file.content_type or "").lower()
        if declared_mime not in ALLOWED_MIME_TYPES or ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail="Unsupported file format. Only PDF, PNG, JPG, and JPEG are allowed.",
            )
        file_bytes = await file.read()
        if not file_bytes:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")
        if len(file_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413, detail=f"File exceeds {MAX_UPLOAD_MB} MB limit."
            )
        normalized_mime = "image/jpeg" if declared_mime == "image/jpg" else declared_mime
        if not _verify_magic_bytes(file_bytes, normalized_mime):
            raise HTTPException(
                status_code=400,
                detail="File content does not match declared file format.",
            )
        source_type = "UPLOAD"
        mime_type = normalized_mime
        file_size = len(file_bytes)
        original_filename = Path(file.filename or "invoice").name[:160]
    elif text and text.strip():
        cleaned = text.strip()
        if len(cleaned) < 10:
            raise HTTPException(status_code=400, detail="Invoice text is too short.")
        if len(cleaned) > 80_000:
            raise HTTPException(status_code=400, detail="Invoice text exceeds 80,000 characters.")
        source_type = "TEXT"
        original_text = cleaned
        original_filename = "Pasted Invoice Text"
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide a PDF/image file, pasted invoice text, or sample_id.",
        )

    try:
        extracted = extract_invoice_with_gemini(
            file_bytes=file_bytes,
            mime_type=mime_type,
            raw_text=original_text if source_type == "TEXT" else None,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    validation_res = validate_invoice(extracted, tolerance=tolerance)
    accuracy_report: Optional[AccuracyReport] = None
    if sample_meta:
        gt = InvoiceData.model_validate(sample_meta["ground_truth"])
        accuracy_report = compute_sample_accuracy(sample_meta["id"], extracted, gt)

    invoice_id = str(uuid.uuid4())
    if source_type == "UPLOAD" and file_bytes and mime_type:
        out_ext = ".pdf" if mime_type == "application/pdf" else ".png" if mime_type == "image/png" else ".jpg"
        safe_out = _safe_resolve(UPLOADS_DIR, UPLOADS_DIR / f"{invoice_id}{out_ext}")
        if safe_out:
            safe_out.write_bytes(file_bytes)
            stored_path = str(safe_out)

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    return insert_invoice(
        invoice_id=invoice_id,
        source_type=source_type,
        sample_id=sample_meta["id"] if sample_meta else None,
        original_filename=original_filename,
        stored_file_path=stored_path,
        mime_type=mime_type,
        file_size=file_size,
        original_text=original_text,
        processing_time_ms=elapsed_ms,
        invoice_data=extracted,
        validation_result=validation_res,
        accuracy_report=accuracy_report,
    )


@app.post("/api/invoices/validate")
def validate_endpoint(payload: ValidateRequest) -> Dict[str, Any]:
    result = validate_invoice(payload.invoice_data, tolerance=payload.tolerance)
    return result.model_dump()


@app.get("/api/invoices")
def get_invoices(
    search: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    sort_by: str = Query(default="created_at"),
    sort_dir: str = Query(default="desc"),
) -> Dict[str, Any]:
    rows = list_invoices(
        search=search, status=status, source=source, sort_by=sort_by, sort_dir=sort_dir
    )
    return {"invoices": rows, "total": len(rows)}


@app.get("/api/invoices/export/all-csv")
def export_all_csv() -> Response:
    rows = list_invoices()
    csv_text = build_summary_csv(rows)
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="invoiceiq_all_invoices.csv"'},
    )


@app.get("/api/invoices/{invoice_id}")
def get_invoice(invoice_id: str) -> Dict[str, Any]:
    record = get_invoice_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice record not found.")
    return record


@app.get("/api/invoices/{invoice_id}/file")
def get_invoice_file(invoice_id: str, download: int = 0) -> FileResponse:
    meta = get_invoice_file_meta(invoice_id)
    if not meta:
        raise HTTPException(status_code=404, detail="Invoice record not found.")

    target: Optional[Path] = None
    if meta.get("stored_file_path"):
        target = _safe_resolve(UPLOADS_DIR, Path(meta["stored_file_path"]))
    elif meta.get("sample_id") and re.match(r"^SAMPLE-\d{2}$", meta["sample_id"]):
        target = _safe_resolve(SAMPLE_PDFS_DIR, SAMPLE_PDFS_DIR / f"{meta['sample_id']}.pdf")

    if not target or not target.exists():
        raise HTTPException(status_code=404, detail="Original file not available.")

    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", meta.get("original_filename") or "invoice")
    disposition = "attachment" if download == 1 else "inline"
    return FileResponse(
        str(target),
        media_type=meta.get("mime_type") or "application/pdf",
        headers={"Content-Disposition": f'{disposition}; filename="{safe_name}"'},
    )


@app.put("/api/invoices/{invoice_id}")
def put_invoice(invoice_id: str, payload: ValidateRequest) -> Dict[str, Any]:
    existing = get_invoice_by_id(invoice_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Invoice record not found.")

    validation_res = validate_invoice(payload.invoice_data, tolerance=payload.tolerance)
    accuracy_report: Optional[AccuracyReport] = None
    if existing.get("sample_id"):
        sample_meta = next((s for s in _load_samples() if s["id"] == existing["sample_id"]), None)
        if sample_meta:
            gt = InvoiceData.model_validate(sample_meta["ground_truth"])
            accuracy_report = compute_sample_accuracy(sample_meta["id"], payload.invoice_data, gt)

    updated = update_invoice(invoice_id, payload.invoice_data, validation_res, accuracy_report)
    if not updated:
        raise HTTPException(status_code=404, detail="Invoice record not found.")
    return updated


@app.delete("/api/invoices/{invoice_id}")
def remove_invoice(invoice_id: str) -> Dict[str, Any]:
    stored = delete_invoice(invoice_id)
    if stored is None:
        raise HTTPException(status_code=404, detail="Invoice record not found.")
    if stored:
        safe_path = _safe_resolve(UPLOADS_DIR, Path(stored))
        if safe_path and safe_path.exists():
            safe_path.unlink(missing_ok=True)
    return {"deleted": True, "id": invoice_id}


@app.get("/api/invoices/{invoice_id}/export/csv")
def export_invoice_csv(invoice_id: str, type: str = Query(default="summary")) -> Response:
    record = get_invoice_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice record not found.")
    inv_no = re.sub(
        r"[^a-zA-Z0-9_-]",
        "_",
        record["invoice_data"].get("invoice_number") or invoice_id[:8],
    )
    if type == "line_items":
        csv_text = build_line_items_csv(record)
        filename = f"invoice_{inv_no}_line_items.csv"
    else:
        csv_text = build_summary_csv([record])
        filename = f"invoice_{inv_no}_summary.csv"
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/invoices/{invoice_id}/export/json")
def export_invoice_json(invoice_id: str) -> Response:
    record = get_invoice_by_id(invoice_id)
    if not record:
        raise HTTPException(status_code=404, detail="Invoice record not found.")
    inv_no = re.sub(
        r"[^a-zA-Z0-9_-]",
        "_",
        record["invoice_data"].get("invoice_number") or invoice_id[:8],
    )
    return Response(
        content=json.dumps(record["invoice_data"], indent=2),
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="invoice_{inv_no}.json"'},
    )


@app.get("/api/analytics")
def analytics() -> Dict[str, Any]:
    records = list_invoices()
    total = len(records)
    real_count = sum(1 for r in records if r["source_type"] != "SAMPLE")
    sample_count = sum(1 for r in records if r["source_type"] == "SAMPLE")
    validated_count = sum(1 for r in records if r["validation_status"] == "VALIDATED")
    review_count = sum(1 for r in records if r["validation_status"] == "REVIEW_REQUIRED")
    mismatch_count = sum(1 for r in records if r["validation_status"] == "MISMATCH_DETECTED")
    avg_proc = round(sum(r["processing_time_ms"] for r in records) / total) if total else 0

    err_cats = {
        "Financial Mismatch": 0,
        "Line Item Error": 0,
        "Missing Field": 0,
        "Date Anomaly": 0,
        "Low Confidence": 0,
    }
    missing_fields_count = 0
    day_buckets: Dict[str, Dict[str, int]] = {}
    field_acc: Dict[str, Dict[str, Any]] = {}
    evaluated_samples = 0
    matched_total = 0
    expected_total = 0

    for rec in records:
        vr = rec["validation_result"]
        for issue in vr.get("errors", []) + vr.get("warnings", []):
            cat = issue.get("category")
            if cat == "FINANCIAL":
                err_cats["Financial Mismatch"] += 1
            elif cat == "LINE_ITEM":
                err_cats["Line Item Error"] += 1
            elif cat == "MISSING_FIELD":
                err_cats["Missing Field"] += 1
                missing_fields_count += 1
            elif cat == "DATE":
                err_cats["Date Anomaly"] += 1
            elif cat == "CONFIDENCE":
                err_cats["Low Confidence"] += 1

        day = rec["created_at"][:10]
        bucket = day_buckets.setdefault(day, {"processed": 0, "validated": 0, "flagged": 0})
        bucket["processed"] += 1
        if rec["validation_status"] == "VALIDATED":
            bucket["validated"] += 1
        else:
            bucket["flagged"] += 1

        acc = rec.get("accuracy_report")
        if acc:
            evaluated_samples += 1
            matched_total += acc["matched_fields"]
            expected_total += acc["total_fields"]
            for comp in acc["comparisons"]:
                slot = field_acc.setdefault(
                    comp["field"], {"label": comp["label"], "matched": 0, "total": 0}
                )
                slot["total"] += 1
                if comp["matched"]:
                    slot["matched"] += 1

    return {
        "total_invoices": total,
        "real_invoices": real_count,
        "sample_runs": sample_count,
        "validated_count": validated_count,
        "review_required_count": review_count,
        "mismatch_count": mismatch_count,
        "missing_fields_count": missing_fields_count,
        "avg_processing_time_ms": avg_proc,
        "extraction_accuracy": {
            "evaluated_samples": evaluated_samples,
            "overall_percentage": (
                round((matched_total / expected_total) * 100, 2) if expected_total else None
            ),
            "by_field": [
                {
                    "field": k,
                    "label": v["label"],
                    "matched": v["matched"],
                    "total": v["total"],
                    "accuracy": round((v["matched"] / v["total"]) * 100, 2) if v["total"] else 0.0,
                }
                for k, v in field_acc.items()
            ],
        },
        "validation_rate_percentage": round((validated_count / total) * 100, 2) if total else None,
        "activity_series": [
            {"date": day, **stats} for day, stats in sorted(day_buckets.items())
        ],
        "status_distribution": [
            {"name": "Validated", "key": "VALIDATED", "value": validated_count},
            {"name": "Review Required", "key": "REVIEW_REQUIRED", "value": review_count},
            {"name": "Mismatch Detected", "key": "MISMATCH_DETECTED", "value": mismatch_count},
        ],
        "error_categories": [{"category": k, "count": v} for k, v in err_cats.items()],
    }
