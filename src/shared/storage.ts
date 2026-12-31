import { DEFAULT_SETTINGS, type ExtensionSettings } from './types';
import { detectDefaultTargetLang } from './languages';

const STORAGE_KEY = 'lingoflash_settings_v1';

export async function getSettings(): Promise<ExtensionSettings> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local || !chrome.runtime?.id) {
    return { ...DEFAULT_SETTINGS, targetLang: detectDefaultTargetLang() };
  }
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const stored = result[STORAGE_KEY] as Partial<ExtensionSettings> | undefined;
    if (!stored) {
      return {
        ...DEFAULT_SETTINGS,
        targetLang: detectDefaultTargetLang(),
      };
    }
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      autoTranslateDomains: Array.isArray(stored.autoTranslateDomains) ? stored.autoTranslateDomains : [],
      excludedDomains: Array.isArray(stored.excludedDomains) ? stored.excludedDomains : [],
      enabledGlossaryPacks: Array.isArray(stored.enabledGlossaryPacks)
        ? stored.enabledGlossaryPacks
        : DEFAULT_SETTINGS.enabledGlossaryPacks,
      customGlossary: Array.isArray(stored.customGlossary) ? stored.customGlossary : [],
    };
  } catch {
    return { ...DEFAULT_SETTINGS, targetLang: detectDefaultTargetLang() };
  }
}

export async function saveSettings(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next: ExtensionSettings = { ...current, ...patch };
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
  }
  return next;
}

export function normalizeDomain(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^www\./, '');
}

export function isDomainInList(hostname: string, list: string[]): boolean {
  const norm = normalizeDomain(hostname);
  return list.some((entry) => {
    const clean = normalizeDomain(entry);
    return clean === norm || norm.endsWith('.' + clean);
  });
}

export async function toggleAutoTranslateDomain(hostname: string): Promise<{ enabled: boolean; settings: ExtensionSettings }> {
  const settings = await getSettings();
  const domain = normalizeDomain(hostname);
  const exists = isDomainInList(domain, settings.autoTranslateDomains);
  const nextAuto = exists
    ? settings.autoTranslateDomains.filter((d) => normalizeDomain(d) !== domain)
    : [...settings.autoTranslateDomains, domain];
  // Remove from excluded if enabling auto-translate
  const nextExcluded = exists
    ? settings.excludedDomains
    : settings.excludedDomains.filter((d) => normalizeDomain(d) !== domain);

  const updated = await saveSettings({
    autoTranslateDomains: nextAuto,
    excludedDomains: nextExcluded,
  });
  return { enabled: !exists, settings: updated };
}
