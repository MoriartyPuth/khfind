# khmer-fuzzy

Zero-runtime-dependency TypeScript library for **generalized Khmer language processing** and **Khmer Phonetic Fuzzy Search** across Node.js, browsers, Bun, and Deno.

**[Try the live demo →](https://moriartyputh.github.io/khmer-fuzzy/)** Paste Khmer text from Facebook, Telegram, a news site or Word, and find every place a word appears, however it's spelled. Files, web links and photos work too.

## Features

- **Phonological Khmer Fuzzy Search (`createKhmerSearch`)** — Models Khmer's 2-series register phonology (Series A vs Series O consonants, sonorant inheritance in consonant clusters, register shifters `៉` `\u17C9` and `៊` `\u17CA`, final consonant shifts `-ប/-ព/-ភ -> p`, `-ដ/-ត/-ទ -> t`, `-ស -> h`, silent `៍` `\u17CD`, and `ំ`/`ាំ`/`ះ` syllables) alongside Khmerglish Latin normalization. Matching is by sound; a small optional table of known spellings handles exact homophones and romanised names (see *Known spellings*).
- **Find & highlight inside text (`findMatches`, `highlight`)** — Locate every place a word *sounds* like the query in a sentence, page or whole document, with positions in the original text for highlighting. Search results carry `ranges` too.
- **Document search (`searchDocument`, `checkExtractedKhmer`)** — Search page-by-page text from PDF, Word or text files and get the page, position and surrounding sentence of each hit. Warns when a PDF's Khmer text layer is damaged.
- **Unicode Normalization (`normalizeKhmer`, `khmerRatio`, `isKhmer`)** — NFC normalization, zero-width character stripping, split vowel recomposition (`េ+ា -> ោ`, `េ+ី -> ើ`), and collapsed repeated `្` subscripts.
- **Orthographic Syllable Clustering (`splitClusters`)** — Cleanly groups base consonants, coeng subscripts, register shifters, dependent vowels, and signs.
- **Khmer Numbers & Currency (`toKhmerDigits`, `toArabicDigits`, `numberToWords`, `formatRiel`)** — Full number-to-words conversion and Cambodian Riel (`៛`) formatting.
- **Khmer Calendar (`formatKhmerDate`)** — Localized Gregorian dates with weekday names and Khmer digit options.
- **Composable Text Pipeline (`KhmerPipeline`)** — Immutable chaining of built-in and custom transforms.
- **Tree-shakeable ESM + CJS + `.d.ts`** — Zero runtime dependencies; no Node or DOM globals inside `src/`.

---

## Installation

```bash
npm install khmer-fuzzy
```

Or import directly from subpaths for minimal bundle size:

```ts
import { createKhmerSearch, toPhonetic, toSkeleton } from 'khmer-fuzzy/search';
import { normalizeKhmer } from 'khmer-fuzzy/normalizer';
```

---

## Quick Start

```ts
import {
  createKhmerSearch,
  toPhonetic,
  toSkeleton,
  normalizeKhmer,
  splitClusters,
  numberToWords,
  formatRiel,
  formatKhmerDate,
  KhmerPipeline,
} from 'khmer-fuzzy';

const places = [
  { id: 1, name: 'ភ្នំពេញ', type: 'city' },
  { id: 2, name: 'សៀមរាប', type: 'city' },
  { id: 3, name: 'បាយសាច់ជ្រូក', type: 'food' },
  { id: 4, name: 'កំពង់ចាម', type: 'city' },
];

const index = createKhmerSearch(places, {
  keys: [{ name: 'name', weight: 2 }, 'type'],
  threshold: 0.45,
  limit: 10,
});

index.search('pnom pen');     // -> ភ្នំពេញ
index.search('bay chrouk');   // -> បាយសាច់ជ្រូក
index.search('កំពងចាម');      // -> កំពង់ចាម

toPhonetic('សួស្តី');          // -> 'suosdei'
toPhonetic('soursdey');       // -> 'suosdei'
toSkeleton('suosdei');        // -> 'ssd'

normalizeKhmer('ក\u17C1\u17B6\u200Bះ'); // -> 'កោះ'
splitClusters('ភ្នំពេញ');     // -> ['ភ្នំ', 'ពេ', 'ញ']
numberToWords(12500);         // -> 'មួយម៉ឺនពីរពាន់ប្រាំរយ'
formatRiel(4000, { khmerDigits: true }); // -> '៤,០០០ ៛'
formatKhmerDate(new Date('2026-12-08'), { weekday: true });
// -> 'ថ្ងៃអង្គារ ទី៨ ខែធ្នូ ឆ្នាំ២០២៦'
```

---

## Find Words Inside Text and Documents

`findMatches` searches *within* a text and tells you where the query sounds, using positions in your original string, even when that text has zero-width spaces or misordered vowels.

```ts
import { findMatches, highlight } from 'khmer-fuzzy';

const text = 'ខ្ញុំចង់ទៅភ្នំពេញនៅថ្ងៃស្អែក។ I love Phnom Penh.';
const matches = findMatches(text, 'pnom pen');
// [{ start: 10, end: 17, text: 'ភ្នំពេញ', score: 0.0478 }, { start: 37, end: 47, text: 'Phnom Penh', score: 0.0478 }]

highlight(text, matches);
// 'ខ្ញុំចង់ទៅ<mark>ភ្នំពេញ</mark>នៅថ្ងៃស្អែក។ I love <mark>Phnom Penh</mark>.'
```

List search results include the same `ranges` for the field that matched:

```ts
const [top] = index.search('bay chrouk');
highlight(top.item[top.matchedField], top.ranges); // '<mark>បាយ</mark>សាច់<mark>ជ្រូក</mark>'
```

### Searching a PDF, Word or text file

`searchDocument` takes the text of each page and returns every hit with its page and sentence. khmer-fuzzy has no dependencies, so reading the file is up to you. In the browser:

```ts
import { searchDocument, checkExtractedKhmer, highlight } from 'khmer-fuzzy';

// .txt
const pages = [await file.text()];

// .docx — the text lives in word/document.xml (JSZip shown; mammoth also works)
const zip = await JSZip.loadAsync(await file.arrayBuffer());
const xml = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const docxPages = [[...xml.getElementsByTagNameNS(W, 'p')]
  .map((p) => [...p.getElementsByTagNameNS(W, 't')].map((t) => t.textContent).join('')).join('\n')];

// .pdf — one string per page with pdf.js
const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
const pdfPages = [];
for (let n = 1; n <= pdf.numPages; n++) {
  const { items } = await (await pdf.getPage(n)).getTextContent();
  pdfPages.push(items.map((it) => it.str + (it.hasEOL ? '\n' : '')).join(''));
}

if (checkExtractedKhmer(pdfPages.join('')) === 'suspect') {
  console.warn('This PDF stores damaged Khmer text; some words will be missed.');
}

for (const hit of searchDocument(pdfPages, 'phnom penh')) {
  console.log(`Page ${hit.page + 1}:`, highlight(hit.passage.text, [hit.passage.hit]));
}
```

To search several documents together, use `searchDocuments`. Each hit carries the document it came from:

```ts
import { searchDocuments } from 'khmer-fuzzy';

const hits = searchDocuments(
  [{ name: 'report.pdf', pages: pdfPages }, { name: 'News article', pages: articleText }],
  'phnom penh',
);
hits[0].document.name; // 'report.pdf'
hits[0].page;          // 0-based page in that document
```

The demo does exactly this in the browser. It reads Word, PowerPoint, Excel, OpenDocument, EPUB, HTML, email, subtitles and RTF, and uses OCR (Tesseract, Khmer first) for photos, screenshots and PDFs. PDF pages are drawn as images and read with OCR rather than trusting the PDF's own text, which for Khmer is usually damaged (see the note above); this also makes scanned PDFs searchable. Files never leave the browser.

### Known spellings

Some things sound matching can't do alone: words that sound exactly the same (`khet` is both ខេត្ត "province" and ខិត "to strive"), and names whose usual romanisation is far from their Khmer sound (Bokor = បូកគោ, Cambodia = កម្ពុជា). For these, khmer-fuzzy has a small built-in table, `KHMER_KNOWN_SPELLINGS`: provinces, landmarks, common place words (khet, srok, krong, phum…) and a few names and dishes. When a query is in it, the Khmer spelling is searched for too and ranked first, and Khmer words that merely sound alike are pushed down.

```ts
findMatches(text, 'bokor');                                         // finds បូកគោ
findMatches(text, 'lucky mall', { knownSpellings: { 'lucky mall': 'លឃីម៉ល' } }); // your own
findMatches(text, 'bokor', { knownSpellings: false });              // sound only
knownSpellingsFor('Siem Reap');                                     // ['សៀមរាប']
```

The same options work for `searchDocument`, `searchDocuments` and `createKhmerSearch`.

**How accurate is it?** `npm run eval` searches five Khmer Wikipedia articles (about 170,000 characters) for 49 Khmerglish, English and Khmer-script queries, 15 of which aren't in the known-spellings table. At the default cut-off (`DEFAULT_TEXT_THRESHOLD`, 0.16), sound matching alone finds about 88% of the expected words with about 92% of results correct; with known spellings it finds about 98% with about 94% correct. Khmer-script queries are also checked against their spelling. Raise `threshold` for looser spellings, at the cost of more sound-alike matches.

> **About Khmer PDFs.** Word files and plain text search reliably. Many Khmer PDFs don't: files typed in legacy fonts such as Limon contain Latin letters underneath, and PDFs made from some fonts store vowel signs and subscripts out of order or drop them entirely. `checkExtractedKhmer` detects both so you can warn people instead of silently returning nothing. Scanned PDFs have no text at all and need OCR first.

---

## Word Add-in: Find by Sound

`word-addin/` is a Microsoft Word add-in (Word for Windows, Mac and the web) that puts the search into Word: a **Find by Sound** button on the Home tab opens a side panel where you type a word in Khmer, Khmerglish or English, see every place in the document that sounds like it, click one to jump to it, or highlight them all. Everything runs inside Word; nothing is sent anywhere.

Try it locally on a Mac:

```bash
npm run addin:serve      # serves the panel at http://localhost:3100
npm run addin:sideload   # tells Word about the add-in (run once)
```

Restart Word, open a document, then **Home → Find by Sound**. `npm run addin:unload` removes it again. To share it with others, the panel must be hosted over HTTPS and `word-addin/manifest.xml` updated to that address.

---

## Framework Integration Examples

### 1. React Hook (`useKhmerSearch`)

```tsx
import { useMemo, useState } from 'react';
import { createKhmerSearch, type KhmerSearchOptions } from 'khmer-fuzzy';

export function useKhmerSearch<T>(
  items: readonly T[],
  options: KhmerSearchOptions<T>,
) {
  const [query, setQuery] = useState('');

  const index = useMemo(
    () => createKhmerSearch(items, options),
    [items, options.threshold, options.limit],
  );

  const results = useMemo(
    () => (query.trim() ? index.search(query) : []),
    [index, query],
  );

  return { query, setQuery, results, index };
}
```

### 2. Vue 3 Composable (`useKhmerSearch`)

```ts
import { computed, ref, type Ref } from 'vue';
import { createKhmerSearch, type KhmerSearchOptions } from 'khmer-fuzzy';

export function useKhmerSearch<T>(
  items: Ref<readonly T[]>,
  options: KhmerSearchOptions<T>,
) {
  const query = ref('');
  const index = computed(() => createKhmerSearch(items.value, options));
  const results = computed(() =>
    query.value.trim() ? index.value.search(query.value) : [],
  );

  return { query, results };
}
```

### 3. Express Search Endpoint

```ts
import express from 'express';
import { createKhmerSearch } from 'khmer-fuzzy';

const app = express();
const catalog = [
  { id: 1, title: 'សៀមរាប', category: 'city' },
  { id: 2, title: 'បាយសាច់ជ្រូក', category: 'food' },
];

const searchIndex = createKhmerSearch(catalog, {
  keys: [{ name: 'title', weight: 2 }, 'category'],
  threshold: 0.45,
});

app.get('/api/search', (req, res) => {
  const q = String(req.query.q ?? '');
  const limit = Number(req.query.limit ?? 20);
  res.json({ results: searchIndex.search(q, { limit }) });
});
```

### 4. Prisma / SQL Phonetic Column Pattern

For database-backed datasets that exceed in-memory indexing, store precomputed `phoneticKey` and `phoneticSkeleton` columns indexed in SQL, then re-rank candidates with `createKhmerSearch`:

```ts
import { createKhmerSearch, toPhonetic, toSkeleton } from 'khmer-fuzzy';

// 1. On write (Prisma model with `phoneticKey` and `phoneticSkeleton` indexed columns)
export async function createProduct(prisma: any, name: string) {
  const phoneticKey = toPhonetic(name);
  const phoneticSkeleton = toSkeleton(phoneticKey);

  return prisma.product.create({
    data: { name, phoneticKey, phoneticSkeleton },
  });
}

// 2. On search: narrow rows in SQL via indexed skeleton/phonetic prefix, then rank with khmer-fuzzy
export async function searchProducts(prisma: any, query: string) {
  const qPhon = toPhonetic(query);
  const qSkel = toSkeleton(qPhon);
  const prefix = qSkel.slice(0, 2);

  const candidates = await prisma.product.findMany({
    where: {
      OR: [
        { phoneticSkeleton: { contains: prefix } },
        { phoneticKey: { contains: qPhon.slice(0, 3) } },
      ],
    },
    take: 250,
  });

  const ranker = createKhmerSearch(candidates, { keys: ['name'] });
  return ranker.search(query, { limit: 20 });
}
```

---

## API Reference

### Search (`khmer-fuzzy/search`)
- `toPhonetic(input: string): string` — Convert Khmer script or Khmerglish Latin into a unified phonetic string.
- `toSkeleton(phonetic: string): string` — Reduce phonetic text to a consonant-dominant skeleton.
- `parseKhmerSyllables(khmerRun: string): KhmerSyllable[]` — Parse Khmer text into `{ raw, onset, register, vowel, coda, phonetic, start, end }`.
- `createKhmerSearch<T>(items, options?)` — Create a reusable search index with `.search(query, overrides?)`, `.add(item)`, `.addAll(items)`, `.remove(predicate)`, and `.size()`.
  - **Key weights:** each item's score comes from its best-matching field. A match on a field with weight `w` scores `0.2 × (1 − w / maxWeight)` worse than the same match on the highest-weight field. With `[{ name: 'name', weight: 2 }, 'type']`, an exact match on `type` scores `0.1`, so any closer match on `name` ranks first. Weights must be greater than 0.

- Each result has `item`, `score`, `refIndex`, `matchedField` and `ranges` (where the query sounds in the matched field, for `highlight`).

### Matching inside text (`khmer-fuzzy/match`)
- `findMatches(text, query, { threshold = 0.16, limit? }): KhmerTextMatch[]` — Every place in `text` that sounds like `query`, as `{ start, end, score, text }` in original-string positions, in reading order. Never crosses a sentence break (`។ ? ! .` or a new line).
- `highlight(text, ranges, { open = '<mark>', close = '</mark>', escapeHtml = true }): string` — Wrap ranges in markers; overlapping ranges merge.

### Documents (`khmer-fuzzy/document`)
- `searchDocuments(documents: { pages }[], query, { threshold, limitPerDocument = 200, limit = 1000, sort })` — Search many documents; each hit adds `document` and `documentIndex`.
- `searchDocument(pages: string | string[], query, { threshold = 0.16, limit = 200, maxPassageLength = 240, sort = 'position' })` — Hits with `page`, `start`, `end`, `score`, `text` and `passage: { text, start, hit, truncatedStart, truncatedEnd }`.
- `KHMER_KNOWN_SPELLINGS`, `knownSpellingsFor(query, custom?)` — The built-in romanised → Khmer table and a lookup. Every search accepts `knownSpellings` (your own table, or `false` to turn them off) and `builtInSpellings` (default `true`).
- `checkExtractedKhmer(text): 'khmer' | 'no-khmer' | 'suspect'` — Spot text pulled from a file that isn't usable Khmer Unicode.

### Normalizer (`khmer-fuzzy/normalizer`)
- `normalizeKhmer(text, options?)` — NFC, strip zero-width chars, collapse repeated `្`, recompose split vowels `េ+ា -> ោ` and `េ+ី -> ើ`.
- `khmerRatio(text): number` — Ratio `[0, 1]` of Khmer characters among non-whitespace characters.
- `normalizeKhmerWithReport(text, options?)` — Same as `normalizeKhmer`, plus `report` counting each fix (`zeroWidth`, `splitVowels`, `swappedMarks`, `shifterOrder`, `subscriptRoOrder`, `repeatedCoeng`, `total`), e.g. to tell people what was cleaned in pasted text.
- `isKhmer(text, threshold = 0.5): boolean` — Check if text meets the Khmer character ratio threshold.

### Syllables (`khmer-fuzzy/syllables`)
- `splitClusters(text, options?)` — Segment text into orthographic Khmer syllable clusters.

### Numbers (`khmer-fuzzy/numbers`)
- `toKhmerDigits(input)` / `toArabicDigits(input)` — Bidirectional digit conversion.
- `numberToWords(input)` — Convert integers and decimals into Khmer words.
- `formatRiel(amount, options?)` — Format Cambodian Riel amounts with `៛`, `រៀល`, or `KHR`.

### Calendar (`khmer-fuzzy/calendar`)
- `formatKhmerDate(date, options?)` — Format dates with optional `weekday`, `khmerDigits`, `format: 'long' | 'short'`, and `timeZone`.

### Pipeline (`khmer-fuzzy/pipeline`)
- `new KhmerPipeline()` / `KhmerPipeline.create()` — Immutable chainable transforms: `.normalize()`, `.toKhmerDigits()`, `.toArabicDigits()`, `.toPhonetic()`, `.toSkeleton()`, `.trim()`, `.lowercase()`, `.replace()`, `.pipe(fn)`, `.run(text)`, `.runAll(texts)`, `.toClusters(text)`.

---

## Development & Demo

```bash
npm install
npm run typecheck
npm test
npm run build
```

To run the demo locally, build the library and serve the project folder:

```bash
npm run build
python3 -m http.server 3000
# Open http://localhost:3000/demo/index.html
```

The demo's *Web link* import goes through a small Cloudflare Worker in [`worker/`](worker/), because browsers can't fetch other websites directly. It only serves the demo's own origins, only fetches public http(s) addresses, and caps size and time. Run it locally with:

```bash
cd worker && npm install && npm run dev   # http://127.0.0.1:8787
```

`npm run build:site` builds the public demo into `site/`. `.github/workflows/pages.yml` type-checks, tests, builds and deploys it to GitHub Pages when run by hand; set the `READER_PROXY_URL` repository variable to the deployed Worker first.
