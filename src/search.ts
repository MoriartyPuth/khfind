import { matchRanges, type KhmerTextRange } from './match.js';
import { knownSpellingsFor, type KhmerKnownSpellings } from './spellings.js';
import { normalizeKhmer } from './normalizer.js';
import { toArabicDigits } from './numbers.js';
import {
  isKhmerDigitCode,
  isKhmerPhoneticChar,
  normalizeLatinWord,
  parseKhmerSyllables,
  skeletonWord,
} from './phonology.js';
import {
  computeCharMask,
  popcount32,
  prepareQuery,
  singleLetters,
  soundDistanceTokens,
  soundTokens,
  type PreparedQuery,
} from './scoring.js';

export {
  findMatches,
  highlight,
  type FindMatchesOptions,
  type HighlightOptions,
  type KhmerTextMatch,
  type KhmerTextRange,
} from './match.js';

export { KHMER_KNOWN_SPELLINGS, type KhmerKnownSpellings } from './spellings.js';

export {
  parseKhmerSyllables,
  toPhonetic,
  toSkeleton,
  type KhmerSeries,
  type KhmerSyllable,
} from './phonology.js';

// ============================================================================
// Fuzzy Search Engine: createKhmerSearch<T>
// ============================================================================

/**
 * Weighted field specification for `createKhmerSearch`.
 */
export interface KhmerSearchKeyOption<T> {
  name: (keyof T & string) | (string & {});
  /**
   * Relative importance of this field (must be > 0). Default: `1`.
   * Matches on lower-weight fields score up to `0.2` worse than the same match on the
   * highest-weight field, scaled by `1 - weight / maxWeight`.
   */
  weight?: number;
}

/**
 * Key definition accepted by `createKhmerSearch` (string field path or weighted object).
 */
export type KhmerSearchKey<T> = (keyof T & string) | (string & {}) | KhmerSearchKeyOption<T>;

/**
 * Configuration options for `createKhmerSearch`.
 */
export interface KhmerSearchOptions<T> {
  /** Fields to index and search. Omit when searching `string[]`. */
  keys?: KhmerSearchKey<T>[];
  /**
   * Highest score to accept, in `[0, 1]`, where `0` is exact. Default: `0.45`. If nothing
   * passes, search looks once more for looser spellings and returns only the closest records.
   */
  threshold?: number;
  /** Maximum number of results to return. Default: `50`. */
  limit?: number;
  /**
   * Your own romanised -> Khmer spellings, added to the built-in table
   * (`KHMER_KNOWN_SPELLINGS`). When the query is one of them, records containing that
   * Khmer spelling rank first. Pass `false` to turn known spellings off.
   */
  knownSpellings?: KhmerKnownSpellings | false;
  /** Use the built-in table of common names and words. Default: `true`. */
  builtInSpellings?: boolean;
}

/**
 * Search match item returned by `search()`.
 */
export interface KhmerSearchResult<T> {
  item: T;
  /** Match score in `[0, 1]`, lower is better (`0` = exact match). */
  score: number;
  /** Original index of the item in the indexed dataset. */
  refIndex: number;
  /** Name of the field that produced the best score (for object datasets). */
  matchedField?: string;
  /**
   * Where the query sounds in the matched field's original text (or the string item),
   * ready for `highlight()`. Empty when the match came from the whole field rather than
   * one place in it.
   */
  ranges: KhmerTextRange[];
}

/**
 * Search override options passed per `.search(query, options)` call.
 */
export interface KhmerSearchCallOptions {
  threshold?: number;
  limit?: number;
}

/**
 * Search engine instance returned by `createKhmerSearch`.
 */
export interface KhmerSearchIndex<T> {
  search(query: string, options?: KhmerSearchCallOptions): KhmerSearchResult<T>[];
  add(item: T): void;
  addAll(items: readonly T[]): void;
  remove(predicate: (item: T, refIndex: number) => boolean): number;
  size(): number;
}

interface IndexedToken {
  phonetic: string;
  skeleton: string;
  charMask: number;
}

interface IndexedSpan {
  phonetic: string;
  skeleton: string;
  charMask: number;
  start: number;
  spanLen: number;
}

interface IndexedField {
  keyName: string;
  weight: number;
  /** The field's original text, for match ranges. */
  raw: string;
  norm: string;
  phoneticJoined: string;
  skeletonJoined: string;
  syllables: IndexedToken[];
  spans: IndexedSpan[];
  charMask: number;
}

interface IndexedRecord<T> {
  item: T;
  refIndex: number;
  fields: IndexedField[];
  combinedMask: number;
}




function readNestedField(obj: unknown, path: string): string {
  if (typeof obj === 'string') return obj;
  if (obj === null || typeof obj !== 'object') return '';

  const record = obj as Record<string, unknown>;
  if (!path.includes('.')) {
    const val = record[path];
    return val === null || val === undefined ? '' : String(val);
  }

  const parts = path.split('.');
  let cur: unknown = obj;
  for (let i = 0; i < parts.length; i++) {
    if (cur === null || typeof cur !== 'object') return '';
    cur = (cur as Record<string, unknown>)[parts[i]!];
  }
  return cur === null || cur === undefined ? '' : String(cur);
}

function buildIndexedTokens(normalizedText: string): IndexedToken[] {
  const tokens: IndexedToken[] = [];
  const len = normalizedText.length;
  let i = 0;

  while (i < len) {
    const c = normalizedText.charCodeAt(i);
    if (isKhmerPhoneticChar(c)) {
      const start = i;
      while (i < len && isKhmerPhoneticChar(normalizedText.charCodeAt(i))) {
        i++;
      }
      const syls = parseKhmerSyllables(normalizedText.slice(start, i));
      for (let s = 0; s < syls.length; s++) {
        const p = syls[s]!.phonetic;
        if (p) {
          const sk = skeletonWord(p);
          tokens.push({ phonetic: p, skeleton: sk, charMask: computeCharMask(sk) });
        }
      }
      continue;
    }

    if (isKhmerDigitCode(c)) {
      const d = String(c - 0x17e0);
      tokens.push({ phonetic: d, skeleton: d, charMask: computeCharMask(d) });
      i++;
      continue;
    }

    if ((c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39)) {
      const start = i;
      while (i < len) {
        const ch = normalizedText.charCodeAt(i);
        if ((ch >= 0x61 && ch <= 0x7a) || (ch >= 0x30 && ch <= 0x39)) {
          i++;
        } else {
          break;
        }
      }
      const p = normalizeLatinWord(normalizedText.slice(start, i));
      if (p) {
        const sk = skeletonWord(p);
        tokens.push({ phonetic: p, skeleton: sk, charMask: computeCharMask(sk) });
      }
      continue;
    }

    i++;
  }

  return tokens;
}

function indexField(keyName: string, weight: number, rawValue: string): IndexedField {
  const norm = toArabicDigits(normalizeKhmer(rawValue)).trim().toLowerCase();
  const syllables = buildIndexedTokens(norm);

  let phoneticJoined = '';
  for (let i = 0; i < syllables.length; i++) {
    phoneticJoined += syllables[i]!.phonetic;
  }
  phoneticJoined = singleLetters(phoneticJoined);
  const skeletonJoined = skeletonWord(phoneticJoined);
  const charMask = computeCharMask(skeletonJoined);

  // Precompute 1..3-syllable spans once at index time so search() does zero string allocations
  const spans: IndexedSpan[] = [];
  const maxSpan = Math.min(3, syllables.length);
  for (let start = 0; start < syllables.length; start++) {
    let spanPhon = '';
    let spanSkel = '';
    let spanMask = 0;
    for (let spanLen = 1; spanLen <= maxSpan && start + spanLen <= syllables.length; spanLen++) {
      const syl = syllables[start + spanLen - 1]!;
      spanPhon += syl.phonetic;
      spanSkel += syl.skeleton;
      spanMask |= syl.charMask;
      spans.push({
        phonetic: singleLetters(spanPhon),
        skeleton: spanSkel,
        charMask: spanMask,
        start,
        spanLen,
      });
    }
  }

  return {
    keyName,
    weight,
    raw: rawValue,
    norm,
    phoneticJoined,
    skeletonJoined,
    syllables,
    spans,
    charMask,
  };
}



/** A query word (or the whole query) ready to compare with many pieces of text. */
interface SoundQuery {
  phonetic: string;
  tokens: number[];
  /** Highest distance worth measuring for this word. */
  maxDistance: number;
  /** Turns a distance into a score. */
  scale: number;
  /** Scores already worked out: the same syllables come up again and again in a list. */
  seen: Map<string, number>;
}

/** Score for a word that sounds the same but isn't spelled the same. */
const SAME_SOUND = 0.01;
/** How fast scores grow with sound distance: the default 0.45 allows a distance of about 0.17. */
const DISTANCE_SCALE = 2.6;
/** The second look, when nothing passed: allow this many times the distance... */
const SECOND_LOOK_REACH = 2;
/** ...but only return records about as close as the closest one. */
const SECOND_LOOK_MARGIN = 0.03;

/** Added when a several-word query is close as a whole but one of its words isn't there. */
const MISSING_WORD_PENALTY = 0.1;

function soundQuery(phonetic: string, threshold: number, reach: number): SoundQuery {
  const single = singleLetters(phonetic);
  // Short words carry little evidence, so they need a closer match.
  const scale = DISTANCE_SCALE / reach / Math.min(1, Math.max(0.7, single.length / 6));
  return {
    phonetic: single,
    tokens: soundTokens(single),
    maxDistance: (threshold - SAME_SOUND) / scale,
    scale,
    seen: new Map(),
  };
}

/** `0.01` when they sound the same, higher the more they differ, `1` when past the threshold. */
function soundScore(q: SoundQuery, phonetic: string): number {
  if (q.phonetic === phonetic) return SAME_SOUND;
  let score = q.seen.get(phonetic);
  if (score === undefined) {
    const distance = soundDistanceTokens(q.tokens, phonetic, q.maxDistance);
    score = distance > q.maxDistance ? 1 : SAME_SOUND + distance * q.scale;
    q.seen.set(phonetic, score);
  }
  return score;
}

interface FieldQuery extends PreparedQuery {
  whole: SoundQuery;
  words: SoundQuery[];
}

function scoreField(field: IndexedField, query: FieldQuery, threshold: number): number {
  if (!field.norm) return 1;

  // The query's own letters are in the field.
  if (field.norm === query.norm) return 0;
  if (field.norm.startsWith(query.norm)) {
    return 0.02 + 0.02 * (1 - query.norm.length / field.norm.length);
  }
  if (query.norm.length >= 2 && field.norm.includes(query.norm)) {
    return 0.06 + 0.05 * (1 - query.norm.length / field.norm.length);
  }

  const { whole, words } = query;
  if (!whole.phonetic) return 1;

  // The whole query against the whole field.
  const wholeScore = soundScore(whole, field.phoneticJoined);
  let best = wholeScore;
  if (best <= SAME_SOUND) return best;

  // The query's sound starts the field, or sits inside it (also covers half-typed words).
  const share = whole.phonetic.length / field.phoneticJoined.length;
  if (whole.phonetic.length >= 3 && field.phoneticJoined.startsWith(whole.phonetic)) {
    best = Math.min(best, 0.04 + 0.04 * (1 - share));
  } else if (whole.phonetic.length >= 4 && field.phoneticJoined.includes(whole.phonetic)) {
    best = Math.min(best, 0.07 + 0.04 * (1 - share));
  }

  // Each query word against the field's syllables. Every word has to be there.
  const sylCount = field.syllables.length;
  if (words.length === 0 || (words.length === 1 && sylCount <= 1)) return best;

  let sum = 0;
  let worst = 0;
  let previousStart = -1;
  let outOfOrder = 0;
  let covered = 0;
  for (let w = 0; w < words.length; w++) {
    const word = words[w]!;
    const { mask, minSharedBits } = query.tokens[w]!;
    let wordScore = 1;
    let wordStart = -1;
    let wordSpan = 1;
    for (const span of field.spans) {
      if (minSharedBits > 0 && popcount32(span.charMask & mask) < minSharedBits) continue;
      const score = soundScore(word, span.phonetic) + span.start * 0.005;
      if (score < wordScore) {
        wordScore = score;
        wordStart = span.start;
        wordSpan = span.spanLen;
        if (score <= 0.015) break;
      }
    }
    if (wordScore > threshold) {
      // Close as a whole, but one word is wrong: "kampong cham" is not កំពង់ធំ.
      return words.length > 1 && best === wholeScore ? Math.min(1, best + MISSING_WORD_PENALTY) : best;
    }
    sum += wordScore;
    worst = Math.max(worst, wordScore);
    covered += wordSpan;
    if (wordStart < previousStart) outOfOrder++;
    previousStart = wordStart;
  }
  // One badly matching word counts for more than its share.
  const uncovered = Math.max(0, (sylCount - covered) / sylCount);
  return Math.min(best, (sum / words.length + worst) / 2 + 0.1 * outOfOrder + 0.04 * uncovered);
}

/**
 * Score added to a match on a field with weight `w`: `WEIGHT_PENALTY * (1 - w / maxWeight)`.
 * The highest-weight field gets no penalty. With weights 2 and 1, an exact match on the
 * weight-1 field scores 0.1, so any closer match on the weight-2 field ranks first.
 */
const WEIGHT_PENALTY = 0.2;

/**
 * When a query's known Khmer spelling is in the list, records that only sound like it move down by
 * this much, so "angkor" puts អង្គរ (Angkor) above អង្ករ (rice).
 */
const SOUND_ALIKE_PENALTY = 0.1;

/**
 * Create a zero-dependency Fuse.js-style Khmer phonetic & fuzzy search index.
 */
export function createKhmerSearch<T>(
  items: readonly T[],
  options: KhmerSearchOptions<T> = {},
): KhmerSearchIndex<T> {
  const defaultThreshold = options.threshold ?? 0.45;
  const defaultLimit = options.limit ?? 50;

  const normalizedKeys: { name: string; weight: number }[] = (options.keys ?? []).map((k) =>
    typeof k === 'string'
      ? { name: k, weight: 1 }
      : { name: String(k.name), weight: k.weight ?? 1 },
  );

  let maxWeight = 0;
  for (let i = 0; i < normalizedKeys.length; i++) {
    const { name, weight } = normalizedKeys[i]!;
    if (!Number.isFinite(weight) || weight <= 0) {
      throw new RangeError(`Key "${name}" has invalid weight ${String(weight)}; weights must be > 0`);
    }
    if (weight > maxWeight) maxWeight = weight;
  }

  const records: IndexedRecord<T>[] = [];
  let nextRefIndex = 0;

  function indexItem(item: T): IndexedRecord<T> {
    const fields: IndexedField[] = [];
    let combinedMask = 0;

    if (normalizedKeys.length === 0) {
      const f = indexField('', 1, typeof item === 'string' ? item : String(item));
      fields.push(f);
      combinedMask = f.charMask;
    } else {
      for (let i = 0; i < normalizedKeys.length; i++) {
        const keySpec = normalizedKeys[i]!;
        const val = readNestedField(item, keySpec.name);
        if (val) {
          const f = indexField(keySpec.name, keySpec.weight, val);
          fields.push(f);
          combinedMask |= f.charMask;
        }
      }
    }

    return {
      item,
      refIndex: nextRefIndex++,
      fields,
      combinedMask,
    };
  }

  for (let i = 0; i < items.length; i++) {
    records.push(indexItem(items[i]!));
  }

  return {
    search(query: string, callOptions: KhmerSearchCallOptions = {}): KhmerSearchResult<T>[] {
      const threshold = callOptions.threshold ?? defaultThreshold;
      const limit = callOptions.limit ?? defaultLimit;

      const prepared = prepareQuery(query, threshold);
      if (!prepared) return [];
      // Khmer spellings of a known romanised query (bokor -> បូកគោ) are looked for too.
      const spelling = { knownSpellings: options.knownSpellings, builtInSpellings: options.builtInSpellings };
      const knownForms = knownSpellingsFor(query, options.knownSpellings, options.builtInSpellings ?? true)
        .map((form) => normalizeKhmer(form));
      const hasKnownForm = (field: IndexedField): boolean => knownForms.some((f) => field.norm.includes(f));
      const knownInList = knownForms.length > 0 && records.some((rec) => rec.fields.some(hasKnownForm));
      const qMask = prepared.mask;
      const qBits = prepared.maskBits;
      const minSharedBits =
        qBits >= 3 ? Math.max(2, Math.floor(qBits * (1 - Math.min(0.85, threshold * 1.1)))) : qBits >= 2 ? 1 : 0;

      const matchedText = new Map<KhmerSearchResult<T>, string>();
      const scan = (reach: number): KhmerSearchResult<T>[] => {
        const matches: KhmerSearchResult<T>[] = [];
        const fieldQuery: FieldQuery = {
          ...prepared,
          whole: soundQuery(prepared.joinedPhonetic, threshold, reach),
          words: prepared.tokens.map((t) => soundQuery(t.phonetic, threshold, reach)),
        };
        for (let i = 0; i < records.length; i++) {
          const rec = records[i]!;

          // Ultra-fast 32-bit consonant bitmask pre-filter
          if (minSharedBits > 0 && !knownInList) {
            const shared = popcount32(rec.combinedMask & qMask);
            if (shared < minSharedBits) continue;
          }

          let bestScore = 1;
          let bestField: string | undefined;
          let bestRaw = '';

          for (let fIdx = 0; fIdx < rec.fields.length; fIdx++) {
            const field = rec.fields[fIdx]!;
            let rawScore = scoreField(field, fieldQuery, threshold);
            if (knownInList) {
              const form = knownForms.find((f) => field.norm.includes(f));
              if (form !== undefined) {
                // The intended spelling: 0 for the word itself, a little more in a longer name.
                rawScore = Math.min(rawScore, 0.05 * (1 - form.length / field.norm.length));
              } else if (/[\u1780-\u17FF]/.test(field.norm)) {
                rawScore += SOUND_ALIKE_PENALTY;
              }
            }
            if (rawScore > threshold) continue;

            // Lower-weight fields are pushed down so a good match on the highest-weight
            // field outranks an exact match on a minor one (see WEIGHT_PENALTY).
            const weightPenalty =
              normalizedKeys.length > 1 ? WEIGHT_PENALTY * (1 - field.weight / maxWeight) : 0;
            const weightedScore = Math.min(1, rawScore + weightPenalty);

            if (weightedScore < bestScore) {
              bestScore = weightedScore;
              bestField = field.keyName || undefined;
              bestRaw = field.raw;
            }
          }

          if (bestScore <= threshold) {
            const res: KhmerSearchResult<T> = {
              item: rec.item,
              score: Math.round(bestScore * 10000) / 10000,
              refIndex: rec.refIndex,
              ranges: [],
            };
            if (bestField !== undefined) {
              res.matchedField = bestField;
            }
            matches.push(res);
            matchedText.set(res, bestRaw);
          }
        }

        matches.sort((a, b) => {
          if (a.score !== b.score) return a.score - b.score;
          return a.refIndex - b.refIndex;
        });
        return matches;
      };

      let matches = scan(1);
      if (matches.length === 0) {
        // Nothing is close: a loosely spelled query may still have one clear best answer.
        const loose = scan(SECOND_LOOK_REACH);
        matches = loose.filter((r) => r.score <= loose[0]!.score + SECOND_LOOK_MARGIN);
      }

      const top = limit >= 0 && matches.length > limit ? matches.slice(0, limit) : matches;
      // Only the returned results pay for locating the match inside their text.
      const rangeThreshold = Math.min(0.5, Math.max(threshold, 0.35));
      for (const res of top) {
        res.ranges = matchRanges(matchedText.get(res) ?? '', query, rangeThreshold, spelling);
      }
      return top;
    },

    add(item: T): void {
      records.push(indexItem(item));
    },

    addAll(newItems: readonly T[]): void {
      for (let i = 0; i < newItems.length; i++) {
        records.push(indexItem(newItems[i]!));
      }
    },

    remove(predicate: (item: T, refIndex: number) => boolean): number {
      let removed = 0;
      for (let i = records.length - 1; i >= 0; i--) {
        const rec = records[i]!;
        if (predicate(rec.item, rec.refIndex)) {
          records.splice(i, 1);
          removed++;
        }
      }
      return removed;
    },

    size(): number {
      return records.length;
    },
  };
}
