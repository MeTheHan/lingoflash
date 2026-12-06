import { LANGUAGES } from '../shared/languages';
import { applyI18nToDocument, t } from '../shared/i18n';
import type { ExtensionMessage } from '../shared/messages';
import { getSettings, isDomainInList, saveSettings, toggleAutoTranslateDomain } from '../shared/storage';
import type { EngineId, PageStats } from '../shared/types';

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
  for (const lang of LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = `${lang.nativeName} (${lang.name})`;
    if (lang.code === selected) opt.selected = true;
    targetLangSelect.appendChild(opt);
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
  try {
    return (await chrome.tabs.sendMessage(activeTabId, message)) as PageStats;
  } catch {
    return null;
  }
}

async function init(): Promise<void> {
  applyI18nToDocument();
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
