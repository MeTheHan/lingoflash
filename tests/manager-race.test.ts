import { describe, expect, it, vi } from 'vitest';
import { EngineManager } from '../src/engines/manager';
import type { TranslationEngine } from '../src/engines/types';
import { DEFAULT_SETTINGS } from '../src/shared/types';

function makeMockEngine(
  id: 'google' | 'microsoft',
  handler: (texts: string[], signal?: AbortSignal) => Promise<string[]>,
): TranslationEngine {
  return {
    id,
    maxBatchSize: 30,
    maxBatchChars: 4000,
    isAvailable: async () => true,
    translateBatch: ({ texts, signal }) => handler(texts, signal),
  };
}

describe('EngineManager glossary & failover', () => {
  it('shields glossary terms before calling engine and restores exact mappings', async () => {
    const seenInputs: string[] = [];
    const mockGoogle = makeMockEngine('google', async (texts) => {
      seenInputs.push(...texts);
      return texts.map((t) => `TR:${t}`);
    });

    const manager = new EngineManager({ google: mockGoogle });
    const settings = {
      ...DEFAULT_SETTINGS,
      preferChromeAI: false,
      turboHedgedRace: false,
      glossaryEnabled: true,
      enabledGlossaryPacks: ['software-dev'] as const,
      customGlossary: [{ source: 'Dashboard', target: 'Kontrol Paneli' }],
    };

    const res = await manager.translateBatch(
      ['Check the Dashboard for Pull Request'],
      'en',
      'tr',
      { ...settings, enabledGlossaryPacks: ['software-dev'] },
    );

    expect(seenInputs[0]).not.toContain('Pull Request');
    expect(seenInputs[0]).not.toContain('Dashboard');
    expect(res.translations[0]).toBe('TR:Check the Kontrol Paneli for Pull Request');
  });

  it('fails over immediately to Microsoft when Google throws 429', async () => {
    const mockGoogle = makeMockEngine('google', async () => {
      throw new Error('Google Translate rate limit (429)');
    });
    const mockMicrosoft = makeMockEngine('microsoft', async (texts) =>
      texts.map((t) => `MS:${t}`),
    );

    const manager = new EngineManager({ google: mockGoogle, microsoft: mockMicrosoft });
    const res = await manager.translateBatch(
      ['Hello world'],
      'en',
      'tr',
      { ...DEFAULT_SETTINGS, preferChromeAI: false, turboHedgedRace: true, glossaryEnabled: false },
    );

    expect(res.engineUsed).toBe('microsoft');
    expect(res.translations).toEqual(['MS:Hello world']);
  });

  it('races backup engine and aborts slow primary in Turbo Hedge Mode', async () => {
    vi.useFakeTimers();
    let primaryAborted = false;

    const slowGoogle = makeMockEngine('google', (_texts, signal) => {
      return new Promise<string[]>((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          primaryAborted = true;
          reject(new Error('Aborted'));
        });
      });
    });

    const fastMicrosoft = makeMockEngine('microsoft', async (texts) =>
      texts.map((t) => `FAST:${t}`),
    );

    const manager = new EngineManager({ google: slowGoogle, microsoft: fastMicrosoft });
    const promise = manager.translateBatch(
      ['Speed test'],
      'en',
      'tr',
      { ...DEFAULT_SETTINGS, preferChromeAI: false, turboHedgedRace: true, glossaryEnabled: false },
    );

    // Advance past 850ms hedge delay so Microsoft races and wins
    await vi.advanceTimersByTimeAsync(900);
    const res = await promise;

    expect(res.engineUsed).toBe('microsoft');
    expect(res.translations).toEqual(['FAST:Speed test']);
    expect(primaryAborted).toBe(true);
    vi.useRealTimers();
  });
});
