# khmer-fuzzy

**Search Khmer by sound.** Type `pnom pen`, `Phnom Penh` or `ភ្នំពេញ` and find the same word, however it was spelled.

[![npm](https://img.shields.io/npm/v/khmer-fuzzy)](https://www.npmjs.com/package/khmer-fuzzy) ![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen) [![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Khmer has no spaces between words, several ways to type the same syllable, and no standard romanisation. Ordinary fuzzy search breaks on all three. khmer-fuzzy compares how words *sound* instead.

- **Search lists:** names, products, places, with weighted fields
- **Search text:** exact positions in the original string, ready to highlight
- **Search documents:** hits with page number and surrounding sentence
- **Khmer toolkit:** Unicode cleanup, syllables, numbers to words, Riel, dates
- **Runs anywhere:** TypeScript, zero runtime dependencies, ESM and CJS, browser or server

## Install

```bash
npm install khmer-fuzzy
```

It needs Node.js 18 or newer, or any current browser. On a plain web page, import it without installing anything:

```html
<script type="module">
  import { findMatches } from 'https://cdn.jsdelivr.net/npm/khmer-fuzzy@1/dist/index.js';
</script>
```

## Use it

**Search a list**

```ts
import { createKhmerSearch } from 'khmer-fuzzy';

const index = createKhmerSearch(
  [{ name: 'ភ្នំពេញ' }, { name: 'សៀមរាប' }, { name: 'បាយសាច់ជ្រូក' }],
  { keys: ['name'] },
);

index.search('pnom pen')[0].item.name;   // 'ភ្នំពេញ'
index.search('bay chrouk')[0].item.name; // 'បាយសាច់ជ្រូក'
```

**Find and highlight inside text**

```ts
import { findMatches, highlight } from 'khmer-fuzzy';

const text = 'ខ្ញុំចង់ទៅភ្នំពេញនៅថ្ងៃស្អែក។';
highlight(text, findMatches(text, 'pnom pen'));
// 'ខ្ញុំចង់ទៅ<mark>ភ្នំពេញ</mark>នៅថ្ងៃស្អែក។'
```

**Search a document** (one string per page)

```ts
import { searchDocument } from 'khmer-fuzzy';

const [hit] = searchDocument(['ទំព័រទីមួយ។', 'ខ្ញុំទៅសៀមរាប។'], 'siem reap');
hit.page;         // 1 (0-based)
hit.passage.text; // 'ខ្ញុំទៅសៀមរាប។'
```

**Everything else**

```ts
normalizeKhmer('ក\u17C1\u17B6\u200Bះ'); // 'កោះ'
splitClusters('ភ្នំពេញ');               // ['ភ្នំ', 'ពេ', 'ញ']
numberToWords(12500);                   // 'មួយម៉ឺនពីរពាន់ប្រាំរយ'
formatRiel(4000, { khmerDigits: true }); // '៤,០០០ ៛'
formatKhmerDate('2026-12-08');          // 'ថ្ងៃទី៨ ខែធ្នូ ឆ្នាំ២០២៦'
```

## How accurate is it?

**Inside text:** 49 queries over five Khmer Wikipedia articles (about 170,000 characters).

| | Expected words found | Results correct |
|---|---|---|
| Default | 99.9% | 96.2% |
| Sound only | 89.4% | 94.0% |

**In lists:** 133 queries over a mixed list of 100 places, foods, shops and everyday words. The best result is right 99% of the time, and about 95% of all results are correct.

The default adds a small table of known spellings for what sound alone can't solve, such as Bokor = បូកគោ. Add your own with `knownSpellings: { 'lucky mall': 'លឃីម៉ល' }`, or pass `false` to turn it off. Reproduce the numbers with `npm run eval` and `npm run eval:list`.

## API at a glance

| Import from | What you get |
|---|---|
| `khmer-fuzzy/search` | `createKhmerSearch`, `toPhonetic`, `toSkeleton`, `parseKhmerSyllables` |
| `khmer-fuzzy/match` | `findMatches`, `highlight` |
| `khmer-fuzzy/document` | `searchDocument`, `searchDocuments`, `checkExtractedKhmer` |
| `khmer-fuzzy/normalizer` | `normalizeKhmer`, `normalizeKhmerWithReport`, `khmerRatio`, `isKhmer` |
| `khmer-fuzzy/syllables` | `splitClusters` |
| `khmer-fuzzy/numbers` | `numberToWords`, `formatRiel`, `toKhmerDigits`, `toArabicDigits` |
| `khmer-fuzzy/calendar` | `formatKhmerDate` |
| `khmer-fuzzy/pipeline` | `KhmerPipeline`, for chaining the steps above |

Everything is also exported from `khmer-fuzzy`, and every option is documented in the types.

**Tuning:** scores run from `0` (exact) to `1`. Raise `threshold` for looser matches, lower it for stricter ones. The default is `0.45` for lists and `0.12` inside text.

**Khmer PDFs:** many store damaged text. Run `checkExtractedKhmer(text)` first; if it returns `'suspect'`, use OCR.

## Also in this repo

- **Website** (`showcase/`): home page, docs and case studies, with the demo at `demo/`. Run `npm run build:site && python3 -m http.server 3000`, then open `http://localhost:3000/site/`.
- **Demo** (`demo/`): paste text, or open Word files and web links. Run `npm run build && python3 -m http.server 3000`, then open `http://localhost:3000/demo/index.html`. Web links also need the proxy in `worker/` (`npm install && npm run dev` there).
- **Word add-in** (`word-addin/`): a *Find by Sound* panel inside Word. To try it on a Mac, run `npm run addin:serve`, then `npm run addin:sideload` in a second terminal, and restart Word.

## Develop

Needs Node.js 22.12 or newer.

```bash
npm install
npm run build
npm test            # unit tests
npm run typecheck
npm run eval        # accuracy inside real articles
npm run eval:list   # accuracy of list search
npm run bench       # speed
```

## License

[MIT](LICENSE)
