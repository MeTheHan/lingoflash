import { fastHash } from '../shared/hash';

const DB_NAME = 'lingoflash_cache_db';
const DB_VERSION = 1;
const STORE_NAME = 'translations';
const MAX_MEMORY_ENTRIES = 10_000;
const MAX_DB_ENTRIES = 25_000;
const TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

interface CacheRecord {
  key: string;
  value: string;
  ts: number;
}

export function buildCacheKey(
  engine: string,
  sourceLang: string,
  targetLang: string,
  text: string,
  glossarySig = '0',
): string {
  return `${engine}:${sourceLang}:${targetLang}:${glossarySig}:${fastHash(text)}`;
}

export class TranslationCache {
  private memory = new Map<string, string>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private readonly useIndexedDB: boolean;

  constructor(options?: { useIndexedDB?: boolean }) {
    this.useIndexedDB = options?.useIndexedDB ?? typeof indexedDB !== 'undefined';
  }

  private openDB(): Promise<IDBDatabase | null> {
    if (!this.useIndexedDB || typeof indexedDB === 'undefined') {
      return Promise.resolve(null);
    }
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  private setMemory(key: string, value: string): void {
    if (this.memory.has(key)) {
      this.memory.delete(key);
    } else if (this.memory.size >= MAX_MEMORY_ENTRIES) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey !== undefined) this.memory.delete(oldestKey);
    }
    this.memory.set(key, value);
  }

  async getMany(keys: string[]): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    const missing: string[] = [];

    for (const key of keys) {
      const hit = this.memory.get(key);
      if (hit !== undefined) {
        // Refresh LRU position
        this.memory.delete(key);
        this.memory.set(key, hit);
        found.set(key, hit);
      } else {
        missing.push(key);
      }
    }

    if (missing.length === 0) return found;

    const db = await this.openDB();
    if (!db) return found;

    const now = Date.now();
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        let remaining = missing.length;

        for (const key of missing) {
          const req = store.get(key);
          req.onsuccess = () => {
            const rec = req.result as CacheRecord | undefined;
            if (rec && now - rec.ts < TTL_MS) {
              found.set(key, rec.value);
              this.setMemory(key, rec.value);
            }
            remaining--;
            if (remaining === 0) resolve();
          };
          req.onerror = () => {
            remaining--;
            if (remaining === 0) resolve();
          };
        }
      } catch {
        resolve();
      }
    });

    return found;
  }

  async setMany(entries: Array<[string, string]>): Promise<void> {
    if (entries.length === 0) return;
    for (const [key, value] of entries) {
      this.setMemory(key, value);
    }

    const db = await this.openDB();
    if (!db) return;

    const now = Date.now();
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const [key, value] of entries) {
          store.put({ key, value, ts: now } satisfies CacheRecord);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async clear(): Promise<void> {
    this.memory.clear();
    const db = await this.openDB();
    if (!db) return;

    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  async getStats(): Promise<{ memoryCount: number; dbCount: number }> {
    const memoryCount = this.memory.size;
    const db = await this.openDB();
    if (!db) return { memoryCount, dbCount: 0 };

    const dbCount = await new Promise<number>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).count();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(0);
      } catch {
        resolve(0);
      }
    });
    return { memoryCount, dbCount };
  }

  /**
   * Pre-warms L1 memory cache from IndexedDB on service worker startup
   * AND automatically evicts expired (>14d) or excess (>25k) records so disk never bloats.
   */
  async warmMemoryFromDB(limit = 3000): Promise<void> {
    const db = await this.openDB();
    if (!db) return;

    const now = Date.now();
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.openCursor();
        let loaded = 0;
        let kept = 0;
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) {
            resolve();
            return;
          }
          const rec = cursor.value as CacheRecord;
          const isExpired = !rec || now - rec.ts >= TTL_MS;
          if (isExpired || kept >= MAX_DB_ENTRIES) {
            cursor.delete();
          } else {
            kept++;
            if (loaded < limit) {
              this.setMemory(rec.key, rec.value);
              loaded++;
            }
          }
          cursor.continue();
        };
        req.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}
