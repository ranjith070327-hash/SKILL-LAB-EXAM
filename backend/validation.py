"""
Independent Rule-Based Validation Engine for InvoiceIQ (Part 8).

Runs completely independently of Gemini AI. Never silently corrects invoice amounts.
Distinguishes financial mismatches from missing required fields, date anomalies,
and low-confidence warnings.
"""

from __future__ import annotations

import os
from datetime import date
from typing import Dict, List, Optional

from schemas import (
    AccuracyReport,
    FieldComparison,
    InvoiceData,
    ValidationIssue,
    ValidationResult,
)

DEFAULT_ROUNDING_TOLERANCE = float(os.getenv("ROUNDING_TOLERANCE", "0.01"))
HIGH_CONFIDENCE_THRESHOLD = 0.90
MEDIUM_CONFIDENCE_THRESHOLD = 0.70


def _currency_symbol(currency: str) -> str:
    symbols: Dict[str, str] = {
        "INR": "₹",
        "USD": "$",
        "EUR": "€",
        "GBP": "£",
    }
    return symbols.get((currency or "").upper(), f"{currency} ")


def _fmt_amount(currency: str, amount: float) -> str:
    return f"{_currency_symbol(currency)}{amount:.2f}"


def classify_confidence(score: float) -> str:
    """Classify confidence score into High (0.90-1.00), Medium (0.70-0.89), Low (<0.70)."""
    if score >= HIGH_CONFIDENCE_THRESHOLD:
        return "HIGH"
    if score >= MEDIUM_CONFIDENCE_THRESHOLD:
        return "MEDIUM"
    return "LOW"


def validate_invoice(
    invoice: InvoiceData,
    tolerance: float = DEFAULT_ROUNDING_TOLERANCE,
) -> ValidationResult:
    """Run all deterministic validation checks on an extracted InvoiceData object."""
    errors: List[ValidationIssue] = []
    warnings: List[ValidationIssue] = []
    low_confidence_fields: List[str] = []
    curr = invoice.currency or "INR"

    # ---------------- E. Missing Field Validation ----------------
    if not invoice.vendor_name or not invoice.vendor_name.strip():
        errors.append(
            ValidationIssue(
                code="MISSING_VENDOR_NAME",
                category="MISSING_FIELD",
                field="vendor_name",
                message="Vendor name is missing and required for accounts payable verification.",
            )
        )

    if not invoice.invoice_number or not invoice.invoice_number.strip():
        errors.append(
            ValidationIssue(
                code="MISSING_INVOICE_NUMBER",
                category="MISSING_FIELD",
                field="invoice_number",
                message="Invoice number is missing. Cannot prevent duplicate billing without an invoice number.",
            )
        )

    if not invoice.invoice_date or not invoice.invoice_date.strip():
        errors.append(
            ValidationIssue(
                code="MISSING_INVOICE_DATE",
                category="MISSING_FIELD",
                field="invoice_date",
                message="Invoice date is missing.",
            )
        )

    if invoice.total is None:
        errors.append(
            ValidationIssue(
                code="MISSING_TOTAL",
                category="MISSING_FIELD",
                field="total",
                message="Grand total amount is missing.",
            )
        )

    if not invoice.line_items:
        errors.append(
            ValidationIssue(
                code="MISSING_LINE_ITEMS",
                category="MISSING_FIELD",
                field="line_items",
                message="No line items were found on this invoice.",
            )
        )

    # ---------------- D. Date Validation ----------------
    inv_date_valid = InvoiceData.is_valid_calendar_date(invoice.invoice_date)
    if invoice.invoice_date and not inv_date_valid:
        errors.append(
            ValidationIssue(
                code="INVALID_INVOICE_DATE",
                category="DATE",
                field="invoice_date",
                message=f'Invoice date "{invoice.invoice_date}" is not a valid YYYY-MM-DD calendar date.',
                actual=invoice.invoice_date,
            )
        )

    due_date_valid = InvoiceData.is_valid_calendar_date(invoice.due_date)
    if invoice.due_date and not due_date_valid:
        errors.append(
            ValidationIssue(
                code="INVALID_DUE_DATE",
                category="DATE",
                field="due_date",
                message=f'Due date "{invoice.due_date}" is not a valid YYYY-MM-DD calendar date.',
                actual=invoice.due_date,
            )
        )

    if inv_date_valid and due_date_valid and invoice.invoice_date and invoice.due_date:
        if date.fromisoformat(invoice.due_date) < date.fromisoformat(invoice.invoice_date):
            errors.append(
                ValidationIssue(
                    code="DUE_DATE_BEFORE_INVOICE_DATE",
                    category="DATE",
                    field="due_date",
                    message=(
                        f"Due date ({invoice.due_date}) is earlier than "
                        f"invoice date ({invoice.invoice_date})."
                    ),
                    expected=f">= {invoice.invoice_date}",
                    actual=invoice.due_date,
                )
            )

    # ---------------- A. Line Item Validation ----------------
    line_items_sum = 0.0
    has_line_amounts = False

    for idx, item in enumerate(invoice.line_items):
        if item.amount is not None:
            line_items_sum += item.amount
            has_line_amounts = True

        if (
            item.quantity is not None
            and item.unit_price is not None
            and item.amount is not None
        ):
            calculated = round(item.quantity * item.unit_price, 2)
            diff = round(item.amount - calculated, 2)
            if abs(diff) > tolerance:
                errors.append(
                    ValidationIssue(
                        code="LINE_ITEM_MISMATCH",
                        category="LINE_ITEM",
                        field=f"line_items[{idx}].amount",
                        message=(
                            f'Line item {idx + 1} ("{item.description or "Unnamed"}"): '
                            f"Expected {_fmt_amount(curr, calculated)} "
                            f"({item.quantity} × {_fmt_amount(curr, item.unit_price)}) "
                            f"but reports {_fmt_amount(curr, item.amount)}. "
                            f"Difference: {_fmt_amount(curr, abs(diff))}."
                        ),
                        expected=calculated,
                        actual=item.amount,
                        difference=diff,
                    )
                )

        if item.confidence is not None and item.confidence < MEDIUM_CONFIDENCE_THRESHOLD:
            key = f"line_items[{idx}]"
            low_confidence_fields.append(key)
            warnings.append(
                ValidationIssue(
                    code="LOW_CONFIDENCE_LINE_ITEM",
                    category="CONFIDENCE",
                    field=key,
                    message=(
                        f"Line item {idx + 1} has low extraction confidence "
                        f"({round(item.confidence * 100)}%). Human review recommended."
                    ),
                    actual=item.confidence,
                )
            )

    # ---------------- B. Subtotal Validation ----------------
    expected_subtotal: Optional[float] = round(line_items_sum, 2) if has_line_amounts else None
    actual_subtotal: Optional[float] = (
        round(invoice.subtotal, 2) if invoice.subtotal is not None else None
    )
    subtotal_diff: Optional[float] = None

    if expected_subtotal is not None and actual_subtotal is not None:
        subtotal_diff = round(actual_subtotal - expected_subtotal, 2)
        if abs(subtotal_diff) > tolerance:
            errors.append(
                ValidationIssue(
                    code="SUBTOTAL_MISMATCH",
                    category="FINANCIAL",
                    field="subtotal",
                    message=(
                        f"Subtotal mismatch: Line items sum to {_fmt_amount(curr, expected_subtotal)} "
                        f"but the invoice reports {_fmt_amount(curr, actual_subtotal)}. "
                        f"Difference: {_fmt_amount(curr, abs(subtotal_diff))}."
                    ),
                    expected=expected_subtotal,
                    actual=actual_subtotal,
                    difference=subtotal_diff,
                )
            )
    elif actual_subtotal is None and expected_subtotal is not None:
        warnings.append(
            ValidationIssue(
                code="MISSING_SUBTOTAL",
                category="MISSING_FIELD",
                field="subtotal",
                message=(
                    f"Subtotal field is missing on the invoice "
                    f"(line items sum to {_fmt_amount(curr, expected_subtotal)})."
                ),
                expected=expected_subtotal,
            )
        )

    # ---------------- C. Total Validation ----------------
    base_subtotal = actual_subtotal if actual_subtotal is not None else expected_subtotal
    tax_val = invoice.tax if invoice.tax is not None else 0.0
    discount_val = invoice.discount if invoice.discount is not None else 0.0

    if invoice.tax is None:
        warnings.append(
            ValidationIssue(
                code="MISSING_TAX",
                category="MISSING_FIELD",
                field="tax",
                message="Tax amount is missing (null). Verify whether this invoice is tax-exempt or missing a tax line.",
            )
        )

    expected_total: Optional[float] = (
        round(base_subtotal + tax_val - discount_val, 2) if base_subtotal is not None else None
    )
    actual_total: Optional[float] = round(invoice.total, 2) if invoice.total is not None else None
    total_diff: Optional[float] = None

    if expected_total is not None and actual_total is not None:
        total_diff = round(actual_total - expected_total, 2)
        if abs(total_diff) > tolerance:
            errors.append(
                ValidationIssue(
                    code="TOTAL_MISMATCH",
                    category="FINANCIAL",
                    field="total",
                    message=(
                        f"Expected {_fmt_amount(curr, expected_total)} but the invoice reports "
                        f"{_fmt_amount(curr, actual_total)}. Difference: {_fmt_amount(curr, abs(total_diff))}."
                    ),
                    expected=expected_total,
                    actual=actual_total,
                    difference=total_diff,
                )
            )

    # ---------------- F. Confidence Validation ----------------
    for field_name, score in (invoice.field_confidence or {}).items():
        if score < MEDIUM_CONFIDENCE_THRESHOLD:
            low_confidence_fields.append(field_name)
            warnings.append(
                ValidationIssue(
                    code="LOW_CONFIDENCE_FIELD",
                    category="CONFIDENCE",
                    field=field_name,
                    message=(
                        f'Field "{field_name.replace("_", " ")}" has low extraction confidence '
                        f"({round(score * 100)}%). Verify against the original document."
                    ),
                    actual=score,
                )
            )

    # ---------------- G. Overall Validation Status ----------------
    has_financial_error = any(e.category in ("FINANCIAL", "LINE_ITEM") for e in errors)
    has_other_error = any(e.category not in ("FINANCIAL", "LINE_ITEM") for e in errors)
    has_warnings = len(warnings) > 0

    if has_financial_error:
        status = "MISMATCH_DETECTED"
    elif has_other_error or has_warnings:
        status = "REVIEW_REQUIRED"
    else:
        status = "VALIDATED"

    return ValidationResult(
        is_valid=(status == "VALIDATED"),
        status=status,
        errors=errors,
        warnings=warnings,
        expected_subtotal=expected_subtotal,
        actual_subtotal=actual_subtotal,
        subtotal_difference=subtotal_diff,
        expected_total=expected_total,
        actual_total=actual_total,
        difference=total_diff,
        low_confidence_fields=sorted(set(low_confidence_fields)),
        tolerance=tolerance,
    )


def _norm_str(val: Optional[str]) -> str:
    return " ".join((val or "").strip().lower().split())


def _nums_equal(a: Optional[float], b: Optional[float], tol: float = 0.01) -> bool:
    if a is None:
        return b is None
    if b is None:
        return False
    return abs(a - b) <= tol


def compute_sample_accuracy(
    sample_id: str,
    extracted: InvoiceData,
    ground_truth: InvoiceData,
) -> AccuracyReport:
    """
    Calculate field-level extraction accuracy against ground truth:
    Accuracy = Correctly extracted fields / Total expected fields * 100
    """
    line_items_matched = len(extracted.line_items) == len(ground_truth.line_items) and all(
        _nums_equal(ex.quantity, gt.quantity)
        and _nums_equal(ex.unit_price, gt.unit_price)
        and _nums_equal(ex.amount, gt.amount)
        for ex, gt in zip(extracted.line_items, ground_truth.line_items)
    )

    comparisons = [
        FieldComparison(
            field="vendor_name",
            label="Vendor Name",
            expected=ground_truth.vendor_name or "null",
            extracted=extracted.vendor_name or "null",
            matched=_norm_str(extracted.vendor_name) == _norm_str(ground_truth.vendor_name),
        ),
        FieldComparison(
            field="invoice_number",
            label="Invoice Number",
            expected=ground_truth.invoice_number or "null",
            extracted=extracted.invoice_number or "null",
            matched=_norm_str(extracted.invoice_number) == _norm_str(ground_truth.invoice_number),
        ),
        FieldComparison(
            field="invoice_date",
            label="Invoice Date",
            expected=ground_truth.invoice_date or "null",
            extracted=extracted.invoice_date or "null",
            matched=_norm_str(extracted.invoice_date) == _norm_str(ground_truth.invoice_date),
        ),
        FieldComparison(
            field="line_items",
            label="Line Items",
            expected=f"{len(ground_truth.line_items)} items",
            extracted=f"{len(extracted.line_items)} items",
            matched=line_items_matched,
        ),
        FieldComparison(
            field="subtotal",
            label="Subtotal",
            expected=f"{ground_truth.subtotal:.2f}" if ground_truth.subtotal is not None else "null",
            extracted=f"{extracted.subtotal:.2f}" if extracted.subtotal is not None else "null",
            matched=_nums_equal(extracted.subtotal, ground_truth.subtotal),
        ),
        FieldComparison(
            field="tax",
            label="Tax",
            expected=f"{ground_truth.tax:.2f}" if ground_truth.tax is not None else "null",
            extracted=f"{extracted.tax:.2f}" if extracted.tax is not None else "null",
            matched=_nums_equal(extracted.tax, ground_truth.tax),
        ),
        FieldComparison(
            field="total",
            label="Grand Total",
            expected=f"{ground_truth.total:.2f}" if ground_truth.total is not None else "null",
            extracted=f"{extracted.total:.2f}" if extracted.total is not None else "null",
            matched=_nums_equal(extracted.total, ground_truth.total),
        ),
    ]

    matched_count = sum(1 for c in comparisons if c.matched)
    total_fields = len(comparisons)
    return AccuracyReport(
        sample_id=sample_id,
        matched_fields=matched_count,
        total_fields=total_fields,
        accuracy_percentage=round((matched_count / total_fields) * 100, 2),
        comparisons=comparisons,
    )
