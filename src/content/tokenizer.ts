import { isBlockLikeElement, isTranslatableText, shouldSkipElement } from './filter';

export interface TextSlot {
  node: Text;
  original: string;
  leadingSpace: string;
  trailingSpace: string;
  core: string;
}

export interface TranslationUnit {
  container: Element;
  slots: TextSlot[];
  /** Encoded payload sent to the translation engine. Plain string if 1 slot, tagged `<t0>...</t0>` if multi-slot. */
  payload: string;
  isTagged: boolean;
}

const MAX_SLOTS_PER_UNIT = 12;
const MAX_UNIT_CHARS = 1800;

function makeSlot(node: Text): TextSlot | null {
  const original = node.nodeValue ?? '';
  if (!isTranslatableText(original)) return null;
  const match = original.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return null;
  return {
    node,
    original,
    leadingSpace: match[1],
    trailingSpace: match[3],
    core: match[2],
  };
}

/**
 * Collects direct and inline-descendant Text nodes belonging to a block element,
 * without crossing into nested block elements or skipped tags (like <code>).
 */
export function collectBlockSlots(
  blockEl: Element,
  shouldSkipTextNode?: (node: Text) => boolean,
): TextSlot[] {
  const slots: TextSlot[] = [];

  const walk = (parent: Node) => {
    for (let child = parent.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === Node.TEXT_NODE) {
        const textNode = child as Text;
        if (shouldSkipTextNode?.(textNode)) continue;
        const slot = makeSlot(textNode);
        if (slot) slots.push(slot);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const childEl = child as Element;
        if (shouldSkipElement(childEl)) continue;
        // Stop at nested block containers — they will be processed as their own units
        if (isBlockLikeElement(childEl)) continue;
        walk(childEl);
      }
    }
  };

  walk(blockEl);
  return slots;
}

/**
 * Builds one or more TranslationUnits from a block element.
 * Keeps inline text siblings together in a single sentence for contextual accuracy.
 */
export function buildTranslationUnits(
  blockEl: Element,
  shouldSkipTextNode?: (node: Text) => boolean,
): TranslationUnit[] {
  const allSlots = collectBlockSlots(blockEl, shouldSkipTextNode);
  if (allSlots.length === 0) return [];

  // Single-slot fast path (most headings, buttons, links, simple paragraphs)
  if (allSlots.length === 1) {
    return [
      {
        container: blockEl,
        slots: allSlots,
        payload: allSlots[0].core,
        isTagged: false,
      },
    ];
  }

  // Group slots into chunks that fit within safe token/slot limits
  const units: TranslationUnit[] = [];
  let batch: TextSlot[] = [];
  let chars = 0;

  const flush = () => {
    if (batch.length === 0) return;
    if (batch.length === 1) {
      units.push({
        container: blockEl,
        slots: batch,
        payload: batch[0].core,
        isTagged: false,
      });
    } else {
      const payload = batch
        .map((s, idx) => `${s.leadingSpace ? ' ' : ''}<t${idx}>${s.core}</t${idx}>${s.trailingSpace ? ' ' : ''}`)
        .join('')
        .trim();
      units.push({
        container: blockEl,
        slots: batch,
        payload,
        isTagged: true,
      });
    }
    batch = [];
    chars = 0;
  };

  for (const slot of allSlots) {
    if (batch.length > 0 && (batch.length >= MAX_SLOTS_PER_UNIT || chars + slot.core.length > MAX_UNIT_CHARS)) {
      flush();
    }
    batch.push(slot);
    chars += slot.core.length;
  }
  flush();

  return units;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
}

/**
 * Parses `<t0>...</t0>` tags tolerantly from translated output (including HTML-escaped tags).
 * Returns null if any expected slot tag was dropped or corrupted by the engine,
 * signaling the caller to cleanly fall back to per-slot translation so tags NEVER leak to UI.
 */
export function parseTaggedTranslation(translated: string, expectedSlots: number): string[] | null {
  const normalized = translated.includes('&lt;') ? decodeHtmlEntities(translated) : translated;
  const results: Array<string | undefined> = new Array(expectedSlots);
  const tagRegex = /<\s*t(\d+)\s*>([\s\S]*?)<\s*\/\s*t\1\s*>/gi;

  let match: RegExpExecArray | null;
  let matchedCount = 0;
  while ((match = tagRegex.exec(normalized)) !== null) {
    const idx = Number.parseInt(match[1], 10);
    if (idx >= 0 && idx < expectedSlots && results[idx] === undefined) {
      results[idx] = match[2].trim();
      matchedCount++;
    }
  }

  if (matchedCount !== expectedSlots) {
    return null;
  }

  return results as string[];
}

/**
 * Applies translated strings back to the original Text nodes in-place (preserving React/Vue Fiber refs).
 * Returns true if applied cleanly, false if tagged output was malformed and needs per-slot fallback.
 */
export function applyTranslationUnit(
  unit: TranslationUnit,
  translated: string,
  originalStore: WeakMap<Text, string>,
  appliedStore: WeakMap<Text, string>,
): boolean {
  if (!unit.isTagged) {
    const slot = unit.slots[0];
    if (!originalStore.has(slot.node)) {
      originalStore.set(slot.node, slot.original);
    }
    const nextValue = `${slot.leadingSpace}${translated.trim()}${slot.trailingSpace}`;
    slot.node.nodeValue = nextValue;
    appliedStore.set(slot.node, nextValue);
    return true;
  }

  const parsed = parseTaggedTranslation(translated, unit.slots.length);
  if (!parsed) {
    return false;
  }

  for (let i = 0; i < unit.slots.length; i++) {
    const slot = unit.slots[i];
    if (!originalStore.has(slot.node)) {
      originalStore.set(slot.node, slot.original);
    }
    const nextValue = `${slot.leadingSpace}${parsed[i]}${slot.trailingSpace}`;
    slot.node.nodeValue = nextValue;
    appliedStore.set(slot.node, nextValue);
  }
  return true;
}
