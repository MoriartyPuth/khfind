// Builds the public site into site/: the showcase pages (showcase/) with the demo at demo/.
// Run `npm run build` first. Set READER_PROXY_URL to the deployed Cloudflare Worker
// (e.g. https://khmer-fuzzy-reader.<you>.workers.dev) so web-link import works online.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, 'site');
const out = join(site, 'demo');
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

rmSync(site, { recursive: true, force: true });
cpSync(join(root, 'showcase'), site, { recursive: true });
mkdirSync(out, { recursive: true });

let html = readFileSync(join(root, 'demo', 'index.html'), 'utf8');
const swaps = [
  ["from '../dist/index.js'", "from './khmer-fuzzy.js'"],
  ["const LIBRARY = '../dist/index.js'", "const LIBRARY = './khmer-fuzzy.js'"],
  ['href="../showcase/', 'href="../'],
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
writeFileSync(join(site, '.nojekyll'), '');

// Version the local CSS and JS links, so a new page never runs with old cached files.
for (const file of readdirSync(site, { recursive: true }).filter((f) => f.endsWith('.html') && !f.startsWith('demo'))) {
  const page = join(site, file);
  writeFileSync(page, readFileSync(page, 'utf8').replace(/\b(href|src)="(?!https?:)([^"?#]+\.(?:css|js))"/g, (_, attr, link) => {
    const hash = createHash('sha256').update(readFileSync(join(dirname(page), link))).digest('hex').slice(0, 8);
    return `${attr}="${link}?v=${hash}"`;
  }));
}
console.log(`Built site/ with web-link import via ${proxy ?? 'http://127.0.0.1:8787 (local Worker; set READER_PROXY_URL for production)'}`);
