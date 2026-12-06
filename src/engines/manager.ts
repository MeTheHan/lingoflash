import type { EngineId, ExtensionSettings, TranslateBatchResponse } from '../shared/types';
import type { TranslationEngine } from './types';
import { buildCacheKey, TranslationCache } from './cache';
import { GoogleBatchEngine } from './google';
import { MicrosoftEdgeEngine } from './microsoft';
import { ChromeAIEngine } from './chrome-ai';
import { DeepLEngine } from './deepl';
import { GeminiEngine, OpenAICompatibleEngine } from './llm';

const MAX_CONCURRENT_REQUESTS = 8;
const ENGINE_COOLDOWN_MS = 30_000;

/**
 * Splits texts into optimal sub-batches respecting engine item & character limits.
 */
function chunkIndices(texts: string[], maxItems: number, maxChars: number): number[][] {
  const chunks: number[][] = [];
  let current: number[] = [];
  let charCount = 0;

  for (let i = 0; i < texts.length; i++) {
    const len = texts[i].length;
    if (current.length > 0 && (current.length >= maxItems || charCount + len > maxChars)) {
      chunks.push(current);
      current = [];
      charCount = 0;
    }
    current.push(i);
    charCount += len;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export class EngineManager {
  readonly cache = new TranslationCache();
  private readonly engines: Record<EngineId, TranslationEngine>;
  private readonly inflight = new Map<string, Promise<string>>();
  private readonly cooldownUntil = new Map<EngineId, number>();

  constructor() {
    this.engines = {
      google: new GoogleBatchEngine(),
      microsoft: new MicrosoftEdgeEngine(),
      'chrome-ai': new ChromeAIEngine(),
      deepl: new DeepLEngine(),
      openai: new OpenAICompatibleEngine(),
      gemini: new GeminiEngine(),
    };
    void this.cache.warmMemoryFromDB();
  }

  private isCoolingDown(id: EngineId): boolean {
    const until = this.cooldownUntil.get(id);
    if (!until) return false;
    if (Date.now() >= until) {
      this.cooldownUntil.delete(id);
      return false;
    }
    return true;
  }

  private markCooldown(id: EngineId): void {
    this.cooldownUntil.set(id, Date.now() + ENGINE_COOLDOWN_MS);
  }

  async resolveEngine(requested: EngineId | undefined, settings: ExtensionSettings, sourceLang: string, targetLang: string): Promise<TranslationEngine> {
    const preferred = requested ?? settings.engine;

    // If user enabled Chrome Built-in AI preference and is on default free engine, try local Chrome AI first
    if ((preferred === 'google' || preferred === 'microsoft') && settings.preferChromeAI) {
      const chromeAI = this.engines['chrome-ai'];
      if (await chromeAI.isAvailable(settings, sourceLang, targetLang)) {
        return chromeAI;
      }
    }

    // Automatic cooldown failover between Google & Microsoft free engines
    if (preferred === 'google' && this.isCoolingDown('google') && !this.isCoolingDown('microsoft')) {
      return this.engines.microsoft;
    }
    if (preferred === 'microsoft' && this.isCoolingDown('microsoft') && !this.isCoolingDown('google')) {
      return this.engines.google;
    }

    const engine = this.engines[preferred];
    if (engine && (await engine.isAvailable(settings, sourceLang, targetLang))) {
      return engine;
    }

    return this.isCoolingDown('google') ? this.engines.microsoft : this.engines.google;
  }

  async translateBatch(
    texts: string[],
    sourceLang: string,
    targetLang: string,
    settings: ExtensionSettings,
    requestedEngine?: EngineId,
  ): Promise<TranslateBatchResponse> {
    const t0 = performance.now();
    if (texts.length === 0) {
      return {
        translations: [],
        engineUsed: requestedEngine ?? settings.engine,
        cachedCount: 0,
        latencyMs: 0,
      };
    }

    const engine = await this.resolveEngine(requestedEngine, settings, sourceLang, targetLang);
    const keys = texts.map((t) => buildCacheKey(engine.id, sourceLang, targetLang, t));

    // 1. Check L1 + L2 cache
    const cachedMap = await this.cache.getMany(keys);
    const results: string[] = new Array(texts.length);
    const missingUniqueTexts: string[] = [];
    const missingUniqueKeys: string[] = [];
    const keyToResultIndices = new Map<string, number[]>();
    let cachedCount = 0;

    for (let i = 0; i < texts.length; i++) {
      const key = keys[i];
      const hit = cachedMap.get(key);
      if (hit !== undefined) {
        results[i] = hit;
        cachedCount++;
        continue;
      }
      const existing = keyToResultIndices.get(key);
      if (existing) {
        existing.push(i);
      } else {
        keyToResultIndices.set(key, [i]);
        missingUniqueTexts.push(texts[i]);
        missingUniqueKeys.push(key);
      }
    }

    if (missingUniqueTexts.length === 0) {
      return {
        translations: results,
        engineUsed: engine.id,
        cachedCount,
        latencyMs: Math.round(performance.now() - t0),
      };
    }

    // 2. Deduplicate against in-flight requests
    const toFetchTexts: string[] = [];
    const toFetchKeys: string[] = [];
    const awaitingInflight: Array<{ key: string; promise: Promise<string> }> = [];

    for (let i = 0; i < missingUniqueKeys.length; i++) {
      const key = missingUniqueKeys[i];
      const existingPromise = this.inflight.get(key);
      if (existingPromise) {
        awaitingInflight.push({ key, promise: existingPromise });
      } else {
        toFetchTexts.push(missingUniqueTexts[i]);
        toFetchKeys.push(key);
      }
    }

    // 3. Dispatch chunked requests with bounded concurrency
    const newCacheEntries: Array<[string, string]> = [];
    let actualEngineUsed: EngineId = engine.id;

    if (toFetchTexts.length > 0) {
      const resolvers = new Map<string, { resolve: (v: string) => void; reject: (e: unknown) => void }>();
      for (const key of toFetchKeys) {
        const p = new Promise<string>((resolve, reject) => {
          resolvers.set(key, { resolve, reject });
        });
        // Prevent unhandled rejection warnings if a caller ignores it
        p.catch(() => {});
        this.inflight.set(key, p);
      }

      const chunks = chunkIndices(toFetchTexts, engine.maxBatchSize, engine.maxBatchChars);
      let chunkCursor = 0;

      const runWorker = async () => {
        while (chunkCursor < chunks.length) {
          const idxList = chunks[chunkCursor++];
          const batchTexts = idxList.map((idx) => toFetchTexts[idx]);
          try {
            let translated: string[];
            try {
              translated = await engine.translateBatch({
                texts: batchTexts,
                sourceLang,
                targetLang,
                settings,
              });
            } catch (primaryErr) {
              // Seamless zero-downtime failover between free engines (e.g. Google 429 -> Microsoft Edge)
              if (engine.id === 'chrome-ai') {
                actualEngineUsed = 'google';
                translated = await this.engines.google.translateBatch({
                  texts: batchTexts,
                  sourceLang,
                  targetLang,
                  settings,
                });
              } else if (engine.id === 'google') {
                this.markCooldown('google');
                actualEngineUsed = 'microsoft';
                translated = await this.engines.microsoft.translateBatch({
                  texts: batchTexts,
                  sourceLang,
                  targetLang,
                  settings,
                });
              } else if (engine.id === 'microsoft') {
                this.markCooldown('microsoft');
                actualEngineUsed = 'google';
                translated = await this.engines.google.translateBatch({
                  texts: batchTexts,
                  sourceLang,
                  targetLang,
                  settings,
                });
              } else {
                throw primaryErr;
              }
            }

            for (let j = 0; j < idxList.length; j++) {
              const key = toFetchKeys[idxList[j]];
              const value = translated[j] ?? batchTexts[j];
              newCacheEntries.push([key, value]);
              resolvers.get(key)?.resolve(value);
              this.inflight.delete(key);

              for (const resultIdx of keyToResultIndices.get(key) ?? []) {
                results[resultIdx] = value;
              }
            }
          } catch (err) {
            for (const idx of idxList) {
              const key = toFetchKeys[idx];
              resolvers.get(key)?.reject(err);
              this.inflight.delete(key);
            }
            throw err;
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(MAX_CONCURRENT_REQUESTS, chunks.length) }, () => runWorker()),
      );
    }

    // 4. Resolve any deduplicated in-flight items
    if (awaitingInflight.length > 0) {
      const settled = await Promise.all(awaitingInflight.map((x) => x.promise));
      for (let i = 0; i < awaitingInflight.length; i++) {
        const key = awaitingInflight[i].key;
        const val = settled[i];
        for (const resultIdx of keyToResultIndices.get(key) ?? []) {
          results[resultIdx] = val;
        }
      }
    }

    // 5. Persist new translations asynchronously (non-blocking for instant UI update)
    if (newCacheEntries.length > 0) {
      void this.cache.setMany(newCacheEntries);
    }

    return {
      translations: results,
      engineUsed: actualEngineUsed,
      cachedCount,
      latencyMs: Math.round(performance.now() - t0),
    };
  }
}
