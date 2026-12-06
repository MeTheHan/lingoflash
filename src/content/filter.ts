/**
 * Smart DOM & text filtering to guarantee zero code/UI corruption and minimal wasted API calls.
 */

export const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'VAR',
  'SVG',
  'MATH',
  'CANVAS',
  'IFRAME',
  'TEXTAREA',
  'AUDIO',
  'VIDEO',
  'OBJECT',
  'EMBED',
  'TEMPLATE',
  'HEAD',
  'META',
  'LINK',
  'TITLE',
  'BASE',
  'BR',
  'HR',
  'IMG',
  'INPUT',
]);

export const INLINE_TAGS = new Set([
  'A',
  'ABBR',
  'ACRONYM',
  'B',
  'BDI',
  'BDO',
  'BIG',
  'CITE',
  'DATA',
  'DEL',
  'DFN',
  'EM',
  'FONT',
  'I',
  'INS',
  'LABEL',
  'MARK',
  'Q',
  'S',
  'SMALL',
  'SPAN',
  'STRIKE',
  'STRONG',
  'SUB',
  'SUP',
  'TIME',
  'TT',
  'U',
  'WBR',
]);

export const TRANSLATABLE_ATTRIBUTES = ['placeholder', 'title', 'aria-label', 'alt'] as const;

const URL_REGEX = /^(https?:\/\/|www\.|mailto:|tel:)\S+$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HANDLE_OR_HEX_REGEX = /^([@#][\w.-]+|#[0-9a-fA-F]{3,8}|0x[0-9a-fA-F]+)$/;
const LETTER_REGEX = /\p{L}/u;

export function shouldSkipElement(el: Element): boolean {
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.id === 'lingoflash-host' || el.id === 'lingoflash-selection-host') return true;
  if (el.getAttribute('translate') === 'no') return true;
  if (el.classList.contains('notranslate') || el.classList.contains('skiptranslate')) return true;

  const contentEditable = el.getAttribute('contenteditable');
  if (contentEditable === '' || contentEditable === 'true' || contentEditable === 'plaintext-only') {
    return true;
  }

  return false;
}

export function isInsideSkippedAncestor(node: Node, stopAt?: Node | null): boolean {
  let curr: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
  while (curr && curr !== stopAt) {
    if (curr.nodeType === Node.ELEMENT_NODE && shouldSkipElement(curr as Element)) {
      return true;
    }
    curr = curr.parentNode;
  }
  return false;
}

export function isTranslatableText(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return false;
  // Must contain at least one letter (skips numbers, punctuation, prices, dates, emojis)
  if (!LETTER_REGEX.test(trimmed)) return false;
  // Skip single-character non-CJK Latin symbols/abbreviations like "x" or "v"
  if (trimmed.length === 1 && /^[a-zA-Z]$/.test(trimmed)) return false;
  // Skip URLs, emails, handles, hex codes
  if (URL_REGEX.test(trimmed) || EMAIL_REGEX.test(trimmed) || HANDLE_OR_HEX_REGEX.test(trimmed)) {
    return false;
  }
  return true;
}

export function isBlockLikeElement(el: Element): boolean {
  return !INLINE_TAGS.has(el.tagName) && !SKIP_TAGS.has(el.tagName);
}
