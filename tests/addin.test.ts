// @vitest-environment jsdom
/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import { beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-ignore -- node types are not installed
import { existsSync, readFileSync } from 'node:fs';

/* The Word add-in, run against a small stand-in for Word that remembers what is highlighted. */

let paragraphs: { text: string; marks: string[] }[];
const marks = (): string[] => paragraphs.flatMap((p) => p.marks.map((m, i) => (m && m !== p.marks[i - 1] ? m : '')).filter(Boolean));
const marked = (): string[] => paragraphs.map((p) => [...p.text].filter((_, i) => p.marks[i]).join(''));
const para = (text: string) => ({ text, marks: [] as string[] });

function fakeWord() {
  const range = (p: (typeof paragraphs)[number], from: number, to: number) => ({
    font: { set highlightColor(c: string | null) { for (let i = from; i < to; i++) p.marks[i] = c ?? ''; } },
    select() {},
  });
  const items = () => paragraphs.map((p) => ({
    text: p.text,
    search(needle: string) {
      const found = [];
      for (let i = p.text.indexOf(needle); i !== -1; i = p.text.indexOf(needle, i + needle.length)) found.push(range(p, i, i + needle.length));
      return { load() {}, items: found };
    },
  }));
  return { run: (act: (ctx: unknown) => unknown) => act({ sync: async () => {}, document: { body: { paragraphs: { load() {}, items: items() } } } }) };
}

const $ = (id: string): any => document.getElementById(id);
const settle = () => new Promise((r) => setTimeout(r, 0));
async function find(query: string): Promise<void> {
  $('q').value = query;
  $('form').dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
}
async function press(id: string): Promise<void> {
  $(id).click();
  await settle();
}

beforeEach(async () => {
  paragraphs = [para('ទៅភ្នំពេញ ហើយមកភ្នំពេញ'), para('ទៅសៀមរាប')];
  document.body.innerHTML = /<body[^>]*>([^]*)<\/body>/.exec(readFileSync('word-addin/src/index.html', 'utf8'))![1]!.replace(/<script[^]*?<\/script>/g, '');
  Object.assign(window, { Word: fakeWord(), Office: { HostType: { Word: 'Word' }, onReady: (start: (info: object) => void) => start({ host: 'Word' }) } });
  vi.resetModules();
  // @ts-ignore -- plain JavaScript
  await import('../word-addin/src/taskpane.js');
});

describe('Word add-in', () => {
  it('tells Word where to find files that are really on the site', () => {
    const urls = [...readFileSync('word-addin/manifest.xml', 'utf8').matchAll(/DefaultValue="(https?:[^"]+)"/g)].map((m) => m[1]!);
    const panel = urls.filter((u) => u.startsWith('https://khfind.puthcambo.dev/word/')).map((u) => u.slice(34) || 'index.html');
    expect(panel).toContain('index.html');
    for (const file of panel) expect(existsSync(`word-addin/src/${file}`), file).toBe(true);
    expect(urls.filter((u) => u.startsWith('http:'))).toEqual([]);
  });

  it('searches while you type, and keeps only the newest answer', async () => {
    const type = (text: string) => { $('q').value = text; $('q').dispatchEvent(new Event('input')); };
    type('phnom');
    type('siem reap');
    await vi.waitFor(() => expect(document.querySelectorAll('.hit')).toHaveLength(1));
    expect($('hits').textContent).toContain('សៀមរាប');
    type('');
    await vi.waitFor(() => expect(document.querySelectorAll('.hit')).toHaveLength(0));
    // Two reads of the document at once: the older one finishes last.
    const run = (window as any).Word.run;
    let slow!: () => void;
    (window as any).Word.run = async (act: unknown) => { await new Promise<void>((r) => (slow = r)); return run(act); };
    const older = find('phnom penh');
    (window as any).Word.run = run;
    await find('siem reap');
    slow();
    await older;
    await settle();
    expect($('hits').textContent).toContain('សៀមរាប');
    expect($('hits').textContent).not.toContain('ភ្នំពេញ');
  });

  it('clears the highlights of every search, not only the last one', async () => {
    await find('phnom penh');
    await press('highlight');
    await find('siem reap');
    await press('highlight');
    expect(marked()).toEqual(['ភ្នំពេញភ្នំពេញ', 'សៀមរាប']);
    expect($('clear').hidden).toBe(false);
    await press('clear');
    expect(marked()).toEqual(['', '']);
    expect($('clear').hidden).toBe(true);
    expect($('status').textContent).toBe('Highlights removed.');
  });

  it('still finds them after paragraphs were added or removed above', async () => {
    await find('siem reap');
    await press('highlight');
    paragraphs = [para('new'), para('ថ្មី'), ...paragraphs];
    await press('clear');
    expect(marked()).toEqual(['', '', '', '']);
  });

  it('tells identical paragraphs apart after the document moved', async () => {
    paragraphs = [para('ទៅសៀមរាប'), para('ទៅសៀមរាប')];
    await find('siem reap');
    await press('highlight');
    paragraphs = [para('new'), ...paragraphs];
    await press('clear');
    expect(marked()).toEqual(['', '', '']);
  });

  it('leaves highlights it did not make alone', async () => {
    paragraphs[1]!.marks[0] = 'Green';
    await find('phnom penh');
    await press('highlight');
    await press('clear');
    expect(marks()).toEqual(['Green']);
  });

  it('says so when a highlighted word was edited', async () => {
    await find('siem reap');
    await press('highlight');
    paragraphs[1]!.text = 'ទៅបាត់ដំបង';
    await press('clear');
    expect($('status').textContent).toContain('except 1 whose text was edited');
  });
});
