// @vitest-environment jsdom
/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-ignore -- node types are not installed
import { existsSync, readFileSync } from 'node:fs';

/* The browser extension: its scripts run together, against small stand-ins for the browser. */

const SRC = 'browser-extension/src/';
const manifest = JSON.parse(readFileSync(`${SRC}manifest.json`, 'utf8'));
const g = globalThis as any;
let onMessage: (message: unknown, sender: unknown, reply: (r: unknown) => void) => void;
let onClicked: (tab: { id: number }) => Promise<void>;
type Listener = (message: any, sender: unknown) => void;
let inPage: Listener[] = [];
let inBar: Listener[] = [];
let bar: Document;
let badge = '';
let blocked = false;

const input = () => bar.querySelector('input')!;
const status = () => [bar.querySelector('output')!.textContent, bar.querySelector('p')!.textContent];
const found = (name = 'khfind'): string[] => [...(g.CSS.highlights.get(name)?.ranges ?? [])].map(String);
const settle = () => new Promise((r) => setTimeout(r, 0));
const press = async (key: string, more = {}) => { input().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...more })); await settle(); };
/** What the frame does when it is put into the page: open bar.html and run its script. */
const loadBar = async () => {
  inBar = [];
  bar = new DOMParser().parseFromString(readFileSync(`${SRC}bar.html`, 'utf8'), 'text/html');
  new Function('document', readFileSync(`${SRC}bar.js`, 'utf8'))(bar);
  await settle();
};
const open = async () => { await onClicked({ id: 1 }); await loadBar(); };
const search = async (query: string) => { input().value = query; await press('Enter'); await settle(); };

beforeAll(async () => {
  g.CSS = { highlights: new Map() };
  g.Highlight = class { ranges: Range[]; constructor(...ranges: Range[]) { this.ranges = ranges; } };
  g.CSSStyleSheet = class { replaceSync() {} };
  Object.defineProperty(document, 'adoptedStyleSheets', { value: [], writable: true });
  (HTMLElement.prototype as any).showPopover = () => {};
  Range.prototype.getBoundingClientRect = function () { return { width: this.startContainer.parentElement!.className === 'tiny' ? 1 : 50, height: 20, top: 200, bottom: 220 } as DOMRect; };
  g.scrollBy = () => {};
  const runIn = (file: string) => new Function('chrome', readFileSync(SRC + file, 'utf8'))({ ...g.chrome, runtime: { ...g.chrome.runtime, onMessage: { addListener: (f: Listener) => inPage.push(f) } } });
  g.chrome = {
    action: { onClicked: { addListener: (f: typeof onClicked) => (onClicked = f) }, setBadgeText: async ({ text }: { text: string }) => { badge = text; }, setTitle: async () => {} },
    scripting: { executeScript: async ({ files }: { files: string[] }) => { if (blocked) throw new Error('no access'); files.forEach(runIn); } },
    tabs: { getCurrent: async () => ({ id: 1 }), sendMessage: async (_: number, m: unknown) => { for (const f of inPage) f(m, { id: 'me' }); } },
    runtime: {
      id: 'me',
      getURL: () => 'about:blank',
      onMessage: { addListener: (f: Listener) => inBar.push(f) },
      sendMessage: async (m: unknown) => { let r; onMessage(m, { id: 'me' }, (x) => (r = x)); for (const f of inBar) f(m, { id: 'me', tab: { id: 1 } }); return r; },
    },
  };
  // @ts-ignore -- plain JavaScript
  await import('../browser-extension/src/background.js');
  onMessage = inBar.pop() as typeof onMessage;
});

beforeEach(async () => {
  if (g.CSS.highlights.size || document.querySelector('khfind-bar')) await press('Escape');
  document.body.innerHTML = '<p>ទៅ<b>ភ្នំ</b><a>ពេញ</a>។</p><p style="display:none">ភ្នំពេញ</p><textarea>ភ្នំពេញ</textarea><p class="tiny">ភ្នំពេញ</p><div>ភ្នំ</div><div>ពេញ</div><p>សៀមរាប Phnom Penh</p>';
  await open();
  await search('');
});

describe('browser extension', () => {
  it('finds words people can see, across links and bold text, without changing the page', async () => {
    const before = document.body.innerHTML;
    await search('pnom pen');
    expect(found()).toEqual(['ភ្នំពេញ', 'Phnom Penh']);
    expect(status()).toEqual(['1 of 2', 'Also searching for ភ្នំពេញ']);
    expect(document.body.innerHTML).toBe(before);
  });

  it('goes round the matches, and says when there are none', async () => {
    await search('pnom pen');
    await press('Enter');
    expect(found('khfind-current')).toEqual(['Phnom Penh']);
    await press('Enter');
    expect(status()[0]).toBe('1 of 2');
    await press('Enter', { shiftKey: true });
    expect(status()[0]).toBe('2 of 2');
    await search('zzqx');
    expect(status()).toEqual(['0', 'Nothing on this page sounds like “zzqx”.']);
  });

  it('searches again when the page loads more', async () => {
    await search('siem reap');
    document.body.insertAdjacentHTML('beforeend', '<p>ខេត្តសៀមរាប</p>');
    await vi.waitFor(() => expect(status()[0]).toBe('1 of 2'), 4000);
  });

  it('ignores another tab’s bar', async () => {
    await search('pnom pen');
    for (const f of inBar) f({ type: 'page', what: 'state', count: '9 of 9', note: '', found: true }, { id: 'me', tab: { id: 2 } });
    expect(status()[0]).toBe('1 of 2');
  });

  it('keeps typing away from the page, and leaves nothing behind when closed', async () => {
    const keys = vi.fn();
    document.addEventListener('keydown', keys, true);
    expect(document.querySelector('khfind-bar')!.shadowRoot).toBeNull();
    await search('pnom pen');
    await press('Escape');
    expect(keys).not.toHaveBeenCalled();
    expect(document.querySelector('khfind-bar')).toBeNull();
    expect(g.CSS.highlights.size).toBe(0);
    expect((document as any).adoptedStyleSheets).toEqual([]);
  });

  it('shows a mark on pages it is not allowed to search', async () => {
    blocked = true;
    await onClicked({ id: 1 });
    expect(badge).toBe('!');
    blocked = false;
    await onClicked({ id: 1 });
    expect(badge).toBe('');
  });

  it('asks for access to the open page only, and has every file it names', () => {
    expect(manifest.permissions).toEqual(['activeTab', 'scripting']);
    expect(manifest.host_permissions).toBeUndefined();
    expect(manifest.description.length).toBeLessThanOrEqual(132);
    for (const file of [manifest.background.service_worker, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)]) expect(existsSync(SRC + file), String(file)).toBe(true);
    for (const file of ['background.js', 'find.js', 'bar.js', 'bar.html']) expect(readFileSync(SRC + file, 'utf8')).not.toMatch(/fetch\(|XMLHttpRequest|https?:/);
  });
});
