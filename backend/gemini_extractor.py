"""
Dedicated Gemini Extraction Engine for InvoiceIQ Python Backend (Part 6).

Uses PyMuPDF (fitz) for native PDF text extraction and falls back to Gemini
multimodal vision for scanned PDFs and image receipts (PNG, JPG, JPEG).
"""

from __future__ import annotations

import json
import os
from typing import Optional

import fitz  # PyMuPDF
from google import genai
from google.genai import types
from pydantic import ValidationError

from schemas import InvoiceData

EXTRACTION_SYSTEM_INSTRUCTION = """You are an expert invoice and receipt data extraction assistant.

Read the supplied invoice and extract all identifiable invoice information.

Return structured JSON using the provided schema.

Rules:
1. Never invent missing information.
2. Use null for unavailable fields.
3. Extract all identifiable line items.
4. Preserve the original financial amounts.
5. Normalize dates to YYYY-MM-DD.
6. Distinguish subtotal, tax, discount, and grand total.
7. Provide confidence scores between 0 and 1.
8. Flag ambiguous or contradictory information.
9. Do not automatically correct incorrect totals.
10. Return data that can be validated against the fixed schema."""


def extract_pdf_text_pymupdf(pdf_bytes: bytes) -> str:
    """Extract embedded text from a PDF document using PyMuPDF."""
    text_chunks = []
    with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
        for page in doc:
            page_text = page.get_text("text").strip()
            if page_text:
                text_chunks.append(page_text)
    return "\n\n".join(text_chunks).strip()


def _get_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key in ("MY_GEMINI_API_KEY", "YOUR_GEMINI_API_KEY"):
        raise RuntimeError(
            "GEMINI_API_KEY environment variable is not configured on the backend."
        )
    return genai.Client(api_key=api_key)


def extract_invoice_with_gemini(
    *,
    file_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
    raw_text: Optional[str] = None,
) -> InvoiceData:
    """
    Extract structured InvoiceData from a PDF, image, or pasted text using Gemini AI,
    and validate the returned JSON strictly against the Pydantic InvoiceData schema.
    """
    client = _get_client()
    contents = []

    if file_bytes and mime_type:
        if mime_type == "application/pdf":
            pdf_text = extract_pdf_text_pymupdf(file_bytes)
            if len(pdf_text) >= 40:
                contents.append(
                    "Extract all structured invoice fields from this PDF text and document. "
                    "Preserve printed financial totals exactly without correcting arithmetic.\n\n"
                    f"Extracted PDF text:\n{pdf_text}"
                )
            else:
                # Scanned / image-only PDF: send raw PDF bytes multimodally
                contents.append(types.Part.from_bytes(data=file_bytes, mime_type="application/pdf"))
                contents.append(
                    "Read this scanned PDF invoice and extract all fields strictly following the system rules. "
                    "Do not auto-correct arithmetic errors."
                )
        else:
            contents.append(types.Part.from_bytes(data=file_bytes, mime_type=mime_type))
            contents.append(
                "Read this invoice image and extract all fields strictly following the system rules. "
                "Do not auto-correct arithmetic errors."
            )
    elif raw_text and raw_text.strip():
        contents.append(
            "Extract all structured invoice fields from the following text. "
            "Preserve printed totals exactly without correcting arithmetic.\n\n"
            f"---\n{raw_text.strip()}\n---"
        )
    else:
        raise ValueError("Either a document file or invoice text must be provided.")

    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=EXTRACTION_SYSTEM_INSTRUCTION,
            response_mime_type="application/json",
            response_schema=InvoiceData,
        ),
    )

    if not response.text or not response.text.strip():
        raise ValueError("Gemini returned an empty response.")

    try:
        parsed_json = json.loads(response.text.strip())
    except json.JSONDecodeError as exc:
        raise ValueError("Gemini returned malformed JSON that could not be parsed.") from exc

    try:
        return InvoiceData.model_validate(parsed_json)
    except ValidationError as exc:
        raise ValueError(f"Gemini output failed Pydantic schema validation: {exc}") from exc
