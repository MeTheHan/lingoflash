import type { ExtensionMessage } from './messages';
import { t } from './i18n';

function isTransientConnectionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('Receiving end does not exist') ||
    msg.includes('Could not establish connection') ||
    msg.includes('message port closed')
  );
}

function isContextInvalidatedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return msg.includes('Extension context invalidated');
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resilient chrome.runtime.sendMessage wrapper that automatically retries when
 * the MV3 Service Worker is waking up from idle sleep.
 */
export async function sendRuntimeMessageWithRetry<T>(
  message: ExtensionMessage,
  maxRetries = 2,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return (await chrome.runtime.sendMessage(message)) as T;
    } catch (err) {
      if (isContextInvalidatedError(err)) {
        throw new Error(t('contextInvalidated'));
      }
      lastError = err;
      if (attempt < maxRetries && isTransientConnectionError(err)) {
        await delay(120 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

/**
 * Resilient chrome.tabs.sendMessage wrapper that programmatically injects content.js
 * if the tab was already open before install/reload or woke up from tab discard.
 */
export async function sendTabMessageWithInject<T>(
  tabId: number,
  message: ExtensionMessage,
): Promise<T | null> {
  try {
    return (await chrome.tabs.sendMessage(tabId, message)) as T;
  } catch (err) {
    if (!isTransientConnectionError(err) || !chrome.scripting?.executeScript) {
      return null;
    }
    try {
      await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        files: ['content.js'],
      });
      await delay(50);
      return (await chrome.tabs.sendMessage(tabId, message)) as T;
    } catch {
      return null;
    }
  }
}
