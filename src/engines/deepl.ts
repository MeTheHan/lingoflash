import type { EngineTranslateOptions, TranslationEngine } from './types';
import { getDeepLTargetCode } from '../shared/languages';
import type { ExtensionSettings } from '../shared/types';

/**
 * DeepL API v2 Engine — ultra-fast NMT with native XML tag preservation (<t0>...</t0>).
 */
export class DeepLEngine implements TranslationEngine {
  readonly id = 'deepl' as const;
  readonly maxBatchSize = 40;
  readonly maxBatchChars = 10_000;

  async isAvailable(settings: ExtensionSettings): Promise<boolean> {
    return settings.deeplApiKey.trim().length > 0;
  }

  async translateBatch(options: EngineTranslateOptions): Promise<string[]> {
    const { texts, sourceLang, targetLang, settings, signal } = options;
    const apiKey = settings.deeplApiKey.trim();
    if (!apiKey) {
      throw new Error('DeepL API key is missing. Add it in LingoFlash Options.');
    }

    const isFree = !settings.deeplPro && apiKey.endsWith(':fx');
    const endpoint = isFree
      ? 'https://api-free.deepl.com/v2/translate'
      : 'https://api.deepl.com/v2/translate';

    const payload: Record<string, unknown> = {
      text: texts,
      target_lang: getDeepLTargetCode(targetLang),
      tag_handling: 'xml',
      preserve_formatting: true,
    };

    if (sourceLang && sourceLang !== 'auto') {
      payload.source_lang = sourceLang.split('-')[0].toUpperCase();
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`DeepL API error ${res.status}: ${detail.slice(0, 120)}`);
    }

    const data = (await res.json()) as { translations?: Array<{ text: string }> };
    if (!Array.isArray(data.translations) || data.translations.length !== texts.length) {
      throw new Error('DeepL API returned unexpected translation count.');
    }

    return data.translations.map((t) => t.text);
  }
}
