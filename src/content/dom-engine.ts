import type { EngineId, ExtensionSettings, PageStats, TranslateBatchResponse } from '../shared/types';
import {
  isBlockLikeElement,
  isInsideSkippedAncestor,
  isTranslatableText,
  shouldSkipElement,
  TRANSLATABLE_ATTRIBUTES,
} from './filter';
import { applyTranslationUnit, buildTranslationUnits, type TranslationUnit } from './tokenizer';
import { ensureRevealStyles, removeRevealStyles, triggerAuraReveal } from './reveal-fx';

export type BatchTranslatorFn = (
  texts: string[],
  sourceLang: string,
  targetLang: string,
  engine?: EngineId,
) => Promise<TranslateBatchResponse>;

interface PendingAttrItem {
  element: WeakRef<Element>;
  attr: string;
  original: string;
}

const FLUSH_DEBOUNCE_MS = 8;
const MUTATION_DEBOUNCE_MS = 100;
const HERO_BATCH_UNITS = 6;
const HERO_BATCH_CHARS = 750;
const FOLD_BATCH_UNITS = 16;
const FOLD_BATCH_CHARS = 2100;
const MAX_BATCH_UNITS = 35;
const MAX_BATCH_CHARS = 4600;
const MAX_PARALLEL_WORKERS = 6;
const MAX_L0_CACHE_SIZE = 2000;
const PRUNE_THRESHOLD = 400;

/**
 * Memory-safe, viewport-first, 100%-coverage DOM translation engine.
 * - Uses WeakRef / WeakSet so detached SPA DOM trees are immediately garbage collected.
 * - Tracks translation per Text node (not permanently blacklisting containers), ensuring
 *   dynamically loaded SPA/modal/dropdown text is never skipped.
 */
export class DomTranslationEngine {
  private originalTextMap = new WeakMap<Text, string>();
  private appliedTextMap = new WeakMap<Text, string>();
  private inFlightTextNodes = new WeakSet<Text>();
  private translatedTextRefs: Array<WeakRef<Text>> = [];

  private originalAttrMap = new WeakMap<Element, Map<string, string>>();
  private translatedAttrRefs: Array<WeakRef<Element>> = [];
  private originalDocumentTitle: string | null = null;

  private observedBlocks = new WeakSet<Element>();
  private revealedElements = new WeakSet<Element>();
  private intersectionObserver: IntersectionObserver | null = null;
  private mutationObserver: MutationObserver | null = null;
  private shadowRoots = new WeakSet<ShadowRoot>();

  private pendingMutationNodes = new Set<Node>();
  private mutationTimer: number | null = null;

  private highPriorityQueue: TranslationUnit[] = [];
  private normalPriorityQueue: TranslationUnit[] = [];
  private attrQueue: PendingAttrItem[] = [];
  private flushTimer: number | null = null;
  private activeWorkers = 0;
  private batchCounter = 0;
  private isMutating = false;
  private runId = 0;

  // L0 Content-Script micro-cache: 0ms zero-IPC hits for repeated page UI strings
  private l0Cache = new Map<string, string>();
  private l0CacheKeyPrefix = '';

  private stats: PageStats = {
    state: 'idle',
    engineUsed: null,
    translatedBlocks: 0,
    cachedHits: 0,
    pendingBlocks: 0,
    lastLatencyMs: 0,
  };

  private targetLang = 'tr';
  private sourceLang = 'auto';
  private engineOverride?: EngineId;
  private translateAttributes = true;
  private revealAnimationEnabled = true;

  setRevealAnimationEnabled(enabled: boolean): void {
    this.revealAnimationEnabled = enabled;
    if (!enabled) removeRevealStyles();
  }

  clearL0Cache(): void {
    this.l0Cache.clear();
  }

  constructor(
    private readonly translateBatch: BatchTranslatorFn,
    private readonly onStatsChange?: (stats: PageStats) => void,
  ) {}

  getStats(): PageStats {
    return { ...this.stats };
  }

  isActive(): boolean {
    return this.stats.state === 'translating' || this.stats.state === 'translated';
  }

  private emitStats(patch?: Partial<PageStats>): void {
    if (patch) {
      this.stats = { ...this.stats, ...patch };
    }
    this.stats.pendingBlocks = this.highPriorityQueue.length + this.normalPriorityQueue.length;
    this.onStatsChange?.({ ...this.stats });
  }

  private isTextAlreadyHandled = (node: Text): boolean => {
    if (this.inFlightTextNodes.has(node)) return true;
    const applied = this.appliedTextMap.get(node);
    return applied !== undefined && applied === node.nodeValue;
  };

  private trackTranslatedText(node: Text): void {
    this.translatedTextRefs.push(new WeakRef(node));
    if (this.translatedTextRefs.length > PRUNE_THRESHOLD) {
      this.pruneWeakRefs();
    }
  }

  private trackTranslatedAttr(el: Element): void {
    this.translatedAttrRefs.push(new WeakRef(el));
    if (this.translatedAttrRefs.length > PRUNE_THRESHOLD) {
      this.pruneWeakRefs();
    }
  }

  private pruneWeakRefs(): void {
    this.translatedTextRefs = this.translatedTextRefs.filter((ref) => {
      const node = ref.deref();
      return node !== undefined && node.isConnected;
    });
    this.translatedAttrRefs = this.translatedAttrRefs.filter((ref) => {
      const el = ref.deref();
      return el !== undefined && el.isConnected;
    });
  }

  async start(settings: ExtensionSettings, overrides?: { targetLang?: string; engine?: EngineId }): Promise<void> {
    if (this.isActive()) {
      this.restoreOriginal();
    }

    this.runId++;
    const currentRun = this.runId;

    this.targetLang = overrides?.targetLang ?? settings.targetLang;
    this.sourceLang = settings.sourceLang || 'auto';
    this.engineOverride = overrides?.engine ?? settings.engine;
    this.translateAttributes = settings.translateAttributes;
    this.revealAnimationEnabled = settings.enableRevealAnimation;
    this.batchCounter = 0;
    this.revealedElements = new WeakSet();

    if (this.revealAnimationEnabled) {
      ensureRevealStyles(document);
    } else {
      removeRevealStyles();
    }

    const nextPrefix = `${this.engineOverride ?? 'auto'}:${this.sourceLang}:${this.targetLang}:${settings.glossaryEnabled ? settings.enabledGlossaryPacks.join(',') + ':' + settings.customGlossary.length : 'off'}`;
    if (nextPrefix !== this.l0CacheKeyPrefix) {
      this.l0Cache.clear();
      this.l0CacheKeyPrefix = nextPrefix;
    }

    this.emitStats({
      state: 'translating',
      engineUsed: null,
      translatedBlocks: 0,
      cachedHits: 0,
      pendingBlocks: 0,
      lastLatencyMs: 0,
      errorMessage: undefined,
    });

    void this.translateTitle(currentRun);

    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        if (currentRun !== this.runId) return;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const el = entry.target;
            this.intersectionObserver?.unobserve(el);
            this.observedBlocks.delete(el);
            this.enqueueBlockElement(el, true);
          }
        }
      },
      {
        rootMargin: '900px 0px',
        threshold: 0,
      },
    );

    if (document.body) {
      this.scanRoot(document.body);
      this.attachMutationObserver(document.body);
    }

    // Instant 0ms microtask kick for the very first visible viewport batch
    queueMicrotask(() => {
      if (currentRun === this.runId) this.pumpWorkers();
    });
  }

  restoreOriginal(): void {
    this.runId++;
    this.isMutating = true;
    try {
      if (this.flushTimer !== null) {
        window.clearTimeout(this.flushTimer);
        this.flushTimer = null;
      }
      if (this.mutationTimer !== null) {
        window.clearTimeout(this.mutationTimer);
        this.mutationTimer = null;
      }

      this.intersectionObserver?.disconnect();
      this.intersectionObserver = null;
      this.mutationObserver?.disconnect();
      this.mutationObserver = null;

      this.pendingMutationNodes.clear();
      this.highPriorityQueue = [];
      this.normalPriorityQueue = [];
      this.attrQueue = [];
      this.observedBlocks = new WeakSet();
      this.revealedElements = new WeakSet();
      this.inFlightTextNodes = new WeakSet();
      this.shadowRoots = new WeakSet();

      for (const ref of this.translatedTextRefs) {
        const textNode = ref.deref();
        if (!textNode || !textNode.isConnected) continue;
        const orig = this.originalTextMap.get(textNode);
        if (orig !== undefined) {
          textNode.nodeValue = orig;
        }
      }
      this.translatedTextRefs = [];
      this.originalTextMap = new WeakMap();
      this.appliedTextMap = new WeakMap();

      for (const ref of this.translatedAttrRefs) {
        const el = ref.deref();
        if (!el || !el.isConnected) continue;
        const map = this.originalAttrMap.get(el);
        if (map) {
          for (const [attr, val] of map.entries()) {
            el.setAttribute(attr, val);
          }
        }
      }
      this.translatedAttrRefs = [];
      this.originalAttrMap = new WeakMap();

      if (this.originalDocumentTitle !== null) {
        document.title = this.originalDocumentTitle;
        this.originalDocumentTitle = null;
      }

      removeRevealStyles();
    } finally {
      this.isMutating = false;
    }

    this.emitStats({
      state: 'idle',
      engineUsed: null,
      translatedBlocks: 0,
      cachedHits: 0,
      pendingBlocks: 0,
      lastLatencyMs: 0,
      errorMessage: undefined,
    });
  }

  private async translateTitle(runId: number): Promise<void> {
    const title = document.title;
    if (!isTranslatableText(title)) return;
    try {
      const res = await this.translateBatch([title], this.sourceLang, this.targetLang, this.engineOverride);
      if (runId !== this.runId) return;
      if (res.translations[0]) {
        this.originalDocumentTitle = title;
        document.title = res.translations[0];
      }
    } catch {
      // Non-fatal
    }
  }

  private attachMutationObserver(root: Node): void {
    if (!this.mutationObserver) {
      this.mutationObserver = new MutationObserver((mutations) => {
        if (this.isMutating || !this.isActive()) return;

        for (const m of mutations) {
          if (m.type === 'childList') {
            for (const added of m.addedNodes) {
              if (added.isConnected) {
                this.pendingMutationNodes.add(added);
              }
            }
          } else if (m.type === 'characterData' && m.target.nodeType === Node.TEXT_NODE) {
            const textNode = m.target as Text;
            if (textNode.isConnected && this.appliedTextMap.get(textNode) !== textNode.nodeValue) {
              this.originalTextMap.delete(textNode);
              this.appliedTextMap.delete(textNode);
              this.inFlightTextNodes.delete(textNode);
              this.pendingMutationNodes.add(textNode);
            }
          }
        }

        if (this.pendingMutationNodes.size > 0 && this.mutationTimer === null) {
          this.mutationTimer = window.setTimeout(() => {
            this.mutationTimer = null;
            this.processPendingMutations();
          }, MUTATION_DEBOUNCE_MS);
        }
      });
    }

    this.mutationObserver.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  private processPendingMutations(): void {
    if (!this.isActive()) {
      this.pendingMutationNodes.clear();
      return;
    }

    const nodes = Array.from(this.pendingMutationNodes);
    this.pendingMutationNodes.clear();

    for (const node of nodes) {
      if (!node.isConnected) continue;
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        if (!shouldSkipElement(el) && !isInsideSkippedAncestor(el)) {
          this.scanRoot(el);
        }
      } else if (node.nodeType === Node.TEXT_NODE) {
        const parent = node.parentElement;
        if (parent && !isInsideSkippedAncestor(parent)) {
          const block = this.findNearestBlock(parent);
          if (block) this.registerBlockCandidate(block);
        }
      }
    }
  }

  private findNearestBlock(el: Element): Element | null {
    let curr: Element | null = el;
    while (curr && curr !== document.documentElement) {
      if (shouldSkipElement(curr)) return null;
      if (isBlockLikeElement(curr)) return curr;
      curr = curr.parentElement;
    }
    return document.body;
  }

  private scanRoot(root: Element | ShadowRoot): void {
    if (root instanceof Element && shouldSkipElement(root)) return;

    const blocksToRegister = new Set<Element>();

    const walk = (node: Node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        if (shouldSkipElement(el)) return;

        if (this.translateAttributes) {
          this.collectAttributes(el);
        }

        if (el.shadowRoot && !this.shadowRoots.has(el.shadowRoot)) {
          this.shadowRoots.add(el.shadowRoot);
          if (this.revealAnimationEnabled) ensureRevealStyles(el.shadowRoot);
          this.attachMutationObserver(el.shadowRoot);
          this.scanRoot(el.shadowRoot);
        }
      }

      for (let child = node.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === Node.TEXT_NODE) {
          const textNode = child as Text;
          if (!this.isTextAlreadyHandled(textNode) && isTranslatableText(textNode.nodeValue ?? '')) {
            const parent = textNode.parentElement;
            if (parent) {
              const block = this.findNearestBlock(parent);
              if (block) blocksToRegister.add(block);
            }
          }
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          walk(child);
        }
      }
    };

    walk(root);

    // Single batched geometry read pass + top-to-bottom visual sort so hero headlines paint in Batch #1
    const viewH = window.innerHeight || 900;
    const visibleBlocks: Array<{ el: Element; top: number; left: number }> = [];
    const deferredBlocks: Element[] = [];

    for (const block of blocksToRegister) {
      const rect = block.getBoundingClientRect();
      const isVisibleNow =
        (rect.width > 0 || rect.height > 0) &&
        rect.bottom >= -120 &&
        rect.top <= viewH + 550;

      if (isVisibleNow) {
        visibleBlocks.push({ el: block, top: rect.top, left: rect.left });
      } else {
        deferredBlocks.push(block);
      }
    }

    // Sort visible blocks top-to-bottom (prioritizing on-screen >= 0 first, then preload band)
    if (visibleBlocks.length > 1) {
      visibleBlocks.sort((a, b) => {
        const aAbove = a.top < 0 ? 1 : 0;
        const bAbove = b.top < 0 ? 1 : 0;
        if (aAbove !== bAbove) return aAbove - bAbove;
        if (Math.abs(a.top - b.top) > 8) return a.top - b.top;
        return a.left - b.left;
      });
    }

    for (const item of visibleBlocks) {
      this.enqueueBlockElement(item.el, true);
    }

    for (const block of deferredBlocks) {
      this.registerDeferredBlock(block);
    }

    if (this.attrQueue.length > 0) {
      this.scheduleFlush();
    }
  }

  private collectAttributes(el: Element): void {
    const existingMap = this.originalAttrMap.get(el);
    for (const attr of TRANSLATABLE_ATTRIBUTES) {
      const val = el.getAttribute(attr);
      if (val && isTranslatableText(val) && !existingMap?.has(attr)) {
        this.attrQueue.push({ element: new WeakRef(el), attr, original: val });
      }
    }

    if (el.tagName === 'INPUT') {
      const type = (el.getAttribute('type') || '').toLowerCase();
      if (type === 'submit' || type === 'button' || type === 'reset') {
        const val = el.getAttribute('value');
        if (val && isTranslatableText(val) && !existingMap?.has('value')) {
          this.attrQueue.push({ element: new WeakRef(el), attr: 'value', original: val });
        }
      }
    }
  }

  private registerDeferredBlock(blockEl: Element): void {
    const isZeroBoxNonObservable =
      blockEl.tagName === 'OPTION' ||
      (blockEl.getBoundingClientRect().width === 0 &&
        blockEl.getBoundingClientRect().height === 0 &&
        getComputedStyle(blockEl).display === 'contents');

    if (isZeroBoxNonObservable) {
      this.enqueueBlockElement(blockEl, false);
    } else if (this.intersectionObserver && !this.observedBlocks.has(blockEl)) {
      this.observedBlocks.add(blockEl);
      this.intersectionObserver.observe(blockEl);
    } else if (!this.intersectionObserver) {
      this.enqueueBlockElement(blockEl, false);
    }
  }

  private registerBlockCandidate(blockEl: Element): void {
    const rect = blockEl.getBoundingClientRect();
    const viewH = window.innerHeight || 900;
    const isVisibleNow =
      (rect.width > 0 || rect.height > 0) &&
      rect.bottom >= -120 &&
      rect.top <= viewH + 550;

    if (isVisibleNow) {
      this.enqueueBlockElement(blockEl, true);
    } else {
      this.registerDeferredBlock(blockEl);
    }
  }

  private enqueueBlockElement(blockEl: Element, highPriority: boolean): void {
    const units = buildTranslationUnits(blockEl, this.isTextAlreadyHandled);
    if (units.length === 0) return;

    const targetQueue = highPriority ? this.highPriorityQueue : this.normalPriorityQueue;
    for (const u of units) {
      for (const slot of u.slots) {
        this.inFlightTextNodes.add(slot.node);
      }
      targetQueue.push(u);
    }
    this.scheduleFlush();
  }

  private setL0Cache(key: string, value: string): void {
    if (this.l0Cache.size >= MAX_L0_CACHE_SIZE) {
      const oldest = this.l0Cache.keys().next().value;
      if (oldest !== undefined) this.l0Cache.delete(oldest);
    }
    this.l0Cache.set(key, value);
  }

  private scheduleFlush(): void {
    if (this.activeWorkers < MAX_PARALLEL_WORKERS && this.batchCounter < 2) {
      queueMicrotask(() => this.pumpWorkers());
      return;
    }
    if (this.flushTimer !== null) return;
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      this.pumpWorkers();
    }, FLUSH_DEBOUNCE_MS);
  }

  private popBatch(): TranslationUnit[] {
    const idx = this.batchCounter++;
    const maxUnits = idx === 0 ? HERO_BATCH_UNITS : idx === 1 ? FOLD_BATCH_UNITS : MAX_BATCH_UNITS;
    const maxChars = idx === 0 ? HERO_BATCH_CHARS : idx === 1 ? FOLD_BATCH_CHARS : MAX_BATCH_CHARS;

    const batch: TranslationUnit[] = [];
    let chars = 0;

    const takeFrom = (queue: TranslationUnit[]) => {
      while (queue.length > 0 && batch.length < maxUnits) {
        const next = queue[0];
        if (batch.length > 0 && chars + next.payload.length > maxChars) {
          break;
        }
        queue.shift();
        if (!next.container.isConnected) {
          for (const s of next.slots) this.inFlightTextNodes.delete(s.node);
          continue;
        }
        batch.push(next);
        chars += next.payload.length;
      }
    };

    takeFrom(this.highPriorityQueue);
    if (batch.length < maxUnits) {
      takeFrom(this.normalPriorityQueue);
    }
    return batch;
  }

  private hasQueuedWork(): boolean {
    return (
      this.highPriorityQueue.length > 0 ||
      this.normalPriorityQueue.length > 0 ||
      this.attrQueue.length > 0
    );
  }

  private pumpWorkers(): void {
    const currentRun = this.runId;
    while (this.activeWorkers < MAX_PARALLEL_WORKERS && this.hasQueuedWork()) {
      this.activeWorkers++;
      void this.runWorker(currentRun);
    }
  }

  private async runWorker(currentRun: number): Promise<void> {
    try {
      while (currentRun === this.runId && this.hasQueuedWork()) {
        const units = this.popBatch();
        if (units.length > 0) {
          await this.processUnitBatch(units, currentRun);
          continue;
        }

        if (this.attrQueue.length > 0) {
          const attrs = this.attrQueue.splice(0, 35);
          await this.processAttrBatch(attrs, currentRun);
        }
      }
    } catch (err) {
      if (currentRun === this.runId) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Extension context invalidated')) {
          // Stop observers silently if extension was reloaded on an open tab
          this.intersectionObserver?.disconnect();
          this.mutationObserver?.disconnect();
          return;
        }
        this.emitStats({
          state: 'error',
          errorMessage: msg,
        });
      }
    } finally {
      this.activeWorkers--;
      if (currentRun === this.runId) {
        if (this.hasQueuedWork()) {
          this.pumpWorkers();
        } else if (this.activeWorkers === 0 && this.stats.state === 'translating') {
          this.emitStats({ state: 'translated' });
        }
      }
    }
  }

  private async processUnitBatch(units: TranslationUnit[], currentRun: number): Promise<void> {
    const translations: string[] = new Array(units.length);
    const uniqueMissingPayloads: string[] = [];
    const payloadToUnitIndices = new Map<string, number[]>();
    let l0Hits = 0;

    // Resolve repeated page strings in 0ms without crossing IPC + deduplicate within batch
    for (let i = 0; i < units.length; i++) {
      const payload = units[i].payload;
      const hit = this.l0Cache.get(payload);
      if (hit !== undefined) {
        translations[i] = hit;
        l0Hits++;
        continue;
      }
      const list = payloadToUnitIndices.get(payload);
      if (list) {
        list.push(i);
      } else {
        payloadToUnitIndices.set(payload, [i]);
        uniqueMissingPayloads.push(payload);
      }
    }

    let engineUsed = this.stats.engineUsed;
    let cachedCount = l0Hits;
    let latencyMs = this.stats.lastLatencyMs;

    if (uniqueMissingPayloads.length > 0) {
      let res: TranslateBatchResponse;
      try {
        res = await this.translateBatch(uniqueMissingPayloads, this.sourceLang, this.targetLang, this.engineOverride);
      } catch (err) {
        for (const u of units) {
          for (const s of u.slots) this.inFlightTextNodes.delete(s.node);
        }
        throw err;
      }

      if (currentRun !== this.runId) return;

      engineUsed = res.engineUsed;
      cachedCount += res.cachedCount;
      latencyMs = res.latencyMs;

      for (let j = 0; j < uniqueMissingPayloads.length; j++) {
        const payload = uniqueMissingPayloads[j];
        const t = res.translations[j];
        if (t !== undefined) {
          this.setL0Cache(payload, t);
          for (const unitIdx of payloadToUnitIndices.get(payload) ?? []) {
            translations[unitIdx] = t;
          }
        }
      }
    }

    if (currentRun !== this.runId) return;

    const failedTaggedUnits: TranslationUnit[] = [];
    let batchRevealIndex = 0;

    this.isMutating = true;
    try {
      for (let i = 0; i < units.length; i++) {
        const unit = units[i];
        const translated = translations[i];
        if (!translated) {
          for (const s of unit.slots) this.inFlightTextNodes.delete(s.node);
          continue;
        }

        const applied = applyTranslationUnit(unit, translated, this.originalTextMap, this.appliedTextMap);
        if (applied) {
          for (const slot of unit.slots) {
            this.inFlightTextNodes.delete(slot.node);
            this.trackTranslatedText(slot.node);
          }
          if (this.revealAnimationEnabled && !this.revealedElements.has(unit.container)) {
            this.revealedElements.add(unit.container);
            batchRevealIndex++;
            triggerAuraReveal(unit.container, Math.min(batchRevealIndex * 14, 96));
          }
        } else {
          failedTaggedUnits.push(unit);
        }
      }
    } finally {
      this.isMutating = false;
    }

    if (failedTaggedUnits.length > 0 && currentRun === this.runId) {
      const flatSlots = failedTaggedUnits.flatMap((u) => u.slots);
      const flatTexts = flatSlots.map((s) => s.core);
      const fallbackRes = await this.translateBatch(flatTexts, this.sourceLang, this.targetLang, this.engineOverride);
      if (currentRun !== this.runId) return;

      this.isMutating = true;
      try {
        for (let i = 0; i < flatSlots.length; i++) {
          const slot = flatSlots[i];
          this.inFlightTextNodes.delete(slot.node);
          const t = fallbackRes.translations[i];
          if (!t) continue;
          if (!this.originalTextMap.has(slot.node)) {
            this.originalTextMap.set(slot.node, slot.original);
          }
          const nextVal = `${slot.leadingSpace}${t.trim()}${slot.trailingSpace}`;
          slot.node.nodeValue = nextVal;
          this.appliedTextMap.set(slot.node, nextVal);
          this.trackTranslatedText(slot.node);
        }
      } finally {
        this.isMutating = false;
      }
    }

    this.emitStats({
      engineUsed,
      translatedBlocks: this.stats.translatedBlocks + units.length,
      cachedHits: this.stats.cachedHits + cachedCount,
      lastLatencyMs: latencyMs,
    });
  }

  private async processAttrBatch(items: PendingAttrItem[], currentRun: number): Promise<void> {
    const valid: Array<{ element: Element; attr: string; original: string }> = [];
    for (const it of items) {
      const el = it.element.deref();
      if (el && el.isConnected) {
        valid.push({ element: el, attr: it.attr, original: it.original });
      }
    }
    if (valid.length === 0) return;

    const res = await this.translateBatch(
      valid.map((it) => it.original),
      this.sourceLang,
      this.targetLang,
      this.engineOverride,
    );
    if (currentRun !== this.runId) return;

    this.isMutating = true;
    try {
      for (let i = 0; i < valid.length; i++) {
        const it = valid[i];
        const translated = res.translations[i];
        if (!translated) continue;
        let map = this.originalAttrMap.get(it.element);
        if (!map) {
          map = new Map();
          this.originalAttrMap.set(it.element, map);
        }
        if (!map.has(it.attr)) {
          map.set(it.attr, it.original);
        }
        it.element.setAttribute(it.attr, translated);
        this.trackTranslatedAttr(it.element);
      }
    } finally {
      this.isMutating = false;
    }
  }
}
