import type { EngineTranslateOptions, TranslationEngine } from './types';

const EDGE_AUTH_URL = 'https://edge.microsoft.com/translate/auth';
const EDGE_TRANSLATE_URL = 'https://api-edge.cognitive.microsofttranslator.com/translate';
const TOKEN_TTL_MS = 8 * 60 * 1000; // Refresh JWT before 10-minute expiry
const MICROSOFT_TIMEOUT_MS = 8000;

function mergeTimeoutSignal(signal?: AbortSignal, ms = MICROSOFT_TIMEOUT_MS): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  return signal && 'any' in AbortSignal ? AbortSignal.any([signal, timeout]) : timeout;
}

function mapToMicrosoftLang(code: string): string {
  const lower = code.toLowerCase();
  if (lower === 'zh-cn') return 'zh-Hans';
  if (lower === 'zh-tw') return 'zh-Hant';
  return code;
}

/**
 * Microsoft Edge Free Translator Engine.
 * - Native `textType=html` support preserves `<t0>...</t0>` inline tags accurately.
 * - Acts both as a selectable engine and as an automatic 429 failover for Google Batch.
 */
export class MicrosoftEdgeEngine implements TranslationEngine {
  readonly id = 'microsoft' as const;
  readonly maxBatchSize = 25;
  readonly maxBatchChars = 4500;

  private cachedToken: string | null = null;
  private tokenExpiresAt = 0;
  private tokenPromise: Promise<string> | null = null;

  async isAvailable(): Promise<boolean> {
    return true;
  }

  private async getAuthToken(signal?: AbortSignal): Promise<string> {
    if (this.cachedToken && Date.now() < this.tokenExpiresAt) {
      return this.cachedToken;
    }
    if (this.tokenPromise) return this.tokenPromise;

    this.tokenPromise = (async () => {
      const res = await fetch(EDGE_AUTH_URL, {
        method: 'GET',
        credentials: 'omit',
        signal: mergeTimeoutSignal(signal, 6000),
      });
      if (!res.ok) {
        throw new Error(`Microsoft Edge auth HTTP ${res.status}`);
      }
      const token = (await res.text()).trim();
      if (!token) throw new Error('Empty Microsoft Edge auth token.');
      this.cachedToken = token;
      this.tokenExpiresAt = Date.now() + TOKEN_TTL_MS;
      return token;
    })().finally(() => {
      this.tokenPromise = null;
    });

    return this.tokenPromise;
  }

  async translateBatch(options: EngineTranslateOptions): Promise<string[]> {
    const { texts, sourceLang, targetLang, signal } = options;
    if (texts.length === 0) return [];

    const token = await this.getAuthToken(signal);
    const hasTags = texts.some((t) => t.includes('<t0>'));

    const url = new URL(EDGE_TRANSLATE_URL);
    url.searchParams.set('api-version', '3.0');
    url.searchParams.set('to', mapToMicrosoftLang(targetLang));
    if (sourceLang && sourceLang !== 'auto') {
      url.searchParams.set('from', mapToMicrosoftLang(sourceLang));
    }
    if (hasTags) {
      url.searchParams.set('textType', 'html');
    }

    const res = await fetch(url.toString(), {
      method: 'POST',
      credentials: 'omit',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(texts.map((Text) => ({ Text }))),
      signal: mergeTimeoutSignal(signal),
    });

    if (res.status === 401 || res.status === 403) {
      this.cachedToken = null;
      this.tokenExpiresAt = 0;
      throw new Error(`Microsoft Edge token rejected (${res.status})`);
    }
    if (!res.ok) {
      throw new Error(`Microsoft Edge Translate HTTP ${res.status}`);
    }

    const data = (await res.json()) as Array<{ translations?: Array<{ text: string }> }>;
    if (!Array.isArray(data) || data.length !== texts.length) {
      throw new Error('Microsoft Edge Translate returned unexpected response shape.');
    }

    return data.map((item, i) => item.translations?.[0]?.text ?? texts[i]);
  }
}
