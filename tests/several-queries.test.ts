import { describe, expect, it } from 'vitest';
import { findMatches, searchDocument } from '../src/index.js';

const TEXT = 'ខ្ញុំទៅភ្នំពេញ ហើយទៅសៀមរាប។ តម្លៃ 1,500 រៀល។ ភ្នំពេញស្អាត';
const found = (query: string, text = TEXT): string[] => findMatches(text, query).map((m) => m.text);

describe('several queries at once', () => {
  it.each(['phnom penh, siem reap', 'siem reap,phnom penh', 'phnom penh; siem reap', 'phnom penh | siem reap', 'ភ្នំពេញ, សៀមរាប', 'phnom penh, សៀមរាប', 'phnom penh\nsiem reap'])('finds each place for %j, in text order', (query) => {
    expect(found(query)).toEqual(['ភ្នំពេញ', 'សៀមរាប', 'ភ្នំពេញ']);
  });

  it('gives the same places as the separate searches', () => {
    const separate = [...findMatches(TEXT, 'phnom penh'), ...findMatches(TEXT, 'siem reap')].sort((a, b) => a.start - b.start);
    expect(findMatches(TEXT, 'phnom penh, siem reap')).toEqual(separate);
  });

  it('ignores empty parts and repeats', () => {
    for (const query of ['phnom penh,', ', phnom penh', 'phnom penh,, ', 'phnom penh, phnom penh']) expect(found(query), query).toEqual(['ភ្នំពេញ', 'ភ្នំពេញ']);
    for (const query of [',', ' , ; ', '']) expect(found(query), query).toEqual([]);
  });

  it('still finds the others when one is missing', () => {
    expect(found('battambang, siem reap')).toEqual(['សៀមរាប']);
  });

  it('keeps a number with a comma whole', () => {
    expect(found('1,500')).toEqual(['1,500']);
  });

  it('keeps a spelling of your own whole, commas included', () => {
    expect(findMatches(TEXT, 'Angkor, City', { knownSpellings: { 'Angkor, City': 'សៀមរាប' } }).map((m) => m.text)).toEqual(['សៀមរាប']);
  });

  it('never returns overlapping places', () => {
    const hits = findMatches(TEXT, 'phnom, phnom penh, penh');
    for (let i = 1; i < hits.length; i++) expect(hits[i]!.start).toBeGreaterThanOrEqual(hits[i - 1]!.end);
  });

  it('works across the pages of a document', () => {
    expect(searchDocument(['ទៅសៀមរាប', 'នៅភ្នំពេញ'], 'phnom penh, siem reap').map((h) => h.page)).toEqual([0, 1]);
  });
});
