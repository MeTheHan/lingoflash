import type { EngineTranslateOptions, TranslationEngine } from './types';

const GTX_BATCH_URL = 'https://translate.googleapis.com/translate_a/t';
const GTX_SINGLE_URL = 'https://translate.googleapis.com/translate_a/single';

/**
 * Parses response from translate_a/t:
 * - When sl=auto and multiple texts: [["translated1", "en"], ["translated2", "en"]]
 * - When sl=auto and 1 text: [["translated1", "en"]] or ["translated1", "en"]
 * - When sl=en and multiple texts: ["translated1", "translated2"]
 * - When sl=en and 1 text: ["translated1"]
 */
export function parseGtxBatchResponse(data: unknown, expectedCount: number): string[] | null {
  if (!Array.isArray(data)) return null;

  // Single-item auto-detect edge case: ["translated", "en"]
  if (expectedCount === 1 && data.length === 2 && typeof data[0] === 'string' && typeof data[1] === 'string') {
    return [data[0]];
  }

  if (data.length !== expectedCount) return null;

  const out: string[] = [];
  for (const item of data) {
    if (typeof item === 'string') {
      out.push(item);
    } else if (Array.isArray(item) && typeof item[0] === 'string') {
      out.push(item[0]);
    } else {
      return null;
    }
  }
  return out;
}

const GOOGLE_TIMEOUT_MS = 8000;

function mergeTimeoutSignal(signal?: AbortSignal, ms = GOOGLE_TIMEOUT_MS): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  return signal && 'any' in AbortSignal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function translateSingleFallback(
  text: string,
  sourceLang: string,
  targetLang: string,
  signal?: AbortSignal,
): Promise<string> {
  const url = new URL(GTX_SINGLE_URL);
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', sourceLang || 'auto');
  url.searchParams.set('tl', targetLang);
  url.searchParams.set('dt', 't');

  const body = new URLSearchParams();
  body.append('q', text);

  const res = await fetch(url.toString(), {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: body.toString(),
    signal: mergeTimeoutSignal(signal),
  });

  if (!res.ok) {
    throw new Error(`Google Translate single HTTP ${res.status}`);
  }

  const data = (await res.json()) as unknown;
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    return text;
  }

  let combined = '';
  for (const seg of data[0]) {
    if (Array.isArray(seg) && typeof seg[0] === 'string') {
      combined += seg[0];
    }
  }
  return combined || text;
}

export class GoogleBatchEngine implements TranslationEngine {
  readonly id = 'google' as const;
  readonly maxBatchSize = 35;
  readonly maxBatchChars = 4800;

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async translateBatch(options: EngineTranslateOptions): Promise<string[]> {
    const { texts, sourceLang, targetLang, signal } = options;
    if (texts.length === 0) return [];

    const url = new URL(GTX_BATCH_URL);
    url.searchParams.set('client', 'gtx');
    url.searchParams.set('sl', sourceLang || 'auto');
    url.searchParams.set('tl', targetLang);

    const body = new URLSearchParams();
    for (const t of texts) {
      body.append('q', t);
    }

    try {
      const res = await fetch(url.toString(), {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: body.toString(),
        signal: mergeTimeoutSignal(signal),
      });

      if (res.ok) {
        const data = (await res.json()) as unknown;
        const parsed = parseGtxBatchResponse(data, texts.length);
        if (parsed) return parsed;
      } else if (res.status === 429) {
        throw new Error('Google Translate rate limit (429). Try again shortly or switch to DeepL / Chrome AI.');
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      // Fall through to single fallback for resilience unless rate-limited
      if (err instanceof Error && err.message.includes('429')) throw err;
    }

    // Resilient fallback: translate individually with limited parallelism
    const results: string[] = new Array(texts.length);
    const concurrency = 4;
    let cursor = 0;

    async function worker() {
      while (cursor < texts.length) {
        const idx = cursor++;
        results[idx] = await translateSingleFallback(texts[idx], sourceLang, targetLang, signal);
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, texts.length) }, () => worker()));
    return results;
  }
}
