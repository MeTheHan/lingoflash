import type { EngineId, ExtensionSettings, TranslateBatchResponse } from '../shared/types';
import type { DetectLanguageResponse, ExtensionMessage } from '../shared/messages';
import { sendRuntimeMessageWithRetry } from '../shared/messaging';
import { getSettings, isDomainInList } from '../shared/storage';
import { normalizeLangCode } from '../shared/languages';
import { DomTranslationEngine } from './dom-engine';
import { StatusPill } from './status-pill';
import { SelectionTranslator } from './selection-popup';

// Guard against duplicate injection while allowing seamless hot-replacement after extension reload
const INSTANCE_KEY = '__LINGOFLASH_INSTANCE__';
interface LingoFlashInstance {
  isAlive: () => boolean;
  cleanup: () => void;
}

const prevInstance = (globalThis as Record<string, unknown>)[INSTANCE_KEY] as LingoFlashInstance | undefined;
if (!prevInstance || !prevInstance.isAlive()) {
  try {
    prevInstance?.cleanup();
  } catch {
    // Ignore cleanup errors from invalidated context
  }

  let disposed = false;
  const isContextAlive = (): boolean => {
    if (disposed) return false;
    try {
      return Boolean(typeof chrome !== 'undefined' && chrome.runtime?.id);
    } catch {
      return false;
    }
  };

  const isTopFrame = window === window.top;

  // Persistent MV3 Port tunnel for minimum IPC latency (auto-reconnects if SW idles)
  let streamPort: chrome.runtime.Port | null = null;
  let nextReqId = 1;
  const pendingPortReqs = new Map<
    number,
    { resolve: (r: TranslateBatchResponse) => void; reject: (e: Error) => void }
  >();

  function getStreamPort(): chrome.runtime.Port | null {
    if (streamPort) return streamPort;
    try {
      const port = chrome.runtime.connect({ name: 'lingoflash-stream' });
      port.onMessage.addListener((msg: { id: number; result: TranslateBatchResponse }) => {
        const entry = pendingPortReqs.get(msg.id);
        if (!entry) return;
        pendingPortReqs.delete(msg.id);
        if (msg.result?.error) {
          entry.reject(new Error(msg.result.error));
        } else {
          entry.resolve(msg.result);
        }
      });
      port.onDisconnect.addListener(() => {
        streamPort = null;
        for (const [, entry] of pendingPortReqs) {
          entry.reject(new Error('Stream port disconnected'));
        }
        pendingPortReqs.clear();
      });
      streamPort = port;
      return port;
    } catch {
      return null;
    }
  }

  async function requestBatchTranslation(
    texts: string[],
    sourceLang: string,
    targetLang: string,
    engine?: EngineId,
  ): Promise<TranslateBatchResponse> {
    const port = getStreamPort();
    if (port) {
      try {
        return await new Promise<TranslateBatchResponse>((resolve, reject) => {
          const id = nextReqId++;
          pendingPortReqs.set(id, { resolve, reject });
          port.postMessage({ id, payload: { texts, sourceLang, targetLang, engine } });
        });
      } catch {
        // Transparent fallback to one-shot sendMessage if port disconnected mid-flight
      }
    }

    const response = await sendRuntimeMessageWithRetry<TranslateBatchResponse | undefined>({
      type: 'TRANSLATE_BATCH',
      payload: { texts, sourceLang, targetLang, engine },
    });

    if (!response) {
      throw new Error('Background worker did not respond.');
    }
    if (response.error) {
      throw new Error(response.error);
    }
    return response;
  }

  let pill: StatusPill | null = null;
  const domEngine = new DomTranslationEngine(requestBatchTranslation, (stats) => {
    if (isTopFrame) {
      pill?.update(stats);
    }
  });

  if (isTopFrame) {
    pill = new StatusPill(() => {
      domEngine.restoreOriginal();
    });
  }

  const selectionTranslator = new SelectionTranslator(requestBatchTranslation);

  function applyRuntimeSettings(settings: ExtensionSettings): void {
    pill?.setEnabled(settings.showStatusPill);
    selectionTranslator.setEnabled(settings.enableSelectionTranslate);
    domEngine.setRevealAnimationEnabled(settings.enableRevealAnimation);
    domEngine.clearL0Cache();
  }

  async function handleStart(overrides?: { targetLang?: string; engine?: EngineId }): Promise<void> {
    const settings = await getSettings();
    applyRuntimeSettings(settings);
    await domEngine.start(settings, overrides);
  }

  async function handleToggle(overrides?: { targetLang?: string; engine?: EngineId }): Promise<void> {
    if (domEngine.isActive()) {
      domEngine.restoreOriginal();
    } else {
      await handleStart(overrides);
    }
  }

  const onMessage = (message: ExtensionMessage, _sender: chrome.runtime.MessageSender, sendResponse: (res?: unknown) => void) => {
    if (!isContextAlive() || !message || typeof message !== 'object') return false;

    switch (message.type) {
      case 'TOGGLE_PAGE_TRANSLATION':
        void handleToggle(message.payload).then(() => sendResponse(domEngine.getStats()));
        return true;

      case 'START_TRANSLATION':
        void handleStart(message.payload).then(() => sendResponse(domEngine.getStats()));
        return true;

      case 'RESTORE_ORIGINAL':
        domEngine.restoreOriginal();
        sendResponse(domEngine.getStats());
        return false;

      case 'GET_PAGE_STATS':
        sendResponse(domEngine.getStats());
        return false;

      case 'SETTINGS_UPDATED':
        applyRuntimeSettings(message.payload);
        sendResponse({ ok: true });
        return false;

      default:
        return false;
    }
  };

  chrome.runtime.onMessage.addListener(onMessage);

  // React immediately when user toggles settings in Options or Popup from another tab
  const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (!isContextAlive()) return;
    if (area === 'local' && changes.lingoflash_settings_v1?.newValue) {
      applyRuntimeSettings(changes.lingoflash_settings_v1.newValue as ExtensionSettings);
    }
  };

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener(onStorageChanged);
  }

  (globalThis as Record<string, unknown>)[INSTANCE_KEY] = {
    isAlive: isContextAlive,
    cleanup: () => {
      disposed = true;
      selectionTranslator.setEnabled(false);
      domEngine.restoreOriginal();
      pill?.destroy();
      try {
        streamPort?.disconnect();
      } catch {
        // Ignore
      }
      streamPort = null;
      try {
        chrome.runtime.onMessage.removeListener(onMessage);
        chrome.storage?.onChanged?.removeListener(onStorageChanged);
      } catch {
        // Context already invalidated
      }
    },
  } satisfies LingoFlashInstance;

  function extractPageSampleText(): string {
    const parts: string[] = [];
    if (document.title) parts.push(document.title);
    const bodyText = document.body?.innerText?.trim();
    if (bodyText) {
      parts.push(bodyText.slice(0, 500));
    }
    return parts.join(' ').trim().slice(0, 550);
  }

  async function evaluateAutoTranslate(): Promise<void> {
    if (domEngine.isActive()) return;
    try {
      const hostname = window.location.hostname;
      if (!hostname) return;
      const settings = await getSettings();
      applyRuntimeSettings(settings);

      if (isDomainInList(hostname, settings.excludedDomains)) return;

      const isExplicitSite = isDomainInList(hostname, settings.autoTranslateDomains);
      if (!settings.autoTranslateAll && !isExplicitSite) return;

      const targetBase = normalizeLangCode(settings.targetLang);

      // Prefer real offline CLD3 text language detection over often-misconfigured <html lang>
      const sample = extractPageSampleText();
      if (sample.length >= 25) {
        try {
          const det = await sendRuntimeMessageWithRetry<DetectLanguageResponse | undefined>({
            type: 'DETECT_LANGUAGE',
            payload: { text: sample },
          }, 1);
          if (det?.isReliable && det.lang) {
            if (normalizeLangCode(det.lang) === targetBase) {
              return;
            }
            await domEngine.start(settings);
            return;
          }
        } catch {
          // Fall through to <html lang> check
        }
      }

      const docLang = document.documentElement.lang;
      if (docLang && normalizeLangCode(docLang) === targetBase) {
        return;
      }

      await domEngine.start(settings);
    } catch {
      // Ignore startup errors on restricted frames
    }
  }

  // Initial startup check
  void evaluateAutoTranslate();

  // Re-evaluate auto-translate on SPA route transitions (history.pushState / popstate)
  if (isTopFrame) {
    let lastHref = window.location.href;
    let routeTimer: number | null = null;

    const onPossibleRouteChange = () => {
      if (window.location.href === lastHref) return;
      lastHref = window.location.href;
      if (domEngine.isActive()) return;
      if (routeTimer !== null) window.clearTimeout(routeTimer);
      routeTimer = window.setTimeout(() => {
        routeTimer = null;
        void evaluateAutoTranslate();
      }, 650);
    };

    window.addEventListener('popstate', onPossibleRouteChange, { passive: true });
    const navApi = (window as unknown as { navigation?: EventTarget }).navigation;
    navApi?.addEventListener?.('navigatesuccess', onPossibleRouteChange);
  }
}
