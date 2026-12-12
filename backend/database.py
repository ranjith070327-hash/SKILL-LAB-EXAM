"""
SQLite Persistence Layer for InvoiceIQ Python FastAPI Backend.
Uses parameterized queries exclusively to prevent SQL injection.
"""

from __future__ import annotations

import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from schemas import AccuracyReport, InvoiceData, ValidationResult

DB_PATH = Path(os.getenv("DATABASE_PATH", "./data/invoiceiq.db")).resolve()
DB_PATH.parent.mkdir(parents=True, exist_ok=True)


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS invoices (
                id TEXT PRIMARY KEY,
                source_type TEXT NOT NULL,
                sample_id TEXT,
                original_filename TEXT,
                stored_file_path TEXT,
                mime_type TEXT,
                file_size INTEGER,
                original_text TEXT,
                extraction_status TEXT NOT NULL,
                validation_status TEXT NOT NULL,
                processing_time_ms INTEGER NOT NULL,
                invoice_data_json TEXT NOT NULL,
                validation_result_json TEXT NOT NULL,
                accuracy_report_json TEXT,
                vendor_name TEXT,
                invoice_number TEXT,
                invoice_date TEXT,
                total_amount REAL,
                currency TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_invoices_created_at ON invoices(created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_invoices_validation_status ON invoices(validation_status);
            """
        )


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "source_type": row["source_type"],
        "sample_id": row["sample_id"],
        "original_filename": row["original_filename"],
        "mime_type": row["mime_type"],
        "file_size": row["file_size"],
        "original_text": row["original_text"],
        "has_file": bool(row["stored_file_path"]) or bool(row["sample_id"]),
        "extraction_status": row["extraction_status"],
        "validation_status": row["validation_status"],
        "processing_time_ms": row["processing_time_ms"],
        "invoice_data": json.loads(row["invoice_data_json"]),
        "validation_result": json.loads(row["validation_result_json"]),
        "accuracy_report": (
            json.loads(row["accuracy_report_json"]) if row["accuracy_report_json"] else None
        ),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def insert_invoice(
    *,
    invoice_id: str,
    source_type: str,
    sample_id: Optional[str],
    original_filename: Optional[str],
    stored_file_path: Optional[str],
    mime_type: Optional[str],
    file_size: Optional[int],
    original_text: Optional[str],
    processing_time_ms: int,
    invoice_data: InvoiceData,
    validation_result: ValidationResult,
    accuracy_report: Optional[AccuracyReport],
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO invoices (
                id, source_type, sample_id, original_filename, stored_file_path,
                mime_type, file_size, original_text, extraction_status, validation_status,
                processing_time_ms, invoice_data_json, validation_result_json, accuracy_report_json,
                vendor_name, invoice_number, invoice_date, total_amount, currency,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                invoice_id,
                source_type,
                sample_id,
                original_filename,
                stored_file_path,
                mime_type,
                file_size,
                original_text,
                "EXTRACTED",
                validation_result.status,
                processing_time_ms,
                invoice_data.model_dump_json(),
                validation_result.model_dump_json(),
                accuracy_report.model_dump_json() if accuracy_report else None,
                invoice_data.vendor_name,
                invoice_data.invoice_number,
                invoice_data.invoice_date,
                invoice_data.total,
                invoice_data.currency,
                now,
                now,
            ),
        )
    return get_invoice_by_id(invoice_id)  # type: ignore[return-value]


def list_invoices(
    *,
    search: Optional[str] = None,
    status: Optional[str] = None,
    source: Optional[str] = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
) -> List[Dict[str, Any]]:
    where: List[str] = []
    params: List[Any] = []

    if search and search.strip():
        q = f"%{search.strip().lower()}%"
        where.append(
            '(LOWER(COALESCE(vendor_name, "")) LIKE ? '
            'OR LOWER(COALESCE(invoice_number, "")) LIKE ? '
            'OR LOWER(COALESCE(original_filename, "")) LIKE ?)'
        )
        params.extend([q, q, q])

    if status and status != "ALL":
        where.append("validation_status = ?")
        params.append(status)

    if source and source != "ALL":
        if source == "REAL":
            where.append("source_type IN ('UPLOAD', 'TEXT')")
        else:
            where.append("source_type = ?")
            params.append(source)

    allowed_cols = {
        "created_at": "created_at",
        "invoice_date": "invoice_date",
        "total": "total_amount",
        "vendor": "vendor_name",
        "status": "validation_status",
    }
    col = allowed_cols.get(sort_by, "created_at")
    direction = "ASC" if sort_dir.lower() == "asc" else "DESC"

    query = f"SELECT * FROM invoices {'WHERE ' + ' AND '.join(where) if where else ''} ORDER BY {col} {direction}"
    with get_connection() as conn:
        rows = conn.execute(query, params).fetchall()
    return [_row_to_dict(r) for r in rows]


def get_invoice_by_id(invoice_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM invoices WHERE id = ?", (invoice_id,)).fetchone()
    return _row_to_dict(row) if row else None


def get_invoice_file_meta(invoice_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT stored_file_path, sample_id, mime_type, original_filename FROM invoices WHERE id = ?",
            (invoice_id,),
        ).fetchone()
    return dict(row) if row else None


def update_invoice(
    invoice_id: str,
    invoice_data: InvoiceData,
    validation_result: ValidationResult,
    accuracy_report: Optional[AccuracyReport],
) -> Optional[Dict[str, Any]]:
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        cur = conn.execute(
            """
            UPDATE invoices
            SET invoice_data_json = ?,
                validation_result_json = ?,
                validation_status = ?,
                accuracy_report_json = ?,
                vendor_name = ?,
                invoice_number = ?,
                invoice_date = ?,
                total_amount = ?,
                currency = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (
                invoice_data.model_dump_json(),
                validation_result.model_dump_json(),
                validation_result.status,
                accuracy_report.model_dump_json() if accuracy_report else None,
                invoice_data.vendor_name,
                invoice_data.invoice_number,
                invoice_data.invoice_date,
                invoice_data.total,
                invoice_data.currency,
                now,
                invoice_id,
            ),
        )
        if cur.rowcount == 0:
            return None
    return get_invoice_by_id(invoice_id)


def delete_invoice(invoice_id: str) -> Optional[str]:
    meta = get_invoice_file_meta(invoice_id)
    if not meta:
        return None
    with get_connection() as conn:
        conn.execute("DELETE FROM invoices WHERE id = ?", (invoice_id,))
    return meta.get("stored_file_path") or ""
