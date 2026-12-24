import { GoogleGenAI } from '@google/genai';

export const GEMINI_MODEL = 'gemini-helium';
export const GEMINI_FAST_MODEL = 'gemini-3.5-flash-lite';

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || !apiKey.trim()) {
    throw new GeminiConfigError('AI service is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

export function formatGeminiError(error: unknown): string {
  if (error instanceof GeminiConfigError) {
    return error.message;
  }
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return 'AI service rejected the API key. Please check GEMINI_API_KEY in Settings > Secrets.';
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return 'AI service rate limit reached. Please wait a moment and try again.';
  }
  if (msg.includes('timeout') || msg.includes('Timeout') || msg.includes('AbortError')) {
    return 'AI service request timed out. Please try again.';
  }
  return 'AI service is temporarily unavailable. Please try again shortly.';
}

export async function runWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2, timeoutMs = 45000): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await Promise.race([
        fn(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Gemini request timeout')), timeoutMs),
        ),
      ]);
      return result;
    } catch (error) {
      lastError = error;
      if (error instanceof GeminiConfigError) throw error;
      const text = error instanceof Error ? error.message : String(error);
      // Do not retry auth or validation errors
      if (text.includes('API_KEY_INVALID') || text.includes('PERMISSION_DENIED') || text.includes('INVALID_ARGUMENT')) {
        throw error;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }
  }
  throw lastError;
}

export function extractJsonText(raw: string | undefined): string {
  if (!raw) throw new Error('AI returned an empty response.');
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}
