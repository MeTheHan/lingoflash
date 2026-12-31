import type { EngineId, ExtensionSettings, TranslateBatchResponse } from '../shared/types';
import {
  compileGlossary,
  resolveActiveGlossary,
  restoreGlossaryTokens,
  shieldBatchWithGlossary,
  type CompiledGlossary,
} from '../shared/glossary';
import type { TranslationEngine } from './types';
import { buildCacheKey, TranslationCache } from './cache';
import { GoogleBatchEngine } from './google';
import { MicrosoftEdgeEngine } from './microsoft';
import { ChromeAIEngine } from './chrome-ai';
import { DeepLEngine } from './deepl';
import { GeminiEngine, OpenAICompatibleEngine } from './llm';

const MAX_CONCURRENT_REQUESTS = 8;
const ENGINE_COOLDOWN_MS = 30_000;
const HEDGE_DELAY_MS = 850;
const WARMUP_THROTTLE_MS = 30_000;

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
  private lastWarmupAt = 0;

  private cachedGlossaryInputKey = '';
  private cachedCompiledGlossary: CompiledGlossary = compileGlossary([]);

  constructor(customEngines?: Partial<Record<EngineId, TranslationEngine>>) {
    this.engines = {
      google: new GoogleBatchEngine(),
      microsoft: new MicrosoftEdgeEngine(),
      'chrome-ai': new ChromeAIEngine(),
      deepl: new DeepLEngine(),
      openai: new OpenAICompatibleEngine(),
      gemini: new GeminiEngine(),
      ...customEngines,
    };
    void this.cache.warmMemoryFromDB();
  }

  /**
   * Pre-warms TLS/HTTP2 socket to Google Translate's 0-byte 204 endpoint so the user's
   * first translation click pays zero DNS/TCP/TLS handshake latency (~40-80ms faster).
   */
  warmupConnections(): void {
    const now = Date.now();
    if (now - this.lastWarmupAt < WARMUP_THROTTLE_MS) return;
    this.lastWarmupAt = now;

    void fetch('https://translate.googleapis.com/generate_204', {
      method: 'HEAD',
      credentials: 'omit',
      signal: AbortSignal.timeout(3000),
    }).catch(() => {});
  }

  private getCompiledGlossary(settings: ExtensionSettings): CompiledGlossary {
    if (!settings.glossaryEnabled) {
      if (this.cachedGlossaryInputKey !== 'OFF') {
        this.cachedGlossaryInputKey = 'OFF';
        this.cachedCompiledGlossary = compileGlossary([]);
      }
      return this.cachedCompiledGlossary;
    }

    const inputKey = JSON.stringify([settings.enabledGlossaryPacks, settings.customGlossary]);
    if (inputKey !== this.cachedGlossaryInputKey) {
      this.cachedGlossaryInputKey = inputKey;
      const active = resolveActiveGlossary(settings.enabledGlossaryPacks, settings.customGlossary);
      this.cachedCompiledGlossary = compileGlossary(active);
    }
    return this.cachedCompiledGlossary;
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

  async resolveEngine(
    requested: EngineId | undefined,
    settings: ExtensionSettings,
    sourceLang: string,
    targetLang: string,
  ): Promise<TranslationEngine> {
    const preferred = requested ?? settings.engine;

    if ((preferred === 'google' || preferred === 'microsoft') && settings.preferChromeAI) {
      const chromeAI = this.engines['chrome-ai'];
      if (await chromeAI.isAvailable(settings, sourceLang, targetLang)) {
        return chromeAI;
      }
    }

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

  /**
   * Executes a batch with automatic failover AND optional Turbo Hedged Racing:
   * if primary free engine hasn't finished within `hedgeDelayMs`, races the backup
   * free engine in parallel and aborts the slower loser as soon as one finishes.
   */
  private async executeBatchWithResilience(
    primary: TranslationEngine,
    batchTexts: string[],
    sourceLang: string,
    targetLang: string,
    settings: ExtensionSettings,
    hedgeDelayMs = HEDGE_DELAY_MS,
  ): Promise<{ translations: string[]; engineUsed: EngineId }> {
    const backupId: EngineId | null =
      primary.id === 'google'
        ? 'microsoft'
        : primary.id === 'microsoft'
          ? 'google'
          : primary.id === 'chrome-ai'
            ? 'google'
            : null;

    const canHedge =
      settings.turboHedgedRace &&
      (primary.id === 'google' || primary.id === 'microsoft') &&
      backupId !== null &&
      !this.isCoolingDown(backupId);

    if (!canHedge) {
      try {
        const translations = await primary.translateBatch({
          texts: batchTexts,
          sourceLang,
          targetLang,
          settings,
        });
        return { translations, engineUsed: primary.id };
      } catch (primaryErr) {
        if (backupId) {
          if (primary.id === 'google' || primary.id === 'microsoft') {
            this.markCooldown(primary.id);
          }
          const backup = this.engines[backupId];
          const translations = await backup.translateBatch({
            texts: batchTexts,
            sourceLang,
            targetLang,
            settings,
          });
          return { translations, engineUsed: backup.id };
        }
        throw primaryErr;
      }
    }

    const backup = this.engines[backupId!];
    const ctrlPrimary = new AbortController();
    const ctrlBackup = new AbortController();

    return new Promise<{ translations: string[]; engineUsed: EngineId }>((resolve, reject) => {
      let settled = false;
      let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
      let backupStarted = false;
      let primaryFailed = false;
      let backupFailed = false;
      let primaryErr: unknown;

      const finish = (translations: string[], engineUsed: EngineId) => {
        if (settled) return;
        settled = true;
        if (hedgeTimer !== null) clearTimeout(hedgeTimer);
        if (engineUsed === primary.id) {
          ctrlBackup.abort();
        } else {
          ctrlPrimary.abort();
        }
        resolve({ translations, engineUsed });
      };

      const startBackup = () => {
        if (backupStarted || settled) return;
        backupStarted = true;
        if (hedgeTimer !== null) {
          clearTimeout(hedgeTimer);
          hedgeTimer = null;
        }
        backup
          .translateBatch({
            texts: batchTexts,
            sourceLang,
            targetLang,
            settings,
            signal: ctrlBackup.signal,
          })
          .then((translations) => finish(translations, backup.id))
          .catch((backupErr) => {
            backupFailed = true;
            if (primaryFailed && !settled) {
              settled = true;
              reject(backupErr ?? primaryErr);
            }
          });
      };

      hedgeTimer = setTimeout(startBackup, hedgeDelayMs);

      primary
        .translateBatch({
          texts: batchTexts,
          sourceLang,
          targetLang,
          settings,
          signal: ctrlPrimary.signal,
        })
        .then((translations) => finish(translations, primary.id))
        .catch((err) => {
          primaryFailed = true;
          primaryErr = err;
          if (!settled) {
            this.markCooldown(primary.id);
            if (!backupStarted) {
              startBackup();
            } else if (backupFailed) {
              settled = true;
              reject(err);
            }
          }
        });
    });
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
    const compiledGlossary = this.getCompiledGlossary(settings);
    const keys = texts.map((t) => buildCacheKey(engine.id, sourceLang, targetLang, t, compiledGlossary.signature));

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

    // 3. Shield glossary terms & dispatch chunked requests with bounded concurrency
    const newCacheEntries: Array<[string, string]> = [];
    let actualEngineUsed: EngineId = engine.id;

    if (toFetchTexts.length > 0) {
      const resolvers = new Map<string, { resolve: (v: string) => void; reject: (e: unknown) => void }>();
      for (const key of toFetchKeys) {
        const p = new Promise<string>((resolve, reject) => {
          resolvers.set(key, { resolve, reject });
        });
        p.catch(() => {});
        this.inflight.set(key, p);
      }

      const chunks = chunkIndices(toFetchTexts, engine.maxBatchSize, engine.maxBatchChars);
      let chunkCursor = 0;

      const runWorker = async () => {
        while (chunkCursor < chunks.length) {
          const idxList = chunks[chunkCursor++];
          const rawBatchTexts = idxList.map((idx) => toFetchTexts[idx]);
          const { shieldedTexts, tokenMaps } = shieldBatchWithGlossary(rawBatchTexts, compiledGlossary);

          try {
            const { translations: rawTranslated, engineUsed } = await this.executeBatchWithResilience(
              engine,
              shieldedTexts,
              sourceLang,
              targetLang,
              settings,
            );
            actualEngineUsed = engineUsed;
            const restored = restoreGlossaryTokens(rawTranslated, tokenMaps);

            for (let j = 0; j < idxList.length; j++) {
              const key = toFetchKeys[idxList[j]];
              const value = restored[j] ?? rawBatchTexts[j];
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

    // 4. Resolve deduplicated in-flight items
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

    // 5. Persist new translations asynchronously (non-blocking)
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
