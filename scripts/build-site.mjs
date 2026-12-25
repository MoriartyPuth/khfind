// Builds the public site into site/: the showcase pages (showcase/) with the demo at demo/.
// Run `npm run build` first. worker/ serves the result, with the web link importer at /fetch.
import { execFileSync } from 'node:child_process';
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

rmSync(site, { recursive: true, force: true });
cpSync(join(root, 'showcase'), site, { recursive: true });
mkdirSync(out, { recursive: true });

let html = readFileSync(join(root, 'demo', 'index.html'), 'utf8');
const swaps = [
  ["from '../dist/index.js'", "from './khfind.js'"],
  ["const LIBRARY = '../dist/index.js'", "const LIBRARY = './khfind.js'"],
  ['href="../showcase/', 'href="../'],
];
for (const [from, to] of swaps) {
  if (!html.includes(from)) {
    console.error(`demo/index.html no longer contains ${from}; update scripts/build-site.mjs.`);
    process.exit(1);
  }
  html = html.split(from).join(to);
}
writeFileSync(join(out, 'index.html'), html);
cpSync(lib, join(out, 'khfind.js'));
cpSync(join(root, 'demo', 'readers.js'), join(out, 'readers.js'));
for (const folder of ['vendor', 'fonts']) cpSync(join(root, 'demo', folder), join(out, folder), { recursive: true });

// The search box for other people's websites.
cpSync(join(root, 'site-search', 'build', 'khfind-search.js'), join(site, 'khfind-search.js'));

// The browser extension, as a zip people can download.
await import('./extension.mjs');
const extension = join(site, 'khfind-extension');
cpSync(join(root, 'browser-extension', 'build'), extension, { recursive: true });
execFileSync('zip', ['-qrX', 'khfind-extension.zip', 'khfind-extension'], { cwd: site });
rmSync(extension, { recursive: true });

// The Word add-in's panel, and the file people add to Word.
execFileSync(process.execPath, [join(root, 'scripts', 'addin.mjs'), 'build'], { stdio: 'inherit' });
cpSync(join(root, 'word-addin', 'build'), join(site, 'word'), { recursive: true });
cpSync(join(root, 'word-addin', 'manifest.xml'), join(site, 'khfind-word.xml'));

// Sent with every page by Cloudflare. Word on the web shows the panel inside its own page.
writeFileSync(join(site, '_headers'), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin

/word/*
  ! X-Frame-Options
`);

// One icon for every page.
const icon = `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(readFileSync(join(root, 'showcase', 'assets', 'icon.svg'), 'utf8').trim())}">`;
for (const file of readdirSync(site, { recursive: true }).filter((f) => f.endsWith('.html'))) {
  const page = join(site, file);
  writeFileSync(page, readFileSync(page, 'utf8').replace(/(<title>)/, () => `${icon}\n<title>`));
}

// Version the local CSS and JS links, so a new page never runs with old cached files.
for (const file of readdirSync(site, { recursive: true }).filter((f) => f.endsWith('.html') && !f.startsWith('demo'))) {
  const page = join(site, file);
  writeFileSync(page, readFileSync(page, 'utf8').replace(/(<[a-z][^<>]*\b(?:href|src)=")(?!https?:)([^"?#]+\.(?:css|js))"/g, (_, before, link) => {
    const hash = createHash('sha256').update(readFileSync(join(dirname(page), link))).digest('hex').slice(0, 8);
    return `${before}${link}?v=${hash}"`;
  }));
}
console.log('Built site/');
