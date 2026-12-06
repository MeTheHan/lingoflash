import type { EngineTranslateOptions, TranslationEngine } from './types';
import { normalizeLangCode } from '../shared/languages';

interface ChromeTranslatorInstance {
  translate(input: string): Promise<string>;
  destroy?: () => void;
}

interface ChromeTranslatorStatic {
  availability(options: { sourceLanguage: string; targetLanguage: string }): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  create(options: { sourceLanguage: string; targetLanguage: string }): Promise<ChromeTranslatorInstance>;
}

interface ChromeLanguageDetectorInstance {
  detect(input: string): Promise<Array<{ detectedLanguage: string; confidence: number }>>;
}

interface ChromeLanguageDetectorStatic {
  availability(): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  create(): Promise<ChromeLanguageDetectorInstance>;
}

function getTranslatorAPI(): ChromeTranslatorStatic | null {
  const g = globalThis as unknown as { Translator?: ChromeTranslatorStatic };
  return typeof g.Translator?.availability === 'function' ? g.Translator : null;
}

function getDetectorAPI(): ChromeLanguageDetectorStatic | null {
  const g = globalThis as unknown as { LanguageDetector?: ChromeLanguageDetectorStatic };
  return typeof g.LanguageDetector?.availability === 'function' ? g.LanguageDetector : null;
}

/**
 * Chrome Built-in On-Device Translator API (Chrome 138+).
 * Zero network latency, 100% private, free.
 */
export class ChromeAIEngine implements TranslationEngine {
  readonly id = 'chrome-ai' as const;
  readonly maxBatchSize = 20;
  readonly maxBatchChars = 8000;

  private translatorCache = new Map<string, ChromeTranslatorInstance>();
  private detector: ChromeLanguageDetectorInstance | null = null;

  private async resolveSourceLang(sourceLang: string, sampleText?: string): Promise<string | null> {
    if (sourceLang && sourceLang !== 'auto') {
      return normalizeLangCode(sourceLang);
    }
    const Detector = getDetectorAPI();
    if (!Detector || !sampleText) return null;
    try {
      const avail = await Detector.availability();
      if (avail !== 'available') return null;
      if (!this.detector) {
        this.detector = await Detector.create();
      }
      const results = await this.detector.detect(sampleText);
      const top = results[0];
      if (top && top.confidence >= 0.5 && top.detectedLanguage && top.detectedLanguage !== 'und') {
        return normalizeLangCode(top.detectedLanguage);
      }
    } catch {
      return null;
    }
    return null;
  }

  async isAvailable(_settings: unknown, sourceLang: string, targetLang: string): Promise<boolean> {
    const Translator = getTranslatorAPI();
    if (!Translator) return false;
    const tgt = normalizeLangCode(targetLang);
    const src = sourceLang === 'auto' ? 'en' : normalizeLangCode(sourceLang);
    if (src === tgt) return false;
    try {
      const status = await Translator.availability({ sourceLanguage: src, targetLanguage: tgt });
      return status === 'available';
    } catch {
      return false;
    }
  }

  async translateBatch(options: EngineTranslateOptions): Promise<string[]> {
    const Translator = getTranslatorAPI();
    if (!Translator) {
      throw new Error('Chrome Built-in Translator API is not supported in this browser.');
    }

    const { texts, sourceLang, targetLang } = options;
    const tgt = normalizeLangCode(targetLang);
    const sample = texts.slice(0, 5).join(' ').slice(0, 500);
    const src = (await this.resolveSourceLang(sourceLang, sample)) || 'en';

    if (src === tgt) return texts;

    const avail = await Translator.availability({ sourceLanguage: src, targetLanguage: tgt });
    if (avail !== 'available') {
      throw new Error(`Chrome Built-in Translator pair ${src}->${tgt} is ${avail}`);
    }

    const pairKey = `${src}:${tgt}`;
    let translator = this.translatorCache.get(pairKey);
    if (!translator) {
      translator = await Translator.create({ sourceLanguage: src, targetLanguage: tgt });
      this.translatorCache.set(pairKey, translator);
    }

    return Promise.all(texts.map((text) => translator!.translate(text)));
  }
}
