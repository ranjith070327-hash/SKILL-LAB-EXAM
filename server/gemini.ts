import { GoogleGenAI, Type } from '@google/genai';
import type { InvoiceData } from '../src/types/invoice.ts';
import { parseStrictInvoiceData } from './validation.ts';

export const EXTRACTION_SYSTEM_INSTRUCTION = `You are an expert invoice and receipt data extraction assistant.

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
10. Return data that can be validated against the fixed schema.`;

const INVOICE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    vendor_name: { type: Type.STRING, nullable: true, description: 'Vendor or merchant legal name' },
    vendor_address: { type: Type.STRING, nullable: true, description: 'Vendor mailing address' },
    invoice_number: { type: Type.STRING, nullable: true, description: 'Unique invoice or receipt identifier' },
    invoice_date: { type: Type.STRING, nullable: true, description: 'Invoice issue date normalized to YYYY-MM-DD' },
    due_date: { type: Type.STRING, nullable: true, description: 'Payment due date normalized to YYYY-MM-DD' },
    currency: { type: Type.STRING, description: '3-letter ISO currency code such as INR, USD, EUR, GBP' },
    customer_name: { type: Type.STRING, nullable: true, description: 'Bill-to customer or company name' },
    customer_address: { type: Type.STRING, nullable: true, description: 'Bill-to customer address' },
    line_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING, description: 'Line item description' },
          quantity: { type: Type.NUMBER, nullable: true, description: 'Quantity ordered' },
          unit_price: { type: Type.NUMBER, nullable: true, description: 'Price per unit' },
          amount: { type: Type.NUMBER, nullable: true, description: 'Line total printed on invoice' },
          confidence: { type: Type.NUMBER, nullable: true, description: 'Extraction confidence between 0 and 1' },
        },
        required: ['description', 'quantity', 'unit_price', 'amount', 'confidence'],
      },
    },
    subtotal: { type: Type.NUMBER, nullable: true, description: 'Subtotal printed on invoice before tax and discount' },
    tax: { type: Type.NUMBER, nullable: true, description: 'Total tax / GST / VAT amount printed on invoice' },
    discount: { type: Type.NUMBER, nullable: true, description: 'Discount amount printed on invoice (positive number, 0 if none)' },
    total: { type: Type.NUMBER, nullable: true, description: 'Grand total printed on invoice (DO NOT recalculate or correct)' },
    payment_terms: { type: Type.STRING, nullable: true, description: 'Payment terms such as Net 30 or Due on Receipt' },
    field_confidence: {
      type: Type.OBJECT,
      properties: {
        vendor_name: { type: Type.NUMBER, nullable: true },
        invoice_number: { type: Type.NUMBER, nullable: true },
        invoice_date: { type: Type.NUMBER, nullable: true },
        due_date: { type: Type.NUMBER, nullable: true },
        subtotal: { type: Type.NUMBER, nullable: true },
        tax: { type: Type.NUMBER, nullable: true },
        discount: { type: Type.NUMBER, nullable: true },
        total: { type: Type.NUMBER, nullable: true },
      },
      description: 'Per-field confidence scores between 0 and 1',
    },
  },
  required: [
    'vendor_name',
    'vendor_address',
    'invoice_number',
    'invoice_date',
    'due_date',
    'currency',
    'customer_name',
    'customer_address',
    'line_items',
    'subtotal',
    'tax',
    'discount',
    'total',
    'payment_terms',
    'field_confidence',
  ],
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey === 'YOUR_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets to enable AI extraction.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('500') || msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

export interface ExtractInput {
  text?: string;
  fileBuffer?: Buffer;
  mimeType?: string;
}

export async function extractInvoiceWithGemini(input: ExtractInput): Promise<InvoiceData> {
  const ai = getGeminiClient();

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (input.fileBuffer && input.mimeType) {
    parts.push({
      inlineData: {
        mimeType: input.mimeType,
        data: input.fileBuffer.toString('base64'),
      },
    });
    parts.push({
      text: 'Extract all structured invoice fields from this document strictly following the system rules. Preserve printed totals exactly as shown without correcting arithmetic errors. Use null for missing fields.',
    });
  } else if (input.text && input.text.trim().length > 0) {
    parts.push({
      text: `Extract all structured invoice fields from the following invoice text. Preserve printed totals exactly as shown without correcting arithmetic errors. Use null for missing fields.\n\n---\n${input.text.trim()}\n---`,
    });
  } else {
    throw new Error('No invoice file or text content was supplied.');
  }

  const response = await callWithRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: INVOICE_RESPONSE_SCHEMA,
      },
    })
  );

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty extraction response.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned invalid JSON that failed schema validation.');
  }

  return parseStrictInvoiceData(parsed);
}
