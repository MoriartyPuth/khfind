// Builds the public demo site into site/ for GitHub Pages.
// Run `npm run build` first. Set READER_PROXY_URL to the deployed Cloudflare Worker
// (e.g. https://khmer-fuzzy-reader.<you>.workers.dev) so web-link import works online.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'site');
const lib = join(root, 'dist', 'index.js');
if (!existsSync(lib)) {
  console.error('dist/index.js is missing. Run `npm run build` first.');
  process.exit(1);
}

const proxy = process.env.READER_PROXY_URL?.replace(/\/+$/, '');
if (proxy && !/^https:\/\//.test(proxy)) {
  console.error('READER_PROXY_URL must be an https:// address.');
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'samples'), { recursive: true });

let html = readFileSync(join(root, 'demo', 'index.html'), 'utf8');
const swaps = [
  ["from '../dist/index.js'", "from './khmer-fuzzy.js'"],
  ["const LIBRARY = '../dist/index.js'", "const LIBRARY = './khmer-fuzzy.js'"],
  ['href="../tests/fixtures/', 'href="./samples/'],
];
if (proxy) swaps.push(["const READER_PROXY = 'http://127.0.0.1:8787';", `const READER_PROXY = '${proxy}';`]);
for (const [from, to] of swaps) {
  if (!html.includes(from)) {
    console.error(`demo/index.html no longer contains ${from}; update scripts/build-site.mjs.`);
    process.exit(1);
  }
  html = html.split(from).join(to);
}
writeFileSync(join(out, 'index.html'), html);
cpSync(lib, join(out, 'khmer-fuzzy.js'));
cpSync(join(root, 'demo', 'readers.js'), join(out, 'readers.js'));
for (const folder of ['vendor', 'fonts']) cpSync(join(root, 'demo', folder), join(out, folder), { recursive: true });
for (const f of ['sample-khmer.docx']) {
  cpSync(join(root, 'tests', 'fixtures', f), join(out, 'samples', f));
}
writeFileSync(join(out, '.nojekyll'), '');
console.log(`Built site/ with web-link import via ${proxy ?? 'http://127.0.0.1:8787 (local Worker; set READER_PROXY_URL for production)'}`);
