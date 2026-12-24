// Browser extension helper: puts the extension and the built library into browser-extension/build/,
// ready for "Load unpacked" in Chrome, Edge or Brave. Run it with `npm run extension:build`.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lib = join(root, 'dist', 'index.js');
if (!existsSync(lib)) throw new Error('dist/index.js is missing. Run `npm run build` first.');
const out = join(root, 'browser-extension', 'build');
rmSync(out, { recursive: true, force: true });
cpSync(join(root, 'browser-extension', 'src'), out, { recursive: true });
cpSync(lib, join(out, 'khfind.js'));
console.log(`Built ${out}`);
