import { describe, expect, it } from 'vitest';
import {
  compileGlossary,
  importGlossaryFile,
  parseGlossaryText,
  resolveActiveGlossary,
  restoreGlossaryTokens,
  serializeGlossaryToCsv,
  shieldBatchWithGlossary,
} from '../src/shared/glossary';

describe('Smart Glossary Engine', () => {
  it('parses DNT, case-sensitive (!), and custom source => target rules', () => {
    const rules = parseGlossaryText(`
      # comment
      Pull Request
      !Next
      Dashboard => Kontrol Paneli
      Prompt -> İstem
    `);

    expect(rules).toEqual([
      { source: 'Pull Request', target: undefined, caseSensitive: false },
      { source: 'Next', target: undefined, caseSensitive: true },
      { source: 'Dashboard', target: 'Kontrol Paneli', caseSensitive: false },
      { source: 'Prompt', target: 'İstem', caseSensitive: false },
    ]);
  });

  it('protects whole words only, prefers longest phrase, and preserves inline <t0> tags', () => {
    const active = resolveActiveGlossary(['software-dev'], [
      { source: 'Dashboard', target: 'Kontrol Paneli' },
    ]);
    const compiled = compileGlossary(active);

    const input = 'Open the <t0>Dashboard</t0> for this Pull Request capital API review.';
    const { shieldedTexts, tokenMaps } = shieldBatchWithGlossary([input], compiled);

    // Inline <t0> tags untouched; "capital" NOT broken by "API"; "Dashboard", "Pull Request", "API" shielded
    expect(shieldedTexts[0]).toContain('<t0>QGL');
    expect(shieldedTexts[0]).toContain('capital');
    expect(shieldedTexts[0]).not.toContain('Pull Request');
    expect(shieldedTexts[0]).not.toContain('Dashboard');

    // Simulate engine translating surrounding text & slightly altering token spacing/case
    const fakeTranslated = shieldedTexts[0]
      .replace('Open the', 'Aç')
      .replace('QGL0X', 'qgl 0 x');
    const restored = restoreGlossaryTokens([fakeTranslated], tokenMaps);

    expect(restored[0]).toContain('Kontrol Paneli');
    expect(restored[0]).toContain('Pull Request');
    expect(restored[0]).toContain('API');
    expect(restored[0]).toContain('capital');
  });

  it('imports and exports DeepL-compatible CSV and JSON glossaries', () => {
    const csv = 'source,target\n"Pull Request",\nDashboard,"Kontrol Paneli"\n';
    const fromCsv = importGlossaryFile(csv);
    expect(fromCsv).toEqual([
      { source: 'Pull Request', target: undefined },
      { source: 'Dashboard', target: 'Kontrol Paneli' },
    ]);

    const json = JSON.stringify([{ source: 'LLM' }, { source: 'Cache', target: 'Önbellek', caseSensitive: true }]);
    const fromJson = importGlossaryFile(json);
    expect(fromJson).toHaveLength(2);
    expect(fromJson[1]).toEqual({ source: 'Cache', target: 'Önbellek', caseSensitive: true });

    const outCsv = serializeGlossaryToCsv(fromCsv);
    expect(outCsv).toContain('source,target');
    expect(outCsv).toContain('Dashboard,Kontrol Paneli');
  });
});
