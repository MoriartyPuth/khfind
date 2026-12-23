import { describe, expect, it } from 'vitest';
import { findMatches, toPhonetic } from '../src/index.js';

const found = (text: string, query: string): string[] =>
  findMatches(text, query, { knownSpellings: false }).map((m) => m.text);

// Khmer has no spaces, so the letters before a word can make a plain left-to-right split
// start in the wrong place. Known spellings are off: this has to work for any word.
describe('words are found whatever is written before them', () => {
  const cases: [string, string, string][] = [
    ['ខែមករាឆ្នាំ', 'mokrea', 'មករា'],
    ['ផ្ទៃក្រឡាសរុប', 'sarup', 'សរុប'],
    ['អត្រាមរណភាពទារក', 'mornapheap', 'មរណភាព'],
    ['ទូលាយជាកងពលធំ', 'kongpol', 'កងពល'],
    ['មានការហូរចូលមក', 'hur', 'ហូរ'],
    ['ដែលគួរឱ្យចង់ដឹង', 'kuor', 'គួរ'],
    ['អ្នកនយោបាយ', 'nayobay', 'នយោបាយ'],
    ['ជនជាតិជាអ្នកការទូតជាន់ខ្ពស់', 'nok kar tout', 'អ្នកការទូត'],
  ];
  for (const [text, query, word] of cases) {
    it(`${query} in ${text}`, () => expect(found(text, query)).toEqual([word]));
  }

  it('finds a word by its own sound after many different words', () => {
    const words = ['សរុប', 'មករា', 'នគរ', 'របរ', 'សន្តិភាព', 'សៀវភៅ', 'កម្ពុជា', 'ប្រទេស', 'មធ្យម', 'រដ្ឋាករ', 'តម្លៃ'];
    const before = ['', 'ការ', 'នៃ', 'ពួក', 'ជា', 'ក្នុង', 'នៅ', 'លោក', 'ដ៏'];
    const missed: string[] = [];
    for (const w of words) for (const b of before) if (!found(b + w, toPhonetic(w)).some((m) => m.endsWith(w))) missed.push(b + '|' + w);
    expect(missed).toEqual([]);
  });
});
