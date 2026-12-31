import type { EngineId, ExtensionSettings, PageStats, TranslateBatchRequest, TranslateBatchResponse } from './types';

export type ExtensionMessage =
  | { type: 'TRANSLATE_BATCH'; payload: TranslateBatchRequest }
  | { type: 'TOGGLE_PAGE_TRANSLATION'; payload?: { targetLang?: string; engine?: EngineId } }
  | { type: 'START_TRANSLATION'; payload?: { targetLang?: string; engine?: EngineId } }
  | { type: 'RESTORE_ORIGINAL' }
  | { type: 'GET_PAGE_STATS' }
  | { type: 'SETTINGS_UPDATED'; payload: ExtensionSettings }
  | { type: 'CLEAR_CACHE' }
  | { type: 'GET_CACHE_STATS' }
  | { type: 'DETECT_LANGUAGE'; payload: { text: string } }
  | { type: 'WARMUP_CONNECTION' };

export interface DetectLanguageResponse {
  lang: string | null;
  isReliable: boolean;
}

export type MessageResponse =
  | TranslateBatchResponse
  | PageStats
  | DetectLanguageResponse
  | { ok: boolean; error?: string }
  | { memoryCount: number; dbCount: number };
