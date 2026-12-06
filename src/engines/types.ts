import type { EngineId, ExtensionSettings } from '../shared/types';

export interface EngineTranslateOptions {
  texts: string[];
  sourceLang: string;
  targetLang: string;
  settings: ExtensionSettings;
  signal?: AbortSignal;
}

export interface TranslationEngine {
  readonly id: EngineId;
  readonly maxBatchSize: number;
  readonly maxBatchChars: number;
  isAvailable(settings: ExtensionSettings, sourceLang: string, targetLang: string): Promise<boolean>;
  translateBatch(options: EngineTranslateOptions): Promise<string[]>;
}
