"""
InvoiceIQ Pydantic v2 Schema Definitions (Part 7).
Enforces strict typing, nullable fields, ISO date validation, and confidence score bounds.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class LineItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str = Field(default="", description="Line item description")
    quantity: Optional[float] = Field(default=None, description="Quantity ordered")
    unit_price: Optional[float] = Field(default=None, description="Price per unit")
    amount: Optional[float] = Field(default=None, description="Line amount printed on invoice")
    confidence: Optional[float] = Field(
        default=None, ge=0.0, le=1.0, description="Extraction confidence between 0 and 1"
    )


class InvoiceData(BaseModel):
    """Fixed JSON schema for extracted invoice and receipt data."""

    model_config = ConfigDict(extra="forbid")

    vendor_name: Optional[str] = None
    vendor_address: Optional[str] = None
    invoice_number: Optional[str] = None
    invoice_date: Optional[str] = None
    due_date: Optional[str] = None
    currency: str = Field(default="INR", min_length=1, max_length=10)
    customer_name: Optional[str] = None
    customer_address: Optional[str] = None
    line_items: List[LineItem] = Field(default_factory=list)
    subtotal: Optional[float] = None
    tax: Optional[float] = None
    discount: Optional[float] = None
    total: Optional[float] = None
    payment_terms: Optional[str] = None
    field_confidence: Dict[str, float] = Field(default_factory=dict)

    @field_validator("currency", mode="before")
    @classmethod
    def normalize_currency(cls, value: Optional[str]) -> str:
        if not value or not str(value).strip():
            return "INR"
        return str(value).strip().upper()[:10]

    @field_validator("field_confidence")
    @classmethod
    def validate_confidence_bounds(cls, value: Dict[str, float]) -> Dict[str, float]:
        for field_name, score in value.items():
            if not (0.0 <= float(score) <= 1.0):
                raise ValueError(
                    f"field_confidence['{field_name}'] must be between 0.0 and 1.0, got {score}"
                )
        return {k: round(float(v), 2) for k, v in value.items()}

    @staticmethod
    def is_valid_calendar_date(value: Optional[str]) -> bool:
        if not value or not ISO_DATE_RE.match(value):
            return False
        try:
            date.fromisoformat(value)
            return True
        except ValueError:
            return False


class ValidationIssue(BaseModel):
    code: str
    category: Literal["FINANCIAL", "MISSING_FIELD", "DATE", "CONFIDENCE", "LINE_ITEM"]
    field: str
    message: str
    expected: Optional[float | str] = None
    actual: Optional[float | str] = None
    difference: Optional[float] = None


class ValidationResult(BaseModel):
    is_valid: bool
    status: Literal["VALIDATED", "REVIEW_REQUIRED", "MISMATCH_DETECTED"]
    errors: List[ValidationIssue] = Field(default_factory=list)
    warnings: List[ValidationIssue] = Field(default_factory=list)
    expected_subtotal: Optional[float] = None
    actual_subtotal: Optional[float] = None
    subtotal_difference: Optional[float] = None
    expected_total: Optional[float] = None
    actual_total: Optional[float] = None
    difference: Optional[float] = None
    low_confidence_fields: List[str] = Field(default_factory=list)
    tolerance: float = 0.01


class FieldComparison(BaseModel):
    field: str
    label: str
    expected: str
    extracted: str
    matched: bool


class AccuracyReport(BaseModel):
    sample_id: str
    matched_fields: int
    total_fields: int
    accuracy_percentage: float
    comparisons: List[FieldComparison]


class ValidateRequest(BaseModel):
    invoice_data: InvoiceData
    tolerance: float = Field(default=0.01, ge=0.0)


class ExtractTextRequest(BaseModel):
    text: Optional[str] = None
    sample_id: Optional[str] = None
    tolerance: float = Field(default=0.01, ge=0.0)
