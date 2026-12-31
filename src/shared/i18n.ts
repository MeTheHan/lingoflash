export type UILocale = 'en' | 'tr';

const MESSAGES = {
  en: {
    // Popup
    translatePage: 'Translate Page',
    showOriginal: 'Show Original',
    ready: 'Ready',
    translatingBlocks: 'Translating… ({n} blocks)',
    translatedSummary: '{n} blocks · {ms}ms · {engine}',
    cacheHits: '{n} cache hits',
    targetLang: 'Target Language',
    engine: 'Translation Engine',
    engineGoogle: 'Google Batch · Free & Fastest',
    engineMicrosoft: 'Microsoft Edge · Free & HTML-Aware',
    engineChromeAI: 'Chrome Built-in AI · On-Device',
    engineDeepL: 'DeepL API · High Accuracy',
    engineGemini: 'Gemini Flash · Context-Aware',
    engineOpenAI: 'OpenAI / Ollama · Custom Model',
    autoAllTitle: 'Auto-Translate',
    autoAllSub: 'All foreign websites',
    autoSiteTitle: 'Always translate this site',
    autoSiteSub: 'Current domain only',
    unsupportedPage: 'Page not supported',
    webPage: 'Web page',
    footerMeta: 'v1.7 · Open Source',
    apiAndCache: 'API & Cache',
    settingsTitle: 'Settings',
    translationError: 'Translation error',
    contextInvalidated: 'Extension updated — please refresh this tab.',

    // Manual Translator Tab
    tabPage: 'Page',
    tabText: 'Text',
    autoDetect: 'Auto-detect',
    swapLangs: 'Swap languages',
    manualPlaceholder: 'Type or paste text to translate…',
    manualResultPlaceholder: 'Translation appears here instantly…',
    clearText: 'Clear',

    // Options
    optionsHeaderTitle: 'LingoFlash Settings',
    optionsHeaderSub: 'Ultra-fast, zero-break open-source web translator',
    generalSettings: 'General Settings',
    defaultTargetLang: 'Default Target Language',
    defaultEngine: 'Default Engine',
    optAutoAll: 'Automatically translate all foreign websites (except excluded domains)',
    optSelection: 'Show <strong>"Lingo: Translate this"</strong> button when text is selected',
    optRevealAnim: 'Play smooth left-to-right Aura reveal animation on translated text',
    optTurboRace: 'Turbo Hedge Mode: race backup free engine if primary stalls >850ms',
    optChromeAI: 'Prefer Chrome Built-in AI (0ms on-device) automatically when available',
    optAttributes: 'Translate form fields and tooltips (<code>placeholder</code>, <code>title</code>, <code>aria-label</code>, <code>alt</code>)',
    optStatusPill: 'Show minimal floating translation status pill in the bottom-right corner',
    apiKeysHeading: 'API Keys (Optional · Stored Locally Only)',
    apiKeysHint: 'Default Google Batch and Chrome AI engines require no API key. Add your own key for extra precision.',
    deeplAuthKey: 'DeepL Auth Key',
    deeplPro: 'Use DeepL Pro account',
    geminiApiKey: 'Gemini API Key',
    modelLabel: 'Model',
    openaiHeading: 'OpenAI / OpenRouter / Local Ollama',
    baseUrl: 'Base URL',
    openaiKeyLabel: 'API Key (leave blank for Ollama)',
    domainRules: 'Domain Rules',
    alwaysAutoDomains: 'Always Auto-Translate (one domain per line)',
    neverTranslateDomains: 'Never Translate / Excluded Domains',
    cacheHeading: 'Translation Cache (L1 Memory + L2 IndexedDB)',
    cacheLoading: 'Loading cache stats…',
    cacheStats: 'Memory (L1): {mem} entries · Disk IndexedDB (L2): {db} entries',
    cacheUnavailable: 'Unable to read cache stats.',
    clearCache: 'Clear Cache',
    saveSettings: 'Save Settings',
    savedToast: '✓ Settings saved',
    cacheClearedToast: '✓ Cache cleared',

    // Glossary Manager
    glossaryHeading: 'Smart Glossary & Term Protection',
    glossaryHint: 'Protect brand/technical terms from mistranslation or enforce exact custom mappings across all 6 engines.',
    optGlossaryEnabled: 'Enable Smart Glossary & built-in domain packs',
    glossaryPacksLabel: 'Built-in Domain Packs (1-Click)',
    glossaryCustomLabel: 'Custom Rules (one per line: Term · !ExactCase · Source => Target)',
    glossaryImport: 'Import CSV / JSON',
    glossaryExportCsv: 'Export CSV',
    glossaryExportJson: 'Export JSON',
    glossaryTestLabel: 'Live Glossary Tester',
    glossaryTestPlaceholder: 'Type a sentence to preview protected/mapped terms (e.g. Merge the Pull Request on GitHub)…',
    glossaryNoMatches: 'No glossary rules matched yet.',
    glossaryImportedToast: '✓ Imported {n} rules',
    glossaryActiveCount: '{n} active terms',

    // Content UI
    originalBtn: 'Original',
    pillBlocks: 'LingoFlash · {n} blocks…',
    selectionBtn: 'Lingo: Translate this',
    translating: 'Translating…',
    copy: 'Copy',
    copied: 'Copied',
    selectionError: 'Translation failed.',

    // Context menu
    contextMenuToggle: 'LingoFlash: Translate Page / Show Original (Alt+T)',
  },
  tr: {
    // Popup
    translatePage: 'Sayfayı Çevir',
    showOriginal: 'Orijinale Dön',
    ready: 'Hazır',
    translatingBlocks: 'Çevriliyor… ({n} blok)',
    translatedSummary: '{n} blok · {ms}ms · {engine}',
    cacheHits: '{n} önbellek isabeti',
    targetLang: 'Hedef Dil',
    engine: 'Çeviri Motoru',
    engineGoogle: 'Google Batch · Ücretsiz & En Hızlı',
    engineMicrosoft: 'Microsoft Edge · Ücretsiz & HTML Uyumlu',
    engineChromeAI: 'Chrome Yerleşik AI · Cihaz İçi',
    engineDeepL: 'DeepL API · Yüksek Doğruluk',
    engineGemini: 'Gemini Flash · Bağlam Odaklı',
    engineOpenAI: 'OpenAI / Ollama · Özel Model',
    autoAllTitle: 'Otomatik Çevir',
    autoAllSub: 'Tüm yabancı sitelerde',
    autoSiteTitle: 'Bu siteyi her zaman çevir',
    autoSiteSub: 'Sadece mevcut alan adı',
    unsupportedPage: 'Bu sayfa desteklenmiyor',
    webPage: 'Web sayfası',
    footerMeta: 'v1.7 · Açık Kaynak',
    apiAndCache: 'API & Önbellek',
    settingsTitle: 'Ayarlar',
    translationError: 'Çeviri hatası',
    contextInvalidated: 'Eklenti güncellendi — lütfen bu sayfayı yenileyin.',

    // Manual Translator Tab
    tabPage: 'Sayfa',
    tabText: 'Metin',
    autoDetect: 'Otomatik',
    swapLangs: 'Dilleri değiştir',
    manualPlaceholder: 'Çevirmek istediğiniz metni yazın veya yapıştırın…',
    manualResultPlaceholder: 'Çeviri burada anında görünecek…',
    clearText: 'Temizle',

    // Options
    optionsHeaderTitle: 'LingoFlash Ayarları',
    optionsHeaderSub: 'Yüksek hızlı, sıfır-bozulma açık kaynaklı web çevirmeni',
    generalSettings: 'Genel Ayarlar',
    defaultTargetLang: 'Varsayılan Hedef Dil',
    defaultEngine: 'Varsayılan Motor',
    optAutoAll: 'Tüm yabancı web sitelerini otomatik çevir (hariç tutulanlar dışında)',
    optSelection: 'Metin seçildiğinde <strong>"Lingo: Bu metni çevir"</strong> butonunu göster',
    optRevealAnim: 'Çevrilen metinlerde soldan sağa Aura geçiş animasyonunu oynat',
    optTurboRace: 'Turbo Yarış Modu: birincil motor 850ms içinde dönmezse yedek ücretsiz motoru paralel yarıştır',
    optChromeAI: 'Desteklenen dillerde Chrome Yerleşik AI (0ms cihaz içi) motorunu otomatik önceliklendir',
    optAttributes: 'Form alanlarını ve ipuçlarını da çevir (<code>placeholder</code>, <code>title</code>, <code>aria-label</code>, <code>alt</code>)',
    optStatusPill: 'Sağ altta minimal çeviri durumu rozetini göster',
    apiKeysHeading: 'API Anahtarları (Opsiyonel · Yalnızca Yerel Depolanır)',
    apiKeysHint: 'Varsayılan Google Batch ve Chrome AI motorları hiçbir API anahtarı gerektirmez. Ekstra kalite için kendi anahtarınızı girebilirsiniz.',
    deeplAuthKey: 'DeepL Auth Key',
    deeplPro: 'DeepL Pro hesabı kullan',
    geminiApiKey: 'Gemini API Key',
    modelLabel: 'Model',
    openaiHeading: 'OpenAI / OpenRouter / Yerel Ollama',
    baseUrl: 'Base URL',
    openaiKeyLabel: 'API Key (Ollama için boş)',
    domainRules: 'Alan Adı Kuralları',
    alwaysAutoDomains: 'Her Zaman Otomatik Çevir (her satıra bir domain)',
    neverTranslateDomains: 'Asla Çevirme / Hariç Tutulanlar',
    cacheHeading: 'Çeviri Önbelleği (L1 Bellek + L2 IndexedDB)',
    cacheLoading: 'Önbellek bilgisi yükleniyor…',
    cacheStats: 'Bellek (L1): {mem} kayıt · Disk IndexedDB (L2): {db} kayıt',
    cacheUnavailable: 'Önbellek durumu okunamadı.',
    clearCache: 'Önbelleği Temizle',
    saveSettings: 'Ayarları Kaydet',
    savedToast: '✓ Ayarlar kaydedildi',
    cacheClearedToast: '✓ Önbellek temizlendi',

    // Glossary Manager
    glossaryHeading: 'Akıllı Özel Sözlük & Terim Koruması',
    glossaryHint: 'Marka/teknik terimleri bozulmaktan koruyun veya tüm 6 motorda kendi özel karşılıklarınızı (kaynak => hedef) zorunlu kılın.',
    optGlossaryEnabled: 'Akıllı Özel Sözlüğü ve hazır sektörel paketleri etkinleştir',
    glossaryPacksLabel: 'Hazır Sektörel Sözlük Paketleri (Tek Tıkla)',
    glossaryCustomLabel: 'Özel Kurallar (her satıra bir kural: Terim · !BüyükKüçükDuyarlı · Kaynak => Hedef)',
    glossaryImport: 'CSV / JSON İçe Aktar',
    glossaryExportCsv: 'CSV Dışa Aktar',
    glossaryExportJson: 'JSON Dışa Aktar',
    glossaryTestLabel: 'Canlı Sözlük Testi',
    glossaryTestPlaceholder: 'Eşleşen terimleri görmek için örnek bir cümle yazın (örn. Merge the Pull Request on GitHub)…',
    glossaryNoMatches: 'Henüz eşleşen bir sözlük kuralı yok.',
    glossaryImportedToast: '✓ {n} kural içe aktarıldı',
    glossaryActiveCount: '{n} aktif terim',

    // Content UI
    originalBtn: 'Orijinal',
    pillBlocks: 'LingoFlash · {n} blok…',
    selectionBtn: 'Lingo: Bu metni çevir',
    translating: 'Çevriliyor…',
    copy: 'Kopyala',
    copied: 'Kopyalandı',
    selectionError: 'Çeviri başarısız oldu.',

    // Context menu
    contextMenuToggle: 'LingoFlash: Sayfayı Çevir / Orijinale Dön (Alt+T)',
  },
} as const;

export type MessageKey = keyof typeof MESSAGES.en;

export function detectUILocale(): UILocale {
  try {
    const raw =
      (typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage?.()) ||
      (typeof navigator !== 'undefined' && navigator.language) ||
      'en';
    const base = raw.toLowerCase().split(/[-_]/)[0];
    if (base === 'tr') return 'tr';
    return 'en';
  } catch {
    return 'en';
  }
}

export function t(key: MessageKey, params?: Record<string, string | number>, locale?: UILocale): string {
  const loc = locale ?? detectUILocale();
  let text: string = MESSAGES[loc][key] ?? MESSAGES.en[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export function applyI18nToDocument(doc: Document = document): void {
  const loc = detectUILocale();
  doc.documentElement.lang = loc;

  for (const el of doc.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset.i18n as MessageKey | undefined;
    if (key) el.textContent = t(key, undefined, loc);
  }
  for (const el of doc.querySelectorAll<HTMLElement>('[data-i18n-html]')) {
    const key = el.dataset.i18nHtml as MessageKey | undefined;
    if (key) el.innerHTML = t(key, undefined, loc);
  }
  for (const el of doc.querySelectorAll<HTMLElement>('[data-i18n-title]')) {
    const key = el.dataset.i18nTitle as MessageKey | undefined;
    if (key) {
      const val = t(key, undefined, loc);
      el.title = val;
      el.setAttribute('aria-label', val);
    }
  }
}
