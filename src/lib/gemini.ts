import { GoogleGenAI } from "@google/genai";

export const GEMINI_FLASH_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_FALLBACK_MODEL = "gemini-3.1-flash-lite";

let geminiClient: GoogleGenAI | null = null;

/**
 * Server-side Google Gemini SDK client.
 * Requires `GEMINI_API_KEY` in environment variables.
 */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY environment variable is not configured.");
  }

  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey });
  }

  return geminiClient;
}
