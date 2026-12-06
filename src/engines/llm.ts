import type { EngineTranslateOptions, TranslationEngine } from './types';
import { getLanguageName } from '../shared/languages';
import type { ExtensionSettings } from '../shared/types';

function buildSystemPrompt(targetLang: string): string {
  const langName = getLanguageName(targetLang);
  return [
    `You are a high-precision web page translator. Translate every string in the input JSON array into natural, fluent ${langName} (${targetLang}).`,
    `STRICT RULES:`,
    `1. Return ONLY a valid JSON object: {"translations": [...]} with the EXACT same number of strings in the exact same order.`,
    `2. Preserve all inline placeholder tags like <t0>...</t0>, <t1>...</t1> intact — translate the text inside them and keep the tag numbers exact.`,
    `3. Do NOT translate code, brand names, URLs, or technical identifiers unless clearly natural language.`,
    `4. Keep leading/trailing whitespace and punctuation style faithful.`,
  ].join('\n');
}

function extractTranslationsArray(raw: string, expectedLength: number): string[] {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const parsed = JSON.parse(cleaned) as unknown;
  const arr = Array.isArray(parsed)
    ? parsed
    : (parsed as { translations?: unknown })?.translations;

  if (!Array.isArray(arr) || arr.length !== expectedLength) {
    throw new Error(`LLM returned ${Array.isArray(arr) ? arr.length : 'invalid'} items, expected ${expectedLength}`);
  }
  return arr.map((item) => (typeof item === 'string' ? item : String(item ?? '')));
}

/**
 * OpenAI-compatible engine (works with OpenAI, OpenRouter, Groq, Ollama local).
 */
export class OpenAICompatibleEngine implements TranslationEngine {
  readonly id = 'openai' as const;
  readonly maxBatchSize = 20;
  readonly maxBatchChars = 5000;

  async isAvailable(settings: ExtensionSettings): Promise<boolean> {
    return settings.openaiApiKey.trim().length > 0 || settings.openaiBaseUrl.includes('localhost') || settings.openaiBaseUrl.includes('127.0.0.1');
  }

  async translateBatch(options: EngineTranslateOptions): Promise<string[]> {
    const { texts, targetLang, settings, signal } = options;
    const baseUrl = (settings.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const apiKey = settings.openaiApiKey.trim();

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: settings.openaiModel || 'gpt-4o-mini',
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: buildSystemPrompt(targetLang) },
          { role: 'user', content: JSON.stringify(texts) },
        ],
      }),
      signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`OpenAI-compatible API error ${res.status}: ${detail.slice(0, 120)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('Empty response from OpenAI-compatible API.');
    return extractTranslationsArray(content, texts.length);
  }
}

/**
 * Google Gemini Flash Engine — fast, context-aware JSON batch translation.
 */
export class GeminiEngine implements TranslationEngine {
  readonly id = 'gemini' as const;
  readonly maxBatchSize = 25;
  readonly maxBatchChars = 6000;

  async isAvailable(settings: ExtensionSettings): Promise<boolean> {
    return settings.geminiApiKey.trim().length > 0;
  }

  async translateBatch(options: EngineTranslateOptions): Promise<string[]> {
    const { texts, targetLang, settings, signal } = options;
    const apiKey = settings.geminiApiKey.trim();
    if (!apiKey) {
      throw new Error('Gemini API key is missing. Add it in LingoFlash Options.');
    }

    const model = settings.geminiModel || 'gemini-2.0-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: buildSystemPrompt(targetLang) }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(texts) }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
      signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Gemini API error ${res.status}: ${detail.slice(0, 120)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) throw new Error('Empty response from Gemini API.');
    return extractTranslationsArray(content, texts.length);
  }
}
