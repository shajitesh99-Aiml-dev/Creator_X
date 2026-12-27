import { GoogleGenAI } from '@google/genai';

const apiKey = process.env['GEMINI_API_KEY'];

export const ai = new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for transcription & TTS (gemini-3.5-transcribe, gemini-3.8-flash-lite-tts)
export const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Free-tier approved model identifiers
export const TEXT_MODEL = 'gemini-helium';
export const FAST_MODEL = 'gemini-3.5-flash-lite';
export const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
export const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
export const EMBED_MODEL = 'gemini-embedding-2';

export function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'Please verify your Gemini API key in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'AI rate limit reached. Please wait a moment and try again.',
    };
  }
  if (!apiKey) {
    return {
      status: 503,
      message: 'Gemini API key is not configured in Settings > Secrets yet.',
    };
  }
  return {
    status: 502,
    message: 'AI service returned an error. Please try again.',
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

export async function embedText(text: string): Promise<number[]> {
  try {
    const trimmed = text.trim().slice(0, 6000);
    if (!trimmed) return [];
    const result = await ai.models.embedContent({
      model: EMBED_MODEL,
      contents: [trimmed],
    });
    const values = result.embeddings?.[0]?.values;
    return Array.isArray(values) ? values : [];
  } catch (error) {
    console.warn('Embedding call skipped:', error);
    return [];
  }
}

export function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```json\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    return fallback;
  }
}
