import { describe, expect, it } from 'vitest';
import { parseGtxBatchResponse } from '../src/engines/google';

describe('parseGtxBatchResponse', () => {
  it('parses multi-item auto-detect response [["trans", "en"], ...]', () => {
    const raw = [
      ['Merhaba', 'en'],
      ['Dünya', 'en'],
    ];
    expect(parseGtxBatchResponse(raw, 2)).toEqual(['Merhaba', 'Dünya']);
  });

  it('parses multi-item explicit source response ["trans1", "trans2"]', () => {
    expect(parseGtxBatchResponse(['Merhaba', 'Dünya'], 2)).toEqual(['Merhaba', 'Dünya']);
  });

  it('parses single-item auto-detect edge case ["Merhaba", "en"]', () => {
    expect(parseGtxBatchResponse(['Merhaba', 'en'], 1)).toEqual(['Merhaba']);
  });

  it('returns null on mismatched count', () => {
    expect(parseGtxBatchResponse(['Only one'], 2)).toBeNull();
  });
});
