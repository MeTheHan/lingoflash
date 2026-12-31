import type { GlossaryPackId, GlossaryRule } from './glossary';

export type EngineId = 'google' | 'microsoft' | 'chrome-ai' | 'deepl' | 'openai' | 'gemini';

export interface ExtensionSettings {
  targetLang: string;
  sourceLang: string; // 'auto' or ISO code
  engine: EngineId;
  autoTranslateAll: boolean;
  enableSelectionTranslate: boolean;
  enableRevealAnimation: boolean;
  turboHedgedRace: boolean;
  preferChromeAI: boolean;
  translateAttributes: boolean;
  showStatusPill: boolean;
  autoTranslateDomains: string[];
  excludedDomains: string[];
  // Glossary & Term Protection
  glossaryEnabled: boolean;
  enabledGlossaryPacks: GlossaryPackId[];
  customGlossary: GlossaryRule[];
  // BYOK credentials (stored locally in chrome.storage.local for security)
  deeplApiKey: string;
  deeplPro: boolean;
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
  geminiApiKey: string;
  geminiModel: string;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  targetLang: 'en',
  sourceLang: 'auto',
  engine: 'google',
  autoTranslateAll: false,
  enableSelectionTranslate: true,
  enableRevealAnimation: true,
  turboHedgedRace: true,
  preferChromeAI: true,
  translateAttributes: true,
  showStatusPill: true,
  autoTranslateDomains: [],
  excludedDomains: [],
  glossaryEnabled: true,
  enabledGlossaryPacks: ['software-dev', 'ai-ml'],
  customGlossary: [],
  deeplApiKey: '',
  deeplPro: false,
  openaiApiKey: '',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiModel: 'gpt-4o-mini',
  geminiApiKey: '',
  geminiModel: 'gemini-2.0-flash',
};

export type PageTranslationState = 'idle' | 'translating' | 'translated' | 'error';

export interface PageStats {
  state: PageTranslationState;
  engineUsed: EngineId | null;
  translatedBlocks: number;
  cachedHits: number;
  pendingBlocks: number;
  lastLatencyMs: number;
  errorMessage?: string;
}

export interface TranslateBatchRequest {
  texts: string[];
  sourceLang: string;
  targetLang: string;
  engine?: EngineId;
}

export interface TranslateBatchResponse {
  translations: string[];
  engineUsed: EngineId;
  cachedCount: number;
  latencyMs: number;
  error?: string;
}
