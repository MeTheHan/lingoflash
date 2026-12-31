import { LANGUAGES, normalizeLangCode } from '../shared/languages';
import { applyI18nToDocument, t } from '../shared/i18n';
import type { DetectLanguageResponse, ExtensionMessage } from '../shared/messages';
import { sendRuntimeMessageWithRetry, sendTabMessageWithInject } from '../shared/messaging';
import { getSettings, isDomainInList, saveSettings, toggleAutoTranslateDomain } from '../shared/storage';
import type { EngineId, PageStats, TranslateBatchResponse } from '../shared/types';

const domainLabel = document.getElementById('domain-label') as HTMLParagraphElement;
const toggleBtn = document.getElementById('toggle-btn') as HTMLButtonElement;
const toggleLabel = document.getElementById('toggle-label') as HTMLSpanElement;
const statusBar = document.getElementById('status-bar') as HTMLDivElement;
const statusDot = document.getElementById('status-dot') as HTMLSpanElement;
const statusText = document.getElementById('status-text') as HTMLSpanElement;
const targetLangSelect = document.getElementById('target-lang') as HTMLSelectElement;
const engineSelect = document.getElementById('engine-select') as HTMLSelectElement;
const autoAllToggle = document.getElementById('auto-all-toggle') as HTMLInputElement;
const autoSiteToggle = document.getElementById('auto-site-toggle') as HTMLInputElement;
const autoSiteRow = document.getElementById('auto-site-row') as HTMLLabelElement;
const statsMeta = document.getElementById('stats-meta') as HTMLSpanElement;
const optionsBtn = document.getElementById('options-btn') as HTMLButtonElement;
const openOptionsLink = document.getElementById('open-options-link') as HTMLAnchorElement;

// Tabs & Manual Translator elements
const tabBar = document.querySelector('.tab-bar') as HTMLDivElement;
const tabBtnPage = document.getElementById('tab-btn-page') as HTMLButtonElement;
const tabBtnText = document.getElementById('tab-btn-text') as HTMLButtonElement;
const panelPage = document.getElementById('panel-page') as HTMLElement;
const panelText = document.getElementById('panel-text') as HTMLElement;
const manualSrcSelect = document.getElementById('manual-src-lang') as HTMLSelectElement;
const manualTgtSelect = document.getElementById('manual-tgt-lang') as HTMLSelectElement;
const swapLangsBtn = document.getElementById('swap-langs-btn') as HTMLButtonElement;
const manualInput = document.getElementById('manual-input') as HTMLTextAreaElement;
const manualOutput = document.getElementById('manual-output') as HTMLDivElement;
const manualCharCount = document.getElementById('manual-char-count') as HTMLSpanElement;
const manualMeta = document.getElementById('manual-meta') as HTMLSpanElement;
const manualClearBtn = document.getElementById('manual-clear-btn') as HTMLButtonElement;
const manualCopyBtn = document.getElementById('manual-copy-btn') as HTMLButtonElement;

let activeTabId: number | null = null;
let activeHostname = '';
let currentStats: PageStats = {
  state: 'idle',
  engineUsed: null,
  translatedBlocks: 0,
  cachedHits: 0,
  pendingBlocks: 0,
  lastLatencyMs: 0,
};

function populateLanguages(selected: string): void {
  targetLangSelect.innerHTML = '';
  manualTgtSelect.innerHTML = '';
  manualSrcSelect.innerHTML = '';

  const autoOpt = document.createElement('option');
  autoOpt.value = 'auto';
  autoOpt.textContent = t('autoDetect');
  manualSrcSelect.appendChild(autoOpt);

  for (const lang of LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = `${lang.nativeName} (${lang.name})`;
    if (lang.code === selected) opt.selected = true;
    targetLangSelect.appendChild(opt);

    const srcOpt = document.createElement('option');
    srcOpt.value = lang.code;
    srcOpt.textContent = lang.nativeName;
    manualSrcSelect.appendChild(srcOpt);

    const tgtOpt = document.createElement('option');
    tgtOpt.value = lang.code;
    tgtOpt.textContent = lang.nativeName;
    if (lang.code === selected) tgtOpt.selected = true;
    manualTgtSelect.appendChild(tgtOpt);
  }
}

function switchTab(tab: 'page' | 'text'): void {
  const isText = tab === 'text';
  tabBar.classList.toggle('is-text', isText);
  tabBtnPage.classList.toggle('active', !isText);
  tabBtnText.classList.toggle('active', isText);
  tabBtnPage.setAttribute('aria-selected', String(!isText));
  tabBtnText.setAttribute('aria-selected', String(isText));
  panelPage.classList.toggle('hidden', isText);
  panelText.classList.toggle('hidden', !isText);
  if (isText) {
    window.setTimeout(() => manualInput.focus(), 40);
  }
}

function renderStats(stats: PageStats): void {
  currentStats = stats;
  const active = stats.state === 'translating' || stats.state === 'translated';

  toggleBtn.classList.toggle('active', active);
  toggleLabel.textContent = active ? t('showOriginal') : t('translatePage');

  if (stats.state === 'idle') {
    statusBar.classList.add('hidden');
    return;
  }

  statusBar.classList.remove('hidden');
  if (stats.state === 'translating') {
    statusDot.className = 'status-dot';
    statusText.textContent = t('translatingBlocks', { n: stats.translatedBlocks });
  } else if (stats.state === 'translated') {
    statusDot.className = 'status-dot done';
    const engineTag = stats.engineUsed ? stats.engineUsed.toUpperCase() : '';
    statusText.textContent = t('translatedSummary', {
      n: stats.translatedBlocks,
      ms: stats.lastLatencyMs,
      engine: engineTag,
    });
    if (stats.cachedHits > 0) {
      statsMeta.textContent = t('cacheHits', { n: stats.cachedHits });
    }
  } else if (stats.state === 'error') {
    statusDot.className = 'status-dot error';
    statusText.textContent = stats.errorMessage || t('translationError');
  }
}

async function sendToActiveTab(message: ExtensionMessage): Promise<PageStats | null> {
  if (activeTabId === null) return null;
  return sendTabMessageWithInject<PageStats>(activeTabId, message);
}

async function init(): Promise<void> {
  applyI18nToDocument();
  // Silently pre-warm Service Worker + TLS/HTTP2 socket while user aims for "Translate Page"
  void sendRuntimeMessageWithRetry({ type: 'WARMUP_CONNECTION' }, 0).catch(() => {});
  manualInput.placeholder = t('manualPlaceholder');
  const settings = await getSettings();
  populateLanguages(settings.targetLang);
  engineSelect.value = settings.engine;
  autoAllToggle.checked = settings.autoTranslateAll;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined && tab.url && /^https?:\/\//i.test(tab.url)) {
    activeTabId = tab.id;
    try {
      activeHostname = new URL(tab.url).hostname;
      domainLabel.textContent = activeHostname;
      autoSiteToggle.checked = isDomainInList(activeHostname, settings.autoTranslateDomains);
    } catch {
      domainLabel.textContent = t('webPage');
    }

    const stats = await sendToActiveTab({ type: 'GET_PAGE_STATS' });
    if (stats) renderStats(stats);
  } else {
    domainLabel.textContent = t('unsupportedPage');
    toggleBtn.disabled = true;
    autoSiteRow.style.display = 'none';
    // Automatically open Manual Text Translator on chrome:// or New Tab pages!
    switchTab('text');
  }
}

toggleBtn.addEventListener('click', async () => {
  const res = await sendToActiveTab({
    type: 'TOGGLE_PAGE_TRANSLATION',
    payload: {
      targetLang: targetLangSelect.value,
      engine: engineSelect.value as EngineId,
    },
  });
  if (res) {
    renderStats(res);
    // Poll once shortly after to reflect finished state
    window.setTimeout(async () => {
      const updated = await sendToActiveTab({ type: 'GET_PAGE_STATS' });
      if (updated) renderStats(updated);
    }, 500);
  }
});

targetLangSelect.addEventListener('change', async () => {
  const targetLang = targetLangSelect.value;
  await saveSettings({ targetLang });
  if (currentStats.state === 'translating' || currentStats.state === 'translated') {
    const res = await sendToActiveTab({
      type: 'START_TRANSLATION',
      payload: { targetLang, engine: engineSelect.value as EngineId },
    });
    if (res) renderStats(res);
  }
});

engineSelect.addEventListener('change', async () => {
  const engine = engineSelect.value as EngineId;
  await saveSettings({ engine });
  if (currentStats.state === 'translating' || currentStats.state === 'translated') {
    const res = await sendToActiveTab({
      type: 'START_TRANSLATION',
      payload: { targetLang: targetLangSelect.value, engine },
    });
    if (res) renderStats(res);
  }
});

autoAllToggle.addEventListener('change', async () => {
  const autoTranslateAll = autoAllToggle.checked;
  const updated = await saveSettings({ autoTranslateAll });
  await sendToActiveTab({ type: 'SETTINGS_UPDATED', payload: updated });
  if (autoTranslateAll && currentStats.state === 'idle') {
    const res = await sendToActiveTab({ type: 'START_TRANSLATION' });
    if (res) renderStats(res);
  }
});

autoSiteToggle.addEventListener('change', async () => {
  if (!activeHostname) return;
  const { enabled } = await toggleAutoTranslateDomain(activeHostname);
  autoSiteToggle.checked = enabled;
  if (enabled && currentStats.state === 'idle') {
    const res = await sendToActiveTab({ type: 'START_TRANSLATION' });
    if (res) renderStats(res);
  }
});

const openOptions = (e?: Event) => {
  e?.preventDefault();
  chrome.runtime.openOptionsPage();
};

optionsBtn.addEventListener('click', openOptions);
openOptionsLink.addEventListener('click', openOptions);

tabBtnPage.addEventListener('click', () => switchTab('page'));
tabBtnText.addEventListener('click', () => switchTab('text'));

// Live Manual Text Translator (260ms debounce + instant Ctrl+Enter + Swap)
let manualTimer: number | null = null;
let manualReqSeq = 0;
let lastManualTranslation = '';

async function runManualTranslate(): Promise<void> {
  const text = manualInput.value.trim();
  manualCharCount.textContent = String(manualInput.value.length);
  manualClearBtn.classList.toggle('hidden', text.length === 0);

  if (!text) {
    lastManualTranslation = '';
    manualOutput.textContent = t('manualResultPlaceholder');
    manualOutput.className = 'manual-output placeholder';
    manualMeta.textContent = '';
    manualCopyBtn.classList.add('hidden');
    return;
  }

  const reqId = ++manualReqSeq;
  manualOutput.className = 'manual-output';
  if (!lastManualTranslation) {
    manualOutput.textContent = t('translating');
  }

  try {
    const srcLang = manualSrcSelect.value;
    let tgtLang = manualTgtSelect.value;
    let detectedTag = '';

    // Auto-flip if source is auto and text is already in target language
    if (srcLang === 'auto') {
      try {
        const det = await sendRuntimeMessageWithRetry<DetectLanguageResponse | undefined>({
          type: 'DETECT_LANGUAGE',
          payload: { text },
        }, 1);
        if (det?.lang) {
          const detBase = normalizeLangCode(det.lang);
          const tgtBase = normalizeLangCode(tgtLang);
          if (detBase === tgtBase) {
            tgtLang = tgtBase === 'en' ? 'es' : 'en';
          }
          detectedTag = `${detBase.toUpperCase()} → ${normalizeLangCode(tgtLang).toUpperCase()} · `;
        }
      } catch {
        // Non-fatal
      }
    }

    const res = await sendRuntimeMessageWithRetry<TranslateBatchResponse | undefined>({
      type: 'TRANSLATE_BATCH',
      payload: {
        texts: [text],
        sourceLang: srcLang,
        targetLang: tgtLang,
        engine: engineSelect.value as EngineId,
      },
    });

    if (reqId !== manualReqSeq) return;
    if (!res || res.error) {
      throw new Error(res?.error || t('translationError'));
    }

    const translated = res.translations[0] ?? text;
    lastManualTranslation = translated;
    manualOutput.textContent = translated;
    manualOutput.className = 'manual-output';
    manualMeta.textContent = `${detectedTag}${res.latencyMs}ms · ${res.engineUsed.toUpperCase()}`;
    manualCopyBtn.classList.remove('hidden');
  } catch (err) {
    if (reqId !== manualReqSeq) return;
    manualOutput.textContent = err instanceof Error ? err.message : t('translationError');
    manualOutput.className = 'manual-output error';
    manualCopyBtn.classList.add('hidden');
  }
}

function scheduleManualTranslate(delayMs = 260): void {
  if (manualTimer !== null) window.clearTimeout(manualTimer);
  manualTimer = window.setTimeout(() => {
    manualTimer = null;
    void runManualTranslate();
  }, delayMs);
}

manualInput.addEventListener('input', () => {
  manualCharCount.textContent = String(manualInput.value.length);
  manualClearBtn.classList.toggle('hidden', manualInput.value.length === 0);
  scheduleManualTranslate(260);
});

manualInput.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    if (manualTimer !== null) {
      window.clearTimeout(manualTimer);
      manualTimer = null;
    }
    void runManualTranslate();
  }
});

manualSrcSelect.addEventListener('change', () => void runManualTranslate());
manualTgtSelect.addEventListener('change', () => void runManualTranslate());

swapLangsBtn.addEventListener('click', () => {
  const prevSrc = manualSrcSelect.value;
  const prevTgt = manualTgtSelect.value;
  if (prevSrc !== 'auto') {
    manualSrcSelect.value = prevTgt;
    manualTgtSelect.value = prevSrc;
  } else {
    manualSrcSelect.value = prevTgt;
    manualTgtSelect.value = normalizeLangCode(prevTgt) === 'en' ? 'tr' : 'en';
  }
  if (lastManualTranslation) {
    manualInput.value = lastManualTranslation;
    lastManualTranslation = '';
  }
  void runManualTranslate();
});

manualClearBtn.addEventListener('click', () => {
  manualInput.value = '';
  lastManualTranslation = '';
  void runManualTranslate();
  manualInput.focus();
});

manualCopyBtn.addEventListener('click', () => {
  if (!lastManualTranslation) return;
  void navigator.clipboard.writeText(lastManualTranslation).then(() => {
    manualCopyBtn.textContent = t('copied');
    window.setTimeout(() => {
      manualCopyBtn.textContent = t('copy');
    }, 1500);
  });
});

// Subtle cursor-tracking specular spotlight + 3D micro-tilt + live drifting aura orb
for (const el of document.querySelectorAll<HTMLElement>('.glass-interactive')) {
  el.addEventListener('pointermove', (e) => {
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);

    if (el.classList.contains('primary-btn') && !toggleBtn.disabled) {
      const ry = ((x / rect.width) - 0.5) * 6;
      const rx = ((0.5 - (y / rect.height))) * 6;
      el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      el.classList.add('tilt-active');
    }
  });

  el.addEventListener('pointerleave', () => {
    el.classList.remove('tilt-active');
  });
}

// Damped spring-interpolated ambient orb following the pointer behind the frosted glass
const orb3 = document.querySelector<HTMLElement>('.orb-3');
if (orb3 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let targetX = 80;
  let targetY = 250;
  let currX = 80;
  let currY = 250;
  let rafId = 0;

  const animateOrb = () => {
    currX += (targetX - currX) * 0.08;
    currY += (targetY - currY) * 0.08;
    orb3.style.setProperty('--orb-x', `${currX.toFixed(1)}px`);
    orb3.style.setProperty('--orb-y', `${currY.toFixed(1)}px`);
    if (Math.abs(targetX - currX) > 0.3 || Math.abs(targetY - currY) > 0.3) {
      rafId = requestAnimationFrame(animateOrb);
    } else {
      rafId = 0;
    }
  };

  document.addEventListener(
    'pointermove',
    (e) => {
      targetX = e.clientX - 85;
      targetY = e.clientY - 85;
      if (!rafId) rafId = requestAnimationFrame(animateOrb);
    },
    { passive: true },
  );
}

void init();
