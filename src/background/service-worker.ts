import { EngineManager } from '../engines/manager';
import { t } from '../shared/i18n';
import type { ExtensionMessage } from '../shared/messages';
import { sendTabMessageWithInject } from '../shared/messaging';
import { getSettings } from '../shared/storage';
import type { ExtensionSettings, TranslateBatchRequest, TranslateBatchResponse } from '../shared/types';

const manager = new EngineManager();
const CONTEXT_MENU_ID = 'lingoflash-toggle-page';

// 0ms in-memory settings cache (eliminates chrome.storage.local.get on every batch!)
let cachedSettings: ExtensionSettings | null = null;
let settingsLoadPromise: Promise<ExtensionSettings> | null = null;

async function getFastSettings(): Promise<ExtensionSettings> {
  if (cachedSettings) return cachedSettings;
  if (!settingsLoadPromise) {
    settingsLoadPromise = getSettings().then((s) => {
      cachedSettings = s;
      settingsLoadPromise = null;
      return s;
    });
  }
  return settingsLoadPromise;
}

if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.lingoflash_settings_v1?.newValue) {
      cachedSettings = changes.lingoflash_settings_v1.newValue as ExtensionSettings;
    }
  });
}

// Pre-warm settings immediately on worker wake
void getFastSettings();

async function handleTranslateBatch(payload: TranslateBatchRequest): Promise<TranslateBatchResponse> {
  try {
    const settings = await getFastSettings();
    const { texts, sourceLang, targetLang, engine } = payload;
    return await manager.translateBatch(texts, sourceLang, targetLang, settings, engine);
  } catch (err) {
    return {
      translations: [],
      engineUsed: payload.engine ?? 'google',
      cachedCount: 0,
      latencyMs: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: t('contextMenuToggle'),
      contexts: ['page', 'frame', 'selection'],
    });
  });
});

async function toggleTabTranslation(tabId: number): Promise<void> {
  await sendTabMessageWithInject(tabId, { type: 'TOGGLE_PAGE_TRANSLATION' });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === CONTEXT_MENU_ID && tab?.id !== undefined) {
    void toggleTabTranslation(tab.id);
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-translate') {
    void chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      const tabId = tabs[0]?.id;
      if (tabId !== undefined) void toggleTabTranslation(tabId);
    });
  }
});

// High-speed persistent Port tunnel for streaming translation batches (3-5x lower IPC overhead)
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'lingoflash-stream') return;

  port.onMessage.addListener((msg: { id: number; payload: TranslateBatchRequest }) => {
    if (!msg || typeof msg.id !== 'number' || !msg.payload) return;
    void handleTranslateBatch(msg.payload).then((result) => {
      try {
        port.postMessage({ id: msg.id, result });
      } catch {
        // Port disconnected (tab closed/navigated)
      }
    });
  });
});

// Standard one-shot message handler (Popup, Options, and fallback)
chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'TRANSLATE_BATCH') {
    void handleTranslateBatch(message.payload).then((result) => sendResponse(result));
    return true;
  }

  if (message.type === 'CLEAR_CACHE') {
    void manager.cache.clear().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === 'GET_CACHE_STATS') {
    void manager.cache.getStats().then((stats) => sendResponse(stats));
    return true;
  }

  if (message.type === 'DETECT_LANGUAGE') {
    const sample = (message.payload?.text ?? '').slice(0, 600);
    if (!sample || !chrome.i18n?.detectLanguage) {
      sendResponse({ lang: null, isReliable: false });
      return false;
    }
    chrome.i18n.detectLanguage(sample, (result) => {
      const top = result?.languages?.[0];
      sendResponse({
        lang: top && top.percentage >= 50 ? top.language : null,
        isReliable: Boolean(result?.isReliable && top && top.percentage >= 60),
      });
    });
    return true;
  }

  if (message.type === 'WARMUP_CONNECTION') {
    manager.warmupConnections();
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
