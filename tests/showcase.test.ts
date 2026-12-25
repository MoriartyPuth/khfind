// @vitest-environment jsdom
/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import { describe, expect, it } from 'vitest';
// @ts-ignore -- node types are not installed
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as library from '../src/index.js';

/* The showcase site must stay true: its examples are real output, and its links lead somewhere. */

const ROOT = 'showcase/';
const read = (path: string): string => readFileSync(ROOT + path, 'utf8');
const pages: string[] = readdirSync(ROOT, { recursive: true }).filter((f: string) => f.endsWith('.html') && f !== '404.html');
const parse = (path: string): Document => new DOMParser().parseFromString(read(path), 'text/html');

describe('showcase site', () => {
  it('shows real output in the home page figure', () => {
    let examples: { query: string; text: string; marks: { start: number; end: number; score: number }[] }[] = [];
    new Function('Overview', read('examples.js'))({ layouts: {}, start: (list: typeof examples) => (examples = list) });
    expect(examples.length).toBeGreaterThan(3);
    for (const { query, text, marks } of examples) {
      expect(marks).toEqual(library.findMatches(text, query).map((m) => ({ start: m.start, end: m.end, score: Number(m.score.toFixed(4)) })));
    }
  });

  it.each(pages)('%s: code samples give the results they show', (path) => {
    for (const pre of parse(path).querySelectorAll('pre[data-lang="js"]:not([data-example])')) {
      const checks: [string, unknown][] = [];
      const code = pre.textContent!
        .replace(/^import \{(.+?)\} from 'khfind';$/gm, 'const {$1} = library;')
        .replace(/^(.+); \/\/ → (.+)$/gm, (_, call, result) => `check(${JSON.stringify(call)}, ${call}, ${result});`);
      new Function('library', 'check', code)(library, (call: string, got: unknown, shown: unknown) => {
        checks.push([call, shown]);
        expect(got, call).toBe(shown);
      });
      expect(checks.length).toBeGreaterThan(0);
    }
  });

  it.each(pages)('%s: links lead somewhere', (path) => {
    const doc = parse(path);
    const links = [...doc.querySelectorAll('[href], [src]')].map((el) => el.getAttribute('href') ?? el.getAttribute('src')!);
    for (const link of links.filter((l) => !/^https?:/.test(l))) {
      const { pathname, hash } = new URL(link, `http://x/${path}`);
      if (pathname.startsWith('/demo/') || ['/khfind-search.js', '/khfind-extension.zip', '/khfind-word.xml'].includes(pathname)) continue; // added by scripts/build-site.mjs
      const target = pathname.slice(1) + (pathname.endsWith('/') ? 'index.html' : '');
      expect(existsSync(ROOT + target), `${path} -> ${link}`).toBe(true);
      if (hash) expect(parse(target).querySelector(hash), `${path} -> ${link}`).not.toBeNull();
    }
  });

  const study = (name: string): any => {
    const window = {} as { STUDY: unknown };
    new Function('window', read(`case-studies/${name}/data.js`))(window);
    return window.STUDY;
  };

  it('place names: the page shows what the library really answers', () => {
    const { names, examples, tools } = study('place-names');
    const index = library.createKhmerSearch(names as string[]);
    for (const { query, sound, want, ours } of examples) {
      expect(index.search(query).slice(0, 3).map((r) => r.item), query).toEqual(ours);
      expect(library.toPhonetic(want)).toBe(sound);
    }
    const page = read('case-studies/place-names/index.html');
    for (const id of ['fuseLatin', 'sound']) expect(page).toContain(`${tools.find((t: { id: string }) => t.id === id).first.toFixed(1)}%`);
  });

  it('look-alikes: either spelling finds both, and the totals on the page add up', () => {
    const { words } = study('look-alikes');
    const sum = (field: string): string => words.reduce((n: number, w: Record<string, number>) => n + w[field]!, 0).toLocaleString('en-US');
    const page = read('case-studies/look-alikes/index.html');
    for (const field of ['countDa', 'countTa', 'soundFromDa', 'soundFromTa']) expect(page, field).toContain(sum(field));
    for (const { da, ta } of words) {
      expect(da).not.toBe(ta);
      expect(library.findMatches(`${da} ${ta}`, da), da).toHaveLength(2);
      expect(library.findMatches(`${da} ${ta}`, ta), ta).toHaveLength(2);
    }
  });

  it('the search tool links back to the site', () => {
    const tool = read('../demo/index.html');
    const links = [...tool.matchAll(/href="\.\.\/showcase\/([^"]*)"/g)].map((m) => `${m[1]}index.html`);
    expect(links).toEqual(expect.arrayContaining(['index.html', 'docs/index.html']));
    for (const link of links) expect(pages).toContain(link);
  });

  it('the search tool starts empty, and its script finds every part of the page it uses', () => {
    const [page, script] = read('../demo/index.html').split('<script type="module">');
    expect(script).not.toMatch(/Sample/);
    const used = new Set([...script!.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]!));
    expect(used.size).toBeGreaterThan(20);
    for (const id of used) expect(page, `#${id}`).toContain(`id="${id}"`);
  });

  it('never uses an id twice on a page', () => {
    for (const page of pages) {
      const ids = [...read(page).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i), page).toEqual([]);
    }
  });

  it('lists every page in the menu', () => {
    const window = {} as { SITE: { nav: { href?: string; items?: { href: string }[] }[] } };
    new Function('window', read('site.config.js'))(window);
    const listed = window.SITE.nav.flatMap((n) => (n.items ?? [n]).map((i) => `${i.href}index.html`));
    expect(listed.sort()).toEqual(pages.filter((p) => p !== 'index.html').sort());
  });
});
