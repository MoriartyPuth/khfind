// Case study "800 place names, five ways to search": how well search tools find Khmer place
// names from the names' official Latin spellings.
//
//   npm install --no-save fuse.js@7.5.0 fuzzysort@4.1.0 minisearch@7.3.0 any-ascii@0.3.3
//   npm run build && node scripts/studies/place-names.mjs
//
// place-names.json holds the Khmer and English labels of Cambodia's provinces, districts and
// communes from Wikidata (CC0), fetched on 2026-12-24. None of them were used to tune the search.
// Writes showcase/case-studies/place-names/data.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const { createKhmerSearch, normalizeKhmer, toPhonetic } = await import(join(root, 'dist', 'index.js'));
const [Fuse, fuzzysort, MiniSearch, anyAscii] = await Promise.all(['fuse.js', 'fuzzysort', 'minisearch', 'any-ascii'].map(async (n) => (await import(n)).default));

// "ឃុំកោះតូច" / "Kaoh Touch Commune" -> កោះតូច / kaoh touch
const khmerName = (s) => normalizeKhmer(s.replace(/\(.*?\)|\u200b/g, '')).replace(/^(ឃុំ|សង្កាត់|ស្រុក|ក្រុង|ខណ្ឌ|ខេត្ត)\s*/, '').trim();
const latinName = (s) => s.replace(/\(.*?\)|,.*$/g, '').replace(/\b(Commune|District|Sangkat|Khan|Province|Municipality|City|Srok|Khum|Krong|Section|Quarter)\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();

const wanted = new Map(); // Latin name -> the Khmer names it stands for
for (const [, km, en] of JSON.parse(readFileSync(join(here, 'place-names.json'), 'utf8'))) {
  const name = khmerName(km), query = latinName(en);
  if (!name || !query || /[^\u1780-\u17ff\s]/.test(name) || !/^[a-z' -]+$/.test(query)) continue;
  if (!wanted.has(query)) wanted.set(query, new Set());
  wanted.get(query).add(name);
}
const names = [...new Set([...wanted.values()].flatMap((s) => [...s]))].sort();
const latin = names.map((n) => anyAscii(n).toLowerCase());

const fuse = (list) => { const f = new Fuse(list); return (q) => f.search(q).map((r) => names[r.refIndex]); };
const mini = new MiniSearch({ fields: ['t'] });
mini.addAll(latin.map((t, id) => ({ id, t })));
const pairs = names.map((name, i) => ({ name, latin: latin[i] }));
const ours = (options) => { const index = createKhmerSearch(names, options); return (q) => index.search(q).map((r) => r.item); };
const TOOLS = [
  ['contains', 'Exact search', (q) => names.filter((n) => n.includes(q))],
  ['fuse', 'Fuse.js', fuse(names)],
  ['fuzzysort', 'fuzzysort, names in Latin letters', (q) => fuzzysort.go(q, pairs, { key: 'latin' }).map((r) => r.obj.name)],
  ['minisearch', 'MiniSearch, names in Latin letters', (q) => mini.search(q, { fuzzy: 0.4, prefix: true }).map((r) => names[r.id])],
  ['fuseLatin', 'Fuse.js, names in Latin letters', fuse(latin)],
  ['sound', 'khmer-fuzzy, sound only', ours({ knownSpellings: false })],
  ['ours', 'khmer-fuzzy', ours()],
];
const answers = new Map([...wanted.keys()].map((q) => [q, {}]));
const share = (n) => Number((100 * n / wanted.size).toFixed(1));
const tools = TOOLS.map(([id, label, search]) => {
  let first = 0, five = 0;
  for (const [q, want] of wanted) {
    const results = search(q);
    answers.get(q)[id] = results.slice(0, 5);
    if (want.has(results[0])) first++;
    if (results.slice(0, 5).some((r) => want.has(r))) five++;
  }
  return { id, label, first: share(first), five: share(five) };
});

const SHOWN = ['prey veng', 'stung treng', 'siem reap', 'koh sotin', 'tuek chrov', 'trapeang krasang', 'champa', 'roluos', 'preaek tnoat', 'rotanak mondol', 'srang'];
const example = (q) => ({ query: q, want: [...wanted.get(q)][0], latin: anyAscii([...wanted.get(q)][0]).toLowerCase(), sound: toPhonetic([...wanted.get(q)][0]), fuse: answers.get(q).fuseLatin.slice(0, 3), ours: answers.get(q).ours.slice(0, 3) });
const right = (q, id) => wanted.get(q).has(answers.get(q)[id][0]);
const data = {
  queries: wanted.size, tools, examples: SHOWN.filter((q) => wanted.has(q)).map(example),
  onlyOurs: [...wanted.keys()].filter((q) => right(q, 'sound') && !right(q, 'fuseLatin')).length,
  onlyFuse: [...wanted.keys()].filter((q) => !right(q, 'sound') && right(q, 'fuseLatin')).length,
  names,
};
writeFileSync(join(root, 'showcase', 'case-studies', 'place-names', 'data.js'), `// Written by scripts/studies/place-names.mjs from Wikidata labels (CC0)\nwindow.STUDY = ${JSON.stringify(data)};\n`);
console.table(tools);
console.log({ names: names.length, queries: data.queries, onlyOurs: data.onlyOurs, onlyFuse: data.onlyFuse });
if (process.argv.includes('-v')) for (const [q, want] of wanted) if (!right(q, 'ours')) console.log(q, '| want', [...want].join(' / '), '| got', answers.get(q).ours.slice(0, 2).join(', '), '| fuse', answers.get(q).fuseLatin[0]);
if (process.argv.includes('-v')) console.log([...wanted.keys()].filter((q) => right(q, 'ours') && !right(q, 'fuseLatin')).slice(0, 60).map((q) => `${q}=${[...wanted.get(q)][0]} fuse:${answers.get(q).fuseLatin[0]}`).join('\n'));
