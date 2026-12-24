/**
 * Internal: Khmer normalization that remembers where every output character came from,
 * so matches found in cleaned text can be highlighted in the original. Not public API.
 */

export const ZERO_WIDTH_RE = /[​-‍﻿⁠]/g;

/**
 * Khmer spelling fixes, applied in order after NFC and zero-width removal.
 * `normalizeKhmer` and `normalizeWithMap` both use this list, so they always agree.
 */
export type KhmerFixKind = 'repeatedCoeng' | 'splitVowels' | 'swappedMarks' | 'shifterOrder' | 'subscriptRoOrder';

export const KHMER_FIX_RULES: readonly (readonly [RegExp, string, KhmerFixKind])[] = [
  [/\u17D2{2,}/g, '\u17D2', 'repeatedCoeng'], // ្្ -> ្
  [/\u17C1\u17B6/g, '\u17C4', 'splitVowels'], // េ + ា -> ោ
  [/\u17C1\u17B8/g, '\u17BE', 'splitVowels'], // េ + ី -> ើ
  [/\u17C6\u17B6/g, '\u17B6\u17C6', 'swappedMarks'], // ំ + ា -> ាំ
  [/\u17C6\u17BB/g, '\u17BB\u17C6', 'swappedMarks'], // ំ + ុ -> ុំ
  [/([\u17B6-\u17C5])([\u17C9\u17CA])/g, '$2$1', 'shifterOrder'], // register shifter goes before the vowel
  [/\u17D2\u179A((?:\u17D2[\u1780-\u17A2])+)/g, '$1\u17D2\u179A', 'subscriptRoOrder'], // ្រ after other subscripts (ស្ត្រី, not ស្រ្តី)
];

/**
 * `text` for comparing spellings: under another letter, ដ and ត are drawn the same, and
 * people type either one (កណ្ដាល, កណ្តាល). Keeps the length, so positions stay valid. Only for
 * comparing: the two can stand for different sounds, so text is never rewritten with this.
 */
export const sameLook = (text: string): string => text.replace(/\u17D2\u178A/g, '\u17D2\u178F');

/** Text plus, for each of its UTF-16 units, the index of the original unit it came from. */
export interface MappedText {
  text: string;
  /** `map[i]` is the original index of `text[i]`; `map[text.length]` is the original length. */
  map: number[];
}

function identity(text: string): MappedText {
  const map = new Array<number>(text.length + 1);
  for (let i = 0; i <= text.length; i++) map[i] = i;
  return { text, map };
}

/**
 * Apply a regex replacement and carry the map along. Output characters that also appear
 * in the matched text keep that character's origin (so reorderings stay exact); new
 * characters (e.g. a recomposed vowel) point at the start of the match.
 */
function replaceMapped(src: MappedText, pattern: RegExp, replacement: string): MappedText {
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g');
  let text = '';
  const map: number[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src.text)) !== null) {
    const start = m.index;
    const matched = m[0];
    if (matched.length === 0) {
      re.lastIndex++;
      continue;
    }
    for (let i = last; i < start; i++) {
      text += src.text[i];
      map.push(src.map[i]!);
    }
    const out = matched.replace(new RegExp(pattern.source, pattern.flags.replace('g', '')), replacement);
    const used = new Array<boolean>(matched.length).fill(false);
    for (let j = 0; j < out.length; j++) {
      let origin = src.map[start]!;
      for (let k = 0; k < matched.length; k++) {
        if (!used[k] && matched[k] === out[j]) {
          used[k] = true;
          origin = src.map[start + k]!;
          break;
        }
      }
      text += out[j];
      map.push(origin);
    }
    last = start + matched.length;
  }
  for (let i = last; i < src.text.length; i++) {
    text += src.text[i];
    map.push(src.map[i]!);
  }
  map.push(src.map[src.text.length]!);
  return { text, map };
}

/** NFC one base+marks segment at a time so each output unit maps to its segment. */
function nfcMapped(src: MappedText): MappedText {
  const segRe = /[^\p{M}]\p{M}*|\p{M}+/gsu;
  let text = '';
  const map: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = segRe.exec(src.text)) !== null) {
    const seg = m[0];
    const nfc = seg.normalize('NFC');
    if (nfc === seg) {
      for (let k = 0; k < seg.length; k++) {
        text += seg[k];
        map.push(src.map[m.index + k]!);
      }
    } else {
      for (let k = 0; k < nfc.length; k++) {
        text += nfc[k];
        map.push(src.map[m.index]!);
      }
    }
  }
  map.push(src.map[src.text.length]!);
  return { text, map };
}

/**
 * Same result as `normalizeKhmer(text)` followed by ASCII lowercasing and Khmer→Arabic
 * digits, plus a map back to the original string.
 */
export function normalizeWithMap(original: string): MappedText {
  let cur = nfcMapped(identity(original));
  cur = replaceMapped(cur, ZERO_WIDTH_RE, '');
  for (const [pattern, replacement] of KHMER_FIX_RULES) {
    cur = replaceMapped(cur, pattern, replacement);
  }
  // ASCII lowercase and Khmer digits are one unit in, one unit out.
  let text = '';
  for (let i = 0; i < cur.text.length; i++) {
    const c = cur.text.charCodeAt(i);
    if (c >= 0x41 && c <= 0x5a) text += String.fromCharCode(c + 32);
    else if (c >= 0x17e0 && c <= 0x17e9) text += String.fromCharCode(0x30 + c - 0x17e0);
    else text += cur.text[i];
  }
  return { text, map: cur.map };
}
