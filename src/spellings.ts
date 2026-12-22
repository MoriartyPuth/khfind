import { normalizeLatinWord, skeletonWord } from './phonology.js';
import { soundDistanceRatio } from './scoring.js';

/**
 * Common romanised words and names and how they're spelled in Khmer.
 *
 * Sound matching can't do two things on its own: tell apart words that sound exactly the
 * same (khet = ខេត្ត "province", but ខិត "to strive" sounds identical), and find names
 * whose usual romanisation is far from their Khmer sound (Bokor = បូកគោ "buk-ko",
 * Cambodia = កម្ពុជា). For queries listed here, search also looks for the Khmer spelling
 * and ranks it first. Keys are compared after the same Khmerglish clean-up as queries, so
 * "Siem Reap" and "siemreap" hit the same entry; longer names also accept close variants
 * such as "seam reap" (see `closestKey`).
 */
export const KHMER_KNOWN_SPELLINGS: Readonly<Record<string, readonly string[]>> = {
  // Capital and provinces
  'phnom penh': ['ភ្នំពេញ'],
  'banteay meanchey': ['បន្ទាយមានជ័យ'],
  battambang: ['បាត់ដំបង'],
  'kampong cham': ['កំពង់ចាម'],
  'kampong chhnang': ['កំពង់ឆ្នាំង'],
  'kampong speu': ['កំពង់ស្ពឺ'],
  'kampong thom': ['កំពង់ធំ'],
  kampot: ['កំពត'],
  kandal: ['កណ្ដាល', 'កណ្តាល'],
  kep: ['កែប'],
  'koh kong': ['កោះកុង'],
  kratie: ['ក្រចេះ'],
  mondulkiri: ['មណ្ឌលគិរី', 'មណ្ឌលគីរី'],
  mondolkiri: ['មណ្ឌលគិរី', 'មណ្ឌលគីរី'],
  'oddar meanchey': ['ឧត្តរមានជ័យ'],
  pailin: ['ប៉ៃលិន'],
  'preah sihanouk': ['ព្រះសីហនុ'],
  sihanoukville: ['ព្រះសីហនុ', 'ក្រុងព្រះសីហនុ'],
  'preah vihear': ['ព្រះវិហារ'],
  pursat: ['ពោធិ៍សាត់'],
  'prey veng': ['ព្រៃវែង'],
  ratanakiri: ['រតនគិរី'],
  ratanakkiri: ['រតនគិរី'],
  'siem reap': ['សៀមរាប'],
  'stung treng': ['ស្ទឹងត្រែង'],
  'steung treng': ['ស្ទឹងត្រែង'],
  'svay rieng': ['ស្វាយរៀង'],
  takeo: ['តាកែវ'],
  'tbong khmum': ['ត្បូងឃ្មុំ'],
  poipet: ['ប៉ោយប៉ែត'],

  // Places, rivers, temples
  angkor: ['អង្គរ'],
  'angkor wat': ['អង្គរវត្ត'],
  'angkor thom': ['អង្គរធំ'],
  bayon: ['បាយ័ន'],
  'ta prohm': ['តាព្រហ្ម'],
  'banteay srei': ['បន្ទាយស្រី'],
  bokor: ['បូកគោ'],
  kulen: ['គូលែន'],
  'tonle sap': ['ទន្លេសាប'],
  mekong: ['មេគង្គ'],
  'koh rong': ['កោះរ៉ុង'],
  'wat phnom': ['វត្តភ្នំ'],
  'tuol sleng': ['ទួលស្លែង'],

  // Country, people, names
  cambodia: ['កម្ពុជា'],
  kampuchea: ['កម្ពុជា'],
  khmer: ['ខ្មែរ'],
  sihanouk: ['សីហនុ'],
  norodom: ['នរោត្តម'],
  jayavarman: ['ជ័យវរ្ម័ន', 'ជយវរ្ម័ន'],
  suryavarman: ['សូរ្យវរ្ម័ន'],

  // Everyday words often written in Khmerglish
  khet: ['ខេត្ត'],
  srok: ['ស្រុក'],
  krong: ['ក្រុង'],
  khan: ['ខណ្ឌ'],
  sangkat: ['សង្កាត់'],
  phum: ['ភូមិ'],
  khum: ['ឃុំ'],
  wat: ['វត្ត'],
  phsar: ['ផ្សារ'],
  prasat: ['ប្រាសាទ'],
  preah: ['ព្រះ'],
  samdech: ['សម្ដេច', 'សម្តេច'],
  tonle: ['ទន្លេ'],
  phnom: ['ភ្នំ'],
  koh: ['កោះ'],
  stung: ['ស្ទឹង'],
  boeung: ['បឹង'],
  kampong: ['កំពង់'],
  prek: ['ព្រែក'],
  amok: ['អាម៉ុក'],
  'lok lak': ['ឡុកឡាក់'],
  'kuy teav': ['គុយទាវ'],
  prahok: ['ប្រហុក'],
  'num banh chok': ['នំបញ្ចុក'],
  mitpheak: ['មិត្តភក្តិ', 'មិត្តភ័ក្តិ'],
  kasekor: ['កសិករ'],
  rothaphibal: ['រដ្ឋាភិបាល'],

  // Months
  makara: ['មករា'],
  kumpheak: ['កុម្ភៈ'],
  kumphea: ['កុម្ភៈ'],
  minea: ['មីនា'],
  meanea: ['មីនា'],
  mesa: ['មេសា'],
  osaphea: ['ឧសភា'],
  usaphea: ['ឧសភា'],
  mithona: ['មិថុនា'],
  mithuna: ['មិថុនា'],
  kakkada: ['កក្កដា'],
  seiha: ['សីហា'],
  kanha: ['កញ្ញា'],
  tola: ['តុលា'],
  vicheka: ['វិច្ឆិកា'],
  vichheka: ['វិច្ឆិកា'],
  thnou: ['ធ្នូ'],
};

/** A table of known spellings: romanised word -> Khmer spelling(s). */
export type KhmerKnownSpellings = Readonly<Record<string, string | readonly string[]>>;

/** Same clean-up as queries get, so "Siem Reap" and "siemreap" share a key. */
function spellingKey(romanised: string): string {
  return romanised
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(normalizeLatinWord)
    .join('');
}

interface SpellingIndex {
  forms: Map<string, readonly string[]>;
  /** Keys long enough for variant lookup, grouped by consonant skeleton. */
  bySkeleton: Map<string, string[]>;
}

/**
 * Only names this long accept variants. Short words have too many real neighbours:
 * "prasot" (ប្រសូត, to be born) is not a misspelled "prasat" (ប្រាសាទ, temple).
 */
const MIN_VARIANT_KEY_LENGTH = 8;
/** Lets "seam reap" and "pnom pen" through, but not "samrap" (សម្រាប់) for "siem reap". */
const MAX_VARIANT_DISTANCE = 0.12;

let builtInIndex: SpellingIndex | null = null;
const customIndexes = new WeakMap<object, SpellingIndex>();

function indexOf(table: KhmerKnownSpellings): SpellingIndex {
  const forms = new Map<string, readonly string[]>();
  const bySkeleton = new Map<string, string[]>();
  for (const [romanised, khmer] of Object.entries(table)) {
    const key = spellingKey(romanised);
    if (!key) continue;
    if (!forms.has(key) && key.length >= MIN_VARIANT_KEY_LENGTH) {
      const skeleton = skeletonWord(key);
      bySkeleton.set(skeleton, [...(bySkeleton.get(skeleton) ?? []), key]);
    }
    forms.set(key, [...(forms.get(key) ?? []), ...(typeof khmer === 'string' ? [khmer] : khmer)]);
  }
  return { forms, bySkeleton };
}

/** The key with the same consonants as `key` and nearly the same vowels, if there is one. */
function closestKey(index: SpellingIndex, key: string): string | undefined {
  let best: string | undefined;
  let bestDistance = MAX_VARIANT_DISTANCE;
  for (const candidate of index.bySkeleton.get(skeletonWord(key)) ?? []) {
    const distance = soundDistanceRatio(key, candidate);
    if (distance <= bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The Khmer spellings for a romanised query, from the built-in table and/or `custom`.
 * Pass `custom: false` to use none at all; `includeBuiltIn: false` to use only yours.
 *
 * @example
 * knownSpellingsFor('Bokor')    // ['បូកគោ']
 * knownSpellingsFor('pnom pen') // ['ភ្នំពេញ'] (close variant of "phnom penh")
 * knownSpellingsFor('sompeah')  // [] (not listed; sound matching handles it)
 */
export function knownSpellingsFor(
  query: string,
  custom?: KhmerKnownSpellings | false,
  includeBuiltIn = true,
): readonly string[] {
  if (custom === false || !/[a-z]/i.test(query)) return [];
  const key = spellingKey(query);
  if (!key) return [];
  const indexes: SpellingIndex[] = [];
  if (includeBuiltIn) indexes.push((builtInIndex ??= indexOf(KHMER_KNOWN_SPELLINGS)));
  if (custom) {
    let index = customIndexes.get(custom);
    if (!index) {
      index = indexOf(custom);
      customIndexes.set(custom, index);
    }
    indexes.push(index);
  }
  let found = indexes.flatMap((index) => index.forms.get(key) ?? []);
  // Variants are a fallback: an exact entry in either table wins.
  if (found.length === 0) {
    found = indexes.flatMap((index) => index.forms.get(closestKey(index, key) ?? '') ?? []);
  }
  return [...new Set(found)];
}
