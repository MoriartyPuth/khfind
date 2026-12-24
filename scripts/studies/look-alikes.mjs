// Case study "Two spellings that look the same": how often Khmer words are typed with
// subscript ដ and with subscript ត, and what each search finds.
//
//   npm run build && node scripts/studies/look-alikes.mjs
//
// The text is a random sample of Khmer Wikipedia articles, fixed in wikipedia-revisions.json
// and downloaded on first run into .eval-cache/ (Wikipedia text is CC BY-SA, so it isn't stored here).
// Writes showcase/case-studies/look-alikes/data.js.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const { findMatches } = await import(join(root, 'dist', 'index.js'));
const revisions = JSON.parse(readFileSync(join(here, 'wikipedia-revisions.json'), 'utf8'));
const cache = join(root, '.eval-cache', 'wikipedia-sample.json');

async function download() {
  const pages = [];
  for (let i = 0; i < revisions.length; ) {
    const ids = revisions.slice(i, i + 50).join('|');
    const res = await fetch(`https://km.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=ids|content&rvslots=main&format=json&formatversion=2&maxlag=5&revids=${ids}`, { headers: { 'User-Agent': 'text-research-script/1.0' } });
    const body = res.ok ? await res.json() : { error: {} };
    if (body.error) { await new Promise((r) => setTimeout(r, 5000)); continue; } // asked to slow down
    for (const p of body.query.pages ?? []) for (const r of p.revisions ?? []) pages.push({ rev: r.revid, text: r.slots.main.content });
    i += 50;
    await new Promise((r) => setTimeout(r, 500));
  }
  mkdirSync(dirname(cache), { recursive: true });
  writeFileSync(cache, JSON.stringify(pages));
}
if (!existsSync(cache)) await download();

/** Wiki markup down to readable text: enough for counting words. */
const plain = (t) => t.replace(/<!--[^]*?-->|<ref[^>]*\/>|<ref[^]*?<\/ref>/g, ' ').replace(/\{\{[^{}]*\}\}/g, ' ').replace(/\{\{[^{}]*\}\}/g, ' ')
  .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/<[^>]+>|https?:\S+|'{2,}/g, ' ');
const khmerLetters = (t) => (t.match(/[\u1780-\u17ff]/g) ?? []).length;
const docs = JSON.parse(readFileSync(cache, 'utf8')).map((p) => plain(p.text)).filter((t) => khmerLetters(t) > 200);

const DA = '\u17d2\u178a', TA = '\u17d2\u178f';
const WORDS = [
  ['កណ្ដាល', 'middle; Kandal province'], ['ស្ដាប់', 'to listen'], ['ក្ដៅ', 'hot'], ['ម្ដង', 'once'], ['ស្ដាំ', 'right (side)'],
  ['ម្ដាយ', 'mother'], ['ស្ដី', 'to speak, about'], ['សម្ដេច', 'a royal title'], ['ស្ដេច', 'king'], ['ឧត្ដរ', 'north'],
  ['បណ្ដាញ', 'network'], ['ផ្ដល់', 'to give'], ['បន្ដិច', 'a little'], ['សន្ដិភាព', 'peace'], ['ខេត្ដ', 'province'],
  ['ប្រវត្ដិ', 'history'], ['អន្ដរជាតិ', 'international'],
];
const count = (t, w) => t.split(w).length - 1;
/** How many of the places where `spelling` is written are covered by a search for `query`. */
function found(query, spelling, texts) {
  let n = 0;
  for (const t of texts) {
    const hits = findMatches(t, query);
    for (let i = t.indexOf(spelling); i >= 0; i = t.indexOf(spelling, i + 1)) if (hits.some((h) => h.start < i + spelling.length && h.end > i)) n++;
  }
  return n;
}
const words = WORDS.map(([word, meaning]) => {
  const da = word.replaceAll(TA, DA), ta = word.replaceAll(DA, TA);
  const texts = docs.filter((t) => t.includes(da) || t.includes(ta));
  const sum = (w) => texts.reduce((n, t) => n + count(t, w), 0);
  return {
    da, ta, meaning, countDa: sum(da), countTa: sum(ta), articles: texts.length, articlesWithBoth: texts.filter((t) => t.includes(da) && t.includes(ta)).length,
    soundFromDa: found(da, da, texts) + found(da, ta, texts), soundFromTa: found(ta, da, texts) + found(ta, ta, texts),
  };
});

const all = docs.join('\n');
const bases = {};
for (const m of all.matchAll(/([\u1780-\u17a2])\u17d2([\u178a\u178f])/g)) (bases[m[1]] ??= { base: m[1], da: 0, ta: 0 })[m[2] === '\u178a' ? 'da' : 'ta']++;

// The other suspect: invisible characters.
const INVISIBLE = /[\u200b-\u200d\u2060\ufeff\u00ad]/g;
const COMMON = 'ភ្នំពេញ|សៀមរាប|បាត់ដំបង|កំពង់ចាម|កំពង់ធំ|កំពត|តាកែវ|ព្រៃវែង|ស្វាយរៀង|ព្រះវិហារ|បន្ទាយមានជ័យ|កម្ពុជា|ខ្មែរ|ប្រទេស|រដ្ឋាភិបាល|ព្រះមហាក្សត្រ|ប្រាសាទ|សាកលវិទ្យាល័យ|វប្បធម៌|ភាសា'.split('|');
const clean = docs.map((t) => t.replace(INVISIBLE, ''));
const total = (texts) => COMMON.reduce((n, w) => n + texts.reduce((m, t) => m + count(t, w), 0), 0);

const data = {
  articles: docs.length, khmerLetters: khmerLetters(all), words,
  bases: Object.values(bases).filter((b) => b.da + b.ta > 300).sort((a, b) => b.da / (b.da + b.ta) - a.da / (a.da + a.ta)),
  invisible: { characters: all.match(INVISIBLE).length, articles: docs.filter((t) => t.search(INVISIBLE) >= 0).length, words: COMMON.length, exact: total(docs), withoutThem: total(clean) },
};
writeFileSync(join(root, 'showcase', 'case-studies', 'look-alikes', 'data.js'), `// Written by scripts/studies/look-alikes.mjs\nwindow.STUDY = ${JSON.stringify(data, null, 1)};\n`);
console.table(words.map((w) => ({ word: w.da, da: w.countDa, ta: w.countTa, both: w.articlesWithBoth, 'by sound, from da': w.soundFromDa, 'from ta': w.soundFromTa })));
console.log(data.bases.map((b) => `${b.base}: ${b.da} / ${b.ta}`).join('  '), data.articles, data.khmerLetters, data.invisible);
