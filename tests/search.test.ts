import { describe, expect, it } from 'vitest';
import {
  createKhmerSearch,
  parseKhmerSyllables,
  toPhonetic,
  toSkeleton,
} from '../src/search.js';

describe('Khmer phonology & phonetic conversion', () => {
  it('models 2-series register phonology and sonorant inheritance', () => {
    // ថ (Series 1) + ្ម (sonorant) inherits Series 1 -> ី becomes 'ei' (thmei)
    expect(toPhonetic('ថ្មី')).toBe('thmei');
    // ព (Series 2) + ្រ (sonorant) inherits Series 2 -> ៃ becomes 'ei' (prei)
    expect(toPhonetic('ព្រៃ')).toBe('prei');
    // ស (Series 1) + ្ត (Series 1 obstruent) -> ី becomes 'ei' (sdei)
    expect(toPhonetic('សួស្តី')).toBe('suosdei');
    // ជ (Series 2) + ្រ (sonorant) -> ូ becomes 'u' (chruk)
    expect(toPhonetic('ជ្រូក')).toBe('chruk');
    // ផ (Series 1) + ្ទ (Series 2 obstruent) -> ទ dominates! ះ becomes 'eah' (phteah)
    expect(toPhonetic('ផ្ទះ')).toBe('phteah');
  });

  it('handles register shifters ៉ and ៊', () => {
    // ប៉ (ប shifted to p + Series 1) vs ប
    expect(toPhonetic('ប៉ា')).toBe('pa');
    expect(toPhonetic('បា')).toBe('ba');
    // ស៊ូ (ស shifted to Series 2 by ៊) vs សា (Series 1)
    const sylSu = parseKhmerSyllables('ស៊ូ');
    expect(sylSu[0]?.register).toBe(2);
    expect(toPhonetic('ស៊ូ')).toBe('su');
  });

  it('handles final consonant shifts and silent Toandakhiat ៍', () => {
    expect(toPhonetic('រាប')).toBe('reap'); // -ប -> p
    expect(toPhonetic('សាច់')).toBe('sach'); // -ច់ -> ch
    expect(toPhonetic('ពោធិ៍សាត់')).toBe('posat'); // ធិ៍ silent, -ត់ -> t
    expect(toPhonetic('សិស្ស')).toBe('seh'); // -ស -> h
    expect(toPhonetic('ភ្នំពេញ')).toBe('phnompenh'); // ំ -> om in Series 2, -ញ -> nh
  });

  it('normalizes informal Khmerglish variants into the same phonetic space', () => {
    expect(toPhonetic('sursdey')).toBe('suosdei');
    expect(toPhonetic('soursdey')).toBe('suosdei');
    expect(toPhonetic('thmey')).toBe('thmei');
    expect(toPhonetic('prey veng')).toBe('prei veng');
    expect(toPhonetic('bay chrouk')).toBe('bai chruk');
    expect(toPhonetic('srolany')).toBe('srolanh');
    expect(toPhonetic('loy')).toBe('loi');
  });

  it('generates consistent phonetic skeletons via toSkeleton', () => {
    expect(toSkeleton(toPhonetic('សួស្តី'))).toBe('ssd');
    expect(toSkeleton(toPhonetic('sursdey'))).toBe('ssd');
    expect(toSkeleton(toPhonetic('soursdey'))).toBe('ssd');
    expect(toSkeleton(toPhonetic('pnom pen'))).toBe('pnm pn');
    expect(toSkeleton(toPhonetic('phnom penh'))).toBe('pnm pn');
    expect(toSkeleton(toPhonetic('អរគុណ'))).toBe('akn');
    expect(toSkeleton(toPhonetic('orkun'))).toBe('akn');
    expect(toSkeleton(toPhonetic('សស្ស'))).toBe('sh');
    expect(toSkeleton(toPhonetic('សិស្ស'))).toBe('sh');
  });
});

describe('createKhmerSearch — Definition of Done queries', () => {
  const dataset = [
    { id: 1, km: 'សួស្តី', en: 'Hello', category: 'greeting' },
    { id: 2, km: 'ភ្នំពេញ', en: 'Phnom Penh', category: 'city' },
    { id: 3, km: 'សៀមរាប', en: 'Siem Reap', category: 'city' },
    { id: 4, km: 'ព្រៃវែង', en: 'Prey Veng', category: 'city' },
    { id: 5, km: 'កំពង់ចាម', en: 'Kampong Cham', category: 'city' },
    { id: 6, km: 'ផ្សារថ្មី', en: 'Central Market', category: 'place' },
    { id: 7, km: 'អរគុណ', en: 'Thank you', category: 'greeting' },
    { id: 8, km: 'បាយសាច់ជ្រូក', en: 'Pork and rice', category: 'food' },
    { id: 9, km: 'ចម្រៀងខ្មែរ', en: 'Khmer song', category: 'culture' },
    { id: 10, km: 'សិស្សសាលា', en: 'School student', category: 'education' },
    // Distractors to prove ranking isn't trivial
    { id: 11, km: 'សាលា', en: 'School', category: 'place' },
    { id: 12, km: 'កំពត', en: 'Kampot', category: 'city' },
    { id: 13, km: 'បាត់ដំបង', en: 'Battambang', category: 'city' },
    { id: 14, km: 'ព្រះសីហនុ', en: 'Sihanoukville', category: 'city' },
    { id: 15, km: 'នំបញ្ចុក', en: 'Khmer noodles', category: 'food' },
    { id: 16, km: 'ទឹកកក', en: 'Ice', category: 'food' },
  ];

  // Search strictly over the Khmer field so English labels never assist Khmerglish matching!
  const engine = createKhmerSearch(dataset, {
    keys: ['km'],
    threshold: 0.45,
    limit: 5,
  });

  const expectedMatches: Array<[string, string]> = [
    ['sursdey', 'សួស្តី'],
    ['soursdey', 'សួស្តី'],
    ['phnom penh', 'ភ្នំពេញ'],
    ['pnom pen', 'ភ្នំពេញ'],
    ['siem reap', 'សៀមរាប'],
    ['prey veng', 'ព្រៃវែង'],
    ['kampong cham', 'កំពង់ចាម'],
    ['កំពងចាម', 'កំពង់ចាម'],
    ['phsar thmey', 'ផ្សារថ្មី'],
    ['orkun', 'អរគុណ'],
    ['bay chrouk', 'បាយសាច់ជ្រូក'],
    ['ចំរៀង', 'ចម្រៀងខ្មែរ'],
    ['សស្ស', 'សិស្សសាលា'],
  ];

  for (const [query, expectedKm] of expectedMatches) {
    it(`returns "${expectedKm}" as top match for "${query}"`, () => {
      const results = engine.search(query);
      expect(results.length).toBeGreaterThan(0);
      expect(results[0]?.item.km).toBe(expectedKm);
    });
  }

  it('supports string[] arrays without keys option and weighted multi-field objects', () => {
    const plainSearch = createKhmerSearch(['សួស្តី', 'អរគុណ', 'ភ្នំពេញ']);
    expect(plainSearch.search('sursdey')[0]?.item).toBe('សួស្តី');

    const weighted = createKhmerSearch(dataset, {
      keys: [
        { name: 'km', weight: 2 },
        { name: 'category', weight: 1 },
      ],
    });
    const foodResults = weighted.search('food');
    expect(foodResults.length).toBeGreaterThanOrEqual(3);
    expect(foodResults[0]?.matchedField).toBe('category');
  });

  it('ranks a good match on a high-weight field above an exact match on a low-weight one', () => {
    const shops = [
      { name: 'ហាងកាហ្វេ', type: 'phsar' }, // exact match on the minor field
      { name: 'ផ្សារកណ្ដាល', type: 'market' }, // strong match on the main field
    ];
    const index = createKhmerSearch(shops, { keys: [{ name: 'name', weight: 3 }, 'type'] });
    const results = index.search('phsar');
    expect(results.map((r) => r.matchedField)).toEqual(['name', 'type']);
    expect(results[0]?.item.name).toBe('ផ្សារកណ្ដាល');
  });

  it('rejects non-positive key weights', () => {
    expect(() => createKhmerSearch([], { keys: [{ name: 'a', weight: 0 }] })).toThrow(RangeError);
    expect(() => createKhmerSearch([], { keys: [{ name: 'a', weight: -1 }] })).toThrow(RangeError);
  });

  it('supports dynamic add() and remove()', () => {
    const dyn = createKhmerSearch([{ km: 'សួស្តី' }], { keys: ['km'] });
    expect(dyn.size()).toBe(1);
    dyn.add({ km: 'អរគុណ' });
    expect(dyn.size()).toBe(2);
    expect(dyn.search('orkun')[0]?.item.km).toBe('អរគុណ');
    const removed = dyn.remove((item) => item.km === 'អរគុណ');
    expect(removed).toBe(1);
    expect(dyn.size()).toBe(1);
  });
});

// Timing lives in bench/search.bench.ts (`npm run bench`) so CI speed can't fail the suite.
describe('large dataset (10,000 records)', () => {
  it('still finds the right records when the seed words repeat many times', () => {
    const seeds = [
      'សួស្តី',
      'ភ្នំពេញ',
      'សៀមរាប',
      'ព្រៃវែង',
      'កំពង់ចាម',
      'ផ្សារថ្មី',
      'អរគុណ',
      'បាយសាច់ជ្រូក',
      'ចម្រៀងខ្មែរ',
      'សិស្សសាលា',
      'បាត់ដំបង',
      'កំពត',
      'តាកែវ',
      'ព្រះសីហនុ',
      'កោះកុង',
      'នំបញ្ចុក',
      'សម្លម្ជូរ',
      'ការងារ',
      'សាកលវិទ្យាល័យ',
      'មន្ទីរពេទ្យ',
    ];

    const largeDataset = Array.from({ length: 10_000 }, (_, i) => ({
      id: i,
      title: `${seeds[i % seeds.length]!} ${i}`,
    }));

    const index = createKhmerSearch(largeDataset, {
      keys: ['title'],
      threshold: 0.45,
      limit: 20,
    });

    const cases: [string, string][] = [
      ['sursdey', 'សួស្តី'],
      ['pnom pen', 'ភ្នំពេញ'],
      ['bay chrouk', 'បាយសាច់ជ្រូក'],
      ['កំពងចាម', 'កំពង់ចាម'],
      ['សស្ស', 'សិស្សសាលា'],
    ];

    for (const [query, expected] of cases) {
      const res = index.search(query);
      expect(res.length).toBeGreaterThan(0);
      expect(res[0]!.item.title.startsWith(expected)).toBe(true);
    }
  });
});

describe('regressions', () => {
  it('starts a new syllable after ំ / ះ instead of swallowing the next consonant', () => {
    // ប must survive as the onset of បង (it used to be swallowed as a coda of ដំ).
    // The vowel before ង follows the existing inherent-vowel rounding rule.
    expect(toPhonetic('បាត់ដំបង')).toBe('batdambong');
    expect(toPhonetic('កំពង់')).toBe('kampong');
    expect(toPhonetic('ព្រះសីហនុ').startsWith('preahsei')).toBe(true);
  });

  it('reads misordered coeng-ro the same as the canonical order', () => {
    expect(toPhonetic('ស្រ្តី')).toBe(toPhonetic('ស្ត្រី'));
  });

  it('maps independent vowel ឩ to u', () => {
    expect(toPhonetic('ឩ')).toBe('u');
  });

  it('splits syllables at a mid-word subscript', () => {
    expect(parseKhmerSyllables('នំបញ្ចុក').map((x) => x.phonetic)).toEqual(['nom', 'banh', 'chok']);
    expect(parseKhmerSyllables('កញ្ញា').map((x) => x.raw)).toEqual(['កញ', '្ញា']);
  });

  it('reads a lone Latin "c" as k but keeps "ch"', () => {
    expect(toPhonetic('calmette')).toBe(toPhonetic('kalmette'));
    expect(toPhonetic('cambodia')).toBe('kambodia');
    expect(toPhonetic('chok')).toBe('chok');
  });

  it('finds words inside full Khmer sentences', () => {
    const sentences = [
      'យើងបានទៅលេងប្រាសាទអង្គរវត្ត ហើយញ៉ាំនំបញ្ចុកនៅផ្សារចាស់។',
      'មន្ទីរពេទ្យកាល់ម៉ែតនឹងបើកផ្នែកថ្មីសម្រាប់កុមារ។',
    ];
    const index = createKhmerSearch(sentences);
    expect(index.search('num banh chok', { threshold: 0.3 })[0]?.refIndex).toBe(0);
    expect(index.search('calmette', { threshold: 0.3 })[0]?.refIndex).toBe(1);
  });

  it('splits before nasal subscript clusters (មេ|គង្គ, តា|កណ|ដាល)', () => {
    expect(parseKhmerSyllables('មេគង្គ').map((x) => x.phonetic)).toEqual(['me', 'kong']);
    expect(parseKhmerSyllables('តាកណ្ដាល').map((x) => x.phonetic)).toEqual(['ta', 'kan', 'dal']);
  });

  it('starts a new syllable at ្រ or ្ល after a vowel (ជា|ប្រ|ទេស)', () => {
    expect(parseKhmerSyllables('ជាប្រទេស').map((x) => x.raw)).toEqual(['ជា', 'ប្រ', 'ទេស']);
    expect(parseKhmerSyllables('ពាក្យថា').map((x) => x.raw)).toEqual(['ពាក្យ', 'ថា']);
  });
});


describe('list search returns only what matches', () => {
  const list = ['ភ្នំពេញ', 'សៀមរាប', 'បាយសាច់ជ្រូក', 'កំពង់ចាម', 'កំពង់ធំ', 'អង្គរវត្ត', 'អង្ករ', 'សម្រាប់', 'ម៉ូតូ', 'កោះកុង'];
  const index = createKhmerSearch(list);
  const items = (q: string) => index.search(q).map((r) => r.item);

  it('returns nothing for unrelated words', () => {
    for (const q of ['samsung', 'facebook', 'london', 'pizza', 'hamburger']) expect(items(q)).toEqual([]);
  });

  it('leaves out records that share only part of the query', () => {
    expect(items('kompong cham')).toEqual(['កំពង់ចាម']);
    expect(items('pnom pen')).toEqual(['ភ្នំពេញ']);
  });

  it('puts the known spelling above a word that sounds the same', () => {
    expect(items('angkor')[0]).toBe('អង្គរវត្ត'); // not អង្ករ (rice)
    expect(items('seam reap')[0]).toBe('សៀមរាប'); // not សម្រាប់ (for)
  });

  it('takes a second, looser look when nothing is close', () => {
    expect(items('moto')).toEqual(['ម៉ូតូ']);
  });

  it('reads j as ch and a final s as h', () => {
    expect(items('kampong jam')).toEqual(['កំពង់ចាម']);
    expect(items('kos kong')).toEqual(['កោះកុង']);
  });
});

describe('list search while typing, and with extra words', () => {
  const km = createKhmerSearch(['ភ្នំពេញ', 'សៀមរាប', 'បាត់ដំបង', 'កំពត', 'ផ្សារថ្មី', 'ម៉ូតូ', 'ទូរស័ព្ទ']);
  const en = createKhmerSearch(['Phnom Penh Hotel', 'Central Market', 'Restaurant', 'Coffee House']);
  const items = (index: typeof km, q: string) => index.search(q).map((r) => r.item);

  it('finds a word from its first two letters', () => {
    expect(items(km, 'ph')).toEqual(['ភ្នំពេញ', 'ផ្សារថ្មី']);
    expect(items(km, 'si')).toEqual(['សៀមរាប']);
  });

  it('does not read the last typed letter as the end of the word', () => {
    expect(items(km, 'tur')).toEqual(['ទូរស័ព្ទ']); // "tur" alone reads tuo
  });

  it('leaves out a word no record has, with a worse score', () => {
    for (const q of ['phnom penh city', 'hotel phnom penh', 'pnom pen shop']) expect(items(km, q)).toEqual(['ភ្នំពេញ']);
    expect(items(km, 'moto city')).toEqual(['ម៉ូតូ']);
    expect(items(en, 'central hotel').sort()).toEqual(['Central Market', 'Phnom Penh Hotel']);
    expect(km.search('phnom penh city')[0]!.score).toBeGreaterThan(km.search('phnom penh')[0]!.score);
  });

  it('highlights the part that matched', () => {
    const [hit] = km.search('phnom penh city');
    expect(hit!.ranges.map((r) => hit!.item.slice(r.start, r.end))).toEqual(['ភ្នំពេញ']);
  });

  it('keeps full matches only when a record has every word', () => {
    expect(items(en, 'phnom penh hotel')).toEqual(['Phnom Penh Hotel']);
  });

  it('respects the threshold and does not match mostly unrelated queries', () => {
    expect(km.search('phnom penh city', { threshold: 0.05 })).toEqual([]);
    expect(items(km, 'good morning teacher')).toEqual([]);
    expect(items(km, 'best cheap pizza phnom')).toEqual([]);
  });
});
