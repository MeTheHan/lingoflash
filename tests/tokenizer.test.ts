import { describe, expect, it } from 'vitest';
import { applyTranslationUnit, buildTranslationUnits, parseTaggedTranslation } from '../src/content/tokenizer';

describe('tokenizer', () => {
  it('produces plain payload for single text node blocks', () => {
    const p = document.createElement('p');
    p.textContent = '  Welcome to LingoFlash  ';
    const units = buildTranslationUnits(p);

    expect(units).toHaveLength(1);
    expect(units[0].isTagged).toBe(false);
    expect(units[0].payload).toBe('Welcome to LingoFlash');
  });

  it('groups inline siblings into a single contextual tagged unit while skipping <code>', () => {
    const p = document.createElement('p');
    p.innerHTML = 'Read the <a href="/docs">official guide</a> and run <code>npm install</code> now.';
    const units = buildTranslationUnits(p);

    expect(units).toHaveLength(1);
    expect(units[0].isTagged).toBe(true);
    expect(units[0].slots).toHaveLength(4);
    expect(units[0].payload).toContain('<t0>Read the</t0>');
    expect(units[0].payload).toContain('<t1>official guide</t1>');
    expect(units[0].payload).toContain('<t2>and run</t2>');
    expect(units[0].payload).toContain('<t3>now.</t3>');
    expect(units[0].payload).not.toContain('npm install');
  });

  it('parses tagged translations tolerantly and updates Text nodes in-place without breaking DOM', () => {
    const p = document.createElement('p');
    p.innerHTML = 'Click <a href="/go" id="link">here</a> to continue.';
    const linkEl = p.querySelector('#link')!;
    const units = buildTranslationUnits(p);

    const origStore = new WeakMap<Text, string>();
    const appliedStore = new WeakMap<Text, string>();

    const ok = applyTranslationUnit(
      units[0],
      '<t0>Devam etmek için</t0> < t1 >buraya</ t1 > <T2>tıklayın.</T2>',
      origStore,
      appliedStore,
    );

    expect(ok).toBe(true);
    expect(p.querySelector('#link')).toBe(linkEl); // Exact same DOM node reference preserved!
    expect(linkEl.textContent).toBe('buraya');
    expect(p.textContent).toBe('Devam etmek için buraya tıklayın.');
  });

  it('returns null from parseTaggedTranslation when tags are corrupted so tags never leak', () => {
    expect(parseTaggedTranslation('<t0>Hello</t0> missing second tag', 2)).toBeNull();
  });

  it('recovers HTML-escaped inline tags without needing a fallback request', () => {
    expect(parseTaggedTranslation('&lt;t0&gt;Merhaba&lt;/t0&gt; &lt;t1&gt;dünya&lt;/t1&gt;', 2)).toEqual([
      'Merhaba',
      'dünya',
    ]);
  });

  it('skips already-handled text nodes when re-scanning dynamically updated containers', () => {
    const div = document.createElement('div');
    const first = document.createElement('span');
    first.textContent = 'Already translated';
    const second = document.createElement('span');
    second.textContent = 'Newly added text';
    div.append(first, second);

    const handled = new WeakSet<Text>([first.firstChild as Text]);
    const units = buildTranslationUnits(div, (node) => handled.has(node));

    expect(units).toHaveLength(1);
    expect(units[0].isTagged).toBe(false);
    expect(units[0].payload).toBe('Newly added text');
  });
});
