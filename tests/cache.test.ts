import { describe, expect, it } from 'vitest';
import { buildCacheKey, TranslationCache } from '../src/engines/cache';

describe('TranslationCache', () => {
  it('stores and retrieves batch entries from L1 memory cache', async () => {
    const cache = new TranslationCache({ useIndexedDB: false });
    const k1 = buildCacheKey('google', 'auto', 'tr', 'Hello');
    const k2 = buildCacheKey('google', 'auto', 'tr', 'World');
    const k3 = buildCacheKey('google', 'auto', 'tr', 'Missing');

    await cache.setMany([
      [k1, 'Merhaba'],
      [k2, 'Dünya'],
    ]);

    const res = await cache.getMany([k1, k2, k3]);
    expect(res.get(k1)).toBe('Merhaba');
    expect(res.get(k2)).toBe('Dünya');
    expect(res.has(k3)).toBe(false);

    const stats = await cache.getStats();
    expect(stats.memoryCount).toBe(2);

    await cache.clear();
    expect((await cache.getStats()).memoryCount).toBe(0);
  });
});
