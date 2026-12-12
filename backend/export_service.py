"""
CSV & JSON Export Utilities using Pandas (Part 13).
Includes CSV formula-injection neutralization for safe spreadsheet opening.
"""

from __future__ import annotations

from typing import Any, Dict, List
import pandas as pd


def _neutralize_formula(value: Any) -> Any:
    if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{value}"
    return value


def build_summary_csv(records: List[Dict[str, Any]]) -> str:
    rows = []
    for rec in records:
        d = rec["invoice_data"]
        rows.append(
            {
                "Vendor": _neutralize_formula(d.get("vendor_name") or ""),
                "Invoice Number": _neutralize_formula(d.get("invoice_number") or ""),
                "Invoice Date": d.get("invoice_date") or "",
                "Customer": _neutralize_formula(d.get("customer_name") or ""),
                "Currency": d.get("currency") or "INR",
                "Subtotal": f"{d['subtotal']:.2f}" if d.get("subtotal") is not None else "",
                "Tax": f"{d['tax']:.2f}" if d.get("tax") is not None else "",
                "Discount": f"{d['discount']:.2f}" if d.get("discount") is not None else "",
                "Total": f"{d['total']:.2f}" if d.get("total") is not None else "",
                "Validation Status": rec.get("validation_status") or "",
            }
        )
    df = pd.DataFrame(
        rows,
        columns=[
            "Vendor",
            "Invoice Number",
            "Invoice Date",
            "Customer",
            "Currency",
            "Subtotal",
            "Tax",
            "Discount",
            "Total",
            "Validation Status",
        ],
    )
    return df.to_csv(index=False)


def build_line_items_csv(record: Dict[str, Any]) -> str:
    d = record["invoice_data"]
    rows = []
    for idx, item in enumerate(d.get("line_items") or [], start=1):
        rows.append(
            {
                "Invoice Number": _neutralize_formula(d.get("invoice_number") or ""),
                "Vendor": _neutralize_formula(d.get("vendor_name") or ""),
                "Line #": idx,
                "Description": _neutralize_formula(item.get("description") or ""),
                "Quantity": item.get("quantity") if item.get("quantity") is not None else "",
                "Unit Price": f"{item['unit_price']:.2f}" if item.get("unit_price") is not None else "",
                "Amount": f"{item['amount']:.2f}" if item.get("amount") is not None else "",
                "Currency": d.get("currency") or "INR",
                "Confidence": f"{item['confidence']:.2f}" if item.get("confidence") is not None else "",
            }
        )
    df = pd.DataFrame(
        rows,
        columns=[
            "Invoice Number",
            "Vendor",
            "Line #",
            "Description",
            "Quantity",
            "Unit Price",
            "Amount",
            "Currency",
            "Confidence",
        ],
    )
    return df.to_csv(index=False)
