import type { ExtensionSettings } from '../shared/types';
import { getSettings } from '../shared/storage';
import { normalizeLangCode } from '../shared/languages';
import { t } from '../shared/i18n';
import type { DetectLanguageResponse } from '../shared/messages';
import { sendRuntimeMessageWithRetry } from '../shared/messaging';
import { isTranslatableText } from './filter';
import type { BatchTranslatorFn } from './dom-engine';

const MAX_SELECTION_LENGTH = 2000;

const BOLT_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13 2Z" fill="currentColor"/></svg>`;

/**
 * Lazy-mounted Aura Glassmorphism selection translator.
 * Shows "Lingo: Bu metni çevir" next to any selected text and morphs into a frosted glass result card.
 */
export class SelectionTranslator {
  private enabled = false;
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private selectedText = '';
  private selectionTimer: number | null = null;
  private isOpen = false;

  constructor(private readonly translateBatch: BatchTranslatorFn) {}

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;

    if (enabled) {
      document.addEventListener('mouseup', this.handleSelectionEnd, { passive: true });
      document.addEventListener('keyup', this.handleKeyUp, { passive: true });
      document.addEventListener('mousedown', this.handleMouseDown, { passive: true });
      document.addEventListener('keydown', this.handleKeyDown, { passive: true });
    } else {
      document.removeEventListener('mouseup', this.handleSelectionEnd);
      document.removeEventListener('keyup', this.handleKeyUp);
      document.removeEventListener('mousedown', this.handleMouseDown);
      document.removeEventListener('keydown', this.handleKeyDown);
      this.dismiss();
    }
  }

  private handleMouseDown = (e: MouseEvent): void => {
    if (!this.host) return;
    if (e.composedPath().includes(this.host)) return;
    this.dismiss();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.isOpen) {
      this.dismiss();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.shiftKey || e.key === 'Shift' || e.key.startsWith('Arrow')) {
      this.scheduleCheck();
    }
  };

  private handleSelectionEnd = (e: MouseEvent): void => {
    if (this.host && e.composedPath().includes(this.host)) return;
    this.scheduleCheck();
  };

  private scheduleCheck(): void {
    if (this.selectionTimer !== null) {
      window.clearTimeout(this.selectionTimer);
    }
    this.selectionTimer = window.setTimeout(() => {
      this.selectionTimer = null;
      this.checkSelection();
    }, 70);
  }

  private checkSelection(): void {
    if (!this.enabled) return;

    // Self-detach cleanly if the extension was reloaded/updated in the background
    if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
      this.setEnabled(false);
      return;
    }

    const active = document.activeElement;
    if (
      active &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        (active as HTMLElement).isContentEditable)
    ) {
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      return;
    }

    const text = sel.toString().trim();
    if (text.length < 2 || text.length > MAX_SELECTION_LENGTH || !isTranslatableText(text)) {
      return;
    }

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    this.selectedText = text;
    this.showTriggerButton(rect);
  }

  private mountHost(x: number, y: number): void {
    this.dismiss();

    const host = document.createElement('div');
    host.id = 'lingoflash-selection-host';
    host.setAttribute('translate', 'no');

    const clampedX = Math.max(12, Math.min(x, window.innerWidth - 240));
    const clampedY = Math.max(12, Math.min(y, window.innerHeight - 60));

    host.style.cssText = `position:fixed;left:${clampedX}px;top:${clampedY}px;z-index:2147483647;pointer-events:auto;`;

    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        @keyframes lfPop {
          from { opacity: 0; transform: translateY(6px) scale(0.92); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .trigger {
          position: relative;
          overflow: hidden;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 8px 13px;
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.22);
          border-top-color: rgba(255, 255, 255, 0.38);
          background: linear-gradient(135deg, rgba(17, 24, 39, 0.82), rgba(15, 23, 42, 0.86));
          color: #f8fafc;
          font: 600 12px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
          cursor: pointer;
          backdrop-filter: blur(20px) saturate(165%);
          box-shadow:
            0 12px 28px -6px rgba(0, 0, 0, 0.48),
            0 0 22px -6px rgba(56, 189, 248, 0.45),
            inset 0 1px 0 rgba(255, 255, 255, 0.16);
          transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.2s ease;
          animation: lfPop 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;
          white-space: nowrap;
        }
        .trigger::before {
          content: '';
          position: absolute;
          inset: 0;
          pointer-events: none;
          opacity: 0;
          transition: opacity 0.2s ease;
          background: radial-gradient(90px circle at var(--mx, 50%) var(--my, 50%), rgba(56, 189, 248, 0.32), transparent 70%);
        }
        .trigger:hover::before { opacity: 1; }
        .trigger:hover {
          transform: translateY(-2px);
          box-shadow:
            0 16px 32px -6px rgba(0, 0, 0, 0.52),
            0 0 28px -4px rgba(129, 140, 248, 0.55),
            inset 0 1px 0 rgba(255, 255, 255, 0.26);
        }
        .trigger:active { transform: scale(0.96); }
        .bolt {
          color: #38bdf8;
          display: inline-flex;
        }
        .card {
          position: relative;
          width: 336px;
          max-width: calc(100vw - 24px);
          background: rgba(9, 13, 24, 0.84);
          color: #f3f6fc;
          border-radius: 16px;
          border: 1px solid rgba(255, 255, 255, 0.13);
          border-top-color: rgba(255, 255, 255, 0.26);
          box-shadow:
            0 20px 48px -10px rgba(0, 0, 0, 0.62),
            0 0 36px -12px rgba(56, 189, 248, 0.32),
            inset 0 1px 0 rgba(255, 255, 255, 0.12);
          backdrop-filter: blur(26px) saturate(165%);
          font: 400 13.5px/1.55 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
          overflow: hidden;
          animation: lfPop 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .card-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 9px 13px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          font-size: 11.5px;
          font-weight: 600;
          color: rgba(214, 224, 245, 0.65);
        }
        .card-title {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #f3f6fc;
        }
        .lang-badge {
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.04em;
          padding: 2px 6px;
          border-radius: 5px;
          background: rgba(56, 189, 248, 0.16);
          border: 1px solid rgba(56, 189, 248, 0.28);
          color: #7dd3fc;
          text-transform: uppercase;
        }
        .card-body {
          padding: 12px 14px;
          max-height: 230px;
          overflow-y: auto;
          word-break: break-word;
          color: #f8fafc;
          user-select: text;
        }
        .card-body.error { color: #fda4af; }
        .card-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 13px;
          border-top: 1px solid rgba(255, 255, 255, 0.07);
          font-size: 11px;
          color: rgba(214, 224, 245, 0.56);
        }
        .btn-mini {
          all: unset;
          cursor: pointer;
          padding: 4px 9px;
          border-radius: 7px;
          background: rgba(255, 255, 255, 0.09);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: #e2e8f0;
          font-size: 11px;
          font-weight: 600;
          transition: background 0.15s ease, transform 0.12s ease;
        }
        .btn-mini:hover { background: rgba(255, 255, 255, 0.18); color: #ffffff; }
        .btn-mini:active { transform: scale(0.95); }
      </style>
      <div id="container"></div>
    `;

    document.documentElement.appendChild(host);
    this.host = host;
    this.shadow = shadow;
    this.isOpen = true;
  }

  private showTriggerButton(rect: DOMRect): void {
    const top = rect.bottom + 8 + 44 > window.innerHeight ? rect.top - 44 : rect.bottom + 8;
    this.mountHost(rect.left, top);
    const container = this.shadow?.getElementById('container');
    if (!container) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'trigger';
    btn.innerHTML = `<span class="bolt">${BOLT_SVG}</span><span>${t('selectionBtn')}</span>`;
    btn.addEventListener('pointermove', (e) => {
      const r = btn.getBoundingClientRect();
      btn.style.setProperty('--mx', `${e.clientX - r.left}px`);
      btn.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      void this.translateSelectedText();
    });
    container.appendChild(btn);
  }

  private async translateSelectedText(): Promise<void> {
    if (!this.shadow || !this.host) return;
    const container = this.shadow.getElementById('container');
    if (!container) return;

    const currentLeft = Number.parseFloat(this.host.style.left) || 16;
    const currentTop = Number.parseFloat(this.host.style.top) || 16;
    this.host.style.left = `${Math.max(12, Math.min(currentLeft, window.innerWidth - 352))}px`;
    this.host.style.top = `${Math.max(12, Math.min(currentTop, window.innerHeight - 200))}px`;

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <span class="card-title"><span class="bolt">${BOLT_SVG}</span> LingoFlash <span class="lang-badge" id="lf-dir" style="display:none"></span></span>
          <button class="btn-mini" id="lf-close" type="button">✕</button>
        </div>
        <div class="card-body" id="lf-body">${t('translating')}</div>
        <div class="card-footer">
          <span id="lf-meta"></span>
          <button class="btn-mini" id="lf-copy" type="button" style="display:none">${t('copy')}</button>
        </div>
      </div>
    `;

    const closeBtn = this.shadow.getElementById('lf-close');
    const dirEl = this.shadow.getElementById('lf-dir');
    const bodyEl = this.shadow.getElementById('lf-body');
    const metaEl = this.shadow.getElementById('lf-meta');
    const copyBtn = this.shadow.getElementById('lf-copy');

    closeBtn?.addEventListener('click', () => this.dismiss());

    try {
      const settings: ExtensionSettings = await getSettings();
      let effectiveTarget = settings.targetLang;
      let detectedSource: string | null = null;

      // Smart bidirectional detection: if selected text is already in targetLang, flip to secondary language (e.g. TR <-> EN)
      try {
        const det = await sendRuntimeMessageWithRetry<DetectLanguageResponse | undefined>({
          type: 'DETECT_LANGUAGE',
          payload: { text: this.selectedText },
        }, 1);
        if (det?.lang) {
          detectedSource = normalizeLangCode(det.lang);
          const normTarget = normalizeLangCode(settings.targetLang);
          if (detectedSource === normTarget) {
            effectiveTarget = normTarget === 'en' ? 'es' : 'en';
          }
        }
      } catch {
        // Non-fatal
      }

      if (dirEl && detectedSource) {
        dirEl.textContent = `${detectedSource} → ${normalizeLangCode(effectiveTarget)}`;
        dirEl.style.display = 'inline-block';
      }

      const res = await this.translateBatch(
        [this.selectedText],
        settings.sourceLang || 'auto',
        effectiveTarget,
        settings.engine,
      );

      if (!this.isOpen || !bodyEl || !metaEl || !copyBtn) return;

      const translated = res.translations[0] || this.selectedText;
      bodyEl.textContent = translated;
      metaEl.textContent = `${res.engineUsed.toUpperCase()} · ${res.latencyMs}ms`;
      copyBtn.style.display = 'inline-block';
      copyBtn.addEventListener('click', () => {
        void navigator.clipboard.writeText(translated).then(() => {
          copyBtn.textContent = t('copied');
          window.setTimeout(() => {
            if (copyBtn.isConnected) copyBtn.textContent = t('copy');
          }, 1500);
        });
      });
    } catch (err) {
      if (!this.isOpen || !bodyEl) return;
      const msg = err instanceof Error ? err.message : '';
      bodyEl.classList.add('error');
      bodyEl.textContent = msg.includes('Extension context invalidated')
        ? t('contextInvalidated')
        : msg || t('selectionError');
    }
  }

  dismiss(): void {
    if (this.selectionTimer !== null) {
      window.clearTimeout(this.selectionTimer);
      this.selectionTimer = null;
    }
    this.host?.remove();
    this.host = null;
    this.shadow = null;
    this.isOpen = false;
  }
}
