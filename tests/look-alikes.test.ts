import { describe, expect, it } from 'vitest';
import { createKhmerSearch, findMatches, highlight, normalizeKhmer, searchDocument } from '../src/index.js';

// Under another letter, ដ and ត look the same, and people type either one.
const DA = '\u17d2\u178a';
const TA = '\u17d2\u178f';
const WORDS = 'កណ្ដាល ស្ដាប់ ក្ដៅ ម្ដង ស្ដាំ ម្ដាយ ស្ដី សម្ដេច ស្ដេច ឧត្ដរ បណ្ដាញ ផ្ដល់ បន្ដិច សន្ដិភាព ខេត្ដ ប្រវត្ដិ អន្ដរជាតិ សម្ដែង កញ្ចក់ផ្ដៅ'.split(' ');
const pairs = WORDS.map((w) => [w.replaceAll(TA, DA), w.replaceAll(DA, TA)] as const);
const both = pairs.flatMap(([da, ta]) => [[da, ta], [ta, da], [da, da], [ta, ta]] as const);

describe('subscript ដ and ត count as the same letter', () => {
  it.each(both)('text: %s finds %s', (typed, written) => {
    for (const text of [written, `នៅ${written}ប៉ាបនេះ`, `ជា${written}សង្ឃ។ ថ្មី`]) {
      const [match, ...rest] = findMatches(text, typed);
      expect(match).toMatchObject({ text: written, score: 0, start: text.indexOf(written) });
      expect(rest).toEqual([]);
    }
  });

  it.each(both)('list: %s finds %s', (typed, written) => {
    const [first] = createKhmerSearch(['ភ្នំពេញ', 'ស្ដុក', written, 'តាកែវ']).search(typed);
    expect(first).toMatchObject({ item: written, score: 0, ranges: [{ start: 0, end: written.length }] });
    expect(createKhmerSearch(['ភ្នំពេញ', `ផ្លូវ${written}ថ្មី`]).search(typed)[0]?.score).toBeLessThan(0.12);
  });

  it('keeps positions exact and never rewrites the text', () => {
    const text = 'ជាសម្ដេច\u200Bប៉ាប ឬសម្\u200Bតេច';
    const matches = findMatches(text, 'សម្តេច');
    expect(matches.map((m) => m.text)).toEqual(['សម្ដេច', 'សម្\u200Bតេច']);
    expect(highlight(text, matches)).toBe('ជា<mark>សម្ដេច</mark>\u200Bប៉ាប ឬ<mark>សម្\u200Bតេច</mark>');
    expect(normalizeKhmer('សម្ដេច')).toBe('សម្ដេច');
    expect(searchDocument(['សម្ដេច'], 'សម្តេច')[0]?.passage.text).toBe('សម្ដេច');
  });

  it('works for known spellings you add in either form', () => {
    for (const [form, written] of [['ហាងម្ដាយ', 'ហាងម្តាយ'], ['ហាងម្តាយ', 'ហាងម្ដាយ']] as const) {
      const knownSpellings = { 'mum shop': form };
      expect(findMatches(`ទៅ${written}`, 'mum shop', { knownSpellings })[0]?.text).toBe(written);
      expect(createKhmerSearch([written, 'ផ្សារ'], { knownSpellings }).search('mum shop')[0]).toMatchObject({ item: written, score: 0 });
    }
  });

  it('still tells the full letters ដ and ត apart', () => {
    expect(findMatches('តី', 'ដី').some((m) => m.score === 0)).toBe(false);
    expect(createKhmerSearch(['តៃ', 'ដៃ']).search('ដៃ')[0]?.item).toBe('ដៃ');
  });
});
