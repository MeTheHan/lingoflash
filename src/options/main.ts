import { LANGUAGES } from '../shared/languages';
import { applyI18nToDocument, t } from '../shared/i18n';
import type { ExtensionMessage } from '../shared/messages';
import { getSettings, saveSettings } from '../shared/storage';
import type { EngineId } from '../shared/types';

const form = document.getElementById('settings-form') as HTMLFormElement;
const targetLangEl = document.getElementById('target-lang') as HTMLSelectElement;
const engineEl = document.getElementById('engine') as HTMLSelectElement;
const autoTranslateAllEl = document.getElementById('auto-translate-all') as HTMLInputElement;
const enableSelectionEl = document.getElementById('enable-selection-translate') as HTMLInputElement;
const enableRevealAnimEl = document.getElementById('enable-reveal-animation') as HTMLInputElement;
const preferChromeAiEl = document.getElementById('prefer-chrome-ai') as HTMLInputElement;
const translateAttrsEl = document.getElementById('translate-attributes') as HTMLInputElement;
const showPillEl = document.getElementById('show-status-pill') as HTMLInputElement;

const deeplKeyEl = document.getElementById('deepl-key') as HTMLInputElement;
const deeplProEl = document.getElementById('deepl-pro') as HTMLInputElement;
const geminiKeyEl = document.getElementById('gemini-key') as HTMLInputElement;
const geminiModelEl = document.getElementById('gemini-model') as HTMLInputElement;
const openaiUrlEl = document.getElementById('openai-url') as HTMLInputElement;
const openaiKeyEl = document.getElementById('openai-key') as HTMLInputElement;
const openaiModelEl = document.getElementById('openai-model') as HTMLInputElement;

const autoDomainsEl = document.getElementById('auto-domains') as HTMLTextAreaElement;
const excludedDomainsEl = document.getElementById('excluded-domains') as HTMLTextAreaElement;
const cacheStatsEl = document.getElementById('cache-stats') as HTMLParagraphElement;
const clearCacheBtn = document.getElementById('clear-cache-btn') as HTMLButtonElement;
const saveToast = document.getElementById('save-toast') as HTMLSpanElement;

function parseDomainList(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
    .filter(Boolean);
}

async function refreshCacheStats(): Promise<void> {
  try {
    const stats = (await chrome.runtime.sendMessage({ type: 'GET_CACHE_STATS' } satisfies ExtensionMessage)) as {
      memoryCount: number;
      dbCount: number;
    };
    cacheStatsEl.textContent = t('cacheStats', { mem: stats.memoryCount, db: stats.dbCount });
  } catch {
    cacheStatsEl.textContent = t('cacheUnavailable');
  }
}

async function load(): Promise<void> {
  applyI18nToDocument();
  document.title = t('optionsHeaderTitle');
  const settings = await getSettings();

  targetLangEl.innerHTML = '';
  for (const lang of LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = `${lang.nativeName} (${lang.name})`;
    if (lang.code === settings.targetLang) opt.selected = true;
    targetLangEl.appendChild(opt);
  }

  engineEl.value = settings.engine;
  autoTranslateAllEl.checked = settings.autoTranslateAll;
  enableSelectionEl.checked = settings.enableSelectionTranslate;
  enableRevealAnimEl.checked = settings.enableRevealAnimation;
  preferChromeAiEl.checked = settings.preferChromeAI;
  translateAttrsEl.checked = settings.translateAttributes;
  showPillEl.checked = settings.showStatusPill;

  deeplKeyEl.value = settings.deeplApiKey;
  deeplProEl.checked = settings.deeplPro;
  geminiKeyEl.value = settings.geminiApiKey;
  geminiModelEl.value = settings.geminiModel;
  openaiUrlEl.value = settings.openaiBaseUrl;
  openaiKeyEl.value = settings.openaiApiKey;
  openaiModelEl.value = settings.openaiModel;

  autoDomainsEl.value = settings.autoTranslateDomains.join('\n');
  excludedDomainsEl.value = settings.excludedDomains.join('\n');

  await refreshCacheStats();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const updated = await saveSettings({
    targetLang: targetLangEl.value,
    engine: engineEl.value as EngineId,
    autoTranslateAll: autoTranslateAllEl.checked,
    enableSelectionTranslate: enableSelectionEl.checked,
    enableRevealAnimation: enableRevealAnimEl.checked,
    preferChromeAI: preferChromeAiEl.checked,
    translateAttributes: translateAttrsEl.checked,
    showStatusPill: showPillEl.checked,
    deeplApiKey: deeplKeyEl.value.trim(),
    deeplPro: deeplProEl.checked,
    geminiApiKey: geminiKeyEl.value.trim(),
    geminiModel: geminiModelEl.value.trim() || 'gemini-2.0-flash',
    openaiBaseUrl: openaiUrlEl.value.trim() || 'https://api.openai.com/v1',
    openaiApiKey: openaiKeyEl.value.trim(),
    openaiModel: openaiModelEl.value.trim() || 'gpt-4o-mini',
    autoTranslateDomains: parseDomainList(autoDomainsEl.value),
    excludedDomains: parseDomainList(excludedDomainsEl.value),
  });

  // Notify open tabs of live UI setting updates
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id !== undefined) {
      chrome.tabs.sendMessage(tab.id, { type: 'SETTINGS_UPDATED', payload: updated } satisfies ExtensionMessage).catch(() => {});
    }
  }

  saveToast.textContent = t('savedToast');
  window.setTimeout(() => {
    saveToast.textContent = '';
  }, 2500);
});

clearCacheBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' } satisfies ExtensionMessage);
  await refreshCacheStats();
  saveToast.textContent = t('cacheClearedToast');
  window.setTimeout(() => {
    saveToast.textContent = '';
  }, 2500);
});

for (const card of document.querySelectorAll<HTMLElement>('.glass-interactive')) {
  card.addEventListener('pointermove', (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    card.style.setProperty('--my', `${e.clientY - rect.top}px`);
  });
}

void load();
