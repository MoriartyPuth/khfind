/*
 * <khfind-search>: a search box for any website that finds Khmer by sound.
 *
 *   <script src="khfind-search.js" defer></script>
 *   <khfind-search src="/search.json"></khfind-search>    searches the pages listed in a file
 *   <khfind-search for="#products"></khfind-search>       shows only the matching items of a list
 *
 * Everything runs in the visitor's browser: what they type is not sent anywhere.
 */
import { searchDocument } from '../src/document.ts';
import { createKhmerSearch, findMatches, highlight } from '../src/search.ts';

const SHOWN = 8; // results in the drop-down
const SLICE = 12; // ms of searching before the page gets a turn, so typing stays smooth
const BATCH = 3000; // letters searched in one go

const WORDS = {
  en: { label: 'Search by sound', none: 'Nothing found', similar: 'No close match. These sound similar:', failed: 'Search is not available right now', count: (n) => `${n} found` },
  km: { label: 'ស្វែងរកតាមសំឡេង', none: 'រកមិនឃើញ', similar: 'មិនមានពាក្យត្រូវគ្នាទេ។ ពាក្យដែលមានសំឡេងស្រដៀង៖', failed: 'មិនអាចស្វែងរកបាននៅពេលនេះទេ', count: (n) => `រកឃើញ ${n}` },
};

const STYLE = `
  :host { display: block; position: relative; font: inherit; --bg: #fff; --ink: #16181d; --muted: #5f6573; --edge: #d5d2ca; --line: #e4e1da; --on: #f3f1ec; --mark: #b3192d; --accent: var(--khfind-accent, var(--mark)); }
  @supports (color: light-dark(#000, #fff)) {
    :host { --bg: light-dark(#fff, #16191f); --ink: light-dark(#16181d, #e6e6e1); --muted: light-dark(#5f6573, #a0a5b0); --edge: light-dark(#d5d2ca, #3a404d); --line: light-dark(#e4e1da, #2a2f3a); --on: light-dark(#f3f1ec, #232833); --mark: light-dark(#b3192d, #ff6b7d); }
  }
  :host([hidden]) { display: none; }
  * { box-sizing: border-box; }
  input { width: 100%; padding: 10px 12px; border: 1px solid var(--edge); border-radius: 8px; background: var(--bg); color: var(--ink); font: inherit; font-size: max(16px, 1em); }
  input:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
  .panel { position: absolute; z-index: 1000; top: calc(100% + 6px); left: 0; right: 0; max-height: min(420px, 70vh); overflow: auto; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); color: var(--ink); box-shadow: 0 10px 30px #0003; }
  .panel[hidden], p:empty { display: none; }
  ul { list-style: none; margin: 0; padding: 4px; }
  a { display: block; padding: 8px 10px; border-radius: 6px; color: inherit; text-decoration: none; line-height: 1.6; overflow-wrap: anywhere; }
  [aria-selected=true] a { background: var(--on); }
  small { display: block; color: var(--muted); font-size: .85em; }
  mark { background: none; color: var(--accent); font-weight: 600; }
  p { margin: 0; padding: 8px 14px; color: var(--muted); font-size: .85em; }
  .line { padding: 6px 2px 0; }
`;

/** Styles set this way also work on sites whose security rules forbid <style> tags. */
function addStyle(root) {
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    root.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement('style'); // browsers from before 2023
    style.textContent = STYLE;
    root.append(style);
  }
}

/** Lets the page draw and handle typing. A message comes back sooner than a timer would. */
const pause = () => new Promise((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(0);
});

/** Titles and summaries often come as HTML, as from WordPress. */
const plain = (value) => {
  const text = String(value?.rendered ?? value ?? '');
  return (/[<&]/.test(text) ? new DOMParser().parseFromString(text, 'text/html').body.textContent : text).replace(/\s+/g, ' ').trim();
};

/** The pages listed in `data`, leaving out any without a title or a web address. */
function toRecords(data, base) {
  return (Array.isArray(data) ? data : []).flatMap((page) => {
    const title = plain(page?.title);
    const address = page?.url ?? page?.link;
    if (!title || !address) return [];
    let url;
    try { url = new URL(address, base); } catch { return []; }
    return /^https?:$/.test(url.protocol) ? [{ title, url: url.href, text: plain(page.text ?? page.excerpt) }] : [];
  });
}

const indexes = new WeakMap(); // the index of each list of pages, made once

/**
 * Gives the records that contain the query, best first: those with it in the title, then, if there
 * is room for more, those with it in the text. Titles are quick, so they come without waiting for
 * the text. Stops when `unwanted()`, or when `enough` are found.
 */
async function* find(records, query, unwanted, enough = Infinity) {
  const found = [];
  let until = performance.now() + SLICE;
  for (const field of ['title', 'text']) {
    const matches = [];
    const seen = new Set(found.map((f) => f.record));
    const left = records.filter((record) => record[field] && !seen.has(record));
    for (let i = 0; i < left.length;) {
      if (performance.now() > until) {
        await pause();
        if (unwanted()) return;
        until = performance.now() + SLICE;
      }
      // Many short texts are searched as one, a line each: a match never crosses a line break.
      const batch = [];
      let text = '';
      while (i < left.length && (!text || text.length + left[i][field].length < BATCH)) {
        batch.push({ record: left[i], start: text.length, ranges: [], score: 1 });
        text += `${left[i++][field]}\n`;
      }
      let at = 0;
      for (const { start, end, score } of findMatches(text, query).sort((a, b) => a.start - b.start)) {
        while (batch[at + 1]?.start <= start) at++;
        const match = batch[at];
        if (!match.ranges.length) matches.push(match);
        match.ranges.push({ start: start - match.start, end: end - match.start });
        match.score = Math.min(match.score, score);
      }
    }
    if (field === 'text') for (const match of matches) match.ranges = []; // these are places in the text, not the title
    found.push(...matches.sort((x, y) => x.score - y.score));
    if (found.length) yield { found, similar: false };
    if (found.length >= enough) return;
  }
  if (found.length) return;
  // Half-typed words, and spellings further off.
  if (!indexes.has(records)) indexes.set(records, createKhmerSearch(records, { keys: ['title'] }));
  const loose = indexes.get(records).search(query, { limit: Math.min(enough, records.length) });
  yield { found: loose.map((r) => ({ record: r.item, ranges: r.ranges })), similar: loose.length > 0 };
}

class KhfindSearch extends HTMLElement {
  #input;
  #panel;
  #list;
  #note;
  #line;
  #words;
  #pages; // the promise of the pages in `src`
  #searches = 0;
  #typing;
  #active = -1;
  #shown = ''; // what the results are for
  #opening = false; // Enter was pressed before the results were there
  #hidden = new Map(); // items put away by the filter, with the display style they had

  connectedCallback() {
    if (this.#input) return;
    this.#words = this.closest('[lang]')?.lang.toLowerCase().startsWith('km') ? WORDS.km : WORDS.en;
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<input part="input" type="search" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false">
      <div class="panel" part="panel" hidden><p class="note"></p><ul id="results" role="listbox"></ul></div>
      <p class="line" part="status" role="status"></p>`;
    addStyle(root);
    [this.#input, this.#panel, this.#list, this.#note, this.#line] = ['input', '.panel', 'ul', '.note', '.line'].map((s) => root.querySelector(s));
    const label = this.getAttribute('placeholder') ?? this.#words.label;
    this.#input.placeholder = label;
    this.#input.setAttribute('aria-label', label);
    this.#list.setAttribute('aria-label', label);
    if (!this.hasAttribute('for')) for (const [name, value] of [['role', 'combobox'], ['aria-controls', 'results'], ['aria-expanded', 'false'], ['aria-autocomplete', 'list']]) this.#input.setAttribute(name, value);

    this.#input.addEventListener('input', () => { this.#opening = false; clearTimeout(this.#typing); this.#typing = setTimeout(() => this.#search(), 120); });
    // The list is fetched when someone is about to search, not on every visit.
    this.#input.addEventListener('focus', () => { if (this.hasAttribute('src')) this.#load().catch(() => {}); if (this.#list.children.length) this.#open(true); });
    this.#input.addEventListener('keydown', (e) => this.#key(e));
    this.#panel.addEventListener('mousedown', (e) => e.preventDefault()); // keep typing where it was
    this.addEventListener('focusout', (e) => { if (!this.contains(e.relatedTarget)) this.#open(false); });
  }

  disconnectedCallback() {
    this.#searches++;
    clearTimeout(this.#typing);
    this.#restore();
  }

  #load() {
    this.#pages ??= Promise.all(this.getAttribute('src').trim().split(/\s+/).map(async (src) => {
      const address = new URL(src, document.baseURI);
      const response = await fetch(address);
      if (!response.ok) throw new Error(`${address} answered ${response.status}`);
      return toRecords(await response.json(), address);
    })).then((lists) => lists.flat()).catch((error) => {
      this.#pages = undefined; // try again next time
      console.error('khfind-search:', error);
      throw error;
    });
    return this.#pages;
  }

  async #search() {
    clearTimeout(this.#typing);
    const mine = ++this.#searches;
    const unwanted = () => mine !== this.#searches;
    const query = this.#input.value.trim();
    const filter = this.getAttribute('for');
    if (!query) {
      this.#restore();
      this.#show([], '');
      this.#line.textContent = '';
      return;
    }
    if (filter) {
      let list;
      try { list = document.querySelector(filter); } catch { /* not a selector */ }
      if (!list) console.error(`khfind-search: nothing on this page matches for="${filter}"`);
      const items = [...(list?.children ?? [])];
      const records = items.map((item) => ({ item, title: item.textContent.replace(/\s+/g, ' ').trim(), text: '' }));
      const keep = new Set();
      let onlySimilar = false;
      for await (const { found, similar } of find(records, query, unwanted)) {
        for (const f of found) keep.add(f.record.item);
        onlySimilar = similar;
      }
      if (unwanted()) return;
      this.#restore();
      for (const item of items) {
        if (keep.has(item)) continue;
        this.#hidden.set(item, [item.style.getPropertyValue('display'), item.style.getPropertyPriority('display')]);
        item.style.setProperty('display', 'none', 'important');
      }
      this.#line.textContent = onlySimilar ? this.#words.similar : keep.size ? this.#words.count(keep.size) : this.#words.none;
      return;
    }
    let pages;
    try {
      pages = await this.#load();
    } catch {
      if (!unwanted()) this.#show([], this.#words.failed);
      return;
    }
    let more = false;
    for await (const { found, similar } of find(pages, query, unwanted, SHOWN)) {
      if (unwanted()) return;
      this.#show(found.slice(0, SHOWN), similar ? this.#words.similar : found.length ? '' : this.#words.none, query, more ? this.#active : 0);
      more = true;
    }
  }

  #restore() {
    for (const [item, [value, priority]] of this.#hidden) item.style.setProperty('display', value, priority);
    this.#hidden.clear();
  }

  #show(results, note, query, active = 0) {
    this.#note.textContent = note;
    this.#list.innerHTML = results.map(({ record, ranges }, i) => {
      const [hit] = ranges.length || !record.text ? [] : searchDocument([record.text], query, { limit: 1, maxPassageLength: 110 });
      const passage = hit?.passage;
      const text = passage ? `<small>${passage.truncatedStart ? '… ' : ''}${highlight(passage.text, [passage.hit])}${passage.truncatedEnd ? ' …' : ''}</small>` : '';
      return `<li role="option" id="result-${i}"><a tabindex="-1">${highlight(record.title, ranges)}${text}</a></li>`;
    }).join('');
    this.#list.querySelectorAll('a').forEach((a, i) => { a.href = results[i].record.url; });
    this.#open(results.length > 0 || note !== '');
    this.#choose(results.length ? active : -1);
    this.#shown = query ?? '';
    if (this.#opening && results.length) this.#follow();
    this.#opening = false;
  }

  #open(open) {
    this.#panel.hidden = !open;
    if (this.#input.hasAttribute('role')) this.#input.setAttribute('aria-expanded', String(open));
  }

  #choose(i) {
    this.#active = i;
    [...this.#list.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === i)));
    if (i < 0) this.#input.removeAttribute('aria-activedescendant');
    else {
      this.#input.setAttribute('aria-activedescendant', `result-${i}`);
      this.#list.children[i].scrollIntoView?.({ block: 'nearest' });
    }
  }

  #key(e) {
    if (e.isComposing) return;
    const n = this.#list.children.length;
    if (e.key === 'Escape' && !this.#panel.hidden) {
      e.preventDefault();
      this.#open(false);
    } else if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      if (this.#panel.hidden) this.#open(true);
      else this.#choose((this.#active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
    } else if (e.key === 'Enter' && !this.hasAttribute('for')) {
      const query = this.#input.value.trim();
      if (query && query !== this.#shown) {
        // Still showing results for what was typed before.
        e.preventDefault();
        this.#opening = true;
        this.#search();
      } else if (n && !this.#panel.hidden) {
        e.preventDefault();
        this.#follow();
      }
    }
  }

  #follow() {
    this.#list.children[this.#active].querySelector('a').click();
  }
}

if (!customElements.get('khfind-search')) customElements.define('khfind-search', KhfindSearch);
