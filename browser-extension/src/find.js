/*
 * The search bar, put into a page when the toolbar button or shortcut is used.
 *
 * Matches are painted with the CSS Custom Highlight API, so the page itself is never changed:
 * sites that redraw themselves, such as Facebook, keep working. The bar sits in its own closed
 * shadow root, so the page's styles don't reach it.
 */
(() => {
  if (globalThis.khfind) { globalThis.khfind.toggle(); return; }

  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT', 'SELECT', 'IFRAME', 'OBJECT', 'EMBED', 'CANVAS', 'SVG', 'MATH', 'VIDEO', 'AUDIO']);

  const marks = new CSSStyleSheet();
  marks.replaceSync('::highlight(khfind){background-color:#ffc9d1;color:#16181d}::highlight(khfind-current){background-color:#b3192d;color:#fff}');
  const styled = new Set();
  const paintIn = (root) => {
    if (styled.has(root)) return;
    styled.add(root);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, marks];
  };

  /* ---------- The bar ---------- */
  const host = document.createElement('khfind-bar');
  for (const [name, value] of Object.entries({ all: 'initial', position: 'fixed', inset: '12px 12px auto auto', 'z-index': '2147483647' })) host.style.setProperty(name, value, 'important');
  host.popover = 'manual'; // above everything the page can show
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      .bar { color-scheme: light dark; box-sizing: border-box; width: min(400px, calc(100vw - 24px)); padding: 6px; border: 1px solid light-dark(#e4e1da, #2a2f3a); border-radius: 10px; background: light-dark(#fbfaf7, #121419); color: light-dark(#16181d, #e6e6e1); font: 15px/1.5 system-ui, 'Khmer Sangam MN', 'Leelawadee UI', sans-serif; box-shadow: 0 8px 28px #0004; }
      .row { display: flex; align-items: center; gap: 4px; }
      input { flex: 1; min-width: 0; border: 0; outline: 0; padding: 6px 8px; background: none; color: inherit; font: inherit; font-size: 16px; }
      output { color: light-dark(#5f6573, #a0a5b0); font-size: 13px; white-space: nowrap; font-variant-numeric: tabular-nums; padding: 0 4px; }
      button { width: 30px; height: 30px; flex: none; border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; cursor: pointer; }
      button:hover:enabled { background: light-dark(#f3f1ec, #1d2129); }
      button:focus-visible { outline: 2px solid light-dark(#b3192d, #ff6b7d); }
      button:disabled { opacity: .35; cursor: default; }
      .bar:focus-within { border-color: light-dark(#b3192d, #ff6b7d); }
      p { margin: 2px 8px 4px; color: light-dark(#5f6573, #a0a5b0); font-size: 13px; overflow-wrap: anywhere; }
      p:empty { display: none; }
    </style>
    <div class="bar" role="search" aria-label="Search this page by sound">
      <div class="row">
        <input type="text" placeholder="pnom pen, siem reap…" aria-label="Search this page by sound" autocomplete="off" autocapitalize="off" spellcheck="false">
        <output aria-live="polite"></output>
        <button type="button" data-do="previous" aria-label="Previous match" title="Previous match (Shift+Enter)">↑</button>
        <button type="button" data-do="next" aria-label="Next match" title="Next match (Enter)">↓</button>
        <button type="button" data-do="close" aria-label="Close" title="Close (Esc)">✕</button>
      </div>
      <p role="status"></p>
    </div>`;
  const input = root.querySelector('input');
  const count = root.querySelector('output');
  const note = root.querySelector('p');
  const button = (name) => root.querySelector(`[data-do="${name}"]`);

  /* ---------- The page's text ---------- */
  const inside = (el) => (el.shadowRoot ? el.shadowRoot.childNodes : el.nodeName === 'SLOT' && el.assignedNodes().length ? el.assignedNodes() : el.childNodes);

  /** The text people can see on the page, and where each piece of it sits. */
  function readPage() {
    const pieces = [];
    const nodes = [];
    let length = 0;
    let last = '\n';
    const add = (t) => { pieces.push(t); length += t.length; last = t[t.length - 1]; };
    const walk = (el, visible) => {
      for (const c of inside(el)) {
        if (c.nodeType === Node.TEXT_NODE) {
          if (!visible || !c.data || (last === '\n' && !c.data.trim())) continue;
          nodes.push({ node: c, start: length });
          add(c.data);
        } else if (c.nodeType === Node.ELEMENT_NODE && c !== host && !SKIP.has(c.nodeName.toUpperCase())) {
          if (c.nodeName === 'BR') { add('\n'); continue; }
          const style = getComputedStyle(c);
          if (style.display === 'none') continue;
          if (c.shadowRoot) paintIn(c.shadowRoot);
          // Words can run on across a link or bold text, but not from one block to the next.
          const apart = !/^(inline$|contents|ruby)/.test(style.display);
          if (apart && last !== '\n') add('\n');
          walk(c, style.visibility === 'visible');
          if (apart && last !== '\n') add('\n');
        }
      }
    };
    walk(document.body, true);
    return { text: pieces.join(''), nodes };
  }

  /** The piece that position `at` falls in. */
  function pieceAt(nodes, at) {
    let low = 0;
    let high = nodes.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (nodes[mid].start <= at) low = mid; else high = mid - 1;
    }
    return nodes[low];
  }

  function rangeOf(nodes, [start, end]) {
    const from = pieceAt(nodes, start);
    const to = pieceAt(nodes, end - 1);
    const range = new Range();
    range.setStart(from.node, Math.min(start - from.start, from.node.length));
    range.setEnd(to.node, Math.min(end - to.start, to.node.length));
    return range;
  }

  /* ---------- Searching ---------- */
  let ranges = [];
  let cur = -1;
  let open = false;
  let searches = 0;
  let wait = 0;
  let took = 0;
  let searched = '';

  function clear() {
    ranges = [];
    cur = -1;
    CSS.highlights.delete('khfind');
    CSS.highlights.delete('khfind-current');
  }

  /** `keep`: the page changed under the same search, so stay at the same match and don't scroll. */
  async function search(keep = false) {
    clearTimeout(wait);
    wait = 0;
    const mine = ++searches;
    const query = input.value.trim();
    searched = query;
    if (!query) { clear(); note.textContent = ''; draw(); return; }
    const began = performance.now();
    const { text, nodes } = readPage();
    let found;
    try {
      found = await chrome.runtime.sendMessage({ type: 'find', text, query });
    } catch {
      found = null;
    }
    if (mine !== searches || !open) return; // something newer was asked
    if (!found) { clear(); draw(); note.textContent = 'khfind was updated. Reload this page to use it.'; return; }
    const was = keep ? ranges[cur] : null;
    const at = was && [was.startContainer, was.startOffset];
    const before = cur;
    clear();
    // Text that is there but takes up no room is for screen readers, or hidden by the site.
    ranges = found.hits.map((hit) => rangeOf(nodes, hit)).filter((r) => { const box = r.getBoundingClientRect(); return box.width > 1 && box.height > 1; });
    CSS.highlights.set('khfind', new Highlight(...ranges));
    note.textContent = !ranges.length ? `Nothing on this page sounds like “${query}”.`
      : found.similar ? 'No close match. Showing words that sound similar.'
        : found.also.length ? `Also searching for ${found.also.join(', ')}` : '';
    if (!ranges.length) draw();
    else if (keep) {
      const same = at ? ranges.findIndex((r) => r.startContainer === at[0] && r.startOffset === at[1]) : -1;
      goTo(same >= 0 ? same : Math.max(0, Math.min(before, ranges.length - 1)), false);
    } else goTo(Math.max(0, ranges.findIndex((r) => r.getBoundingClientRect().bottom > 0))); // from here down
    took = performance.now() - began;
  }

  function draw() {
    count.textContent = !searched ? '' : ranges.length ? `${cur + 1} of ${ranges.length}` : '0';
    button('previous').disabled = button('next').disabled = !ranges.length;
  }

  function goTo(i, scroll = true) {
    if (!ranges.length) return;
    cur = (i + ranges.length) % ranges.length;
    const now = new Highlight(ranges[cur]);
    now.priority = 1;
    CSS.highlights.set('khfind-current', now);
    if (scroll) show(ranges[cur]);
    draw();
  }

  /** Scrolls every box around the match, then the page, but only as far as is needed. */
  function show(range) {
    let el = range.startContainer.parentElement;
    for (; el && el !== document.body && el !== document.documentElement; el = el.assignedSlot ?? el.parentElement ?? el.getRootNode().host) {
      if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
      const box = el.getBoundingClientRect();
      const hit = range.getBoundingClientRect();
      if (hit.top < box.top || hit.bottom > box.bottom) el.scrollTop += (hit.top + hit.bottom - box.top - box.bottom) / 2;
    }
    const hit = range.getBoundingClientRect();
    if (hit.top < 100 || hit.bottom > innerHeight - 40) window.scrollBy({ top: (hit.top + hit.bottom - innerHeight) / 2, behavior: 'instant' });
  }

  // Pages load more as you scroll. Search again shortly after, but never more than a part of the time.
  const watcher = new MutationObserver(() => {
    if (searched && !wait) wait = setTimeout(() => search(true), Math.max(500, took * 5));
  });

  /* ---------- Opening and closing ---------- */
  function openBar() {
    const picked = getSelection()?.toString().trim() ?? '';
    if (picked && picked.length <= 60 && !picked.includes('\n')) input.value = picked;
    if (!open) {
      open = true;
      document.documentElement.append(host);
      host.showPopover();
      paintIn(document);
      watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
    input.focus();
    input.select();
    search();
  }

  function close() {
    open = false;
    searches++;
    clearTimeout(wait);
    wait = 0;
    watcher.disconnect();
    clear();
    for (const place of styled) place.adoptedStyleSheets = place.adoptedStyleSheets.filter((sheet) => sheet !== marks);
    styled.clear();
    host.remove();
  }

  let typing;
  input.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { if (open) search(); }, 150); });
  root.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Enter' && e.target === input) {
      e.preventDefault();
      if (input.value.trim() !== searched) { clearTimeout(typing); search(); } else goTo(cur + (e.shiftKey ? -1 : 1));
    }
  });
  root.addEventListener('click', (e) => {
    const what = e.target.closest('button')?.dataset.do;
    if (what === 'close') close();
    if (what === 'next') goTo(cur + 1);
    if (what === 'previous') goTo(cur - 1);
  });
  // Typing here must not set off the page's own shortcuts.
  for (const type of ['keydown', 'keyup', 'keypress', 'input', 'paste', 'copy', 'cut']) host.addEventListener(type, (e) => e.stopPropagation());

  globalThis.khfind = { toggle: () => { if (open && document.activeElement === host) close(); else openBar(); } };
  openBar();
})();
