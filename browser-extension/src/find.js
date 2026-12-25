/*
 * The search bar, put into a page when the toolbar button or shortcut is used.
 *
 * Matches are painted with the CSS Custom Highlight API, so the page itself is never changed:
 * sites that redraw themselves, such as Facebook, keep working. The bar is a page of the extension
 * (bar.html) in a frame, so the web page can't see what is typed in it.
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
  const frame = document.createElement('iframe');
  frame.title = 'khfind';
  frame.credentialless = true; // or isolated pages (COEP) refuse to show it
  const look = { all: 'initial', display: 'block', 'box-sizing': 'border-box', width: 'min(400px, calc(100vw - 24px))', height: '50px', border: '1px solid #8886', 'border-radius': '10px', 'box-shadow': '0 8px 28px #0004', 'color-scheme': 'light dark' };
  for (const [name, value] of Object.entries(look)) frame.style.setProperty(name, value);
  host.attachShadow({ mode: 'closed' }).append(frame);
  const tell = (what, more) => chrome.runtime.sendMessage({ type: 'page', what, ...more }).catch(() => {});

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
  let note = '';

  function clear() {
    ranges = [];
    cur = -1;
    CSS.highlights.delete('khfind');
    CSS.highlights.delete('khfind-current');
  }

  /** `keep`: the page changed under the same search, so stay at the same match and don't scroll. */
  async function search(query, keep = false) {
    clearTimeout(wait);
    wait = 0;
    const mine = ++searches;
    searched = query;
    if (!query) { clear(); note = ''; draw(); return; }
    const began = performance.now();
    const { text, nodes } = readPage();
    let found;
    try {
      found = await chrome.runtime.sendMessage({ type: 'find', text, query });
    } catch {
      found = null;
    }
    if (mine !== searches || !open) return; // something newer was asked
    if (!found) { close(); return; } // the extension was updated or removed, and its bar with it
    const was = keep ? ranges[cur] : null;
    const at = was && [was.startContainer, was.startOffset];
    const before = cur;
    clear();
    // Text that is there but takes up no room is for screen readers, or hidden by the site.
    ranges = found.hits.map((hit) => rangeOf(nodes, hit)).filter((r) => { const box = r.getBoundingClientRect(); return box.width > 1 && box.height > 1; });
    CSS.highlights.set('khfind', new Highlight(...ranges));
    note = !ranges.length ? `Nothing on this page sounds like “${query}”.`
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
    tell('state', { count: !searched ? '' : ranges.length ? `${cur + 1} of ${ranges.length}` : '0', note, found: ranges.length > 0 });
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
    if (searched && !wait) wait = setTimeout(() => search(searched, true), Math.max(500, took * 5));
  });

  /* ---------- Opening and closing ---------- */
  let picked = ''; // text selected on the page when the bar was opened

  function openBar() {
    picked = getSelection()?.toString().trim() ?? '';
    if (picked.length > 60 || picked.includes('\n')) picked = '';
    if (open) { frame.focus(); tell('open', { query: picked }); return; }
    open = true;
    frame.src = chrome.runtime.getURL('bar.html'); // says 'ready' when it has loaded
    document.documentElement.append(host);
    host.showPopover();
    paintIn(document);
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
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

  const actions = {
    ready() { frame.focus(); tell('open', { query: picked || searched }); },
    search: ({ query }) => search(query),
    next: () => goTo(cur + 1),
    previous: () => goTo(cur - 1),
    height: ({ height }) => frame.style.setProperty('height', `${height + 2}px`), // and its border
    close,
  };
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (open && sender.id === chrome.runtime.id && message?.type === 'bar') actions[message.what]?.(message);
  });

  globalThis.khfind = { toggle: () => { if (open && document.activeElement === host) close(); else openBar(); } };
  openBar();
})();
