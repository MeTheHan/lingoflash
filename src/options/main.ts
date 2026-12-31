import { LANGUAGES } from '../shared/languages';
import { applyI18nToDocument, detectUILocale, t } from '../shared/i18n';
import {
  BUILTIN_GLOSSARY_PACKS,
  compileGlossary,
  importGlossaryFile,
  parseGlossaryText,
  resolveActiveGlossary,
  serializeGlossaryToCsv,
  serializeGlossaryToText,
  shieldBatchWithGlossary,
  type GlossaryPackId,
} from '../shared/glossary';
import type { ExtensionMessage } from '../shared/messages';
import { getSettings, saveSettings } from '../shared/storage';
import type { EngineId } from '../shared/types';

const form = document.getElementById('settings-form') as HTMLFormElement;
const targetLangEl = document.getElementById('target-lang') as HTMLSelectElement;
const engineEl = document.getElementById('engine') as HTMLSelectElement;
const autoTranslateAllEl = document.getElementById('auto-translate-all') as HTMLInputElement;
const enableSelectionEl = document.getElementById('enable-selection-translate') as HTMLInputElement;
const enableRevealAnimEl = document.getElementById('enable-reveal-animation') as HTMLInputElement;
const turboRaceEl = document.getElementById('turbo-hedged-race') as HTMLInputElement;
const preferChromeAiEl = document.getElementById('prefer-chrome-ai') as HTMLInputElement;
const translateAttrsEl = document.getElementById('translate-attributes') as HTMLInputElement;
const showPillEl = document.getElementById('show-status-pill') as HTMLInputElement;

// Glossary elements
const glossaryEnabledEl = document.getElementById('glossary-enabled') as HTMLInputElement;
const glossaryCountBadge = document.getElementById('glossary-count-badge') as HTMLSpanElement;
const glossaryPacksGrid = document.getElementById('glossary-packs-grid') as HTMLDivElement;
const glossaryCustomInput = document.getElementById('glossary-custom-input') as HTMLTextAreaElement;
const glossaryFileInput = document.getElementById('glossary-file-input') as HTMLInputElement;
const glossaryImportBtn = document.getElementById('glossary-import-btn') as HTMLButtonElement;
const glossaryExportCsvBtn = document.getElementById('glossary-export-csv-btn') as HTMLButtonElement;
const glossaryExportJsonBtn = document.getElementById('glossary-export-json-btn') as HTMLButtonElement;
const glossaryTestInput = document.getElementById('glossary-test-input') as HTMLInputElement;
const glossaryTestPreview = document.getElementById('glossary-test-preview') as HTMLDivElement;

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

let activePacks = new Set<GlossaryPackId>();

function parseDomainList(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
    .filter(Boolean);
}

function showToast(msg: string): void {
  saveToast.textContent = msg;
  window.setTimeout(() => {
    if (saveToast.textContent === msg) saveToast.textContent = '';
  }, 2600);
}

function getCurrentActiveGlossary() {
  const customRules = parseGlossaryText(glossaryCustomInput.value);
  return resolveActiveGlossary(Array.from(activePacks), customRules);
}

function refreshGlossaryBadgeAndPreview(): void {
  const active = glossaryEnabledEl.checked ? getCurrentActiveGlossary() : [];
  glossaryCountBadge.textContent = t('glossaryActiveCount', { n: active.length });

  const sample = glossaryTestInput.value.trim();
  glossaryTestPreview.innerHTML = '';
  if (!sample) return;

  if (active.length === 0) {
    glossaryTestPreview.textContent = t('glossaryNoMatches');
    return;
  }

  const compiled = compileGlossary(active);
  const { shieldedTexts, tokenMaps } = shieldBatchWithGlossary([sample], compiled);
  const matches = tokenMaps[0];

  if (!matches || matches.length === 0) {
    glossaryTestPreview.textContent = t('glossaryNoMatches');
    return;
  }

  // Extract each matched source & replacement cleanly
  const seen = new Set<string>();
  const sampleParts = shieldedTexts[0];
  void sampleParts;

  for (const val of matches) {
    const rule = active.find(
      (r) =>
        (r.target && r.target === val) ||
        (!r.target && r.source.toLowerCase() === val.toLowerCase()),
    );
    const label = rule?.target ? `${rule.source} → ${rule.target}` : `${val} · KEEP`;
    if (seen.has(label)) continue;
    seen.add(label);

    const chip = document.createElement('span');
    chip.className = rule?.target ? 'preview-chip mapped' : 'preview-chip';
    chip.textContent = label;
    glossaryTestPreview.appendChild(chip);
  }
}

function renderGlossaryPacks(): void {
  const isTr = detectUILocale() === 'tr';
  glossaryPacksGrid.innerHTML = '';

  for (const pack of BUILTIN_GLOSSARY_PACKS) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = activePacks.has(pack.id) ? 'pack-chip active' : 'pack-chip';
    chip.innerHTML = `
      <span class="pack-chip-head">
        <strong>${isTr ? pack.nameTr : pack.nameEn}</strong>
        <span class="pack-chip-count">${pack.terms.length}</span>
      </span>
      <small>${isTr ? pack.descriptionTr : pack.descriptionEn}</small>
    `;
    chip.addEventListener('click', () => {
      if (activePacks.has(pack.id)) {
        activePacks.delete(pack.id);
      } else {
        activePacks.add(pack.id);
      }
      chip.classList.toggle('active', activePacks.has(pack.id));
      refreshGlossaryBadgeAndPreview();
    });
    glossaryPacksGrid.appendChild(chip);
  }
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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
  glossaryTestInput.placeholder = t('glossaryTestPlaceholder');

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
  turboRaceEl.checked = settings.turboHedgedRace;
  preferChromeAiEl.checked = settings.preferChromeAI;
  translateAttrsEl.checked = settings.translateAttributes;
  showPillEl.checked = settings.showStatusPill;

  glossaryEnabledEl.checked = settings.glossaryEnabled;
  activePacks = new Set(settings.enabledGlossaryPacks);
  glossaryCustomInput.value = serializeGlossaryToText(settings.customGlossary);
  renderGlossaryPacks();
  refreshGlossaryBadgeAndPreview();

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

glossaryEnabledEl.addEventListener('change', refreshGlossaryBadgeAndPreview);
glossaryCustomInput.addEventListener('input', refreshGlossaryBadgeAndPreview);
glossaryTestInput.addEventListener('input', refreshGlossaryBadgeAndPreview);

glossaryImportBtn.addEventListener('click', () => glossaryFileInput.click());

glossaryFileInput.addEventListener('change', async () => {
  const file = glossaryFileInput.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const imported = importGlossaryFile(text);
    const existing = parseGlossaryText(glossaryCustomInput.value);
    const merged = resolveActiveGlossary([], [...existing, ...imported]);
    glossaryCustomInput.value = serializeGlossaryToText(merged);
    refreshGlossaryBadgeAndPreview();
    showToast(t('glossaryImportedToast', { n: imported.length }));
  } finally {
    glossaryFileInput.value = '';
  }
});

glossaryExportCsvBtn.addEventListener('click', () => {
  const rules = getCurrentActiveGlossary();
  downloadTextFile('lingoflash-glossary.csv', serializeGlossaryToCsv(rules), 'text/csv;charset=utf-8');
});

glossaryExportJsonBtn.addEventListener('click', () => {
  const rules = getCurrentActiveGlossary();
  downloadTextFile('lingoflash-glossary.json', JSON.stringify(rules, null, 2), 'application/json;charset=utf-8');
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const customGlossary = parseGlossaryText(glossaryCustomInput.value);
  const updated = await saveSettings({
    targetLang: targetLangEl.value,
    engine: engineEl.value as EngineId,
    autoTranslateAll: autoTranslateAllEl.checked,
    enableSelectionTranslate: enableSelectionEl.checked,
    enableRevealAnimation: enableRevealAnimEl.checked,
    turboHedgedRace: turboRaceEl.checked,
    preferChromeAI: preferChromeAiEl.checked,
    translateAttributes: translateAttrsEl.checked,
    showStatusPill: showPillEl.checked,
    glossaryEnabled: glossaryEnabledEl.checked,
    enabledGlossaryPacks: Array.from(activePacks),
    customGlossary,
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

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id !== undefined) {
      chrome.tabs
        .sendMessage(tab.id, { type: 'SETTINGS_UPDATED', payload: updated } satisfies ExtensionMessage)
        .catch(() => {});
    }
  }

  showToast(t('savedToast'));
});

clearCacheBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' } satisfies ExtensionMessage);
  await refreshCacheStats();
  showToast(t('cacheClearedToast'));
});

for (const card of document.querySelectorAll<HTMLElement>('.glass-interactive')) {
  card.addEventListener('pointermove', (e) => {
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    card.style.setProperty('--my', `${e.clientY - rect.top}px`);
  });
}

void load();
