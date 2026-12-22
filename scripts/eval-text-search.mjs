// Measures how well text search works on real Khmer text: how many expected words it
// finds, and how many of its results are wrong.
//
//   npm run eval            # default cut-off
//   npm run eval -- 0.2 -v  # another cut-off, with per-query detail
//
// The text is five Khmer Wikipedia articles, downloaded on first run into .eval-cache/
// (ignored by git; Wikipedia text is CC BY-SA, so it isn't stored in this repo).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const m = await import(join(root, 'dist', 'index.js'));
const cache = join(root, '.eval-cache');
mkdirSync(cache, { recursive: true });

const ARTICLES = ['ភ្នំពេញ', 'អង្គរវត្ត', 'ខេត្តសៀមរាប', 'ខេត្តកំពត', 'កម្ពុជា'];
const docs = [];
for (const title of ARTICLES) {
  const file = join(cache, `${title}.txt`);
  if (!existsSync(file)) {
    const url = `https://km.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'khmer-fuzzy-eval/1.0 (https://github.com/MoriartyPuth/khmer-fuzzy)' } });
    if (!res.ok) throw new Error(`Could not download ${title}: ${res.status}`);
    const page = Object.values((await res.json()).query.pages)[0];
    writeFileSync(file, page.extract ?? '');
  }
  docs.push({ name: title, pages: readFileSync(file, 'utf8') });
}

const norm = (s) => m.normalizeKhmer(s).toLowerCase().replace(/[\s​]+/g, '');
const CASES = [
  ['phnom penh', ['ភ្នំពេញ', 'phnompenh']], ['pnom pen', ['ភ្នំពេញ', 'phnompenh']], ['siem reap', ['សៀមរាប', 'siemreap']],
  ['kampot', ['កំពត', 'kampot']], ['angkor wat', ['អង្គរវត្ត', 'angkorwat']], ['angkor', ['អង្គរ', 'angkor']],
  ['kampuchea', ['កម្ពុជា']], ['cambodia', ['កម្ពុជា', 'cambodia']], ['khmer', ['ខ្មែរ', 'khmer']], ['tonle sap', ['ទន្លេសាប']],
  ['mekong', ['មេគង្គ', 'mekong']], ['battambang', ['បាត់ដំបង']], ['kep', ['កែប', 'kep']], ['bokor', ['បូកគោ', 'bokor']],
  ['mrech', ['ម្រេច']], ['prasat', ['ប្រាសាទ']], ['samdech', ['សម្ដេច', 'សម្តេច']], ['sihanouk', ['សីហនុ']],
  ['krong', ['ក្រុង']], ['srok', ['ស្រុក']], ['khet', ['ខេត្ត']], ['phsar', ['ផ្សារ']], ['wat phnom', ['វត្តភ្នំ']],
  ['makara', ['មករា']], ['tola', ['តុលា']], ['kasekam', ['កសិកម្ម']], ['tesachor', ['ទេសចរ', 'ទេសចរណ៍']],
  ['mondolkiri', ['មណ្ឌលគិរី']], ['kandal', ['កណ្ដាល', 'កណ្តាល']], ['jayavarman', ['ជ័យវរ្ម័ន', 'ជយវរ្ម័ន', 'jayavarman']],
  // Looser spellings and everyday words, mostly not in the built-in known-spellings table.
  ['pnom pen', ['ភ្នំពេញ', 'phnompenh']], ['seam reap', ['សៀមរាប', 'siemreap']], ['tonlay sab', ['ទន្លេសាប']],
  ['kompot', ['កំពត', 'kampot']], ['batdambong', ['បាត់ដំបង']], ['sompeah', ['សំពះ']], ['tesechor', ['ទេសចរ', 'ទេសចរណ៍']],
  ['kasekor', ['កសិករ']], ['rothaphibal', ['រដ្ឋាភិបាល']], ['sakal vityealai', ['សាកលវិទ្យាល័យ']], ['vityealai', ['វិទ្យាល័យ']],
  ['prates', ['ប្រទេស']], ['ankor', ['អង្គរ', 'angkor']], ['chhnam', ['ឆ្នាំ']],
  ['ភ្នំពេញ', ['ភ្នំពេញ']], ['ទេសចរណ៍', ['ទេសចរណ៍']], ['ភ្នំ', ['ភ្នំ']], ['ខេត្ត', ['ខេត្ត']], ['សៀមរាប', ['សៀមរាប']],
];
const corpus = docs.map((d) => norm(d.pages));
const count = (a) => corpus.reduce((n, t) => { let c = 0; for (let i = t.indexOf(a); i !== -1; i = t.indexOf(a, i + 1)) c++; return n + c; }, 0);
const isRight = (text, ok) => { const t = norm(text); return ok.some((a) => (t.includes(a) && t.length <= a.length + 2) || (a.includes(t) && t.length >= a.length * 0.7)); };
const arg = process.argv.slice(2).find((a) => !a.startsWith('-'));
const threshold = arg ? Number(arg) : m.DEFAULT_TEXT_THRESHOLD ?? 0.12;
let right = 0, wrong = 0, want = 0, ms = 0;
const verbose = process.argv.includes('-v');
// --no-spellings: sound matching only, without the built-in known-spellings table.
const spellingOptions = process.argv.includes('--no-spellings') ? { knownSpellings: false } : {};
for (const [q, ok] of CASES) {
  const t0 = performance.now();
  const hits = m.searchDocuments(docs, q, { threshold, limitPerDocument: 5000, limit: -1, ...spellingOptions });
  ms += performance.now() - t0;
  const good = hits.filter((h) => isRight(h.text, ok));
  const bad = hits.filter((h) => !isRight(h.text, ok));
  const expected = ok.map(norm).filter((a, i, all) => !all.some((b, j) => j !== i && b.length > a.length && b.includes(a))).reduce((n, a) => n + count(a), 0);
  right += Math.min(good.length, expected); wrong += bad.length; want += expected;
  if (verbose || bad.length) {
    const sample = [...new Set(bad.map((h) => `${h.text.replace(/\s+/g, ' ')}(${h.score})`))].slice(0, 6).join(', ');
    console.log(`${q.padEnd(12)} found ${good.length}/${expected}  wrong ${bad.length}${bad.length ? '  e.g. ' + sample : ''}`);
  }
}
console.log(`\n${spellingOptions.knownSpellings === false ? 'sound only' : 'with known spellings'}, threshold ${threshold}: found ${right}/${want} (${(100 * right / want).toFixed(1)}%), wrong matches ${wrong}, precision ${(100 * right / (right + wrong)).toFixed(1)}%, ${(ms / CASES.length).toFixed(0)} ms per search over ${corpus.reduce((n, t) => n + t.length, 0).toLocaleString()} chars`);
