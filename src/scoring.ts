/**
 * Internal: query preparation and phonetic distance scoring shared by
 * createKhmerSearch and findMatches.
 */
import { normalizeKhmer } from './normalizer.js';
import { toArabicDigits } from './numbers.js';
import { skeletonWord, toPhonetic, toSkeleton } from './phonology.js';

export interface QueryToken {
  norm: string;
  phonetic: string;
  skeleton: string;
  mask: number;
  minSharedBits: number;
}

export interface PreparedQuery {
  norm: string;
  joinedPhonetic: string;
  joinedSkeleton: string;
  tokens: QueryToken[];
  mask: number;
  maskBits: number;
}

// Module-level scratch buffer for zero-allocation bounded Levenshtein
let dpPrev = new Int32Array(256);
let dpCurr = new Int32Array(256);

function ensureDpCapacity(needed: number): void {
  if (needed > dpPrev.length) {
    const nextSize = Math.max(needed, dpPrev.length * 2);
    dpPrev = new Int32Array(nextSize);
    dpCurr = new Int32Array(nextSize);
  }
}

// a=0x61 e=0x65 i=0x69 o=0x6f u=0x75
function farVowels(a: number, b: number): boolean {
  const pair = a < b ? a * 256 + b : b * 256 + a;
  return pair === 0x6169 || pair === 0x6175 || pair === 0x6575 || pair === 0x696f;
}

function isVowelAscii(ch: number): boolean {
  return ch === 0x61 || ch === 0x65 || ch === 0x69 || ch === 0x6f || ch === 0x75;
}

function substitutionCost(a: number, b: number): number {
  if (a === b) return 0;
  // Low substitution cost between coda -s and -h (e.g. khpos vs khpoh)
  if ((a === 0x73 && b === 0x68) || (a === 0x68 && b === 0x73)) return 30;
  // Vowel drift in Khmerglish: neighbouring vowels (a/o, a/e, e/i, o/u) are confused all
  // the time; distant ones (a/u, a/i, e/u, o/i) rarely are.
  if (isVowelAscii(a) && isVowelAscii(b)) return farVowels(a, b) ? 70 : 35;
  // Voicing / stop pairs in Khmerglish (b/p, d/t, g/k)
  if (
    (a === 0x62 && b === 0x70) ||
    (a === 0x70 && b === 0x62) ||
    (a === 0x64 && b === 0x74) ||
    (a === 0x74 && b === 0x64)
  ) {
    return 55;
  }
  return 100;
}

/** Adding or dropping a vowel is a small change in Khmerglish (kep/kaep, tuk/touk); a consonant is not. */
const INDEL_VOWEL = 50;
const INDEL_CONSONANT = 100;
function indelCost(ch: number): number {
  return isVowelAscii(ch) ? INDEL_VOWEL : INDEL_CONSONANT;
}

/**
 * Weighted Levenshtein distance scaled by 100, bounded by `maxScaledCost`.
 * Returns `maxScaledCost + 1` immediately when exceeded.
 */
export function boundedPhoneticDistance(a: string, b: string, maxScaledCost: number): number {
  const m = a.length;
  const n = b.length;
  // Every extra character costs at least a vowel's insertion.
  if (Math.abs(m - n) * INDEL_VOWEL > maxScaledCost) return maxScaledCost + 1;

  ensureDpCapacity(n + 1);
  dpPrev[0] = 0;
  for (let j = 1; j <= n; j++) {
    dpPrev[j] = dpPrev[j - 1]! + indelCost(b.charCodeAt(j - 1));
  }
  if (m === 0) return dpPrev[n]! <= maxScaledCost ? dpPrev[n]! : maxScaledCost + 1;

  for (let i = 1; i <= m; i++) {
    const ca = a.charCodeAt(i - 1);
    const delCost = indelCost(ca);
    dpCurr[0] = dpPrev[0]! + delCost;
    let rowMin = dpCurr[0]!;

    for (let j = 1; j <= n; j++) {
      const cb = b.charCodeAt(j - 1);
      const del = dpPrev[j]! + delCost;
      const ins = dpCurr[j - 1]! + indelCost(cb);
      const sub = dpPrev[j - 1]! + substitutionCost(ca, cb);
      const best = del < ins ? (del < sub ? del : sub) : ins < sub ? ins : sub;
      dpCurr[j] = best;
      if (best < rowMin) rowMin = best;
    }

    if (rowMin > maxScaledCost) {
      return maxScaledCost + 1;
    }

    const tmp = dpPrev;
    dpPrev = dpCurr;
    dpCurr = tmp;
  }

  const finalCost = dpPrev[n]!;
  return finalCost <= maxScaledCost ? finalCost : maxScaledCost + 1;
}

export function computeCharMask(str: string): number {
  let mask = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c >= 0x61 && c <= 0x7a) {
      mask |= 1 << (c - 0x61);
    } else if (c >= 0x30 && c <= 0x39) {
      mask |= 1 << (26 + (c % 6));
    }
  }
  return mask;
}

export function popcount32(x: number): number {
  let v = x | 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function prepareQuery(query: string, threshold: number): PreparedQuery | null {
  const norm = toArabicDigits(normalizeKhmer(query)).trim().toLowerCase();
  if (!norm) return null;

  const rawWords = norm.split(/\s+/).filter(Boolean);
  const tokens: QueryToken[] = [];
  let joinedPhonetic = '';

  for (let i = 0; i < rawWords.length; i++) {
    const w = rawWords[i]!;
    const p = toPhonetic(w).replace(/\s+/g, '');
    const sk = toSkeleton(p).replace(/\s+/g, '');
    if (p || sk) {
      const tMask = computeCharMask(sk);
      const tBits = popcount32(tMask);
      const minSharedBits =
        tBits >= 4
          ? Math.max(1, Math.floor(tBits * (1 - Math.min(0.85, threshold * 1.15))))
          : tBits >= 2
            ? 1
            : 0;
      tokens.push({ norm: w, phonetic: p, skeleton: sk, mask: tMask, minSharedBits });
      joinedPhonetic += p;
    }
  }

  if (!joinedPhonetic && !norm) return null;

  const joinedSkeleton = skeletonWord(joinedPhonetic);
  const mask = computeCharMask(joinedSkeleton);

  return {
    norm,
    joinedPhonetic,
    joinedSkeleton,
    tokens,
    mask,
    maskBits: popcount32(mask),
  };
}

export function scoreStringPair(
  qPhonetic: string,
  qSkeleton: string,
  tPhonetic: string,
  tSkeleton: string,
  threshold: number,
): number {
  if (!qPhonetic || !tPhonetic) return 1;

  if (qPhonetic === tPhonetic) return 0.01;
  if (tPhonetic.startsWith(qPhonetic) && qPhonetic.length >= 2) {
    return 0.04 + 0.04 * (1 - qPhonetic.length / tPhonetic.length);
  }

  let best = 1;
  const maxPhonLen = Math.max(qPhonetic.length, tPhonetic.length);
  const maxPhonCost = Math.floor(maxPhonLen * 100 * Math.min(0.95, threshold + 0.15));
  const phonLenDiffTooLarge = Math.abs(qPhonetic.length - tPhonetic.length) * INDEL_VOWEL > maxPhonCost;

  let skelClose = false;
  if (qSkeleton && tSkeleton) {
    if (qSkeleton === tSkeleton) {
      skelClose = true;
      const phonDist = phonLenDiffTooLarge
        ? maxPhonCost + 1
        : boundedPhoneticDistance(qPhonetic, tPhonetic, maxPhonCost);
      const phonRatio = phonDist <= maxPhonCost ? phonDist / (maxPhonLen * 100) : 1;
      best = 0.03 + 0.08 * phonRatio;
      return best;
    } else if (tSkeleton.startsWith(qSkeleton) && qSkeleton.length >= 2) {
      skelClose = true;
      const phonDist = phonLenDiffTooLarge
        ? maxPhonCost + 1
        : boundedPhoneticDistance(qPhonetic, tPhonetic, maxPhonCost);
      const phonRatio = phonDist <= maxPhonCost ? phonDist / (maxPhonLen * 100) : 1;
      best = 0.08 + 0.05 * (1 - qSkeleton.length / tSkeleton.length) + 0.04 * phonRatio;
    } else {
      const maxSkelLen = Math.max(qSkeleton.length, tSkeleton.length);
      const maxSkelCost = Math.floor(maxSkelLen * 100 * Math.min(0.95, threshold + 0.15));
      const skelDist = boundedPhoneticDistance(qSkeleton, tSkeleton, maxSkelCost);
      if (skelDist <= maxSkelCost) {
        skelClose = true;
        const skelScore = skelDist / (maxSkelLen * 100) + 0.06;
        if (skelScore < best) best = skelScore;
      }
    }
  }

  // Only run full phonetic Levenshtein when lengths are compatible AND skeleton wasn't wildly off
  if (!phonLenDiffTooLarge && (skelClose || qPhonetic.length <= 4)) {
    const phonDist = boundedPhoneticDistance(qPhonetic, tPhonetic, maxPhonCost);
    if (phonDist <= maxPhonCost) {
      const phonRatio = phonDist / (maxPhonLen * 100);
      if (phonRatio < best) best = phonRatio;
    }
  }

  return best;
}

/*
 * Sound distance on whole vowel sounds (used by findMatches).
 *
 * The letter-level distance above treats "ie" as two separate vowels, so សៀម (siem)
 * and សម (sam) look close, while កែប (kaep) and "kep" look further apart than they are.
 * Here each run of vowels is one unit: ae/e, ea/a, ou/u, ei/e are the same vowel
 * written differently (cheap), neighbouring vowels are close, and the rest are far.
 */
const VOWEL_GROUP_WEIGHT = 100;
const CONSONANT_WEIGHT = 100;
const VOWEL_GROUP_INDEL = 50;

function isVowelChar(c: string): boolean {
  return c === 'a' || c === 'e' || c === 'i' || c === 'o' || c === 'u';
}

function soundTokens(s: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    if (isVowelChar(s[i]!)) {
      let j = i + 1;
      while (j < s.length && isVowelChar(s[j]!)) j++;
      out.push(s.slice(i, j));
      i = j;
    } else {
      out.push(s[i]!);
      i++;
    }
  }
  return out;
}

const CLOSE_SINGLE_VOWELS = new Set(['ao', 'ae', 'ei', 'ou']);

function vowelGroupCost(a: string, b: string): number {
  if (a === b) return 0;
  // One spelling of the vowel contains the other, or they share a letter at the same end:
  // ae/e, ea/a, ou/u, ei/e, uo/o, oe/o.
  if (a.includes(b) || b.includes(a) || a[0] === b[0] || a[a.length - 1] === b[b.length - 1]) return 25;
  const pair = [a[0]!, b[0]!].sort().join('');
  if (a.length === 1 && b.length === 1 && CLOSE_SINGLE_VOWELS.has(pair)) return 35;
  return VOWEL_GROUP_WEIGHT;
}

function tokenCost(t: string, next?: string): number {
  if (isVowelChar(t[0]!)) return VOWEL_GROUP_INDEL;
  // A dropped h (pnom/phnom) is a small difference, and so is an r that ends a syllable,
  // which romanised names often write but Khmer doesn't sound (Angkor, Bokor). An r that
  // starts a syllable (krong/kong) is a real consonant.
  if (t === 'h') return 50;
  if (t === 'r' && (next === undefined || !isVowelChar(next[0]!))) return 50;
  return CONSONANT_WEIGHT;
}

function tokenSubstitution(a: string, b: string): number {
  if (a === b) return 0;
  const va = isVowelChar(a[0]!);
  const vb = isVowelChar(b[0]!);
  if (va && vb) return vowelGroupCost(a, b);
  if (va || vb) return CONSONANT_WEIGHT + VOWEL_GROUP_INDEL;
  return substitutionCost(a.charCodeAt(0), b.charCodeAt(0));
}

/**
 * Distance between two phonetic strings as a share of the longer one's weight, in
 * `[0, 1+]`. `0` means they sound the same.
 */
export function soundDistanceRatio(a: string, b: string): number {
  const ta = soundTokens(a);
  const tb = soundTokens(b);
  const weight = (ts: string[]) => ts.reduce((n, t) => n + (isVowelChar(t[0]!) ? VOWEL_GROUP_WEIGHT : CONSONANT_WEIGHT), 0);
  const total = Math.max(weight(ta), weight(tb));
  if (total === 0) return 0;
  let prev = new Array<number>(tb.length + 1);
  prev[0] = 0;
  for (let j = 1; j <= tb.length; j++) prev[j] = prev[j - 1]! + tokenCost(tb[j - 1]!, tb[j]);
  for (let i = 1; i <= ta.length; i++) {
    const cur = new Array<number>(tb.length + 1);
    const del = tokenCost(ta[i - 1]!, ta[i]);
    cur[0] = prev[0]! + del;
    for (let j = 1; j <= tb.length; j++) {
      cur[j] = Math.min(prev[j]! + del, cur[j - 1]! + tokenCost(tb[j - 1]!, tb[j]), prev[j - 1]! + tokenSubstitution(ta[i - 1]!, tb[j - 1]!));
    }
    prev = cur;
  }
  return prev[tb.length]! / total;
}
