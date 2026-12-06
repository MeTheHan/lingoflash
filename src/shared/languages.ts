export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  deeplCode?: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', deeplCode: 'TR' },
  { code: 'en', name: 'English', nativeName: 'English', deeplCode: 'EN-US' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', deeplCode: 'DE' },
  { code: 'fr', name: 'French', nativeName: 'Français', deeplCode: 'FR' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', deeplCode: 'ES' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', deeplCode: 'IT' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', deeplCode: 'PT-PT' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', deeplCode: 'RU' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', deeplCode: 'JA' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', deeplCode: 'KO' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文', deeplCode: 'ZH-HANS' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文', deeplCode: 'ZH-HANT' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', deeplCode: 'AR' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', deeplCode: 'NL' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski', deeplCode: 'PL' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська', deeplCode: 'UK' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska', deeplCode: 'SV' },
  { code: 'no', name: 'Norwegian', nativeName: 'Norsk', deeplCode: 'NB' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk', deeplCode: 'DA' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi', deeplCode: 'FI' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά', deeplCode: 'EL' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština', deeplCode: 'CS' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română', deeplCode: 'RO' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar', deeplCode: 'HU' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', deeplCode: 'ID' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'he', name: 'Hebrew', nativeName: 'עברית' },
  { code: 'az', name: 'Azerbaijani', nativeName: 'Azərbaycan' },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی' },
];

export function getLanguageName(code: string): string {
  const found = LANGUAGES.find((l) => l.code.toLowerCase() === code.toLowerCase());
  return found ? found.name : code;
}

export function getDeepLTargetCode(code: string): string {
  const found = LANGUAGES.find((l) => l.code.toLowerCase() === code.toLowerCase());
  if (found?.deeplCode) return found.deeplCode;
  return code.split('-')[0].toUpperCase();
}

export function detectDefaultTargetLang(): string {
  try {
    const uiLang = (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage?.()) || navigator.language || 'en';
    const exact = LANGUAGES.find((l) => l.code.toLowerCase() === uiLang.toLowerCase());
    if (exact) return exact.code;
    const base = uiLang.split('-')[0].toLowerCase();
    const byBase = LANGUAGES.find((l) => l.code.toLowerCase() === base);
    return byBase ? byBase.code : 'en';
  } catch {
    return 'en';
  }
}

export function normalizeLangCode(lang: string): string {
  return lang.trim().toLowerCase().split(/[-_]/)[0];
}
