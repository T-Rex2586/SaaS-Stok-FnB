import { GoogleGenAI } from "@google/genai";
import {
  ExtractedReceiptPayload,
  ExtractedReceiptZodSchema,
  GEMINI_RECEIPT_RESPONSE_SCHEMA,
  RECEIPT_EXTRACTION_SYSTEM_PROMPT,
  RECEIPT_EXTRACTION_USER_PROMPT,
} from "./receipt-schema";

export interface GeminiExtractionInput {
  imageBuffer: Buffer;
  mimeType: string;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10);
}

/**
 * Mengekstrak foto nota suplier menggunakan Google Gemini Flash Vision + Structured JSON Schema.
 */
export async function extractReceiptWithGemini(
  input: GeminiExtractionInput
): Promise<ExtractedReceiptPayload> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum diatur di file .env");
  }

  const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  // Tanpa timeout eksplisit SDK tidak punya deadline -> request bisa menggantung
  // sampai timeout gateway App Service.
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 30_000 } });

  const response = await ai.models.generateContent({
    model: modelName,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              data: input.imageBuffer.toString("base64"),
              mimeType: input.mimeType,
            },
          },
          {
            text: RECEIPT_EXTRACTION_USER_PROMPT,
          },
        ],
      },
    ],
    config: {
      systemInstruction: RECEIPT_EXTRACTION_SYSTEM_PROMPT,
      responseMimeType: "application/json",
      responseSchema: GEMINI_RECEIPT_RESPONSE_SCHEMA,
      temperature: 0.1,
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Gemini Flash mengembalikan respons kosong");
  }

  const parsedJson = JSON.parse(rawText);
  return ExtractedReceiptZodSchema.parse(parsedJson);
}
