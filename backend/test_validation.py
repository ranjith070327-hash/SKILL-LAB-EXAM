"""
Pytest unit tests for the deployable Python FastAPI + Pydantic validation engine.
Run via: pytest backend/test_validation.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "backend"))

from schemas import InvoiceData, LineItem  # noqa: E402
from validation import compute_sample_accuracy, validate_invoice  # noqa: E402


def _make_valid_invoice(**overrides) -> InvoiceData:
    base = {
        "vendor_name": "Apex Precision Components Pvt Ltd",
        "vendor_address": "44 Industrial Estate, Pune 411018",
        "invoice_number": "APC-2026-0412",
        "invoice_date": "2026-03-10",
        "due_date": "2026-04-09",
        "currency": "INR",
        "customer_name": "Meridian Robotics Ltd",
        "customer_address": "88 Tech Park, Bengaluru 560103",
        "line_items": [
            LineItem(description="CNC Bracket", quantity=4, unit_price=250.0, amount=1000.0, confidence=0.98),
            LineItem(description="Fastener Kit", quantity=2, unit_price=150.0, amount=300.0, confidence=0.96),
        ],
        "subtotal": 1300.0,
        "tax": 234.0,
        "discount": 50.0,
        "total": 1484.0,
        "payment_terms": "Net 30",
        "field_confidence": {"vendor_name": 0.99, "total": 0.99},
    }
    base.update(overrides)
    return InvoiceData(**base)


def test_valid_invoice_passes():
    res = validate_invoice(_make_valid_invoice())
    assert res.is_valid is True
    assert res.status == "VALIDATED"
    assert res.expected_total == 1484.0
    assert res.difference == 0.0


def test_total_mismatch_detected():
    inv = _make_valid_invoice(total=1520.0)
    res = validate_invoice(inv)
    assert res.is_valid is False
    assert res.status == "MISMATCH_DETECTED"
    assert res.expected_total == 1484.0
    assert res.actual_total == 1520.0
    assert any(e.code == "TOTAL_MISMATCH" for e in res.errors)


def test_due_date_before_invoice_date():
    inv = _make_valid_invoice(invoice_date="2026-05-15", due_date="2026-05-01")
    res = validate_invoice(inv)
    assert res.status == "REVIEW_REQUIRED"
    assert any(e.code == "DUE_DATE_BEFORE_INVOICE_DATE" for e in res.errors)


def test_ground_truth_samples_parity():
    manifest = json.loads((ROOT_DIR / "samples" / "ground_truth.json").read_text(encoding="utf-8"))
    assert len(manifest) == 15
    for sample in manifest:
        gt = InvoiceData.model_validate(sample["ground_truth"])
        res = validate_invoice(gt)
        acc = compute_sample_accuracy(sample["id"], gt, gt)
        assert acc.accuracy_percentage == 100.0
        if sample["category"] == "VALID":
            assert res.status == "VALIDATED"
        else:
            assert res.status != "VALIDATED"
