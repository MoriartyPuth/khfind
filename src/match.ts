import { COENG, scanCluster } from './cluster.js';
import {
  isKhmerPhoneticChar,
  normalizeLatinWord,
  parseSyllables,
  skeletonWord,
} from './phonology.js';
import {
  computeCharMask,
  popcount32,
  prepareQuery,
  singleLetters,
  soundDistanceTokens,
  soundPrefixCost,
  soundTokens,
  soundWeight,
  type PreparedQuery,
} from './scoring.js';
import { knownSpellingsFor, type KhmerKnownSpellings } from './spellings.js';
import { normalizeWithMap, sameLook } from './textmap.js';

/** A span of the original text: `text.slice(start, end)`. */
export interface KhmerTextRange {
  start: number;
  end: number;
}

/** A place in a text that sounds like the query. */
export interface KhmerTextMatch extends KhmerTextRange {
  /** `0` is an exact match, higher is looser. */
  score: number;
  /** The matched part of the original text. */
  text: string;
}

/**
 * Default cut-off for searching inside text. On five real Khmer Wikipedia articles and 49
 * queries (`npm run eval`) it finds about 99% of the expected words with about 96% of
 * results correct; without known spellings, about 89% and 94%.
 */
export const DEFAULT_TEXT_THRESHOLD = 0.12;

export interface FindMatchesOptions {
  /**
   * Highest score to accept, in `[0, 1]`. Default: `0.12`. Long text is full of words that
   * sound a bit alike, so this is stricter than list search's 0.45; raise it to allow
   * looser spellings.
   */
  threshold?: number;
  /** Maximum matches to return. Default: no limit. */
  limit?: number;
  /**
   * Your own romanised -> Khmer spellings, added to the built-in table
   * (`KHMER_KNOWN_SPELLINGS`), e.g. `{ 'Lucky Mall': 'លឃីម៉ល' }`. When the query is one of
   * them, the Khmer spelling is searched for too and ranked first. Pass `false` to turn
   * known spellings off entirely.
   */
  knownSpellings?: KhmerKnownSpellings | false;
  /** Use the built-in table of common names and words. Default: `true`. */
  builtInSpellings?: boolean;
}

/** Options that reach the search itself (shared by findMatches, searchDocument and list ranges). */
export interface SpellingOptions {
  knownSpellings?: KhmerKnownSpellings | false;
  builtInSpellings?: boolean;
}

/**
 * When the query has a known Khmer spelling and that spelling is in the text, other
 * Khmer words that merely sound like the query are pushed down by this much (most drop
 * out; exact homophones such as ខិត for "khet" stay, ranked below ខេត្ត).
 */
const SOUND_ALIKE_PENALTY = 0.1;

/** One way to read the letters at a place in the text. */
interface Reading {
  phonetic: string;
  /** Which consonants it has (`computeCharMask` of its skeleton). */
  mask: number;
  /** Where the reading ends in the cleaned text. */
  end: number;
}

/**
 * A place where a word could start: a Khmer letter cluster or a Latin word.
 *
 * Khmer has no spaces, so nobody can say for sure where one word ends and the next begins
 * (ខែមករា could be split ខែម|ករា). Rather than trust one split of the whole text, every
 * cluster is read as if a word started there, the same way that word would be read alone.
 */
interface Unit {
  start: number;
  /** The syllable that starts here when the word goes on after it. */
  inner: Reading;
  /** Second reading of `inner` with its final consonant as a syllable: ម|ក|រា, not មក|រា. */
  alt?: Reading;
  /** The syllable that starts here when the word ends with it, for each place it could end. */
  finals: Reading[];
  /** Index of the unit that follows `inner`. */
  next: number;
  /** False for a subscript (ង|្គរ): a word can go through it but not start there. */
  canStart: boolean;
  /** True when the plain left-to-right split of the text also starts a syllable here. */
  expected: boolean;
  /** Counts sentence breaks (។ ៕ ? ! . newline) before this unit: a match never crosses one. */
  sentence: number;
}

const SENTENCE_BREAK = new Set(['។', '៕', '?', '!', '.', '\n', '\r']);

function isAsciiWordChar(c: number): boolean {
  return (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39);
}

/** How many letter clusters one syllable can take up (ពុ|ទ្ធ, រា|ស្ត្រ), and how many decide where it ends. */
const SYLLABLE_CLUSTERS = 3;
const LOOKAHEAD_CLUSTERS = 4;

function buildUnits(norm: string): Unit[] {
  const units: Unit[] = [];
  const parsed = new Map<string, Reading | null>();
  /** The first syllable of `letters`, or null when it doesn't start at the first letter. */
  const readSyllable = (letters: string): (Reading & { codaStart?: number; head: string }) | null => {
    const [syl] = parseSyllables(letters, 1);
    if (!syl || syl.start !== 0 || !syl.phonetic) return null;
    return { phonetic: syl.phonetic, mask: computeCharMask(skeletonWord(syl.phonetic)), end: syl.end, codaStart: syl.codaStart, head: syl.onset + syl.vowel };
  };
  /** `letters` read as one whole syllable that ends a word, or null when it isn't one. */
  const readFinal = (letters: string): Reading | null => {
    let r = parsed.get(letters);
    if (r === undefined) {
      const syl = readSyllable(letters);
      r = syl && syl.end === letters.length ? syl : null;
      parsed.set(letters, r);
    }
    return r;
  };

  let sentence = 0;
  let i = 0;
  while (i < norm.length) {
    const c = norm.charCodeAt(i);
    if (isKhmerPhoneticChar(c)) {
      const runStart = i;
      while (i < norm.length && isKhmerPhoneticChar(norm.charCodeAt(i))) i++;
      readRun(runStart, i);
      continue;
    }
    if (isAsciiWordChar(c)) {
      const start = i;
      while (i < norm.length && isAsciiWordChar(norm.charCodeAt(i))) i++;
      const phonetic = normalizeLatinWord(norm.slice(start, i));
      if (phonetic) {
        const reading = { phonetic, mask: computeCharMask(skeletonWord(phonetic)), end: i };
        units.push({ start, inner: reading, finals: [reading], next: units.length + 1, canStart: true, expected: true, sentence });
      }
      continue;
    }
    if (SENTENCE_BREAK.has(norm[i]!)) sentence++;
    i++;
  }
  return units;

  function readRun(runStart: number, runEnd: number): void {
    // Cluster starts, plus the subscripts a syllable can start on inside a word.
    const ends: number[] = [];
    const starts: number[] = [];
    for (let at = runStart; at < runEnd; ) {
      const cluster = scanCluster(norm, at);
      if (!cluster) {
        at++;
        continue;
      }
      starts.push(at);
      ends.push(Math.min(cluster.nextIndex, runEnd));
      at = Math.max(at + 1, cluster.nextIndex);
    }
    const first = units.length;
    const indexAt = new Map<number, number>();
    const add = (start: number, clusterIndex: number, canStart: boolean): number | undefined => {
      const lookahead = ends[Math.min(ends.length, clusterIndex + LOOKAHEAD_CLUSTERS) - 1]!;
      const syl = readSyllable(norm.slice(start, lookahead));
      if (!syl) return undefined;
      const unit: Unit = {
        start,
        inner: { phonetic: syl.phonetic, mask: syl.mask, end: start + syl.end },
        finals: [],
        next: -1,
        canStart,
        expected: false,
        sentence,
      };
      if (syl.codaStart !== undefined && syl.codaStart > 0 && !/[\u17B6-\u17C5]/.test(norm.slice(start, start + syl.codaStart))) {
        const tail = parseSyllables(norm.slice(start + syl.codaStart, start + syl.end), 1)[0]?.phonetic;
        if (tail) unit.alt = { phonetic: syl.head + tail, mask: computeCharMask(skeletonWord(syl.head + tail)), end: unit.inner.end };
      }
      for (let k = clusterIndex; k < Math.min(ends.length, clusterIndex + SYLLABLE_CLUSTERS); k++) {
        const final = readFinal(norm.slice(start, ends[k]!));
        if (final) unit.finals.push({ ...final, end: ends[k]! });
      }
      units.push(unit);
      return units.length - 1;
    };
    for (let k = 0; k < starts.length; k++) {
      const index = add(starts[k]!, k, true);
      if (index !== undefined) indexAt.set(starts[k]!, index);
      // Subscripts inside this cluster, for syllables split at one (អង|្គរ).
      if (norm.charCodeAt(starts[k]! + 1) === COENG) {
        const sub = add(starts[k]! + 1, k, false);
        if (sub !== undefined) indexAt.set(starts[k]! + 1, sub);
      }
    }
    const last = units.length;
    for (let u = first; u < last; u++) {
      let at = units[u]!.inner.end;
      while (at < runEnd && !indexAt.has(at)) at++;
      units[u]!.next = at < runEnd ? indexAt.get(at)! : last;
    }
    for (let u = first; u < last; u = units[u]!.next) units[u]!.expected = true;
  }
}

interface Candidate {
  start: number; // in cleaned text
  end: number;
  score: number;
}

/** Plain edit distance between two short strings (UTF-16 units). */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/**
 * Longest query compared by sound, in letters of its sound: a long sentence. The work grows
 * steeply with the length, so for anything longer only the same spelling is found.
 */
const MAX_SOUND_LENGTH = 240;

const KHMER_LETTERS = /[\u1780-\u17DD]/g;

function collectCandidates(norm: string, units: Unit[], q: PreparedQuery, threshold: number): Candidate[] {
  const out: Candidate[] = [];
  const single = singleLetters;
  const qPh = single(q.joinedPhonetic);
  const qTokens = soundTokens(qPh);

  // Exact spelling of the query anywhere (also catches partial Latin words).
  if (q.norm.length >= 2) {
    for (let at = norm.indexOf(q.norm); at !== -1; at = norm.indexOf(q.norm, at + 1)) {
      out.push({ start: at, end: at + q.norm.length, score: 0 });
    }
  }
  if (!qPh || qPh.length > MAX_SOUND_LENGTH) return out;

  // Short queries carry little evidence, so they need a closer match.
  const limit = threshold * Math.min(1, Math.max(0.6, qPh.length / 6));

  // A query typed in Khmer script was spelled on purpose: also require the text to be
  // spelled closely, so ខេត្ត doesn't match ខិត just because they sound alike.
  const qKhmer = (q.norm.match(KHMER_LETTERS) ?? []).join('');
  const khmerQuery = qKhmer.length >= 2 && qKhmer.length >= q.norm.replace(/\s+/g, '').length * 0.5;

  const maxLen = Math.ceil(qPh.length * 1.6) + 3;
  const minLen = Math.floor(qPh.length * 0.5);
  const qBits = q.maskBits;
  const minShared = qBits >= 3 ? Math.max(2, Math.floor(qBits * (1 - Math.min(0.85, threshold * 1.1)))) : qBits >= 2 ? 1 : 0;

  // Starting a word where the plain split of the text doesn't start a syllable is a fallback
  // for when that split is wrong; it must win clearly, not by a hair.
  const SPLIT_PENALTY = 0.045;
  // The same sounds come up again and again in a text, so each is scored once per query.
  const scores = new Map<string, number>();
  const spellings = new Map<string, number>();
  const consider = (rawPh: string, mask: number, start: number, end: number, splits = 0): void => {
    if (rawPh.length < minLen || rawPh.length > maxLen) return;
    if (minShared > 0 && popcount32(mask & q.mask) < minShared) return;
    let score = scores.get(rawPh);
    if (score === undefined) {
      const ph = single(rawPh);
      // Judge the whole sound, vowels included. Sharing every consonant is only a
      // small bonus: សម្រាប់ (samrap) and សៀមរាប (siemreap) share s-m-r-p but differ.
      score = ph === qPh ? 0.01 : soundDistanceTokens(qTokens, ph, limit);
      scores.set(rawPh, score);
    }
    score += splits * SPLIT_PENALTY;
    if (score > limit) return;
    if (khmerQuery) {
      const written = (norm.slice(start, end).match(KHMER_LETTERS) ?? []).join('');
      let spelling = spellings.get(written);
      if (spelling === undefined) {
        const longer = Math.max(qKhmer.length, written.length);
        // Their lengths alone can already be too far apart.
        spelling = Math.abs(qKhmer.length - written.length) / longer;
        if (spelling <= 0.34) spelling = editDistance(qKhmer, written) / longer;
        spellings.set(written, spelling);
      }
      if (spelling > 0.34) return;
      score = (score + spelling) / 2;
    }
    out.push({ start, end, score });
  };

  // Stop reading on from a place once what was read can't be part of a match any more.
  const mostCost = limit * (soundWeight(qTokens) * 1.6 + 300);
  const hopeless = new Map<string, boolean>();
  const isHopeless = (prefix: string): boolean => {
    let h = hopeless.get(prefix);
    if (h === undefined) {
      // A long query could afford a bad start, but a real match goes wrong only here and there.
      const soFar = 300 + prefix.length * 100 * Math.max(0.3, limit * 2);
      h = soundPrefixCost(qTokens, single(prefix)) > Math.min(mostCost, soFar);
      hopeless.set(prefix, h);
    }
    return h;
  };

  for (const first of units) {
    if (!first.canStart) continue;
    const splits = first.expected ? 0 : 1;
    let ph = '';
    let mask = 0;
    let altPh = '';
    let altMask = 0;
    let usesAlt = false;
    let checkAt = 0; // a long stretch that fits so far is not checked again at every syllable
    for (let u: Unit | undefined = first; u && u.sentence === first.sentence; u = units[u.next]) {
      for (const f of u.finals) {
        consider(ph + f.phonetic, mask | f.mask, first.start, f.end, splits);
        if (usesAlt) consider(altPh + f.phonetic, altMask | f.mask, first.start, f.end, splits);
      }
      const alt = u.alt ?? u.inner;
      altPh += alt.phonetic;
      altMask |= alt.mask;
      usesAlt ||= u.alt !== undefined;
      if (u.alt) consider(altPh, altMask, first.start, u.alt.end, splits);
      ph += u.inner.phonetic;
      mask |= u.inner.mask;
      if (ph.length > maxLen) break;
      if (ph.length < checkAt) continue;
      if (isHopeless(ph) && (!usesAlt || isHopeless(altPh))) break;
      if (ph.length > 40) checkAt = ph.length * 1.25;
    }
  }
  return out;
}

/** Keep the best candidates that don't overlap, in text order. */
function pickBest(cands: Candidate[]): Candidate[] {
  cands.sort((a, b) => a.score - b.score || a.end - a.start - (b.end - b.start) || a.start - b.start);
  const kept: Candidate[] = [];
  for (const c of cands) {
    if (!kept.some((k) => c.start < k.end && k.start < c.end)) kept.push(c);
  }
  return kept.sort((a, b) => a.start - b.start);
}

function toOriginal(original: string, map: number[], c: Candidate): KhmerTextMatch {
  let start = Infinity;
  let end = -1;
  for (let k = c.start; k < c.end; k++) {
    const o = map[k]!;
    if (o < start) start = o;
    if (o > end) end = o;
  }
  end += 1;
  // Never cut a letter cluster: a vowel sign, sign or subscript belongs with its base.
  const inCluster = (i: number): boolean => /\p{M}/u.test(original[i]!) || original[i - 1] === '\u17D2';
  while (start > 0 && inCluster(start)) start--;
  while (end < original.length && inCluster(end)) end++;
  return { start, end, score: Math.round(c.score * 10000) / 10000, text: original.slice(start, end) };
}

interface PreparedText {
  /** The cleaned text, for comparing spellings (see `sameLook`). */
  norm: string;
  map: number[];
  units: Unit[];
}

/**
 * Cleaning a text and splitting it into syllables doesn't depend on the query, so the
 * last texts are kept: searching the same documents again (as someone types) skips it. A
 * book can have hundreds of short pages, so what counts is how long the texts are together.
 */
const PREPARED_CACHE_SIZE = 2000;
const PREPARED_CACHE_CHARS = 2_000_000;
const preparedTexts = new Map<string, PreparedText>();
let preparedChars = 0;
function prepareText(original: string): PreparedText {
  const hit = preparedTexts.get(original);
  if (hit) {
    preparedTexts.delete(original);
    preparedTexts.set(original, hit);
    return hit;
  }
  const { text: norm, map } = normalizeWithMap(original);
  const prepared = { norm: sameLook(norm), map, units: buildUnits(norm) };
  preparedTexts.set(original, prepared);
  preparedChars += original.length;
  while (preparedTexts.size > 1 && (preparedTexts.size > PREPARED_CACHE_SIZE || preparedChars > PREPARED_CACHE_CHARS)) {
    const oldest = preparedTexts.keys().next().value!;
    preparedTexts.delete(oldest);
    preparedChars -= oldest.length;
  }
  return prepared;
}

/**
 * The separate things asked for in `phnom penh, siem reap`: split at commas, semicolons,
 * bars and new lines, but not inside a number such as 1,500.
 */
function splitQuery(query: string): string[] {
  // Without lookbehind, which stops the whole script on iPhones before iOS 16.4.
  const parts = query
    .replace(/([0-9០-៩]),(?=[0-9០-៩])/g, '$1\0')
    .split(/[,;|\n\r，、；]/)
    .map((p) => p.replace(/\0/g, ',').trim());
  return [...new Set(parts)].filter((p) => /[\p{L}\p{N}]/u.test(p));
}

/** The places that sound like `query` as a whole, in the cleaned text. */
function candidatesFor({ norm, units }: PreparedText, query: string, threshold: number, spelling: SpellingOptions): Candidate[] {
  const q = prepareQuery(query, threshold);
  if (!q) return [];
  const candidates = collectCandidates(norm, units, q, threshold);

  const known: Candidate[] = [];
  for (const form of knownSpellingsFor(query, spelling.knownSpellings, spelling.builtInSpellings ?? true)) {
    const qf = prepareQuery(form, threshold);
    if (qf) known.push(...collectCandidates(norm, units, qf, threshold));
  }
  if (!known.length) return candidates;
  // The intended spelling ranks first; Khmer look-alikes move down or drop out.
  for (const c of known) c.score /= 2;
  return candidates
    .map((c) => (/[\u1780-\u17FF]/.test(norm.slice(c.start, c.end)) ? { ...c, score: c.score + SOUND_ALIKE_PENALTY } : c))
    .filter((c) => c.score <= threshold)
    .concat(known);
}

function findInPrepared(original: string, query: string, threshold: number, spelling: SpellingOptions = {}): KhmerTextMatch[] {
  if (!original || !query.trim()) return [];
  const text = prepareText(original);
  // A spelling you added may have a comma of its own ("Smith, Ltd"): that is one thing.
  const own = Object.keys(spelling.knownSpellings || {}).some((k) => k.trim().toLowerCase() === query.trim().toLowerCase());
  const parts = own ? [] : splitQuery(query);
  const candidates = (parts.length ? parts : [query]).flatMap((part) => candidatesFor(text, part, threshold, spelling));
  return pickBest(candidates).map((c) => toOriginal(original, text.map, c));
}

/**
 * Find every place in `text` that sounds like `query`, with positions in the original
 * `text` so you can highlight them. Works on any length of text: a name, a sentence,
 * a page or a whole document. Matches never cross a sentence break (។ ? ! . or a new line).
 * Put a comma between queries to look for several at once: `'phnom penh, siem reap'`.
 * A query longer than a long sentence (240 letters of sound) is found by its spelling only.
 *
 * @example
 * findMatches('ខ្ញុំចង់ទៅភ្នំពេញ។', 'pnom pen')
 * // [{ start: 10, end: 17, score: 0.04, text: 'ភ្នំពេញ' }]
 */
export function findMatches(text: string, query: string, options: FindMatchesOptions = {}): KhmerTextMatch[] {
  const found = findInPrepared(text, query, options.threshold ?? DEFAULT_TEXT_THRESHOLD, options);
  return options.limit !== undefined && options.limit >= 0 ? found.slice(0, options.limit) : found;
}

/** Matches whose score is close to the best one; weaker leftovers would only add noise. */
function nearBest(found: KhmerTextMatch[]): KhmerTextMatch[] {
  if (found.length === 0) return found;
  const best = Math.min(...found.map((m) => m.score));
  return found.filter((m) => m.score <= best + 0.1);
}

/**
 * Ranges to highlight for a record that already matched. A one-word query highlights
 * where it sounds best; a several-word query highlights the whole phrase when it matches
 * almost exactly, otherwise the best place for each word.
 * @internal
 */
export function matchRanges(text: string, query: string, threshold: number, spelling: SpellingOptions = {}): KhmerTextRange[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const whole = nearBest(findInPrepared(text, query, threshold, spelling));
  const wholeIsTight = whole.some((m) => m.score <= 0.06);
  if (words.length < 2 || wholeIsTight) return whole.map(({ start, end }) => ({ start, end }));

  const ranges: KhmerTextRange[] = [];
  for (const w of words) {
    const best = findInPrepared(text, w, threshold + 0.1, spelling).sort((a, b) => a.score - b.score)[0];
    if (best && !ranges.some((r) => best.start < r.end && r.start < best.end)) {
      ranges.push({ start: best.start, end: best.end });
    }
  }
  if (ranges.length === 0) return whole.map(({ start, end }) => ({ start, end }));
  return ranges.sort((a, b) => a.start - b.start);
}

export interface HighlightOptions {
  /** Inserted before each match. Default: `'<mark>'`. */
  open?: string;
  /** Inserted after each match. Default: `'</mark>'`. */
  close?: string;
  /** Escape `& < > " '` in the text so the result is safe HTML. Default: `true`. */
  escapeHtml?: boolean;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtmlText = (s: string): string => s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!);

/**
 * Wrap the given ranges of `text` in markers, e.g. `<mark>…</mark>`.
 * Overlapping or touching ranges are merged.
 *
 * @example
 * const text = 'ខ្ញុំចង់ទៅភ្នំពេញ';
 * highlight(text, findMatches(text, 'phnom penh'));
 * // 'ខ្ញុំចង់ទៅ<mark>ភ្នំពេញ</mark>'
 */
export function highlight(
  text: string,
  ranges: readonly KhmerTextRange[],
  options: HighlightOptions = {},
): string {
  const { open = '<mark>', close = '</mark>', escapeHtml = true } = options;
  const esc = escapeHtml ? escapeHtmlText : (s: string) => s;
  const sorted = ranges
    .map((r) => ({ start: Math.max(0, r.start), end: Math.min(text.length, r.end) }))
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  let i = 0;
  while (i < sorted.length) {
    const start = Math.max(sorted[i]!.start, pos);
    let end = sorted[i]!.end;
    i++;
    while (i < sorted.length && sorted[i]!.start <= end) {
      end = Math.max(end, sorted[i]!.end);
      i++;
    }
    if (end <= start) continue;
    out += esc(text.slice(pos, start)) + open + esc(text.slice(start, end)) + close;
    pos = end;
  }
  return out + esc(text.slice(pos));
}
