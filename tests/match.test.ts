import { describe, expect, it } from 'vitest';
import { checkExtractedKhmer, searchDocument, searchDocuments } from '../src/document.js';
import { findMatches, highlight } from '../src/match.js';
import { createKhmerSearch } from '../src/search.js';
import { knownSpellingsFor } from '../src/spellings.js';

describe('findMatches', () => {
  it('finds a Khmerglish query inside a Khmer sentence, with original positions', () => {
    const text = 'ខ្ញុំចង់ទៅភ្នំពេញនៅថ្ងៃស្អែក។';
    const [m] = findMatches(text, 'pnom pen');
    expect(m?.text).toBe('ភ្នំពេញ');
    expect(text.slice(m!.start, m!.end)).toBe('ភ្នំពេញ');
  });

  it('maps matches back through messy original text (split vowel + zero-width space)', () => {
    const text = 'ទៅ កេា​ះកុង ថ្ងៃនេះ';
    const [m] = findMatches(text, 'koh kong');
    expect(m?.text).toBe('កេា​ះកុង');
  });

  it('finds English and Khmer mentions in mixed text, in reading order', () => {
    const text = 'I visited Phnom Penh. ខ្ញុំរស់នៅភ្នំពេញ។';
    expect(findMatches(text, 'phnom penh').map((m) => m.text)).toEqual(['Phnom Penh', 'ភ្នំពេញ']);
  });

  it('does not match across a sentence break', () => {
    expect(findMatches('ភ្នំ។ ពេញ', 'phnompenh')).toEqual([]);
  });

  it('returns nothing for empty input', () => {
    expect(findMatches('', 'x')).toEqual([]);
    expect(findMatches('ភ្នំពេញ', '  ')).toEqual([]);
  });
});

describe('highlight', () => {
  it('wraps ranges and escapes HTML', () => {
    expect(highlight('a <b> c', [{ start: 2, end: 5 }])).toBe('a <mark>&lt;b&gt;</mark> c');
  });

  it('merges overlapping ranges and supports custom markers', () => {
    expect(highlight('abcdef', [{ start: 1, end: 3 }, { start: 2, end: 4 }], { open: '[', close: ']', escapeHtml: false })).toBe('a[bcd]ef');
  });
});

describe('createKhmerSearch ranges', () => {
  const index = createKhmerSearch(
    [
      { km: 'ភ្នំពេញ', en: 'Phnom Penh' },
      { km: 'បាយសាច់ជ្រូក', en: 'Pork and rice' },
    ],
    { keys: [{ name: 'km', weight: 2 }, 'en'] },
  );

  it('highlights only the part of a word that matched', () => {
    const [top] = index.search('phnom');
    expect(top?.item.km).toBe('ភ្នំពេញ');
    expect(highlight(top!.item.km, top!.ranges)).toBe('<mark>ភ្នំ</mark>ពេញ');
  });

  it('highlights each word of a multi-word query', () => {
    const [top] = index.search('bay chrouk');
    expect(highlight(top!.item.km, top!.ranges)).toBe('<mark>បាយ</mark>សាច់<mark>ជ្រូក</mark>');
  });

  it('gives string datasets ranges too', () => {
    const [top] = createKhmerSearch(['សួស្តី', 'អរគុណ']).search('sursdey');
    expect(top?.ranges).toEqual([{ start: 0, end: 6 }]);
  });
});

describe('searchDocument', () => {
  const pages = [
    'ដំណើរទៅខេត្តសៀមរាប។ យើងបានទៅលេងប្រាសាទអង្គរវត្ត។',
    'មន្ទីរពេទ្យកាល់ម៉ែតនៅរាជធានីភ្នំពេញ។\nCalmette Hospital is in Phnom Penh.',
  ];

  it('returns page, position and the sentence around each hit', () => {
    const hits = searchDocument(pages, 'calmette');
    expect(hits.map((h) => h.page)).toEqual([1, 1]);
    const [first] = hits;
    expect(first?.passage.text).toBe('មន្ទីរពេទ្យកាល់ម៉ែតនៅរាជធានីភ្នំពេញ។');
    expect(highlight(first!.passage.text, [first!.passage.hit])).toContain('<mark>កាល់ម៉ែត</mark>');
  });

  it('accepts a single string and can sort by score', () => {
    const hits = searchDocument(pages.join('\n'), 'angkor wat', { sort: 'score' });
    expect(hits[0]?.text).toBe('អង្គរវត្ត');
  });

  it('cuts long passages around the hit', () => {
    const long = 'ក'.repeat(500) + ' ភ្នំពេញ ' + 'ក'.repeat(500);
    const [hit] = searchDocument(long, 'phnom penh', { maxPassageLength: 60 });
    expect(hit?.passage.text.length).toBeLessThanOrEqual(60);
    expect(hit?.passage.truncatedStart && hit.passage.truncatedEnd).toBe(true);
    expect(hit!.passage.text.slice(hit!.passage.hit.start, hit!.passage.hit.end)).toBe('ភ្នំពេញ');
  });
});

describe('checkExtractedKhmer', () => {
  const good = 'កាលពីសប្តាហ៍មុន ខ្ញុំបានធ្វើដំណើរទៅខេត្តសៀមរាបជាមួយគ្រួសារ។ យើងបានទៅលេងប្រាសាទអង្គរវត្ត និងប្រាសាទបាយ័ន។ មន្ទីរពេទ្យកាល់ម៉ែតនឹងបើកផ្នែកថ្មី។';

  it('accepts normal Khmer', () => expect(checkExtractedKhmer(good)).toBe('khmer'));
  it('reports text with no Khmer (e.g. legacy Limon fonts)', () => expect(checkExtractedKhmer('kñúM eTAPñMeBj')).toBe('no-khmer'));
  it('flags vowels stored before their consonants', () => expect(checkExtractedKhmer('េខត្ត េសៀមរាប '.repeat(20))).toBe('suspect'));
  it('flags text whose vowel signs and subscripts went missing', () => {
    expect(checkExtractedKhmer('កាលពសបាហមន ខបានធដណរខតសមរាបជាមយគសារ។ យងបានលងបាសាទអងរវត នងបាសាទបាយន។ មនរពទយកាលមតនងបកផនកថម។')).toBe('suspect');
  });
});

describe('searchDocuments', () => {
  const docs = [
    { name: 'trip.txt', pages: 'យើងបានទៅលេងប្រាសាទអង្គរវត្ត។ ក្រោយមកយើងត្រឡប់ទៅភ្នំពេញវិញ។' },
    { name: 'notice.pdf', pages: ['ទំព័រទីមួយ។', 'មន្ទីរពេទ្យនៅរាជធានីភ្នំពេញ។'] },
    { name: 'empty', pages: '' },
  ];

  it('tags each hit with its document, in document order', () => {
    const hits = searchDocuments(docs, 'phnom penh');
    expect(hits.map((h) => [h.document.name, h.documentIndex, h.page])).toEqual([
      ['trip.txt', 0, 0],
      ['notice.pdf', 1, 1],
    ]);
  });

  it('respects per-document and overall limits', () => {
    expect(searchDocuments(docs, 'phnom penh', { limit: 1 })).toHaveLength(1);
    expect(searchDocuments([{ pages: 'ភ្នំពេញ។ ភ្នំពេញ។ ភ្នំពេញ។' }], 'phnom penh', { limitPerDocument: 2 })).toHaveLength(2);
  });
});

describe('very long queries', () => {
  const headline = 'សម្តេចធិបតីអញ្ជើញសម្ពោធដាក់ឱ្យប្រើប្រាស់ផ្លូវជាតិលេខ៥ ពីរាជធានីភ្នំពេញទៅខេត្តបន្ទាយមានជ័យ';
  const text = `${headline}\nខេត្តសៀមរាប\n`.repeat(100);

  it('finds a whole headline', () => {
    expect(findMatches(text, headline)).toHaveLength(100);
  });

  it('finds pasted text of any length by its spelling, without hanging', () => {
    const oneLine = text.replace(/\n/g, ' ');
    const page = oneLine.slice(0, 4000).trim();
    const started = performance.now();
    expect(findMatches(oneLine, page)[0]).toMatchObject({ start: 0, end: page.length, score: 0 });
    findMatches(text, 'ក'.repeat(200));
    findMatches(text, 'phnom penh '.repeat(500));
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('pasted paragraphs', () => {
  const Z = '\u200B';
  // Facebook-style text: words separated by zero-width spaces.
  const fb = ['ថ្ងៃនេះ', 'ខ្ញុំ', 'បាន', 'ទៅ', 'ញ៉ាំ', 'បាយ', 'ជាមួយ', 'មិត្តភក្តិ', 'នៅ', 'ផ្សារ', 'ថ្មី', '។'].join(Z);
  const tg = 'ខ្ញុំចង់កក់បន្ទប់សណ្ឋាគារនៅសៀមរាប ថ្ងៃទី៣ ដល់ថ្ងៃទី៥ ខែមករា។';
  const news = 'ការប្រឡងនឹងប្រព្រឹត្តទៅនៅថ្ងៃទី២៥ ខែធ្នូ។ លោករដ្ឋមន្ត្រីបានអំពាវនាវឱ្យសិស្សានុសិស្សត្រៀមខ្លួន។';
  const texts = (t: string, q: string, o = {}) => findMatches(t, q, o).map((m) => m.text.replaceAll(Z, ''));

  it('searches across zero-width spaces and keeps them in the highlight', () => {
    expect(texts(fb, 'phsar thmey')).toEqual(['ផ្សារថ្មី']);
  });

  it('never cuts a letter cluster in half', () => {
    expect(texts(fb, 'mitpheak', { threshold: 0.16 })).toEqual(['មិត្តភក្តិ']);
  });

  it('finds words whose first consonant was read as the end of the previous word', () => {
    // ខែមករា is parsed ខែម|ក|រា; the search also tries ខែ|មករា
    // (scores 0.155, so it needs a looser cut-off than the default)
    expect(texts(tg, 'makara', { threshold: 0.16 })).toEqual(['មករា']);
  });

  it('keeps short Khmer queries strict', () => {
    expect(texts(news + fb, 'ធ្នូ')).toEqual(['ធ្នូ']);
    expect(texts(news, 'kep')).toEqual([]);
  });

  it('accepts a typed final s for the h sound of ស', () => {
    expect(texts(news, 'sisanusis')).toEqual(['សិស្សានុសិស្ស']);
  });
});

describe('sound-alike words are not matched', () => {
  const texts = (t: string, q: string) => findMatches(t, q).map((m) => m.text);

  it('needs the vowels to match too, not just the consonants', () => {
    // សម្រាប់ (samrap) shares s-m-r-p with Siem Reap
    expect(texts('សម្រាប់អ្នកទេសចរនៅសៀមរាប។', 'siem reap')).toEqual(['សៀមរាប']);
  });

  it('treats a starting r as a real consonant', () => {
    expect(texts('នៅក្នុងទីក្រុង។', 'krong')).toEqual(['ក្រុង']);
  });

  it('holds Khmer-script queries to their spelling', () => {
    // ខិត sounds like ខេត្ត but is spelled differently
    expect(texts('គាត់ខិតខំនៅខេត្តកំពត។', 'ខេត្ត')).toEqual(['ខេត្ត']);
  });

  it('still forgives small spelling slips in Khmer queries', () => {
    expect(texts('ខេត្តកំពង់ចាម។', 'កំពងចាម')).toEqual(['កំពង់ចាម']);
  });

  it('reads a consonant before ង្គ, ញ្ច, ណ្ដ or ន្ត as the start of a syllable', () => {
    expect(texts('ទន្លេមេគង្គ។', 'mekong')).toEqual(['មេគង្គ']);
  });
});

describe('missed patterns', () => {
  const texts = (t: string, q: string, o = {}) => findMatches(t, q, o).map((m) => m.text);

  it('reads a final b as p and "ay" as close to e', () => {
    expect(texts('នៅបឹងទន្លេសាប។', 'tonlay sab')).toEqual(['ទន្លេសាប']);
    expect(texts('នៅបឹងទន្លេសាប។', 'tonle sab', { knownSpellings: false })).toEqual(['ទន្លេសាប']);
  });

  it('finds words after របស់ and ឱ្យ', () => {
    expect(texts('ទេសចរណ៍របស់ប្រទេសកម្ពុជា។', 'prates')).toEqual(['ប្រទេស']);
    expect(texts('ធ្វើឱ្យប្រទេសនេះ។', 'prates')).toEqual(['ប្រទេស']);
  });

  it('finds words ending in a doubled consonant', () => {
    expect(texts('ផលិតផលកសិកម្មចម្បង។', 'kasekam')).toEqual(['កសិកម្ម']);
  });
});

describe('known spellings', () => {
  const texts = (t: string, q: string, o = {}) => findMatches(t, q, o).map((m) => m.text);

  it('finds names whose romanisation is far from their Khmer sound', () => {
    expect(texts('យើងឡើងភ្នំបូកគោ។', 'bokor')).toEqual(['បូកគោ']);
    expect(texts('ព្រះរាជាណាចក្រកម្ពុជា។', 'cambodia')).toEqual(['កម្ពុជា']);
  });

  it('ranks the intended spelling above an exact-sounding word', () => {
    // ខិត sounds exactly like ខេត្ត ("khet"); the known spelling wins.
    const hits = findMatches('គាត់ខិតខំធ្វើការនៅខេត្តកំពត។', 'khet');
    const best = [...hits].sort((a, b) => a.score - b.score)[0];
    expect(best?.text).toBe('ខេត្ត');
  });

  it('accepts your own spellings and can be switched off', () => {
    const text = 'ខ្ញុំទៅផ្សារលឃីម៉ល។';
    expect(texts(text, 'lucky mall', { knownSpellings: { 'lucky mall': 'លឃីម៉ល' } })).toEqual(['លឃីម៉ល']);
    expect(texts('យើងឡើងភ្នំបូកគោ។', 'bokor', { knownSpellings: false })).toEqual([]);
  });

  it('accepts close variants of longer names, but not other words', () => {
    expect(knownSpellingsFor('seam reap')).toEqual(['សៀមរាប']);
    expect(knownSpellingsFor('kompong cham')).toEqual(['កំពង់ចាម']);
    expect(knownSpellingsFor('pnom pen')).toEqual(['ភ្នំពេញ']);
    expect(knownSpellingsFor('samrap')).toEqual([]); // សម្រាប់ "for"
    expect(knownSpellingsFor('prasot')).toEqual([]); // ប្រសូត "to be born"
    expect(knownSpellingsFor('seam reap', { 'seam reap': 'ស' })).toEqual(['ស']); // exact entry wins
    expect(texts('សម្រាប់អ្នកទៅសៀមរាប។', 'seam reap')).toEqual(['សៀមរាប']);
  });

  it('knows month names and common words', () => {
    expect(texts('ថ្ងៃទី៥ ខែមករា។', 'makara')).toEqual(['មករា']);
    expect(texts('ក្នុងខែវិច្ឆិកា។', 'vicheka')).toEqual(['វិច្ឆិកា']);
    expect(texts('ជាមួយមិត្តភក្តិ។', 'mitpheak')).toEqual(['មិត្តភក្តិ']);
    expect(texts('កសិករនិងរដ្ឋាភិបាល។', 'kasekor')).toEqual(['កសិករ']);
    expect(texts('កសិករនិងរដ្ឋាភិបាល។', 'rothaphibal')).toEqual(['រដ្ឋាភិបាល']);
  });

  it('works in list search too', () => {
    const index = createKhmerSearch([{ km: 'ភ្នំបូកគោ' }, { km: 'បករណ៍' }], { keys: ['km'] });
    expect(index.search('bokor')[0]?.item.km).toBe('ភ្នំបូកគោ');
  });
});

