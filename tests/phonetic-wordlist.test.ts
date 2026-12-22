import { describe, expect, it } from 'vitest';
import { toPhonetic } from '../src/search.js';

/**
 * Reviewed word list: Khmer spelling -> expected toPhonetic() output.
 *
 * Every entry was checked by hand against common romanizations. If a change to
 * the phonology rules alters one of these, decide whether the new output is
 * better and update the table on purpose — don't just regenerate it.
 *
 * Known approximations kept as-is for now:
 *   - Default vowel before ក ខ គ ឃ ង រ is rounded to "o" (បង -> bong, not bang).
 *   - Robat (៌) drops its consonant entirely (ធម៌ -> tho, not thoa).
 *   - ៍ silences the whole cluster (ពោធិ៍សាត់ -> posat, i.e. "Pursat").
 *   - Glottal អ in clusters is not written (ល្អ -> la, ប្អូន -> bun).
 */
const WORDS: Record<string, [khmer: string, phonetic: string][]> = {
  'Provinces and cities': [
    ['ភ្នំពេញ', 'phnompenh'],
    ['សៀមរាប', 'siemreap'],
    ['បាត់ដំបង', 'batdambong'],
    ['កំពត', 'kampot'],
    ['កំពង់ចាម', 'kampongcham'],
    ['កំពង់ធំ', 'kampongthom'],
    ['កំពង់ស្ពឺ', 'kampongspu'],
    ['កំពង់ឆ្នាំង', 'kampongchhnang'],
    ['កណ្ដាល', 'kandal'],
    ['តាកែវ', 'takaev'],
    ['ព្រៃវែង', 'preiveng'],
    ['ស្វាយរៀង', 'svairieng'],
    ['ពោធិ៍សាត់', 'posat'],
    ['ក្រចេះ', 'kracheh'],
    ['ស្ទឹងត្រែង', 'stungtraeng'],
    ['រតនគិរី', 'rotnokiri'],
    ['មណ្ឌលគិរី', 'mondolkiri'],
    ['ព្រះវិហារ', 'preahvihar'],
    ['ឧត្តរមានជ័យ', 'otdormeanchei'],
    ['បន្ទាយមានជ័យ', 'banteaimeanchei'],
    ['ប៉ៃលិន', 'pailin'],
    ['កែប', 'kaep'],
    ['កោះកុង', 'kohkong'],
    ['ព្រះសីហនុ', 'preahseihanu'],
    ['ត្បូងឃ្មុំ', 'tbungkhmom'],
  ],
  'Everyday words': [
    ['សួស្តី', 'suosdei'],
    ['អរគុណ', 'orkun'],
    ['ទឹក', 'tuk'],
    ['បាយ', 'bai'],
    ['ផ្ទះ', 'phteah'],
    ['សាលា', 'salea'],
    ['សិស្ស', 'seh'],
    ['គ្រូ', 'kru'],
    ['ឡាន', 'lan'],
    ['ម៉ូតូ', 'mutu'],
    ['ផ្សារ', 'phsar'],
    ['ថ្មី', 'thmei'],
    ['ចាស់', 'chah'],
    ['ល្អ', 'la'],
    ['ធំ', 'thom'],
    ['តូច', 'tuch'],
    ['ក្មេង', 'kmeng'],
    ['ម្ដាយ', 'mdai'],
    ['ឪពុក', 'ovpuk'],
    ['បង', 'bong'],
    ['ប្អូន', 'bun'],
    ['ស្រី', 'srei'],
    ['ប្រុស', 'proh'],
    ['ញ៉ាំ', 'nham'],
    ['ដេក', 'dek'],
    ['ដើរ', 'daer'],
    ['ស្រលាញ់', 'sraloanh'],
    ['ថ្ងៃ', 'thngai'],
    ['យប់', 'yop'],
    ['ព្រឹក', 'pruk'],
    ['ល្ងាច', 'lngeach'],
    ['ខែ', 'khae'],
    ['ឆ្នាំ', 'chhnam'],
    ['ម៉ោង', 'maong'],
    ['លុយ', 'lui'],
    ['កាហ្វេ', 'kafe'],
    ['តែ', 'tae'],
    ['ត្រី', 'trei'],
    ['សាច់', 'sach'],
    ['ជ្រូក', 'chruk'],
    ['មាន់', 'moan'],
    ['គោ', 'ko'],
    ['ឆ្កែ', 'chhkae'],
    ['ឆ្មា', 'chhma'],
    ['សៀវភៅ', 'sievphov'],
    ['ប៊ិច', 'bich'],
    ['កៅអី', 'kauei'],
    ['តុ', 'to'],
    ['ទូរស័ព្ទ', 'tursap'],
    ['ខ្មែរ', 'khmaer'],
    ['កម្ពុជា', 'kampuchea'],
  ],
  'Pali / Sanskrit loanwords': [
    ['ធនាគារ', 'thoneakear'],
    ['មន្ទីរពេទ្យ', 'montirpet'],
    ['សាកលវិទ្យាល័យ', 'saklovityealei'],
    ['ពុទ្ធ', 'put'],
    ['ធម៌', 'tho'],
    ['កម្ម', 'kam'],
    ['វិទ្យា', 'vityea'],
    ['ប្រទេស', 'prateh'],
    ['រដ្ឋាភិបាល', 'rotthaphibal'],
    ['ព្រះរាជា', 'preahreachea'],
    ['សង្ឃ', 'song'],
    ['បុណ្យ', 'bon'],
    ['ចិត្ត', 'chet'],
    ['មិត្ត', 'mit'],
    ['សត្វ', 'sat'],
    ['ពាក្យ', 'peak'],
    ['អក្សរ', 'aksor'],
    ['ភាសា', 'pheasa'],
    ['សុខភាព', 'sokpheap'],
    ['វប្បធម៌', 'voptho'],
  ],
  'Diacritics: ំ ះ ់ ៉ ៊ and ាំង': [
    ['ព្រះ', 'preah'],
    ['ដំបង', 'dambong'],
    ['កំពុង', 'kampung'],
    ['ចំណាប់', 'chamnap'],
    ['ដំណើរ', 'damnaer'],
    ['ខ្ញុំ', 'khnhom'],
    ['ចាំ', 'cham'],
    ['អំពី', 'ampi'],
    ['ចេះ', 'cheh'],
    ['ពុះ', 'puh'],
    ['រះ', 'reah'],
    ['ស្រះ', 'srah'],
    ['គុណ', 'kun'],
    ['ស៊ី', 'si'],
    ['ប៉ា', 'pa'],
    ['ម៉ាក់', 'mak'],
    ['ឆ្នាំង', 'chhnang'],
    ['ខ្លាំង', 'khlang'],
    ['គាត់', 'koat'],
    ['ពាន់', 'poan'],
    ['កាត់', 'kat'],
    ['ស្ត្រី', 'strei'],
    ['ស្រ្តី', 'strei'],
    ['ឩ', 'u'],
  ],
  'Words that start with a bare consonant and carry their own final': [
    ['របស់', 'robah'],
    ['របស់ប្រទេស', 'robahprateh'],
    ['កសិកម្ម', 'kasekam'],
    ['កសិករ', 'kasekor'],
    ['បបរ', 'babor'],
    ['ឱ្យ', 'aoi'],
    ['ឲ្យ', 'aoi'],
    ['ឱ្យប្រទេស', 'aoiprateh'],
  ],
  'Mid-word subscripts (consonant above ្ closes the previous syllable)': [
    ['នំបញ្ចុក', 'nombanhchok'],
    ['កញ្ញា', 'kanhnhea'],
    ['បញ្ចប់', 'banhchap'],
    ['សប្បាយ', 'sapbai'],
    ['ចម្រៀង', 'chamrieng'],
    ['អង្គរ', 'angkor'],
    ['សង្ឃឹម', 'sangkhum'],
    ['បន្ទប់', 'bantop'],
    ['កណ្ដាល', 'kandal'],
    // ន្ទ already has a subscript, so the ភ of ភ្នំ stays an onset.
    // The "to" from the silent ន្ទ is a known approximation (should be "phumin").
    ['ភូមិន្ទភ្នំពេញ', 'phumintophnompenh'],
  ],
};

describe('phonetic word list', () => {
  for (const [group, entries] of Object.entries(WORDS)) {
    describe(group, () => {
      it.each(entries)('%s -> %s', (khmer, phonetic) => {
        expect(toPhonetic(khmer)).toBe(phonetic);
      });
    });
  }
});
