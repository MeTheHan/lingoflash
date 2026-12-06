import type { PageStats } from '../shared/types';
import { t } from '../shared/i18n';

/**
 * Aura Glassmorphism Shadow-DOM floating status pill.
 * Shows live translation speed and a 1-click "Orijinal" revert button with cursor spotlight.
 */
export class StatusPill {
  private host: HTMLDivElement | null = null;
  private pillEl: HTMLDivElement | null = null;
  private textEl: HTMLSpanElement | null = null;
  private dotEl: HTMLSpanElement | null = null;
  private hideTimer: number | null = null;
  private enabled = true;

  constructor(private readonly onRestoreClick: () => void) {}

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.destroy();
  }

  private ensureMounted(): void {
    if (this.host && this.host.isConnected) return;

    const host = document.createElement('div');
    host.id = 'lingoflash-host';
    host.setAttribute('translate', 'no');
    host.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647;pointer-events:auto;';

    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `
      <style>
        .pill {
          position: relative;
          overflow: hidden;
          display: inline-flex;
          align-items: center;
          gap: 9px;
          padding: 7px 10px 7px 12px;
          border-radius: 999px;
          background: rgba(9, 13, 24, 0.76);
          color: #f3f6fc;
          font: 500 12px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-top-color: rgba(255, 255, 255, 0.24);
          box-shadow:
            0 12px 32px -6px rgba(0, 0, 0, 0.45),
            0 0 24px -8px rgba(56, 189, 248, 0.35),
            inset 0 1px 0 rgba(255, 255, 255, 0.14);
          backdrop-filter: blur(22px) saturate(160%);
          transition: opacity 0.28s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
          animation: lfEnter 0.32s cubic-bezier(0.22, 1, 0.36, 1) both;
          user-select: none;
        }
        .pill::before {
          content: '';
          position: absolute;
          inset: 0;
          pointer-events: none;
          opacity: 0;
          transition: opacity 0.25s ease;
          background: radial-gradient(90px circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.16), transparent 70%);
        }
        .pill:hover::before { opacity: 1; }
        .pill.faded { opacity: 0.42; transform: translateY(2px); }
        .pill:hover { opacity: 1; transform: translateY(0); }
        @keyframes lfEnter {
          from { opacity: 0; transform: translateY(10px) scale(0.92); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #38bdf8;
          box-shadow: 0 0 10px #38bdf8;
          flex-shrink: 0;
        }
        .dot.pulse { animation: lfPulse 1.1s infinite ease-in-out; }
        .dot.done { background: #2dd4bf; box-shadow: 0 0 10px #2dd4bf; }
        .dot.error { background: #fb7185; box-shadow: 0 0 10px #fb7185; }
        @keyframes lfPulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.45); opacity: 0.45; }
        }
        button {
          all: unset;
          position: relative;
          z-index: 1;
          cursor: pointer;
          padding: 4px 9px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #e2e8f0;
          font-size: 11px;
          font-weight: 600;
          transition: background 0.16s ease, transform 0.14s ease;
        }
        button:hover {
          background: rgba(255, 255, 255, 0.2);
          color: #ffffff;
        }
        button:active { transform: scale(0.95); }
      </style>
      <div class="pill" id="pill">
        <span class="dot" id="dot"></span>
        <span id="text">LingoFlash</span>
        <button id="btn" type="button">${t('originalBtn')}</button>
      </div>
    `;

    this.pillEl = shadow.getElementById('pill') as HTMLDivElement;
    this.dotEl = shadow.getElementById('dot') as HTMLSpanElement;
    this.textEl = shadow.getElementById('text') as HTMLSpanElement;
    const btn = shadow.getElementById('btn') as HTMLButtonElement;
    btn.addEventListener('click', () => this.onRestoreClick());

    this.pillEl.addEventListener('pointermove', (e) => {
      const r = this.pillEl!.getBoundingClientRect();
      this.pillEl!.style.setProperty('--mx', `${e.clientX - r.left}px`);
      this.pillEl!.style.setProperty('--my', `${e.clientY - r.top}px`);
    });

    document.documentElement.appendChild(host);
    this.host = host;
  }

  update(stats: PageStats): void {
    if (!this.enabled || stats.state === 'idle') {
      this.destroy();
      return;
    }

    this.ensureMounted();
    if (!this.dotEl || !this.textEl || !this.pillEl) return;

    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.pillEl.classList.remove('faded');

    if (stats.state === 'translating') {
      this.dotEl.className = 'dot pulse';
      this.textEl.textContent = t('pillBlocks', { n: stats.translatedBlocks });
    } else if (stats.state === 'translated') {
      this.dotEl.className = 'dot done';
      const ms = stats.lastLatencyMs > 0 ? ` · ${stats.lastLatencyMs}ms` : '';
      this.textEl.textContent = `LingoFlash${ms}`;
      this.hideTimer = window.setTimeout(() => {
        this.pillEl?.classList.add('faded');
      }, 3000);
    } else if (stats.state === 'error') {
      this.dotEl.className = 'dot error';
      this.textEl.textContent = stats.errorMessage?.slice(0, 48) || t('translationError');
    }
  }

  destroy(): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.host?.remove();
    this.host = null;
    this.pillEl = null;
    this.textEl = null;
    this.dotEl = null;
  }
}
