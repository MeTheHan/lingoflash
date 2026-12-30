import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendRuntimeMessageWithRetry, sendTabMessageWithInject } from '../src/shared/messaging';

describe('messaging resilience', () => {
  const originalChrome = (globalThis as Record<string, unknown>).chrome;

  afterEach(() => {
    (globalThis as Record<string, unknown>).chrome = originalChrome;
    vi.restoreAllMocks();
  });

  it('retries transient MV3 Service Worker wakeup errors and succeeds', async () => {
    const sendMessage = vi
      .fn()
      .mockRejectedValueOnce(new Error('Could not establish connection. Receiving end does not exist.'))
      .mockResolvedValueOnce({ ok: true });

    (globalThis as Record<string, unknown>).chrome = {
      runtime: { sendMessage },
    };

    const res = await sendRuntimeMessageWithRetry<{ ok: boolean }>({ type: 'CLEAR_CACHE' }, 2);
    expect(res).toEqual({ ok: true });
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it('injects content.js automatically when tab has no receiving end', async () => {
    const sendMessage = vi
      .fn()
      .mockRejectedValueOnce(new Error('Could not establish connection. Receiving end does not exist.'))
      .mockResolvedValueOnce({ state: 'translating' });
    const executeScript = vi.fn().mockResolvedValue([]);

    (globalThis as Record<string, unknown>).chrome = {
      tabs: { sendMessage },
      scripting: { executeScript },
    };

    const res = await sendTabMessageWithInject<{ state: string }>(42, { type: 'TOGGLE_PAGE_TRANSLATION' });
    expect(res).toEqual({ state: 'translating' });
    expect(executeScript).toHaveBeenCalledWith({
      target: { tabId: 42, allFrames: true },
      files: ['content.js'],
    });
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });
});
