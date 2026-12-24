import { DEFAULT_TEXT_THRESHOLD, findMatches, type KhmerTextMatch, type KhmerTextRange, type SpellingOptions } from './match.js';
import { khmerRatio } from './normalizer.js';

export interface SearchDocumentOptions extends SpellingOptions {
  /** Highest score to accept. Default: `0.12`. */
  threshold?: number;
  /** Maximum hits to return. Default: `200`. */
  limit?: number;
  /** Longest passage (in characters) returned around a hit. Default: `240`. */
  maxPassageLength?: number;
  /** `'position'` (page order, default) or `'score'` (best first). */
  sort?: 'position' | 'score';
}

/** One place in a document that sounds like the query. */
export interface KhmerDocumentHit extends KhmerTextMatch {
  /** 0-based index of the page (or of the string, when you pass an array). */
  page: number;
  /** The sentence or line around the hit, cut to `maxPassageLength`. */
  passage: {
    text: string;
    /** Where the passage starts in the page text. */
    start: number;
    /** Where the hit sits inside `passage.text`, ready for `highlight()`. */
    hit: KhmerTextRange;
    /** True when the passage was cut at its start or end. */
    truncatedStart: boolean;
    truncatedEnd: boolean;
  };
}

const PASSAGE_BREAK = /[។៕?!\n\r]|\.(?=\s|$)/;

function passageAround(page: string, hit: KhmerTextMatch, maxLen: number): KhmerDocumentHit['passage'] {
  let start = hit.start;
  while (start > 0 && !PASSAGE_BREAK.test(page[start - 1]!)) start--;
  let end = hit.end;
  while (end < page.length && !PASSAGE_BREAK.test(page[end]!)) end++;
  if (end < page.length && page[end] !== '\n' && page[end] !== '\r') end++; // keep the sentence mark

  // Trim surrounding whitespace.
  while (start < hit.start && /\s/.test(page[start]!)) start++;
  while (end > hit.end && /\s/.test(page[end - 1]!)) end--;

  let truncatedStart = false;
  let truncatedEnd = false;
  if (end - start > maxLen) {
    const room = Math.max(0, maxLen - (hit.end - hit.start));
    const before = Math.min(hit.start - start, Math.floor(room / 2));
    const after = Math.min(end - hit.end, room - before);
    const newStart = hit.start - before;
    const newEnd = hit.end + after;
    truncatedStart = newStart > start;
    truncatedEnd = newEnd < end;
    start = newStart;
    end = newEnd;
  }
  return {
    text: page.slice(start, end),
    start,
    hit: { start: hit.start - start, end: hit.end - start },
    truncatedStart,
    truncatedEnd,
  };
}

/**
 * Search a whole document (one string, or one string per page) for places that sound
 * like `query`. Each hit comes with its page, its position in the page and the sentence
 * around it, so you can show results like a search engine and highlight them.
 *
 * Getting the text out of a file is up to you: read `.txt` directly, or unzip `.docx`
 * (`word/document.xml`). `demo/readers.js` does this for many kinds of files. Avoid PDFs:
 * Khmer text rarely comes out of them cleanly (see `checkExtractedKhmer`).
 *
 * @example
 * const hits = searchDocument(pages, 'phnom penh');
 * hits[0].page                // 3
 * highlight(hits[0].passage.text, [hits[0].passage.hit])
 */
export function searchDocument(
  pages: string | readonly string[],
  query: string,
  options: SearchDocumentOptions = {},
): KhmerDocumentHit[] {
  const { threshold = DEFAULT_TEXT_THRESHOLD, limit = 200, maxPassageLength = 240, sort = 'position' } = options;
  const list = typeof pages === 'string' ? [pages] : pages;
  const hits: KhmerDocumentHit[] = [];
  for (let p = 0; p < list.length; p++) {
    const page = list[p] ?? '';
    for (const m of findMatches(page, query, { threshold, knownSpellings: options.knownSpellings, builtInSpellings: options.builtInSpellings })) {
      hits.push({ ...m, page: p, passage: passageAround(page, m, maxPassageLength) });
    }
  }
  if (sort === 'score') hits.sort((a, b) => a.score - b.score || a.page - b.page || a.start - b.start);
  return limit >= 0 ? hits.slice(0, limit) : hits;
}

/** A document for `searchDocuments`: one string, or one string per page. */
export interface KhmerSearchableDocument {
  pages: string | readonly string[];
}

/** A hit from `searchDocuments`, tagged with the document it came from. */
export interface KhmerMultiDocumentHit<D> extends KhmerDocumentHit {
  /** The document object you passed in. */
  document: D;
  /** Its position in the array you passed in. */
  documentIndex: number;
}

export interface SearchDocumentsOptions extends Omit<SearchDocumentOptions, 'limit'> {
  /** Maximum hits per document. Default: `200`. */
  limitPerDocument?: number;
  /** Maximum hits overall. Default: `1000`. */
  limit?: number;
}

/**
 * Search several documents at once. Hits come back in document order (or best first
 * with `sort: 'score'`), each tagged with its `document` and `documentIndex`, so you can
 * group results by file, article or source.
 *
 * @example
 * const hits = searchDocuments(
 *   [{ name: 'report.docx', pages: reportPages }, { name: 'News article', pages: articleText }],
 *   'phnom penh',
 * );
 * hits[0].document.name   // 'report.docx'
 */
export function searchDocuments<D extends KhmerSearchableDocument>(
  documents: readonly D[],
  query: string,
  options: SearchDocumentsOptions = {},
): KhmerMultiDocumentHit<D>[] {
  const { limitPerDocument = 200, limit = 1000, sort = 'position', ...rest } = options;
  const hits: KhmerMultiDocumentHit<D>[] = [];
  for (let d = 0; d < documents.length; d++) {
    const document = documents[d]!;
    for (const hit of searchDocument(document.pages, query, { ...rest, limit: limitPerDocument })) {
      hits.push({ ...hit, document, documentIndex: d });
    }
  }
  if (sort === 'score') {
    hits.sort((a, b) => a.score - b.score || a.documentIndex - b.documentIndex || a.page - b.page || a.start - b.start);
  }
  return limit >= 0 ? hits.slice(0, limit) : hits;
}

/**
 * Rough check that text pulled out of a file is real Khmer Unicode. Many Khmer PDFs use
 * legacy fonts (e.g. Limon) or store glyphs in drawing order, so their extracted text is
 * Latin gibberish or scrambled. Use this to warn people instead of showing no results.
 *
 * Returns `'khmer'`, `'no-khmer'` (no Khmer script at all) or `'suspect'` when the Khmer
 * looks damaged: vowel signs stored before their consonants, or vowel signs and
 * subscripts largely missing (a common pdf.js result for PDFs whose fonts lack a full
 * character map).
 */
export function checkExtractedKhmer(text: string): 'khmer' | 'no-khmer' | 'suspect' {
  if (khmerRatio(text) === 0) return 'no-khmer';
  let consonants = 0;
  let signs = 0;
  let coengs = 0;
  let orphans = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x1780 && c <= 0x17a2) consonants++;
    else if (c === 0x17d2) coengs++;
    else if (c >= 0x17b6 && c <= 0x17d1) {
      signs++;
      const prev = i > 0 ? text.charCodeAt(i - 1) : 0;
      if (!(prev >= 0x1780 && prev <= 0x17d3)) orphans++;
    }
  }
  // Vowel signs before their consonant (glyphs stored in drawing order).
  if (signs > 20 && orphans / signs > 0.15) return 'suspect';
  // Normal Khmer has roughly one vowel sign per two consonants and plenty of subscripts.
  if (consonants >= 40 && (signs / consonants < 0.25 || coengs === 0)) return 'suspect';
  return 'khmer';
}
