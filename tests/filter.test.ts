import { describe, expect, it } from 'vitest';
import { isTranslatableText, shouldSkipElement } from '../src/content/filter';

describe('filter.isTranslatableText', () => {
  it('accepts natural language sentences across scripts', () => {
    expect(isTranslatableText('Hello world')).toBe(true);
    expect(isTranslatableText('Merhaba dünya!')).toBe(true);
    expect(isTranslatableText('日本語テスト')).toBe(true);
    expect(isTranslatableText('  Sign in  ')).toBe(true);
  });

  it('skips numbers, URLs, emails, handles, hex codes, and empty strings', () => {
    expect(isTranslatableText('')).toBe(false);
    expect(isTranslatableText('   \n\t  ')).toBe(false);
    expect(isTranslatableText('12345')).toBe(false);
    expect(isTranslatableText('$49.99')).toBe(false);
    expect(isTranslatableText('2026-12-06')).toBe(false);
    expect(isTranslatableText('https://example.com/docs')).toBe(false);
    expect(isTranslatableText('user@example.com')).toBe(false);
    expect(isTranslatableText('@username')).toBe(false);
    expect(isTranslatableText('#4F46E5')).toBe(false);
    expect(isTranslatableText('x')).toBe(false);
  });
});

describe('filter.shouldSkipElement', () => {
  it('skips code, pre, script, notranslate, translate=no, and contenteditable', () => {
    const code = document.createElement('code');
    expect(shouldSkipElement(code)).toBe(true);

    const noTrans = document.createElement('div');
    noTrans.setAttribute('translate', 'no');
    expect(shouldSkipElement(noTrans)).toBe(true);

    const noTransClass = document.createElement('span');
    noTransClass.className = 'notranslate';
    expect(shouldSkipElement(noTransClass)).toBe(true);

    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    expect(shouldSkipElement(editable)).toBe(true);

    const normal = document.createElement('p');
    expect(shouldSkipElement(normal)).toBe(false);
  });
});
