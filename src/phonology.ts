/**
 * Internal: Khmer phonology (syllables, register, vowels, codas), Khmerglish
 * normalization and consonant skeletons. Public names are re-exported from search.ts.
 */
import { COENG, isKhmerConsonant, scanCluster, type ClusterScan } from './cluster.js';
import { normalizeKhmer } from './normalizer.js';
import { toArabicDigits } from './numbers.js';

/**
 * Khmer register series (1 = First Series / A-series, 2 = Second Series / O-series).
 */
export type KhmerSeries = 1 | 2;

/**
 * Parsed phonological representation of a single Khmer syllable.
 */
export interface KhmerSyllable {
  /** Original Khmer substring for this syllable. */
  raw: string;
  /** Phonetic onset consonant(s). */
  onset: string;
  /** Resolved register series after cluster sonorant inheritance and shifters. */
  register: KhmerSeries;
  /** Phonetic vowel nucleus. */
  vowel: string;
  /** Phonetic coda consonant. */
  coda: string;
  /** Combined phonetic form (`onset + vowel + coda`). */
  phonetic: string;
  /** Index of this syllable's first character in the parsed string. */
  start: number;
  /** Index just past this syllable's last character (`raw === input.slice(start, end)`). */
  end: number;
  /**
   * Where the written final consonant starts, when the syllable ends in one
   * (`input.slice(codaStart, end)`). Khmer has no spaces, so that consonant may really
   * begin the next word; search uses this to try both readings.
   */
  codaStart?: number;
}

interface ConsonantInfo {
  series: KhmerSeries;
  onset: string;
  coda: string;
  sonorant: boolean;
  canBeCoda: boolean;
}

// 33 Khmer consonants: U+1780 .. U+17A2
const CONSONANTS: ReadonlyMap<number, ConsonantInfo> = new Map([
  [0x1780, { series: 1, onset: 'k', coda: 'k', sonorant: false, canBeCoda: true }], // ក
  [0x1781, { series: 1, onset: 'kh', coda: 'k', sonorant: false, canBeCoda: true }], // ខ
  [0x1782, { series: 2, onset: 'k', coda: 'k', sonorant: false, canBeCoda: true }], // គ
  [0x1783, { series: 2, onset: 'kh', coda: 'k', sonorant: false, canBeCoda: true }], // ឃ
  [0x1784, { series: 2, onset: 'ng', coda: 'ng', sonorant: true, canBeCoda: true }], // ង
  [0x1785, { series: 1, onset: 'ch', coda: 'ch', sonorant: false, canBeCoda: true }], // ច
  [0x1786, { series: 1, onset: 'chh', coda: 'ch', sonorant: false, canBeCoda: true }], // ឆ
  [0x1787, { series: 2, onset: 'ch', coda: 'ch', sonorant: false, canBeCoda: true }], // ជ
  [0x1788, { series: 2, onset: 'chh', coda: 'ch', sonorant: false, canBeCoda: true }], // ឈ
  [0x1789, { series: 2, onset: 'nh', coda: 'nh', sonorant: true, canBeCoda: true }], // ញ
  [0x178a, { series: 1, onset: 'd', coda: 't', sonorant: false, canBeCoda: true }], // ដ
  [0x178b, { series: 1, onset: 'th', coda: 't', sonorant: false, canBeCoda: true }], // ឋ
  [0x178c, { series: 2, onset: 'd', coda: 't', sonorant: false, canBeCoda: true }], // ឌ
  [0x178d, { series: 2, onset: 'th', coda: 't', sonorant: false, canBeCoda: true }], // ឍ
  [0x178e, { series: 1, onset: 'n', coda: 'n', sonorant: true, canBeCoda: true }], // ណ
  [0x178f, { series: 1, onset: 't', coda: 't', sonorant: false, canBeCoda: true }], // ត
  [0x1790, { series: 1, onset: 'th', coda: 't', sonorant: false, canBeCoda: true }], // ថ
  [0x1791, { series: 2, onset: 't', coda: 't', sonorant: false, canBeCoda: true }], // ទ
  [0x1792, { series: 2, onset: 'th', coda: 't', sonorant: false, canBeCoda: true }], // ធ
  [0x1793, { series: 2, onset: 'n', coda: 'n', sonorant: true, canBeCoda: true }], // ន
  [0x1794, { series: 1, onset: 'b', coda: 'p', sonorant: false, canBeCoda: true }], // ប
  [0x1795, { series: 1, onset: 'ph', coda: 'p', sonorant: false, canBeCoda: true }], // ផ
  [0x1796, { series: 2, onset: 'p', coda: 'p', sonorant: false, canBeCoda: true }], // ព
  [0x1797, { series: 2, onset: 'ph', coda: 'p', sonorant: false, canBeCoda: true }], // ភ
  [0x1798, { series: 2, onset: 'm', coda: 'm', sonorant: true, canBeCoda: true }], // ម
  [0x1799, { series: 2, onset: 'y', coda: 'i', sonorant: true, canBeCoda: true }], // យ
  [0x179a, { series: 2, onset: 'r', coda: 'r', sonorant: true, canBeCoda: true }], // រ
  [0x179b, { series: 2, onset: 'l', coda: 'l', sonorant: true, canBeCoda: true }], // ល
  [0x179c, { series: 2, onset: 'v', coda: 'v', sonorant: true, canBeCoda: true }], // វ
  [0x179d, { series: 1, onset: 's', coda: 'h', sonorant: false, canBeCoda: true }], // ឝ
  [0x179e, { series: 1, onset: 's', coda: 'h', sonorant: false, canBeCoda: true }], // ឞ
  [0x179f, { series: 1, onset: 's', coda: 'h', sonorant: false, canBeCoda: true }], // ស
  [0x17a0, { series: 1, onset: 'h', coda: '', sonorant: false, canBeCoda: false }], // ហ
  [0x17a1, { series: 1, onset: 'l', coda: 'l', sonorant: true, canBeCoda: true }], // ឡ
  [0x17a2, { series: 1, onset: '', coda: '', sonorant: false, canBeCoda: false }], // អ
]);

const INDEPENDENT_VOWELS: ReadonlyMap<number, string> = new Map([
  [0x17a3, 'a'], // ឣ (deprecated)
  [0x17a4, 'a'], // ឤ (deprecated)
  [0x17a5, 'ei'], // ឥ
  [0x17a6, 'ei'], // ឦ
  [0x17a7, 'o'], // ឧ
  [0x17a8, 'ok'], // ឨ (deprecated)
  [0x17a9, 'u'], // ឩ
  [0x17aa, 'ov'], // ឪ
  [0x17ab, 'roe'], // ឫ
  [0x17ac, 'roe'], // ឬ
  [0x17ad, 'loe'], // ឭ
  [0x17ae, 'loe'], // ឮ
  [0x17af, 'ae'], // ឯ
  [0x17b0, 'ai'], // ឰ
  [0x17b1, 'ao'], // ឱ
  [0x17b2, 'ao'], // ឲ
  [0x17b3, 'au'], // ឳ
]);

const VOWEL_MAP_S1: ReadonlyMap<number, string> = new Map([
  [0x17b6, 'a'], // ា
  [0x17b7, 'e'], // ិ
  [0x17b8, 'ei'], // ី
  [0x17b9, 'oe'], // ឹ
  [0x17ba, 'oe'], // ឺ
  [0x17bb, 'o'], // ុ
  [0x17bc, 'u'], // ូ
  [0x17bd, 'uo'], // ួ
  [0x17be, 'ae'], // ើ
  [0x17bf, 'oe'], // ឿ
  [0x17c0, 'ie'], // ៀ
  [0x17c1, 'e'], // េ
  [0x17c2, 'ae'], // ែ
  [0x17c3, 'ai'], // ៃ
  [0x17c4, 'ao'], // ោ
  [0x17c5, 'au'], // ៅ
]);

const VOWEL_MAP_S2: ReadonlyMap<number, string> = new Map([
  [0x17b6, 'ea'], // ា
  [0x17b7, 'i'], // ិ
  [0x17b8, 'i'], // ី
  [0x17b9, 'u'], // ឹ
  [0x17ba, 'u'], // ឺ
  [0x17bb, 'u'], // ុ
  [0x17bc, 'u'], // ូ
  [0x17bd, 'uo'], // ួ
  [0x17be, 'oe'], // ើ
  [0x17bf, 'oe'], // ឿ
  [0x17c0, 'ie'], // ៀ
  [0x17c1, 'e'], // េ
  [0x17c2, 'e'], // ែ
  [0x17c3, 'ei'], // ៃ
  [0x17c4, 'o'], // ោ
  [0x17c5, 'ov'], // ៅ
]);

const SHIFTER_MUUSIKATOAN = 0x17c9; // ៉ -> forces Series 1
const SHIFTER_TRIISAP = 0x17ca; // ៊ -> forces Series 2
const NIKAHIT = 0x17c6; // ំ
const REAHMUK = 0x17c7; // ះ
const YUUKALEAPINTU = 0x17c8; // ៈ
const BANTOC = 0x17cb; // ់
const ROBAT = 0x17cc; // ៌
const TOANDAKHIAT = 0x17cd; // ៍ (silences consonant)
const SAMYOK_SANNYA = 0x17d0; // ័

function isPrimaryVowelCode(code: number): boolean {
  return (
    (code >= 0x17b6 && code <= 0x17c8) ||
    code === SAMYOK_SANNYA
  );
}

// Consonants that round Series-1 inherent vowel toward 'o' when acting as coda (ក ខ គ ឃ ង រ)
function roundsSeries1Inherent(codaCode: number): boolean {
  return (
    codaCode === 0x1780 ||
    codaCode === 0x1781 ||
    codaCode === 0x1782 ||
    codaCode === 0x1783 ||
    codaCode === 0x1784 ||
    codaCode === 0x179a
  );
}

// The phonology parser only starts syllables on consonants (independent vowels are
// handled separately), so treat any other base as "no cluster here".
function scanOrthographicCluster(text: string, start: number): ClusterScan | null {
  return isKhmerConsonant(text.charCodeAt(start)) ? scanCluster(text, start) : null;
}

function resolveClusterRegister(
  baseCode: number,
  subscripts: number[],
  attachments: number[],
): KhmerSeries {
  const baseInfo = CONSONANTS.get(baseCode)!;
  let series: KhmerSeries = baseInfo.series;

  // Sonorant inheritance in consonant clusters:
  // Obstruent subscripts establish their own register; sonorant subscripts inherit the preceding consonant's register.
  for (let i = 0; i < subscripts.length; i++) {
    const subInfo = CONSONANTS.get(subscripts[i]!);
    if (subInfo && !subInfo.sonorant) {
      series = subInfo.series;
    }
  }

  // Register shifters override cluster series
  for (let i = 0; i < attachments.length; i++) {
    const att = attachments[i]!;
    if (att === SHIFTER_MUUSIKATOAN) {
      series = 1;
    } else if (att === SHIFTER_TRIISAP) {
      series = 2;
    }
  }

  return series;
}

function resolveOnsetText(
  baseCode: number,
  subscripts: number[],
  attachments: number[],
): string {
  const baseInfo = CONSONANTS.get(baseCode)!;
  let baseOnset = baseInfo.onset;

  // ប (0x1794) shifts to 'p' with Muusikatoan (ប៉) or before sonorant/sibilant subscripts (ប្រ, ប្ល, ប្ស, ប្ន, ប្ម)
  if (baseCode === 0x1794) {
    if (attachments.includes(SHIFTER_MUUSIKATOAN)) {
      baseOnset = 'p';
    } else if (subscripts.length > 0) {
      const firstSub = subscripts[0]!;
      if (
        firstSub === 0x179a ||
        firstSub === 0x179b ||
        firstSub === 0x179f ||
        firstSub === 0x1793 ||
        firstSub === 0x1798
      ) {
        baseOnset = 'p';
      }
    }
  }

  // ហ + ្វ -> f
  if (baseCode === 0x17a0 && subscripts.length === 1 && subscripts[0] === 0x179c) {
    return 'f';
  }

  let out = baseOnset;
  for (let i = 0; i < subscripts.length; i++) {
    const subCode = subscripts[i]!;
    // Subscript ្ត (0x178F) voices to 'd' when not followed by subscript ្រ (e.g. សួស្តី, ស្តាប់, ប្តី, ក្តី vs ស្ត្រី)
    if (subCode === 0x178f && subscripts[i + 1] !== 0x179a) {
      out += 'd';
      continue;
    }
    const subInfo = CONSONANTS.get(subCode);
    if (subInfo) {
      out += subInfo.onset;
    }
  }
  return out;
}

function resolveVowelAndTrailing(
  attachments: number[],
  series: KhmerSeries,
  codaCode: number | null,
  codaHasBantoc = false,
): { vowel: string; extraCoda: string } {
  let primaryVowelCode: number | null = null;
  let hasNikahit = false;
  let hasReahmuk = false;
  let hasYuuk = false;
  let hasBantoc = false;
  let hasSamyok = false;

  for (let i = 0; i < attachments.length; i++) {
    const att = attachments[i]!;
    if (att >= 0x17b6 && att <= 0x17c5) {
      primaryVowelCode = att;
    } else if (att === NIKAHIT) {
      hasNikahit = true;
    } else if (att === REAHMUK) {
      hasReahmuk = true;
    } else if (att === YUUKALEAPINTU) {
      hasYuuk = true;
    } else if (att === BANTOC) {
      hasBantoc = true;
    } else if (att === SAMYOK_SANNYA) {
      hasSamyok = true;
    }
  }

  // Handle ាំ (ា + ំ)
  if (primaryVowelCode === 0x17b6 && hasNikahit) {
    return { vowel: series === 1 ? 'a' : 'oa', extraCoda: 'm' };
  }

  // Handle ុំ (ុ + ំ)
  if (primaryVowelCode === 0x17bb && hasNikahit) {
    return { vowel: series === 1 ? 'o' : 'om', extraCoda: series === 1 ? 'm' : '' };
  }

  // Handle standalone ំ (Nikahit)
  if (primaryVowelCode === null && hasNikahit) {
    return { vowel: series === 1 ? 'a' : 'o', extraCoda: 'm' };
  }

  // Handle ះ (Reahmuk) combinations: ះ, េះ, ោះ, ុះ, ិះ
  if (hasReahmuk) {
    if (primaryVowelCode === null) {
      return { vowel: series === 1 ? 'a' : 'ea', extraCoda: 'h' };
    }
    if (primaryVowelCode === 0x17c1) {
      return { vowel: 'e', extraCoda: 'h' }; // េះ
    }
    if (primaryVowelCode === 0x17c4) {
      return { vowel: 'o', extraCoda: 'h' }; // ោះ
    }
    if (primaryVowelCode === 0x17bb) {
      return { vowel: series === 1 ? 'o' : 'u', extraCoda: 'h' }; // ុះ
    }
    if (primaryVowelCode === 0x17b7) {
      return { vowel: series === 1 ? 'e' : 'i', extraCoda: 'h' }; // ិះ
    }
    const baseV =
      (series === 1 ? VOWEL_MAP_S1 : VOWEL_MAP_S2).get(primaryVowelCode) ?? '';
    return { vowel: baseV, extraCoda: 'h' };
  }

  // Handle Samyok Sannya (័)
  if (hasSamyok && primaryVowelCode === null) {
    if (codaCode === 0x1799) {
      // ័យ
      return { vowel: series === 1 ? 'a' : 'e', extraCoda: '' };
    }
    return { vowel: series === 1 ? 'a' : 'oa', extraCoda: '' };
  }

  if (primaryVowelCode !== null) {
    // ា + bantoc in Series 2 shortens toward 'oa' (e.g. គាត់ koat) vs Series 1 'a' (សាច់ sach).
    // Bantoc normally sits on the coda consonant (គា|ត់), so check both places.
    if (primaryVowelCode === 0x17b6 && (hasBantoc || codaHasBantoc)) {
      return { vowel: series === 1 ? 'a' : 'oa', extraCoda: '' };
    }
    const v =
      (series === 1 ? VOWEL_MAP_S1 : VOWEL_MAP_S2).get(primaryVowelCode) ?? '';
    return { vowel: v, extraCoda: '' };
  }

  if (hasYuuk) {
    return { vowel: series === 1 ? 'a' : 'ea', extraCoda: '' };
  }

  // Inherent vowel (no explicit vowel mark)
  if (series === 1) {
    if (codaCode !== null && roundsSeries1Inherent(codaCode)) {
      return { vowel: 'o', extraCoda: '' };
    }
    return { vowel: 'a', extraCoda: '' };
  }

  return { vowel: 'o', extraCoda: '' };
}

function hasExplicitVowel(attachments: number[]): boolean {
  for (let i = 0; i < attachments.length; i++) {
    const att = attachments[i]!;
    if (isPrimaryVowelCode(att) || att === ROBAT) return true;
  }
  return false;
}

/**
 * Parse a contiguous Khmer script run into phonological syllables (onset + register + vowel + coda).
 */
export function parseKhmerSyllables(khmerRun: string): KhmerSyllable[] {
  return parseSyllables(khmerRun, Infinity);
}

/** `parseKhmerSyllables`, stopping after `max` syllables. How one is read never depends on those before it. */
export function parseSyllables(khmerRun: string, max: number): KhmerSyllable[] {
  const syllables: KhmerSyllable[] = [];
  const len = khmerRun.length;
  let i = 0;

  while (i < len && syllables.length < max) {
    // A syllable may start on a subscript when the consonant above it closed the
    // previous syllable (ប|ញ្ចុក, ក|ញ្ញា): skip the ្ and read the subscript as the onset.
    const rawStart = i;
    if (
      khmerRun.charCodeAt(i) === COENG &&
      i + 1 < len &&
      isKhmerConsonant(khmerRun.charCodeAt(i + 1))
    ) {
      i++;
    }

    const code = khmerRun.charCodeAt(i);

    if (code >= 0x17a3 && code <= 0x17b3) {
      // Independent vowel
      const v = INDEPENDENT_VOWELS.get(code) ?? '';
      // ឱ្យ / ឲ្យ (aoy, "give"): the ្យ is this syllable's final sound, not a new onset.
      const hasFinalYo =
        (code === 0x17b1 || code === 0x17b2) &&
        khmerRun.charCodeAt(i + 1) === COENG &&
        khmerRun.charCodeAt(i + 2) === 0x1799;
      const end = hasFinalYo ? i + 3 : i + 1;
      const coda = hasFinalYo ? 'i' : '';
      syllables.push({
        raw: khmerRun.slice(i, end),
        onset: '',
        register: 1,
        vowel: v,
        coda,
        phonetic: v + coda,
        start: i,
        end,
      });
      i = end;
      continue;
    }

    const onsetScan = scanOrthographicCluster(khmerRun, i);
    if (!onsetScan) {
      i++;
      continue;
    }

    // If this entire cluster is silenced by Toandakhiat (៍), skip it
    if (onsetScan.attachments.includes(TOANDAKHIAT)) {
      i = onsetScan.nextIndex;
      continue;
    }

    const series = resolveClusterRegister(
      onsetScan.baseCode,
      onsetScan.subscripts,
      onsetScan.attachments,
    );
    const onset = resolveOnsetText(
      onsetScan.baseCode,
      onsetScan.subscripts,
      onsetScan.attachments,
    );

    let coda = '';
    let codaCode: number | null = null;
    let endIdx = onsetScan.nextIndex;

    // ំ (Nikahit) and ះ (Reahmuk) already close the syllable with their own coda
    // (-m / -h), so the following consonant always starts a new syllable
    // (e.g. ដំ|បង, កំ|ពង់, ព្រះ|សី).
    // Exception: ាំង is the vowel -ang with ង as its real coda (ឆ្នាំង, ខ្លាំង).
    const hasNikahit = onsetScan.attachments.includes(NIKAHIT);
    if (hasNikahit && onsetScan.attachments.includes(0x17b6)) {
      const ngScan = scanOrthographicCluster(khmerRun, onsetScan.nextIndex);
      if (
        ngScan &&
        ngScan.baseCode === 0x1784 &&
        ngScan.subscripts.length === 0 &&
        ngScan.attachments.every((a) => a === BANTOC)
      ) {
        const vowel = series === 1 ? 'a' : 'ea';
        syllables.push({
          raw: khmerRun.slice(rawStart, ngScan.nextIndex),
          onset,
          register: series,
          vowel,
          coda: 'ng',
          phonetic: `${onset}${vowel}ng`,
          start: rawStart,
          end: ngScan.nextIndex,
          codaStart: onsetScan.nextIndex,
        });
        i = ngScan.nextIndex;
        continue;
      }
    }

    const isClosedBySign = hasNikahit || onsetScan.attachments.includes(REAHMUK);

    let codaHasBantoc = false;
    let codaStart: number | undefined;
    // Set when the coda comes from a mid-word split; the inherent vowel of such a
    // non-final syllable stays "a" (អក|សរ aksor, អង|គរ angkor), not "o" like final បង bong.
    let isMidWordCoda = false;

    // Look ahead to check if the next consonant acts as a coda of this syllable
    const nextScan = isClosedBySign ? null : scanOrthographicCluster(khmerRun, onsetScan.nextIndex);
    if (nextScan) {
      if (nextScan.attachments.includes(TOANDAKHIAT)) {
        // Silent final consonant marked with ៍ (e.g. ហ៍, ន៍, យ៍, ធិ៍): absorb and skip
        endIdx = nextScan.nextIndex;
      } else {
        const nextInfo = CONSONANTS.get(nextScan.baseCode);
        const nextHasVowel = hasExplicitVowel(nextScan.attachments);
        const nextHasShifter =
          nextScan.attachments.includes(SHIFTER_MUUSIKATOAN) ||
          nextScan.attachments.includes(SHIFTER_TRIISAP);
        const nextHasSubscript = nextScan.subscripts.length > 0;
        const nextHasBantoc = nextScan.attachments.includes(BANTOC);
        const nextIsRobat = nextScan.attachments.includes(ROBAT);

        // A subscript ្យ or ្វ under a final consonant is usually silent (ពាក្យ, សត្វ). Other
        // subscripts such as ្រ and ្ល start a new syllable (ជា|ប្រ|ទេស, not ជាប្រ|ទេស).
        const firstSub = nextScan.subscripts[0];
        const isGeminateOrSilentSubscript =
          nextHasSubscript &&
          (nextScan.baseCode === firstSub ||
            nextScan.nextIndex === len ||
            firstSub === 0x1799 ||
            firstSub === 0x179c);

        // Next consonant is a coda if:
        // 1. It can act as a coda and has no vowel/shifter, AND
        // 2. Either it has no subscript (e.g. រាប, ពេញ, វែង, ពង់, ចាម, អរ),
        //    OR it has Bantoc (់) / Robat (៌),
        //    OR it is a geminate/silent coda cluster (e.g. សិស្ស, មិត្ត, សត្វ, ពាក្យ, ពុទ្ធ).
        // A bare consonant followed by a nasal with a subscript (ង្គ, ញ្ច, ណ្ដ, ន្ត) starts a
        // syllable and takes that nasal as its own final: មេ|គង្គ, not មេគ|ង្គ. Those
        // nasal clusters never begin a word, so they can't be the start of the next one.
        const afterNext = !nextHasSubscript && !nextHasVowel ? scanOrthographicCluster(khmerRun, nextScan.nextIndex) : null;
        const nextStartsNasalSplit =
          !!afterNext &&
          afterNext.subscripts.length > 0 &&
          !nextHasBantoc &&
          (afterNext.baseCode === 0x1784 || afterNext.baseCode === 0x1789 || afterNext.baseCode === 0x178e || afterNext.baseCode === 0x1793);
        // The same goes for a bare consonant whose own final is marked: by bantoc (រ|បស់,
        // not រប|ស់) or by a doubled consonant with no vowel (កសិ|កម្ម, not កសិក|ម្ម), or
        // it is a last lone រ, which is never a syllable of its own (ប|បរ, កសិ|ករ).
        const nextHasOwnFinal =
          !!afterNext &&
          !nextHasBantoc &&
          !hasExplicitVowel(afterNext.attachments) &&
          (afterNext.attachments.includes(BANTOC) ||
            afterNext.subscripts[0] === afterNext.baseCode ||
            (afterNext.baseCode === 0x179a && afterNext.nextIndex === len && afterNext.nextIndex === nextScan.nextIndex + 1));

        const canBeCodaCluster =
          (nextInfo?.canBeCoda ?? false) &&
          !nextHasVowel &&
          !nextHasShifter &&
          !nextStartsNasalSplit &&
          !nextHasOwnFinal &&
          (!nextHasSubscript || nextHasBantoc || isGeminateOrSilentSubscript);

        // Bantoc (់) and Robat (៌) always mark the next cluster as this syllable's coda.
        if (canBeCodaCluster || nextHasBantoc || nextIsRobat) {
          codaCode = nextScan.baseCode;
          codaHasBantoc = nextHasBantoc;
          if (!nextIsRobat) codaStart = onsetScan.nextIndex;
          coda = nextIsRobat ? '' : (nextInfo?.coda ?? '');
          endIdx = nextScan.nextIndex;
        } else if (
          // Mid-word split: when this syllable has no written vowel and the next cluster
          // has a subscript, the consonant above the ្ closes this syllable and the
          // subscript starts the next one (បញ្ចុក = បញ|ចុក, កម្ពុជា = កម|ពុ|ជា).
          // Only a bare consonant splits this way; a cluster that already has its own
          // subscript (ភូមិន្ទ|ភ្នំ) is a word ending, not the start of a split.
          nextHasSubscript &&
          !nextHasShifter &&
          (nextInfo?.canBeCoda ?? false) &&
          onsetScan.subscripts.length === 0 &&
          !hasExplicitVowel(onsetScan.attachments)
        ) {
          codaCode = nextScan.baseCode;
          codaStart = onsetScan.nextIndex;
          coda = nextInfo?.coda ?? '';
          endIdx = onsetScan.nextIndex + 1; // stop at the ្ before the subscript
          isMidWordCoda = true;
        }
      }
    }

    const { vowel, extraCoda } = resolveVowelAndTrailing(
      onsetScan.attachments,
      series,
      isMidWordCoda ? null : codaCode,
      codaHasBantoc,
    );

    const finalCoda = extraCoda || coda;
    const phonetic = `${onset}${vowel}${finalCoda}`;

    syllables.push({
      raw: khmerRun.slice(rawStart, endIdx),
      onset,
      register: series,
      vowel,
      coda: finalCoda,
      phonetic,
      start: rawStart,
      end: endIdx,
      ...(codaStart !== undefined && !extraCoda ? { codaStart } : {}),
    });

    i = endIdx;
  }

  return syllables;
}

/**
 * Normalize a single Latin ("Khmerglish") word into the shared phonetic space.
 */
export function normalizeLatinWord(word: string): string {
  let s = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return '';

  // Digraphs & Pali/Sanskrit equivalents
  s = s
    .replace(/ny/g, 'nh')
    .replace(/qu/g, 'k')
    .replace(/ck/g, 'k')
    .replace(/sh/g, 's')
    .replace(/bh/g, 'ph')
    .replace(/dh/g, 'th')
    .replace(/gh/g, 'k')
    // ជ and ច are both written "j" (jayavarman, jrouk).
    .replace(/j/g, 'ch')
    // A lone "c" is the k sound in Khmerglish (calmette, cambodia); "ch" stays a digraph.
    .replace(/c(?!h)/g, 'k');

  // Khmerglish vowel normalizations
  s = s
    // Before a consonant "ur" spells uo (sursdey, សួស្តី); at the end of a word the r is real (hur, ហូរ).
    .replace(/(?:uor|our|ur)(?=[^aeiouyr])/g, 'uo')
    .replace(/ou/g, 'u')
    .replace(/oo/g, 'u')
    .replace(/ee/g, 'i')
    .replace(/eu/g, 'oe')
    .replace(/ua/g, 'uo')
    // y and w belong to the vowel before them only when no vowel follows: "nayobay" is na-yo-bai.
    .replace(/([aeou])y(?![aeiou])/g, '$1i')
    .replace(/aw(?![aeiou])/g, 'ao')
    .replace(/ow(?![aeiou])/g, 'ov')
    .replace(/ew(?![aeiou])/g, 'oe');

  // Consonant w -> v
  s = s.replace(/w/g, 'v');

  // Collapse repeated adjacent letters
  s = s.replace(/([a-z])\1+/g, '$1');

  // Khmer has no voiced final stops: "sab" and "sap" are both សាប.
  s = s.replace(/([aeiou])b$/, '$1p').replace(/([aeiou])d$/, '$1t');
  // A final ស is sounded "h": "kos" is កោះ, "polis" is ប៉ូលិស (polih).
  s = s.replace(/([aeiou])s$/, '$1h');

  return s;
}

export function isKhmerPhoneticChar(code: number): boolean {
  return (code >= 0x1780 && code <= 0x17d3) || code === 0x17dd;
}

export function isKhmerDigitCode(code: number): boolean {
  return code >= 0x17e0 && code <= 0x17e9;
}

/**
 * Convert Khmer Unicode text, informal Latin ("Khmerglish"), or mixed text
 * into a unified phonetic representation.
 */
export function toPhonetic(input: string): string {
  if (!input) return '';

  const normalized = toArabicDigits(normalizeKhmer(input));
  const outParts: string[] = [];
  const len = normalized.length;
  let i = 0;

  while (i < len) {
    const code = normalized.charCodeAt(i);

    if (isKhmerPhoneticChar(code)) {
      const start = i;
      while (i < len && isKhmerPhoneticChar(normalized.charCodeAt(i))) {
        i++;
      }
      const syllables = parseKhmerSyllables(normalized.slice(start, i));
      let joined = '';
      for (let s = 0; s < syllables.length; s++) {
        joined += syllables[s]!.phonetic;
      }
      if (joined) outParts.push(joined);
      continue;
    }

    if (isKhmerDigitCode(code)) {
      outParts.push(String(code - 0x17e0));
      i++;
      continue;
    }

    if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a) || (code >= 0x30 && code <= 0x39)) {
      const start = i;
      while (i < len) {
        const c = normalized.charCodeAt(i);
        if (
          (c >= 0x41 && c <= 0x5a) ||
          (c >= 0x61 && c <= 0x7a) ||
          (c >= 0x30 && c <= 0x39)
        ) {
          i++;
        } else {
          break;
        }
      }
      const normWord = normalizeLatinWord(normalized.slice(start, i));
      if (normWord) outParts.push(normWord);
      continue;
    }

    // Preserve word-boundary whitespace cleanly
    if (code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d || code === 0xa0) {
      if (outParts.length > 0 && outParts[outParts.length - 1] !== ' ') {
        outParts.push(' ');
      }
      i++;
      continue;
    }

    // Punctuation (Khmer khan/punctuation or ASCII punctuation) acts as soft separator if preceded by token
    if (outParts.length > 0 && outParts[outParts.length - 1] !== ' ') {
      outParts.push(' ');
    }
    i++;
  }

  return outParts.join('').trim();
}

export function skeletonWord(phoneticWord: string): string {
  let s = phoneticWord.toLowerCase();
  if (!s) return '';

  // Normalize aspirated digraphs and palatal affricate
  s = s
    .replace(/chh/g, 'c')
    .replace(/ch/g, 'c')
    .replace(/kh/g, 'k')
    .replace(/ph/g, 'p')
    .replace(/th/g, 't')
    .replace(/nh/g, 'n');

  // Drop non-onset / trailing 'r' (e.g. phsar -> phsa, orkun -> okun)
  s = s.replace(/r(?![aeiou])/g, '');

  // A final ស is pronounced "h" (សិស្ស seh, កាស kah) but often typed "s" (sis, kas).
  s = s.replace(/([aeiou])s$/, '$1h');

  // Preserve leading vowel existence with 'a' placeholder
  const startsWithVowel = /^[aeiou]/.test(s);

  // Strip vowels
  s = s.replace(/[aeiou]/g, '');

  if (startsWithVowel) {
    s = 'a' + s;
  }

  return s;
}

/**
 * Reduce a phonetic string (or Khmer/Khmerglish input) to a consonant-dominant
 * phonetic skeleton for fast fuzzy matching and SQL/database indexing.
 */
export function toSkeleton(phonetic: string): string {
  if (!phonetic) return '';

  // If caller passed Khmer script directly, convert to phonetic first
  let source = phonetic;
  for (let i = 0; i < source.length; i++) {
    if (isKhmerPhoneticChar(source.charCodeAt(i))) {
      source = toPhonetic(source);
      break;
    }
  }

  const words = source.trim().split(/\s+/);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const sk = skeletonWord(words[i]!);
    if (sk) out.push(sk);
  }
  return out.join(' ');
}
