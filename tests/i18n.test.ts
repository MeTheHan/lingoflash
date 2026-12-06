import { describe, expect, it } from 'vitest';
import { t } from '../src/shared/i18n';

describe('i18n', () => {
  it('returns English strings for en locale and Turkish for tr locale', () => {
    expect(t('translatePage', undefined, 'en')).toBe('Translate Page');
    expect(t('translatePage', undefined, 'tr')).toBe('Sayfayı Çevir');
    expect(t('selectionBtn', undefined, 'en')).toBe('Lingo: Translate this');
    expect(t('selectionBtn', undefined, 'tr')).toBe('Lingo: Bu metni çevir');
  });

  it('interpolates parameters cleanly', () => {
    expect(t('translatedSummary', { n: 12, ms: 95, engine: 'GOOGLE' }, 'en')).toBe('12 blocks · 95ms · GOOGLE');
    expect(t('translatedSummary', { n: 12, ms: 95, engine: 'GOOGLE' }, 'tr')).toBe('12 blok · 95ms · GOOGLE');
  });
});
