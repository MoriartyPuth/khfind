// @vitest-environment jsdom
/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-ignore -- node types are not installed
import { readFileSync } from 'node:fs';

/* The search box for websites, on small pages made here. */

const PAGES = [
  { title: 'ខេត្តសៀមរាប', url: '/siem-reap' },
  { title: 'ព័ត៌មាន', url: 'news', text: 'មនុស្សជាច្រើនមករាជធានីភ្នំពេញ។' },
  { title: 'ភ្នំពេញ &amp; <b>ខ្មែរ</b>', url: '/phnom-penh' },
  { title: 'ភ្នំពេញ', url: 'javascript:alert(1)' },
  { title: '', url: '/empty' },
  null,
];
let answer: () => unknown;
const box = () => document.querySelector('khfind-search')!.shadowRoot!;
const input = () => box().querySelector('input')!;
const results = () => [...box().querySelectorAll('li')].map((li) => [li.querySelector('a')!.pathname, li.textContent]);
const note = () => box().querySelector('.note')!.textContent;
const type = (text: string) => { input().value = text; input().dispatchEvent(new Event('input')); };
const visible = () => [...document.querySelectorAll<HTMLElement>('#list > *')].filter((e) => e.style.display !== 'none').map((e) => e.textContent);
const key = (name: string) => input().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));

beforeAll(async () => {
  // @ts-ignore -- plain JavaScript
  await import('../site-search/khfind-search.js');
});
beforeEach(() => {
  document.documentElement.lang = 'en';
  answer = () => PAGES;
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => answer() })));
  document.body.innerHTML = '<khfind-search src="/search.json"></khfind-search>';
});

describe('website search box', () => {
  it('lists pages with the word in the title first, then in the text, and leaves out unsafe ones', async () => {
    type('pnom pen');
    await vi.waitFor(() => expect(results()).toHaveLength(2));
    expect(results()).toEqual([['/phnom-penh', 'ភ្នំពេញ & ខ្មែរ'], ['/news', expect.stringContaining('រាជធានីភ្នំពេញ')]]);
    expect([...box().querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['ភ្នំពេញ', 'ភ្នំពេញ']);
  });

  it('reads the list only when someone searches, and only once', async () => {
    expect(fetch).not.toHaveBeenCalled();
    type('siem reap');
    await vi.waitFor(() => expect(results()).toHaveLength(1));
    type('pnom pen');
    await vi.waitFor(() => expect(results()).toHaveLength(2));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reads the posts of a WordPress site, from several addresses', async () => {
    document.body.innerHTML = '<khfind-search src="/wp?page=1 /wp?page=2"></khfind-search>';
    answer = () => [{ title: { rendered: 'ខេត្ត&#8203;កំពត' }, link: 'https://example.com/kampot', excerpt: { rendered: '<p>text</p>' } }];
    type('kampot');
    await vi.waitFor(() => expect(results()).toHaveLength(2));
    expect(results()[0]![0]).toBe('/kampot');
  });

  it('is used with the keyboard', async () => {
    type('pnom pen');
    await vi.waitFor(() => expect(results()).toHaveLength(2));
    const opened: string[] = [];
    box().addEventListener('click', (e) => { e.preventDefault(); opened.push((e.target as HTMLAnchorElement).pathname); });
    key('ArrowDown');
    expect(input().getAttribute('aria-activedescendant')).toBe('result-1');
    key('Enter');
    expect(opened).toEqual(['/news']);
    key('Escape');
    expect(box().querySelector<HTMLElement>('.panel')!.hidden).toBe(true);
  });

  it('opens what was typed last when Enter is pressed before its results are there', async () => {
    type('pnom pen');
    await vi.waitFor(() => expect(results()).toHaveLength(2));
    const opened: string[] = [];
    box().addEventListener('click', (e) => { e.preventDefault(); opened.push((e.target as HTMLAnchorElement).pathname); });
    type('siem reap');
    key('Enter');
    expect(opened).toEqual([]);
    await vi.waitFor(() => expect(opened).toEqual(['/siem-reap']));
  });

  it('says so when nothing is found or the list cannot be read, and tries again', async () => {
    document.documentElement.lang = 'km';
    document.body.innerHTML = '<khfind-search src="/search.json"></khfind-search>';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answer = () => { throw new Error('offline'); };
    type('zzqx');
    await vi.waitFor(() => expect(note()).toBe('មិនអាចស្វែងរកបាននៅពេលនេះទេ'));
    answer = () => PAGES;
    type('zzqxx');
    await vi.waitFor(() => expect(note()).toBe('រកមិនឃើញ'));
  });

  it('filters a list on the page, and puts it back as it was', async () => {
    document.body.innerHTML = '<khfind-search for="#list"></khfind-search><ul id="list"><li>កំពត</li><li style="display: flex">តាកែវ</li><li>Takeo Hotel</li></ul>';
    type('takeo');
    await vi.waitFor(() => expect(visible()).toEqual(['តាកែវ', 'Takeo Hotel']));
    expect(box().querySelector('.line')!.textContent).toBe('2 found');
    type('kampot');
    await vi.waitFor(() => expect(visible()).toEqual(['កំពត']));
    type('');
    await vi.waitFor(() => expect(visible()).toHaveLength(3));
    expect(document.querySelectorAll<HTMLElement>('#list li')[1]!.style.display).toBe('flex');
  });

  it('keeps every item that only sounds similar, and says that it does', async () => {
    document.body.innerHTML = `<khfind-search for="#list"></khfind-search><ul id="list">${'<li>មន្ទីរពេទ្យ</li>'.repeat(20)}<li>តាកែវ</li></ul>`;
    type('montip');
    await vi.waitFor(() => expect(visible()).toHaveLength(20));
    expect(box().querySelector('.line')!.textContent).toBe('No close match. These sound similar:');
  });

  it('finds the examples on its docs page', async () => {
    const page = readFileSync('showcase/docs/website/index.html', 'utf8');
    const pages = JSON.parse(readFileSync('showcase/docs/website/pages.json', 'utf8'));
    expect(page).toContain(`Search ${pages.length} pages`);
    answer = () => pages;
    for (const [query, title] of [['angkor wat', 'អង្គរវត្ត'], ['bokor', 'បូកគោ'], ['om touk', 'អុំទូក']]) {
      expect(page).toContain(`<code>${query}</code>`);
      type(query!);
      await vi.waitFor(() => expect(results()[0]?.[1]).toContain(title));
    }
  });
});
