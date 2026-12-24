// Word add-in helper.
//   node scripts/addin.mjs build      copy the panel + built library into word-addin/build/
//   node scripts/addin.mjs serve      build, then serve it at http://localhost:3100
//   node scripts/addin.mjs sideload   put the manifest where Word for Mac looks for test add-ins
//   node scripts/addin.mjs unload     remove it again
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const addin = join(root, 'word-addin');
const out = join(addin, 'build');
const PORT = 3100;
const WEF = join(homedir(), 'Library/Containers/com.microsoft.Word/Data/Documents/wef');
const MANIFEST_COPY = join(WEF, 'khmer-fuzzy-find-by-sound.xml');

function build() {
  const lib = join(root, 'dist', 'index.js');
  if (!existsSync(lib)) throw new Error('dist/index.js is missing. Run `npm run build` first.');
  rmSync(out, { recursive: true, force: true });
  cpSync(join(addin, 'src'), out, { recursive: true });
  cpSync(lib, join(out, 'khmer-fuzzy.js'));
  console.log('Built word-addin/build/');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.css': 'text/css', '.xml': 'application/xml' };

function serve() {
  build();
  createServer((req, res) => {
    let file = null;
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
      const wanted = join(out, path || 'taskpane.html');
      if (wanted.startsWith(out + sep) && statSync(wanted).isFile()) file = wanted;
    } catch { /* no such file, or not a real address (/%zz, /%00) */ }
    if (!file) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(file));
  }).listen(PORT, '127.0.0.1', () => console.log(`Serving the Word add-in at http://localhost:${PORT}/taskpane.html`));
}

function sideload() {
  mkdirSync(WEF, { recursive: true });
  cpSync(join(addin, 'manifest.xml'), MANIFEST_COPY);
  console.log(`Copied the manifest to ${MANIFEST_COPY}\nRestart Word, then: Home tab > Add-ins (or Insert > Add-ins > My Add-ins) > Khmer Find by Sound.`);
}

function unload() {
  rmSync(MANIFEST_COPY, { force: true });
  console.log('Removed the test manifest. Restart Word to drop the add-in.');
}

const commands = { build, serve, sideload, unload };
const cmd = process.argv[2];
if (!commands[cmd]) {
  console.error(`Usage: node scripts/addin.mjs ${Object.keys(commands).join('|')}`);
  process.exit(1);
}
commands[cmd]();
