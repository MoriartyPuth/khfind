// Measures how well list search (createKhmerSearch) works: is the best result right, are
// all the right records found, and how many wrong ones come with them.
//
//   npm run eval:list                   # default cut-off
//   npm run eval:list -- 0.3 -v         # another cut-off, with per-query detail
//   npm run eval:list -- --no-spellings # sound matching only
//
// Queries are split in two: tune on "tune", then check that "test" agrees.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.KHMER_FUZZY_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '..');
const m = await import(join(root, 'dist', 'index.js'));

// A mixed list of places, food, shops, services and everyday words, as in a shop or directory app.
const RECORDS = `ភ្នំពេញ|សៀមរាប|បាត់ដំបង|កំពង់ចាម|កំពង់ធំ|កំពង់ស្ពឺ|កំពង់ឆ្នាំង|កំពត|កែប|តាកែវ|ព្រៃវែង|ស្វាយរៀង|ក្រចេះ|ស្ទឹងត្រែង|រតនគិរី|មណ្ឌលគិរី|ព្រះវិហារ|ព្រះសីហនុ|កោះកុង|ប៉ៃលិន|ពោធិ៍សាត់|បន្ទាយមានជ័យ|កណ្ដាល|ត្បូងឃ្មុំ|ប៉ោយប៉ែត
អង្គរវត្ត|ប្រាសាទបាយ័ន|ប្រាសាទតាព្រហ្ម|ភ្នំគូលែន|ភ្នំបូកគោ|ទន្លេសាប|វត្តភ្នំ|ផ្សារថ្មី|ផ្សារចាស់|ផ្សារអូឡាំពិក|ផ្សារដើមគ|កោះរ៉ុង|ទួលស្លែង
បាយសាច់ជ្រូក|បាយឆា|សម្លកកូរ|សម្លម្ជូរ|ឡុកឡាក់|អាម៉ុកត្រី|នំបញ្ចុក|គុយទាវ|បបរ|មាន់អាំង|ត្រីអាំង|ទឹកត្រី|ទឹកកក|កាហ្វេទឹកដោះគោ|តែបៃតង|ប្រហុក|ស្វាយ|ចេក|ល្ហុង|ដូង|ធុរេន|មង្ឃុត|សាវម៉ាវ|ម្រេចកំពត|ស្ករត្នោត|អង្ករ
មន្ទីរពេទ្យកាល់ម៉ែត|ឱសថស្ថាន|ធនាគារ|សាលារៀន|សាកលវិទ្យាល័យ|សណ្ឋាគារ|ភោជនីយដ្ឋាន|ហាងកាហ្វេ|ហាងលក់ទូរស័ព្ទ|ជាងកាត់សក់|ព្រលានយន្តហោះ|ស្ថានីយរថភ្លើង|បណ្ណាល័យ|ប៉ុស្តិ៍ប៉ូលិស
សួស្តី|អរគុណ|សុំទោស|គ្រួសារ|មិត្តភក្តិ|គ្រូបង្រៀន|សិស្ស|កសិករ|កម្មករ|រដ្ឋាភិបាល|ទូរស័ព្ទ|កុំព្យូទ័រ|សៀវភៅ|ឡាន|ម៉ូតូ|កង់|ផ្ទះ|សម្រាប់|គ្រប់គ្រង|គ្រឿងសង្ហារិម|សម្លៀកបំពាក់|ស្បែកជើង`
  .split(/[|\n]/);

// query > Khmer text(s) a right result contains. The list decides which records those are.
const QUERIES = `pnom pen>ភ្នំពេញ
phnompenh>ភ្នំពេញ
seam reap>សៀមរាប
siemreab>សៀមរាប
batambong>បាត់ដំបង
batdombong>បាត់ដំបង
kompong cham>កំពង់ចាម
kampong jam>កំពង់ចាម
kompong thom>កំពង់ធំ
kampong speu>កំពង់ស្ពឺ
kompong chnang>កំពង់ឆ្នាំង
kompot>កំពត
kaeb>កែប
takeo>តាកែវ
prey veng>ព្រៃវែង
prei vaeng>ព្រៃវែង
svay rieng>ស្វាយរៀង
kratie>ក្រចេះ
krocheh>ក្រចេះ
stoeng traeng>ស្ទឹងត្រែង
rattanakiri>រតនគិរី
mondolkiri>មណ្ឌលគិរី
preah vihea>ព្រះវិហារ
preah sihanu>ព្រះសីហនុ
koh kong>កោះកុង
kos kong>កោះកុង
pailin>ប៉ៃលិន
posat>ពោធិ៍សាត់
banteay meanchey>បន្ទាយមានជ័យ
bonteay mean chey>បន្ទាយមានជ័យ
kondal>កណ្ដាល
tbong khmom>ត្បូងឃ្មុំ
poi pet>ប៉ោយប៉ែត
angkor wat>អង្គរវត្ត
ongkor vat>អង្គរវត្ត
bayon>បាយ័ន
prasat>ប្រាសាទ
ta prom>តាព្រហ្ម
phnom kulen>គូលែន
bokor>បូកគោ
tonlay sab>ទន្លេសាប
wat phnom>វត្តភ្នំ
phsar>ផ្សារ
psa thmey>ផ្សារថ្មី
phsar chas>ផ្សារចាស់
psar olympic>ផ្សារអូឡាំពិក
koh rong>កោះរ៉ុង
tuol sleng>ទួលស្លែង
bay sach chrouk>បាយសាច់ជ្រូក
bai sach chrok>បាយសាច់ជ្រូក
bay cha>បាយឆា
somlor korko>សម្លកកូរ
samlor machu>សម្លម្ជូរ
somlor>សម្ល
lok lak>ឡុកឡាក់
amok trey>អាម៉ុកត្រី
num banhchok>នំបញ្ចុក
nom banh chok>នំបញ្ចុក
kuyteav>គុយទាវ
kuy teav>គុយទាវ
bobor>បបរ
moan ang>មាន់អាំង
trey ang>ត្រីអាំង
tuk trey>ទឹកត្រី
teuk kok>ទឹកកក
kafe>កាហ្វេ
tae baitong>តែបៃតង
prohok>ប្រហុក
svay>ស្វាយ
chek>ចេក
lhong>ល្ហុង
doung>ដូង
thuren>ធុរេន
mongkhut>មង្ឃុត
sav mav>សាវម៉ាវ
mrech kampot>ម្រេចកំពត
skor thnot>ស្ករត្នោត
angkor>អង្គរ
ongkor>អង្គរ|អង្ករ
calmette>កាល់ម៉ែត
montipet>មន្ទីរពេទ្យ
mondi pet>មន្ទីរពេទ្យ
osot sthan>ឱសថស្ថាន
thoneakea>ធនាគារ
sala rean>សាលារៀន
sala>សាលា
sakal vityealai>សាកលវិទ្យាល័យ
santhakea>សណ្ឋាគារ
phochniyathan>ភោជនីយដ្ឋាន
hang kafe>ហាងកាហ្វេ
hang>ហាង
turosap>ទូរស័ព្ទ
tourasap>ទូរស័ព្ទ
kat sok>កាត់សក់
rot phlerng>រថភ្លើង
bannalai>បណ្ណាល័យ
polis>ប៉ូលិស
sursdey>សួស្តី
suosday>សួស្តី
orkun>អរគុណ
arkoun>អរគុណ
som tos>សុំទោស
kruosa>គ្រួសារ
krousar>គ្រួសារ
mit pheak>មិត្តភក្តិ
kru bongrean>គ្រូបង្រៀន
seh>សិស្ស
sis>សិស្ស
kasekor>កសិករ
kamakor>កម្មករ
rothaphibal>រដ្ឋាភិបាល
kompyuto>កុំព្យូទ័រ
computer>កុំព្យូទ័រ
siev phov>សៀវភៅ
sievphao>សៀវភៅ
lan>ឡាន
moto>ម៉ូតូ
kong>កង់|កុង
phteah>ផ្ទះ
pteas>ផ្ទះ
samrap>សម្រាប់
krob krong>គ្រប់គ្រង
sbek cheung>ស្បែកជើង
កំពងចាម>កំពង់ចាម
ភ្នំពេន>ភ្នំពេញ
សស្ស>សិស្ស
សៀមរាព>សៀមរាប
ផ្សាថ្មី>ផ្សារថ្មី
ព្រៃវេង>ព្រៃវែង
អគុណ>អរគុណ
គុយទៀវ>គុយទាវ
ទឹក>ទឹក
ភ្នំ>ភ្នំ`.split('\n').map((l) => l.split('>')).map(([q, a]) => [q, a.split('|')]);

// Nothing in the list sounds like these, so any result is wrong.
const NEGATIVES = ['samsung', 'monitor', 'facebook', 'iphone', 'london', 'singapore', 'bangkok', 'vietnam', 'new york', 'pizza', 'hamburger', 'chocolate',
  'mercedes', 'toyota', 'honda', 'netflix', 'telegram', 'football', 'birthday', 'insurance', 'laptop', 'camera', 'window', 'garden', 'music', 'printer',
  'wedding', 'passport', 'keyboard', 'battery', 'សមុទ្រ', 'មេឃ', 'ពេទ្យធ្មេញ', 'ចិញ្ចៀន', 'ឆ្មា', 'បច្ចេកវិទ្យា'];

const args = process.argv.slice(2);
const arg = args.find((a) => !a.startsWith('-'));
const verbose = args.includes('-v');
const options = { limit: 1000, ...(arg ? { threshold: Number(arg) } : {}), ...(args.includes('--no-spellings') ? { knownSpellings: false } : {}) };
const index = m.createKhmerSearch(RECORDS, options);
const norm = (s) => m.normalizeKhmer(s);

function measure(name, queries, negatives) {
  let top = 0, found = 0, want = 0, wrong = 0, returned = 0, noise = 0, noisy = 0;
  for (const [q, ok] of queries) {
    const right = (r) => ok.some((a) => norm(r).includes(norm(a)));
    const results = index.search(q);
    const expected = RECORDS.filter(right);
    if (!expected.length) throw new Error(`No record is right for "${q}"`);
    const good = results.filter((r) => right(r.item));
    const isTop = results.length > 0 && right(results[0].item);
    top += isTop; found += good.length; want += expected.length; wrong += results.length - good.length; returned += results.length;
    if (verbose && (!isTop || good.length < expected.length || results.length - good.length > 2)) {
      console.log(`${isTop ? ' ' : '✗'} ${q}: ${results.slice(0, 5).map((r) => `${right(r.item) ? '' : '!'}${r.item}(${r.score})`).join(', ') || 'nothing'}${good.length < expected.length ? `  missing ${expected.length - good.length}` : ''}`);
    }
  }
  for (const q of negatives) {
    const results = index.search(q);
    noise += results.length; noisy += results.length > 0;
    if (verbose && results.length) console.log(`  (none expected) ${q}: ${results.slice(0, 4).map((r) => `${r.item}(${r.score})`).join(', ')}`);
  }
  const pct = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
  console.log(`${name.padEnd(5)} best result right ${pct(top, queries.length)} (${top}/${queries.length}), found ${pct(found, want)}, results correct ${pct(found, returned)} (${wrong} wrong); unrelated queries with results ${noisy}/${negatives.length} (${noise} results)`);
}
const half = (list, k) => list.filter((_, i) => i % 2 === k);
measure('tune', half(QUERIES, 0), half(NEGATIVES, 0));
measure('test', half(QUERIES, 1), half(NEGATIVES, 1));

// People search while still typing, and add words the record doesn't have.
function measureLoose(name, queries) {
  const total = { typed: 0, typedFound: 0, extra: 0, extraTop: 0 };
  for (const [q, ok] of queries) {
    if (!/^[a-z ]+$/.test(q)) continue;
    const right = (r) => ok.some((a) => norm(r.item).includes(norm(a)));
    for (let n = 2; n <= Math.min(6, q.length - 1); n++) {
      if (q[n - 1] === ' ') continue;
      const found = index.search(q.slice(0, n)).slice(0, 5).some(right);
      total.typed++; total.typedFound += found;
      if (verbose && !found) console.log(`  half typed "${q.slice(0, n)}" (${q}): not in the first 5`);
    }
    for (const word of ['city', 'hotel', 'shop']) {
      const [best] = index.search(`${q} ${word}`);
      const isTop = best !== undefined && right(best);
      total.extra++; total.extraTop += isTop;
      if (verbose && !isTop) console.log(`  extra word "${q} ${word}": ${best ? best.item : 'nothing'}`);
    }
  }
  const pct = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
  console.log(`${name.padEnd(5)} half typed (2-6 letters): right one in the first 5 ${pct(total.typedFound, total.typed)}; extra word: best result right ${pct(total.extraTop, total.extra)}`);
}
measureLoose('tune', half(QUERIES, 0));
measureLoose('test', half(QUERIES, 1));
