/**
 * GPU-composited, zero-DOM-wrapper Left-to-Right Aura Glassmorphism text reveal effect.
 * Sweeps a soft feathered mask + subtle cyan/iris Aura glow across newly translated blocks,
 * then removes its attribute cleanly so zero CSS residue remains on the host page.
 */

const STYLE_ID = 'lingoflash-reveal-fx';

const FX_CSS = `
@keyframes lf-aura-reveal {
  0% {
    -webkit-mask-position: 100% 0;
    mask-position: 100% 0;
    text-shadow: 0 0 14px rgba(56, 189, 248, 0.52), 0 0 24px rgba(129, 140, 248, 0.3);
  }
  55% {
    text-shadow: 0 0 8px rgba(45, 212, 191, 0.24);
  }
  100% {
    -webkit-mask-position: 0% 0;
    mask-position: 0% 0;
    text-shadow: none;
  }
}
[data-lf-fx="1"] {
  -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 42%, rgba(0, 0, 0, 0.45) 56%, transparent 68%);
  mask-image: linear-gradient(90deg, #000 0%, #000 42%, rgba(0, 0, 0, 0.45) 56%, transparent 68%);
  -webkit-mask-size: 310% 100%;
  mask-size: 310% 100%;
  -webkit-mask-repeat: no-repeat;
  mask-repeat: no-repeat;
  animation: lf-aura-reveal 430ms cubic-bezier(0.22, 1, 0.36, 1) var(--lf-delay, 0ms) both;
  will-change: mask-position, -webkit-mask-position;
}
`;

let reducedMotionChecked = false;
let prefersReducedMotion = false;

function isReducedMotion(): boolean {
  if (!reducedMotionChecked) {
    reducedMotionChecked = true;
    try {
      prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      prefersReducedMotion = false;
    }
  }
  return prefersReducedMotion;
}

export function ensureRevealStyles(root: Document | ShadowRoot = document): void {
  if (isReducedMotion()) return;
  if (root instanceof Document) {
    if (root.getElementById(STYLE_ID)) return;
    const style = root.createElement('style');
    style.id = STYLE_ID;
    style.textContent = FX_CSS;
    (root.head || root.documentElement).appendChild(style);
  } else {
    if (root.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = FX_CSS;
    root.appendChild(style);
  }
}

export function removeRevealStyles(): void {
  document.getElementById(STYLE_ID)?.remove();
}

const SKIP_REVEAL_TAGS = new Set([
  'OPTION',
  'SELECT',
  'BODY',
  'HTML',
  'MAIN',
  'SECTION',
  'ARTICLE',
  'HEADER',
  'FOOTER',
  'NAV',
  'ASIDE',
  'UL',
  'OL',
  'TABLE',
  'TBODY',
  'THEAD',
]);

export function triggerAuraReveal(el: Element, delayMs = 0): void {
  if (isReducedMotion()) return;
  if (SKIP_REVEAL_TAGS.has(el.tagName)) return;
  // Never re-trigger if this element or an ancestor is already animating
  if (el.getAttribute('data-lf-fx') === '1' || el.closest('[data-lf-fx="1"]')) return;

  // Only animate elements currently visible in the viewport (saves GPU & avoids offscreen churn)
  const rect = el.getBoundingClientRect();
  const viewH = window.innerHeight || 900;
  if (rect.bottom < -40 || rect.top > viewH + 40) return;

  const htmlEl = el as HTMLElement;
  if (delayMs > 0) {
    htmlEl.style.setProperty('--lf-delay', `${delayMs}ms`);
  }
  el.setAttribute('data-lf-fx', '1');

  const cleanup = () => {
    el.removeAttribute('data-lf-fx');
    if (delayMs > 0) htmlEl.style.removeProperty('--lf-delay');
  };

  window.setTimeout(cleanup, 470 + delayMs);
}
