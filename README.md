# khfind

**Search Khmer by sound.** Type `pnom pen`, `Phnom Penh` or `ភ្នំពេញ` and find the same word, however it was spelled.

**[Try it in your browser](https://khfind.puthcambo.dev/demo/)** · [Website](https://khfind.puthcambo.dev) · [Docs](https://khfind.puthcambo.dev/docs/) · [Case studies](https://khfind.puthcambo.dev/case-studies/)

[![npm](https://img.shields.io/npm/v/khfind)](https://www.npmjs.com/package/khfind) ![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen) [![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Khmer has no spaces between words, several ways to type the same syllable, and no standard romanisation. Ordinary fuzzy search breaks on all three. khfind compares how words *sound* instead.

- **Search lists:** names, products, places, with weighted fields
- **Search text:** exact positions in the original string, ready to highlight
- **Search documents:** hits with page number and surrounding sentence
- **Khmer toolkit:** Unicode cleanup, syllables, numbers to words, Riel, dates
- **Runs anywhere:** TypeScript, zero runtime dependencies, ESM and CJS, browser or server

## Install

```bash
npm install khfind
```

It needs Node.js 18 or newer, or any current browser. On a plain web page, import it without installing anything:

```html
<script type="module">
  import { findMatches } from 'https://cdn.jsdelivr.net/npm/khfind@1/dist/index.js';
</script>
```

## Use it

**Search a list**

```ts
import { createKhmerSearch } from 'khfind';

const index = createKhmerSearch(
  [{ name: 'ភ្នំពេញ' }, { name: 'សៀមរាប' }, { name: 'បាយសាច់ជ្រូក' }],
  { keys: ['name'] },
);

index.search('pnom pen')[0].item.name;   // 'ភ្នំពេញ'
index.search('bay chrouk')[0].item.name; // 'បាយសាច់ជ្រូក'
```

**Find and highlight inside text**

```ts
import { findMatches, highlight } from 'khfind';

const text = 'ខ្ញុំចង់ទៅភ្នំពេញនៅថ្ងៃស្អែក។';
highlight(text, findMatches(text, 'pnom pen'));
// 'ខ្ញុំចង់ទៅ<mark>ភ្នំពេញ</mark>នៅថ្ងៃស្អែក។'
```

**Search a document** (one string per page)

```ts
import { searchDocument } from 'khfind';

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
| `khfind/search` | `createKhmerSearch`, `toPhonetic`, `toSkeleton`, `parseKhmerSyllables` |
| `khfind/match` | `findMatches`, `highlight` |
| `khfind/document` | `searchDocument`, `searchDocuments`, `checkExtractedKhmer` |
| `khfind/normalizer` | `normalizeKhmer`, `normalizeKhmerWithReport`, `khmerRatio`, `isKhmer` |
| `khfind/syllables` | `splitClusters` |
| `khfind/numbers` | `numberToWords`, `formatRiel`, `toKhmerDigits`, `toArabicDigits` |
| `khfind/calendar` | `formatKhmerDate` |
| `khfind/pipeline` | `KhmerPipeline`, for chaining the steps above |

Everything is also exported from `khfind`, and every option is documented in the types.

**Tuning:** scores run from `0` (exact) to `1`. Raise `threshold` for looser matches, lower it for stricter ones. The default is `0.45` for lists and `0.12` inside text.

**Khmer PDFs:** many store damaged text. Run `checkExtractedKhmer(text)` first; if it returns `'suspect'`, use OCR.

## Also in this repo

- **Website** (`showcase/`), live at [khfind.puthcambo.dev](https://khfind.puthcambo.dev): home page, docs and case studies, with the search tool from `demo/`. `worker/` serves it on Cloudflare and fetches web links for the search tool. To run it all, use `npm run build:site`, then `npm install && npm run dev` in `worker/`, and open `http://localhost:8787`.
- **Website search box** (`site-search/`): one script and one tag that let readers search a site by sound. [How to add it](https://khfind.puthcambo.dev/docs/website/).
- **Browser extension** (`browser-extension/`): a search bar that finds Khmer by sound on any page, a test version. Run `npm run extension:build`, open `chrome://extensions` in Chrome, Edge or Brave, turn on **Developer mode**, choose **Load unpacked** and pick `browser-extension/build`. Open the bar with its toolbar button or <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd>. Pages are searched on your device: the extension makes no network requests.
- **Word add-in** (`word-addin/`): a *Find by Sound* panel inside Word. [How to add it to Word](https://khfind.puthcambo.dev/docs/word/). To work on it on a Mac, run `npm run addin:serve`, then `npm run addin:sideload` in a second terminal, and restart Word.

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
