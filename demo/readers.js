/**
 * Turns files and web pages into documents the demo can show and search.
 *
 * A document is { pages, kind, unit?, rich?, names?, hidden?, title? }: the text of each page,
 * and, for files with a layout, `rich`: the elements to show. `pages[i]` is always exactly
 * `readingText(rich[i]).text`, so a place found in the text can be marked in the page.
 */

const loaded = {};
const loadScript = (src) => (loaded[src] ??= new Promise((ok, fail) => {
  const s = document.createElement('script'); s.src = src; s.onload = ok;
  s.onerror = () => { delete loaded[src]; fail(new Error('A reader library could not be loaded. Check your connection.')); };
  document.head.append(s);
}));

// The two helper scripts are loaded only when they are needed. A page that has them already uses those.
const zipLib = async () => { if (!window.JSZip) await loadScript(new URL('./vendor/jszip.min.js', import.meta.url).href); return window.JSZip; };
const articleLib = async () => { if (!window.Readability) await loadScript(new URL('./vendor/readability.js', import.meta.url).href); return window.Readability; };

/* ---------- Text as people read it ---------- */
const BLOCKS = new Set(['ADDRESS', 'BLOCKQUOTE', 'DD', 'DIV', 'DL', 'DT', 'FIGCAPTION', 'FIGURE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'LI', 'OL', 'P', 'PRE', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL', 'CAPTION']);
const SPACED = new Set(['BLOCKQUOTE', 'DL', 'FIGURE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'OL', 'P', 'PRE', 'TABLE', 'UL']);

/** The text of a page as people read it, and where each piece of it sits in the page. */
export function readingText(root) {
  // Kept in pieces, with how it ends: looking at one long text for every cell of a big sheet is slow.
  const pieces = [];
  const nodes = [];
  let length = 0;
  let newlines = 0; // how many line ends the text ends with
  let afterTab = false;
  const add = (t) => {
    if (!t) return;
    let n = 0;
    while (n < t.length && t[t.length - 1 - n] === '\n') n++;
    newlines = n === t.length ? newlines + n : n;
    afterTab = t.endsWith('\t');
    pieces.push(t);
    length += t.length;
  };
  const endLine = (n) => { if (length && newlines < n) add('\n'.repeat(n - newlines)); };
  const isCell = (el) => el.nodeName === 'TD' || el.nodeName === 'TH';
  const walk = (el) => {
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === Node.TEXT_NODE) {
        if ((!length || newlines) && !c.data.trim()) continue;
        nodes.push({ node: c, start: length });
        add(c.data);
      } else if (c.nodeName === 'BR') add('\n');
      else if (isCell(c)) {
        // Cells of a row stay on one line, with a tab between them.
        if (c.previousElementSibling) add('\t');
        walk(c);
      } else if (BLOCKS.has(c.nodeName)) { if (!afterTab) endLine(1); walk(c); endLine(SPACED.has(c.nodeName) ? 2 : 1); }
      else walk(c);
    }
  };
  walk(root);
  return { text: pieces.join(''), nodes };
}

const KEEP = new Set([...BLOCKS, 'A', 'B', 'BR', 'CODE', 'EM', 'I', 'S', 'SMALL', 'STRONG', 'SUB', 'SUP', 'U']);
const DROP = new Set(['AUDIO', 'BUTTON', 'CANVAS', 'EMBED', 'FORM', 'HEAD', 'IFRAME', 'IMG', 'INPUT', 'LINK', 'MATH', 'META', 'NOSCRIPT', 'OBJECT', 'SCRIPT', 'SELECT', 'STYLE', 'SVG', 'TEMPLATE', 'TEXTAREA', 'TITLE', 'VIDEO']);
const AS_DIV = new Set(['ARTICLE', 'ASIDE', 'DETAILS', 'FOOTER', 'HEADER', 'MAIN', 'NAV', 'SECTION', 'SUMMARY']);
const webAddress = (raw, base) => {
  try { const u = new URL(raw, base ?? undefined); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; }
};
/**
 * A copy of a web page's content that is safe to show here. Every element is made new
 * from the list above, with no attributes but the few set below, so scripts, styles and
 * event handlers from the other site never reach this page.
 */
function safeCopy(source, base) {
  const root = document.createElement('div');
  const copy = (from, to, pre) => {
    for (const n of from.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) { to.append(pre ? n.data : n.data.replace(/[ \t\r\n\f]+/g, ' ')); continue; }
      if (n.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = n.nodeName.toUpperCase();
      if (DROP.has(tag) || n.hasAttribute('hidden') || /display\s*:\s*none/i.test(n.getAttribute('style') ?? '')) continue;
      if (!KEEP.has(tag) && !AS_DIV.has(tag)) { copy(n, to, pre); continue; }
      const el = document.createElement(AS_DIV.has(tag) ? 'div' : tag);
      if (tag === 'A') {
        const href = n.getAttribute('href');
        const to = href && !href.startsWith('#') ? webAddress(href, base) : null;
        if (to) { el.href = to; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
      } else if (tag === 'TD' || tag === 'TH') {
        for (const a of ['colspan', 'rowspan']) { const v = Number(n.getAttribute(a)); if (v > 1 && v <= 100) el.setAttribute(a, String(v)); }
      }
      copy(n, el, pre || tag === 'PRE');
      // Leave out what held only a picture, so it doesn't become a gap.
      if (el.textContent.trim() || tag === 'BR' || tag === 'HR' || tag === 'TD' || tag === 'TH') to.append(el);
    }
  };
  copy(source, root, false);
  root.normalize();
  return root;
}

/* ---------- Office files and books ---------- */
const xmlOf = async (zip, path) => { const f = zip.file(path); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };

/* Office files: elements are looked up by name only, since "strict" files use other namespaces. */
const kids = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : []);
const kid = (el, ...path) => path.reduce((at, name) => kids(at, name)[0], el);
const inside = (el, name) => (el ? [...el.getElementsByTagNameNS('*', name)] : []);
/** An attribute that names a linked part, such as r:id (a plain id is something else). */
const refOf = (el, name = 'id') => [...(el?.attributes ?? [])].find((a) => a.localName === name && a.namespaceURI)?.value;
const attrOf = (el, name) => { for (const a of el?.attributes ?? []) if (a.localName === name) return a.value; return null; };
const isOn = (v) => v === '1' || v === 'true';
const make = (tag, ...content) => { const el = document.createElement(tag); el.append(...content.filter((c) => c != null)); return el; };
/** The parts a file part links to: id -> { path, type }. */
async function linksOf(zip, path) {
  const at = path.lastIndexOf('/') + 1;
  const xml = await xmlOf(zip, `${path.slice(0, at)}_rels/${path.slice(at)}.rels`);
  return new Map(inside(xml, 'Relationship').filter((r) => r.getAttribute('TargetMode') !== 'External').map((r) => [
    r.getAttribute('Id'),
    { path: decodeURIComponent(new URL(r.getAttribute('Target'), `http://x/${path}`).pathname.slice(1)), type: r.getAttribute('Type').split('/').pop() },
  ]));
}
const linkTo = (links, type) => [...links.values()].find((l) => l.type === type)?.path;
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** A document whose pages keep their layout. `sections` are { el, name }. */
function richDoc(sections, kind, unit, hidden) {
  const shown = sections.length ? sections : [{ el: make('div'), name: `${unit} 1` }];
  return { pages: shown.map((s) => readingText(s.el).text.trimEnd()), rich: shown.map((s) => s.el), names: shown.map((s) => s.name), kind, unit, hidden };
}

/** Adds text that looks a certain way (`look` lists tags, outermost first). Files cut text into many pieces; pieces that look the same are joined again. */
function addText(to, text, look = []) {
  if (!text) return;
  const key = look.join(' ');
  const last = to.lastChild;
  if (last?.look === key) { last.deepest.append(text); return; }
  const deepest = make(look.at(-1) ?? 'span', text);
  const piece = look.slice(0, -1).reduceRight((inner, tag) => make(tag, inner), deepest);
  piece.look = key;
  piece.deepest = deepest;
  to.append(piece);
}
/** Finishes a line built with `addText`: its content, without helper spans and outer line breaks. */
function lineContent(root) {
  root.querySelectorAll('span').forEach((s) => s.replaceWith(...s.childNodes));
  root.normalize();
  while (root.firstChild?.nodeName === 'BR') root.firstChild.remove();
  while (root.lastChild?.nodeName === 'BR') root.lastChild.remove();
  return [...root.childNodes];
}
/** Plain paragraphs as lines, which keeps table cells and notes compact. */
const asLines = (blocks) => (blocks.every((b) => b.nodeName === 'P') ? blocks.flatMap((b, i) => [...(i ? [make('br')] : []), ...b.childNodes]) : blocks);
/** Footnotes, given as blocks for each, to put at the end of a document. */
function noteList(notes) {
  if (!notes.length) return [];
  return [make('h4', 'Notes'), ...notes.map((blocks, i) => {
    const lines = asLines(blocks);
    const note = make(lines === blocks ? 'div' : 'p', ...lines);
    note.dataset.n = String(i + 1);
    note.className = 'rnote';
    return note;
  })];
}
function noteMark(n) {
  const mark = make('sup');
  mark.dataset.n = String(n);
  return mark;
}
function linkOut(href) {
  const a = make('a');
  a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
}
function listItem(label, content) {
  const li = make('li', ...content);
  if (label) li.style.listStyleType = JSON.stringify(`${label} `);
  return li;
}

async function readDocx(buf) {
  const zip = await (await zipLib()).loadAsync(buf);
  const main = linkTo(await linksOf(zip, ''), 'officeDocument') ?? 'word/document.xml';
  const xml = await xmlOf(zip, main);
  if (!xml) throw new Error('This .docx has no document text.');
  const links = await linksOf(zip, main);
  const val = (el, ...path) => (kid(el, ...path) ? attrOf(kid(el, ...path), 'val') : null);
  const on = (el, name) => { const f = kid(el, name); return !!f && !['0', 'false', 'off'].includes(attrOf(f, 'val')); };

  // Styles, each with what it takes from the style it is based on.
  const styles = new Map();
  let normal = null;
  for (const s of inside(await xmlOf(zip, linkTo(links, 'styles') ?? ''), 'style')) {
    styles.set(attrOf(s, 'styleId'), s);
    if (attrOf(s, 'type') === 'paragraph' && isOn(attrOf(s, 'default'))) normal = attrOf(s, 'styleId');
  }
  const looks = new Map();
  const lookOf = (id, depth = 0) => {
    if (looks.has(id)) return looks.get(id);
    const s = styles.get(id);
    if (!s || depth > 20) return {};
    const base = lookOf(val(s, 'basedOn'), depth + 1);
    const name = (val(s, 'name') ?? '').toLowerCase();
    const outline = val(s, 'pPr', 'outlineLvl');
    const look = {
      // Built-in styles keep their English name in every language of Word.
      heading: name === 'title' ? 1 : /^heading (\d)$/.test(name) ? +name.slice(8) + 1 : outline !== null ? (+outline < 9 ? +outline + 2 : 0) : base.heading,
      num: { ...base.num, ...numOf(kid(s, 'pPr')) },
      align: val(s, 'pPr', 'jc') ?? base.align,
    };
    // A numbered style may name only its list: the list then says which level is for that style.
    if (look.num.id && numOf(kid(s, 'pPr')).level === undefined) {
      const level = [...(lists.get(look.num.id)?.levels ?? [])].find(([, l]) => val(l, 'pStyle') === id)?.[0];
      if (level !== undefined) look.num.level = level;
    }
    looks.set(id, look);
    return look;
  };
  const numOf = (pPr) => {
    const n = kid(pPr, 'numPr');
    const out = {};
    if (val(n, 'numId') !== null) out.id = val(n, 'numId');
    if (val(n, 'ilvl') !== null) out.level = +val(n, 'ilvl');
    return out;
  };

  // Lists: Word stores only "level 2 of list 5", so the numbers are counted here.
  const numbering = await xmlOf(zip, linkTo(links, 'numbering') ?? '');
  const plans = new Map(inside(numbering, 'abstractNum').map((a) => [attrOf(a, 'abstractNumId'), a]));
  const lists = new Map(inside(numbering, 'num').map((n) => {
    const plan = val(n, 'abstractNumId');
    const levels = new Map(kids(plans.get(plan), 'lvl').map((l) => [+attrOf(l, 'ilvl'), l]));
    const restart = new Map();
    for (const o of kids(n, 'lvlOverride')) {
      if (kid(o, 'lvl')) levels.set(+attrOf(o, 'ilvl'), kid(o, 'lvl'));
      if (val(o, 'startOverride') !== null) restart.set(+attrOf(o, 'ilvl'), +val(o, 'startOverride'));
    }
    return [attrOf(n, 'numId'), { plan, levels, restart }];
  }));
  const counts = new Map(); // list plan -> the current number at each level
  const begun = new Set();
  /** The label Word shows before a list item, or null when the paragraph isn't in a list. */
  const labelOf = ({ id, level = 0 }) => {
    const list = id && id !== '0' ? lists.get(id) : null;
    const lvl = list?.levels.get(level);
    if (!lvl) return null;
    const kind = val(lvl, 'numFmt') ?? 'decimal';
    const pattern = val(lvl, 'lvlText') ?? '';
    if (kind === 'bullet') return { level, bullet: true, text: '' };
    if (!counts.has(list.plan)) counts.set(list.plan, []);
    const at = counts.get(list.plan);
    const startOf = (k) => +(val(list.levels.get(k), 'start') ?? 1);
    if (list.restart.has(level) && !begun.has(`${id},${level}`)) at[level] = list.restart.get(level) - 1;
    begun.add(`${id},${level}`);
    at[level] = (at[level] ?? startOf(level) - 1) + 1;
    at.length = level + 1;
    const text = pattern.replace(/%(\d)/g, (_, d) => {
      const k = +d - 1;
      return countIn(at[k] ?? startOf(k), k === level ? kind : on(lvl, 'isLgl') ? 'decimal' : val(list.levels.get(k), 'numFmt'));
    });
    return { level, bullet: false, text: kind === 'none' ? '' : text };
  };

  const notes = [];
  const noteText = new Map();
  for (const kind of ['footnote', 'endnote']) {
    for (const n of inside(await xmlOf(zip, linkTo(links, `${kind}s`) ?? ''), kind)) noteText.set(`${kind} ${attrOf(n, 'id')}`, n);
  }

  // Word marks where each page began when it last saved. Those marks include the breaks people
  // typed, so typed ones only count in files without marks.
  const marked = inside(xml, 'lastRenderedPageBreak').length > 0;
  let pageBreaks = 0;
  /** One paragraph: its text with formatting, and any text boxes that hang on it. */
  function readInline(p) {
    const boxes = [];
    const before = pageBreaks;
    let early = 0; // page breaks before the paragraph's first letter
    const root = make('span');
    const walk = (from, to, look) => {
      for (const el of from.children) {
        const name = el.localName;
        if (name === 'pPr' || name === 'rPr' || name === 'del' || name === 'moveFrom' || name === 'Fallback') continue;
        if (name === 'txbxContent') { boxes.push(el); continue; }
        if (name === 'r') {
          const f = kid(el, 'rPr');
          if (on(f, 'vanish')) continue; // hidden text
          const place = val(f, 'vertAlign');
          // Khmer letters follow Word's separate "complex script" bold and italic.
          const wrap = [(on(f, 'b') || on(f, 'bCs')) && 'b', (on(f, 'i') || on(f, 'iCs')) && 'i', place === 'superscript' && 'sup', place === 'subscript' && 'sub'].filter(Boolean);
          walk(el, to, wrap);
        } else if (name === 't') {
          addText(to, el.textContent, look ?? []);
        } else if (name === 'tab' || name === 'ptab') to.append('\t');
        else if (name === 'noBreakHyphen') to.append('-');
        else if (name === 'lastRenderedPageBreak' || (name === 'br' && attrOf(el, 'type') === 'page')) {
          if (marked && name === 'br') continue;
          pageBreaks++;
          if (!root.textContent.trim()) early++;
        } else if (name === 'br' || name === 'cr') to.append(make('br'));
        else if (name === 'hyperlink') {
          const href = webAddress(outside.get(refOf(el)) ?? '');
          if (!href) { walk(el, to, look); continue; }
          const a = make('a');
          a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
          walk(el, a, look);
          to.append(a);
        } else if (name === 'footnoteReference' || name === 'endnoteReference') {
          const note = noteText.get(`${name.replace('Reference', '')} ${attrOf(el, 'id')}`);
          if (!note) continue;
          notes.push(note);
          const mark = make('sup');
          mark.dataset.n = String(notes.length);
          to.append(mark);
        } else walk(el, to, look);
      }
    };
    walk(p, root, null);
    const filled = !!root.textContent.trim();
    return { content: lineContent(root), filled, boxes, early, breaks: pageBreaks - before };
  }

  /** Everything in a body, table cell, text box or note. `turnPage(n)` hears about page breaks. */
  function readBlocks(root, turnPage = null) {
    const first = [];
    let out = first;
    let list = [];
    const add = (el) => { list = []; out.push(el); };
    const pages = (n) => { if (n && turnPage) { list = []; out = turnPage(n); } };
    const each = (parent) => {
      for (let el of parent.children) {
        if (el.localName === 'p') {
          const { content, filled, boxes, early, breaks } = readInline(el);
          pages(early);
          const pPr = kid(el, 'pPr');
          const look = lookOf(val(pPr, 'pStyle') ?? normal);
          // An empty numbered paragraph still uses up a number.
          const label = labelOf({ ...look.num, ...numOf(pPr) });
          if (filled) {
            const centred = (val(pPr, 'jc') ?? look.align) === 'center';
            const outline = val(pPr, 'outlineLvl');
            const heading = outline !== null ? (+outline < 9 ? +outline + 2 : 0) : look.heading;
            if (heading) {
              const h = make(`h${Math.min(heading, 6)}`, ...content);
              if (label?.text) h.dataset.n = label.text;
              if (centred) h.style.textAlign = 'center';
              add(h);
            } else if (label) {
              const li = make('li', ...content);
              if (!label.bullet) li.style.listStyleType = JSON.stringify(`${label.text} `);
              addToList(out, list, label.level, label.bullet ? 'UL' : 'OL', li);
            } else {
              const block = make('p', ...content);
              if (centred) block.style.textAlign = 'center';
              add(block);
            }
          }
          for (const box of boxes) { const inBox = readBlocks(box); if (inBox.length) add(make('div', ...inBox)); }
          pages(breaks - early);
        } else if (el.localName === 'tbl') {
          const before = pageBreaks;
          const table = readTable(el);
          if (table.textContent.trim()) add(table);
          pages(pageBreaks - before);
        } else if (el.localName === 'AlternateContent') { if (el.firstElementChild) each(el.firstElementChild); }
        else if (!['del', 'moveFrom', 'sectPr', 'sdtPr', 'sdtEndPr'].includes(el.localName)) each(el);
      }
    };
    each(root);
    return first;
  }

  function readTable(tbl) {
    const table = make('table');
    const open = new Map(); // column -> the cell that is still growing downwards
    // Rows and cells can sit inside content controls and tracked changes.
    const parts = (el, name) => [...el.children].flatMap((c) => (c.localName === name ? [c] : ['sdt', 'sdtContent', 'ins', 'customXml'].includes(c.localName) ? parts(c, name) : []));
    for (const tr of parts(tbl, 'tr')) {
      const row = make('tr');
      const head = on(kid(tr, 'trPr'), 'tblHeader');
      let column = +(val(tr, 'trPr', 'gridBefore') ?? 0);
      if (column) { const gap = make('td'); gap.colSpan = column; row.append(gap); }
      for (const tc of parts(tr, 'tc')) {
        const f = kid(tc, 'tcPr');
        const span = +(val(f, 'gridSpan') ?? 1);
        const merge = kid(f, 'vMerge');
        const joined = merge && attrOf(merge, 'val') !== 'restart' ? open.get(column) : null;
        if (joined) joined.rowSpan++;
        else {
          const blocks = readBlocks(tc);
          const td = make(head ? 'th' : 'td', ...asLines(blocks));
          if (blocks.length && blocks.every((b) => b.style.textAlign)) td.style.textAlign = 'center';
          if (span > 1) td.colSpan = span;
          if (merge) open.set(column, td); else open.delete(column);
          row.append(td);
        }
        column += span;
      }
      table.append(row);
    }
    // Letterheads and forms use tables without lines just to place text side by side.
    const lined = (b) => !!b && [...b.children].some((c) => !['nil', 'none', null].includes(attrOf(c, 'val')));
    const f = kid(tbl, 'tblPr');
    const styleLined = (id, depth = 0) => {
      const s = id && depth < 20 ? styles.get(id) : null;
      return !!s && ([...inside(s, 'tblBorders'), ...inside(s, 'tcBorders')].some(lined) || styleLined(val(s, 'basedOn'), depth + 1));
    };
    const own = kid(f, 'tblBorders');
    if (!(own ? lined(own) : styleLined(val(f, 'tblStyle'))) && !inside(tbl, 'tcBorders').some(lined)) table.className = 'noline';
    return table;
  }

  const outside = new Map(inside(await xmlOf(zip, main.replace(/([^/]+)$/, '_rels/$1.rels')), 'Relationship').filter((r) => r.getAttribute('TargetMode') === 'External').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  let page = 1;
  const sections = [{ page, blocks: [] }];
  sections[0].blocks = readBlocks(kid(xml.documentElement, 'body'), (n) => {
    page += n;
    sections.push({ page, blocks: [] });
    return sections.at(-1).blocks;
  });
  sections.at(-1).blocks.push(...noteList(notes.map((note) => readBlocks(note))));
  const shown = sections.map((s) => ({ el: make('div', ...s.blocks), name: `Page ${s.page}` })).filter((s) => s.el.textContent.trim());
  for (const { el } of shown) el.className = 'rword';
  const doc = richDoc(shown, 'docx', 'Page', '');
  // Without page breaks in the file there is no telling which page anything is on.
  return page > 1 ? doc : { ...doc, unit: null, names: null };
}

/** Number `n` in the style a list uses: 3 is c, C, iii or III. */
function countIn(n, kind) {
  const letters = () => (n > 0 ? String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26)) : String(n));
  const roman = () => {
    let left = n;
    return [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]
      .map(([size, mark]) => { const times = Math.floor(left / size); left -= times * size; return mark.repeat(times); }).join('');
  };
  if (kind === 'lowerLetter') return letters();
  if (kind === 'upperLetter') return letters().toUpperCase();
  if (kind === 'lowerRoman') return roman();
  if (kind === 'upperRoman') return roman().toUpperCase();
  if (kind === 'decimalZero') return String(n).padStart(2, '0');
  return kind === 'none' ? '' : String(n);
}
/** Puts `li` in the list at `level`. `open` holds the lists we are inside, outermost first. */
function addToList(out, open, level, tag, li) {
  const at = Math.min(level, open.length);
  open.length = Math.min(open.length, at + 1);
  if (open[at] && open[at].nodeName !== tag) open.length = at;
  if (!open[at]) {
    const list = make(tag);
    if (at) open[at - 1].lastElementChild.append(list); else out.push(list);
    open.push(list);
  }
  open[at].append(li);
}

async function readPptx(buf) {
  const zip = await (await zipLib()).loadAsync(buf);
  const main = linkTo(await linksOf(zip, ''), 'officeDocument') ?? 'ppt/presentation.xml';
  const show = await xmlOf(zip, main);
  if (!show) throw new Error('This .pptx has no slides.');
  const links = await linksOf(zip, main);
  const parts = new Map();
  const part = async (path) => {
    if (!parts.has(path)) parts.set(path, path ? { xml: await xmlOf(zip, path), links: await linksOf(zip, path) } : null);
    return parts.get(path);
  };
  const sections = [];
  let hidden = 0;
  let n = 0;
  for (const id of inside(show, 'sldId')) {
    const path = links.get(refOf(id))?.path;
    const slide = path && (await part(path));
    if (!slide?.xml) continue;
    n++;
    if (['0', 'false'].includes(slide.xml.documentElement.getAttribute('show'))) { hidden++; continue; }
    const el = await readSlide(slide, part);
    el.className = 'rpage';
    el.dataset.label = `Slide ${n}`;
    sections.push({ el, name: `Slide ${n}` });
  }
  return richDoc(sections, 'pptx', 'Slide', hidden ? `${count(hidden, 'hidden slide')} left out` : '');
}

async function readSlide({ xml, links }, part) {
  const layout = await part(linkTo(links, 'slideLayout'));
  const master = layout && (await part(linkTo(layout.links, 'slideMaster')));
  const holder = (shape) => inside(kids(shape, 'nvSpPr')[0] ?? kids(shape, 'nvGraphicFramePr')[0], 'ph')[0];
  const kindOf = (ph) => ph?.getAttribute('type') ?? 'obj';
  const boxOf = (shape) => {
    const x = kid(shape, 'spPr', 'xfrm') ?? kid(shape, 'grpSpPr', 'xfrm') ?? kid(shape, 'xfrm');
    const [off, ext] = [kid(x, 'off'), kid(x, 'ext')];
    return off && ext ? { x: +off.getAttribute('x'), y: +off.getAttribute('y'), w: +ext.getAttribute('cx'), h: +ext.getAttribute('cy') } : null;
  };
  // A placeholder that wasn't moved has no position of its own: it sits where the layout puts it.
  const inherited = (ph) => {
    if (!ph) return null;
    const same = { ctrTitle: 'title', subTitle: 'body', obj: 'body' };
    for (const from of [layout, master]) {
      const all = inside(from?.xml, 'sp').filter(holder);
      const match = all.find((s) => ph.getAttribute('idx') && holder(s).getAttribute('idx') === ph.getAttribute('idx') && from === layout)
        ?? all.find((s) => kindOf(holder(s)) === kindOf(ph))
        ?? all.find((s) => (same[kindOf(holder(s))] ?? kindOf(holder(s))) === (same[kindOf(ph)] ?? kindOf(ph)));
      const box = match && boxOf(match);
      if (box) return box;
    }
    return null;
  };

  async function readShapes(tree) {
    const items = [];
    for (let shape of tree?.children ?? []) {
      if (shape.localName === 'AlternateContent') {
        const options = [...shape.children].flatMap((o) => [...o.children]);
        shape = options.find((o) => inside(o, 't').length) ?? options[0];
        if (!shape) continue;
      }
      const about = [...shape.children].find((c) => /^nv/.test(c.localName));
      if (isOn(kid(about, 'cNvPr')?.getAttribute('hidden'))) continue;
      const ph = holder(shape);
      if (kindOf(ph) === 'sldNum') continue;
      const title = ['title', 'ctrTitle'].includes(kindOf(ph));
      let content = [];
      if (shape.localName === 'sp') {
        content = title ? readTitle(kid(shape, 'txBody')) : readParagraphs(kid(shape, 'txBody'), !!ph && ['obj', 'body'].includes(kindOf(ph)));
      } else if (shape.localName === 'grpSp') content = await readShapes(shape);
      else if (shape.localName === 'graphicFrame') content = await readFrame(shape);
      if (content.length) items.push({ content, title, box: boxOf(shape) ?? inherited(ph) ?? { x: 0, y: 0, w: 0, h: 0 } });
    }
    return [...items.filter((i) => i.title), ...inReadingOrder(items.filter((i) => !i.title))].flatMap((i) => i.content);
  }

  async function readFrame(frame) {
    const table = inside(frame, 'tbl')[0];
    if (table) {
      const el = make('table');
      const head = isOn(kid(table, 'tblPr')?.getAttribute('firstRow'));
      kids(table, 'tr').forEach((tr, r) => {
        const row = make('tr');
        for (const tc of kids(tr, 'tc')) {
          if (isOn(tc.getAttribute('hMerge')) || isOn(tc.getAttribute('vMerge'))) continue;
          const cell = make(head && r === 0 ? 'th' : 'td');
          cell.colSpan = +(tc.getAttribute('gridSpan') ?? 1);
          cell.rowSpan = +(tc.getAttribute('rowSpan') ?? 1);
          kids(kid(tc, 'txBody'), 'p').forEach((p, i) => cell.append(...(i ? [make('br')] : []), ...readRuns(p)));
          row.append(cell);
        }
        el.append(row);
      });
      return el.textContent.trim() ? [el] : [];
    }
    const chart = links.get(refOf(inside(frame, 'chart')[0]))?.path;
    if (chart) return readChart((await part(chart))?.xml);
    const diagram = links.get(refOf(inside(frame, 'relIds')[0], 'dm'))?.path;
    if (diagram) {
      const points = inside((await part(diagram))?.xml, 'pt').filter((p) => ['node', 'asst', null].includes(p.getAttribute('type')));
      const lines = points.map((p) => make('li', ...kids(kid(p, 't'), 'p').flatMap((q, i) => [...(i ? [make('br')] : []), ...readRuns(q)]))).filter((li) => li.textContent.trim());
      return lines.length ? [make('ul', ...lines)] : [];
    }
    return [];
  }

  const root = make('div', ...(await readShapes(inside(xml, 'spTree')[0])));
  const notes = await part(linkTo(links, 'notesSlide'));
  const said = inside(notes?.xml, 'sp').filter((s) => holder(s)?.getAttribute('type') === 'body').flatMap((s) => readParagraphs(kid(s, 'txBody'), false));
  if (said.length) root.append(make('blockquote', make('h4', 'Speaker notes'), ...said));
  return root;
}

/** Text of one PowerPoint paragraph, with its line breaks and bold parts. */
function readRuns(p) {
  const out = [];
  const walk = (el) => {
    for (const c of el.children) {
      if (c.localName === 'br') out.push(make('br'));
      else if (c.localName === 'r' || c.localName === 'fld') {
        const text = kid(c, 't')?.textContent ?? '';
        if (text) out.push(isOn(kid(c, 'rPr')?.getAttribute('b')) ? make('b', text) : text);
      } else if (c.localName === 'AlternateContent') { if (c.firstElementChild) walk(c.firstElementChild); }
      else if (c.localName === 't') out.push(c.textContent);
      else walk(c);
    }
  };
  walk(p);
  return out;
}
function readTitle(body) {
  const h = make('h2');
  for (const p of kids(body, 'p')) {
    const runs = readRuns(p).map((r) => (r.nodeName === 'B' ? r.textContent : r));
    if (runs.length) h.append(...(h.childNodes.length ? [make('br')] : []), ...runs);
  }
  return h.textContent.trim() ? [h] : [];
}
/** `listed`: a slide's main text, which PowerPoint shows as bullets unless told not to. */
function readParagraphs(body, listed) {
  const out = [];
  let open = [];
  const all = kids(body, 'p').map((p) => ({ p, runs: readRuns(p) })).filter(({ runs }) => runs.some((r) => (r.textContent ?? r).trim()));
  for (const { p, runs } of all) {
    const look = kid(p, 'pPr');
    const numbered = !!kid(look, 'buAutoNum');
    const bullet = numbered || !!kid(look, 'buChar') || !!kid(look, 'buBlip') || (listed && all.length > 1 && !kid(look, 'buNone'));
    if (!bullet) { open = []; out.push(make('p', ...runs)); continue; }
    addToList(out, open, +(look?.getAttribute('lvl') ?? 0), numbered ? 'OL' : 'UL', make('li', ...runs));
  }
  return out;
}
/**
 * Boxes in the order people read them. Side-by-side columns are read one after the other,
 * so a heading stays with the text under it; otherwise top to bottom.
 */
function inReadingOrder(items) {
  if (items.length < 2) return items;
  for (const [at, size] of [['x', 'w'], ['y', 'h']]) {
    const sorted = [...items].sort((a, b) => a.box[at] - b.box[at]);
    const groups = [];
    let end = -Infinity;
    for (const item of sorted) {
      // Boxes are usually a little bigger than their text, so a small overlap is fine.
      const slack = item.box[size] * 0.1;
      if (item.box[at] + slack >= end) groups.push([]);
      groups.at(-1).push(item);
      end = Math.max(end, item.box[at] + item.box[size] - slack);
    }
    if (groups.length > 1) return groups.flatMap(inReadingOrder);
  }
  return [...items].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
}
/** A chart as a table: one row per category, one column per series. */
function readChart(xml) {
  const points = (el) => {
    const from = inside(el, 'lvl')[0] ?? el;
    const code = inside(el, 'formatCode')[0]?.textContent;
    return new Map(inside(from, 'pt').map((p) => [+p.getAttribute('idx'), showNumber(kid(p, 'v')?.textContent ?? '', p.getAttribute('formatCode') ?? code)]));
  };
  const series = inside(xml, 'ser').map((s) => ({
    name: inside(kid(s, 'tx'), 'v')[0]?.textContent ?? '',
    labels: points(kid(s, 'cat') ?? kid(s, 'xVal')),
    values: points(kid(s, 'val') ?? kid(s, 'yVal')),
  }));
  const title = inside(kid(xml?.documentElement, 'chart', 'title'), 't').map((t) => t.textContent).join('');
  const out = title ? [make('h3', title)] : [];
  if (!series.length) return out;
  const labels = new Map(series.flatMap((s) => [...s.labels]));
  const rows = [...new Set([...labels.keys(), ...series.flatMap((s) => [...s.values.keys()])])].sort((a, b) => a - b);
  const table = make('table', make('tr', make('th'), ...series.map((s) => make('th', s.name))));
  for (const i of rows) table.append(make('tr', make('td', labels.get(i) ?? ''), ...series.map((s) => make('td', s.values.get(i) ?? ''))));
  return [...out, table];
}

/** "2 hidden rows and 1 hidden sheet left out", from { row: 2, sheet: 1 }. */
function leftOut(left) {
  const parts = Object.entries(left).filter(([, n]) => n).map(([what, n]) => count(n, `hidden ${what}`));
  return parts.length ? `${parts.join(', ').replace(/, (?=[^,]*$)/, ' and ')} left out` : '';
}
/**
 * A sheet as a table. `grid` is row -> column -> { text, bold, number }; `merges` are
 * [row, column, last row, last column]. Rows and columns with nothing in them are
 * dropped, so a table that starts at F20 still reads well.
 */
function gridTable(grid, merges) {
  const columns = [...new Set([...grid.values()].flatMap((cells) => [...cells.keys()]))].sort((a, b) => a - b);
  const rows = [...grid.keys()].sort((a, b) => a - b);
  const merged = new Map(); // "row,column" -> size, or null when another cell covers it
  const mergesAt = new Map(); // row -> the merges that start there
  for (const m of merges) mergesAt.set(m[0], [...(mergesAt.get(m[0]) ?? []), m]);
  for (const [top, left, bottom, right] of merges) {
    const rs = rows.filter((x) => x >= top && x <= bottom);
    const cs = columns.filter((x) => x >= left && x <= right);
    // The text is in the first cell. If that row or column isn't shown, there is nothing to spread out.
    if (rs[0] !== top || cs[0] !== left) continue;
    for (const x of rs) for (const y of cs) merged.set(`${x},${y}`, null);
    merged.set(`${top},${left}`, { rows: rs.length, columns: cs.length });
  }
  const lines = rows.map((x) => {
    const tr = make('tr');
    for (const y of columns) {
      const size = merged.get(`${x},${y}`);
      if (size === null) continue;
      const v = grid.get(x).get(y);
      const td = make('td', v && (v.bold ? make('b', v.text) : v.text));
      if (v?.number) td.className = 'num';
      if (size) { td.rowSpan = size.rows; td.colSpan = size.columns; }
      tr.append(td);
    }
    return tr;
  });
  const PART = 100;
  if (rows.length <= PART * 3) return make('table', ...lines);

  // A very long sheet would take seconds to lay out. It is cut into parts that are only
  // laid out when they are on screen, all with the same column widths so they line up.
  const widths = columns.map((y) => {
    let most = 4;
    for (const cells of grid.values()) for (const t of cells.get(y)?.text.split('\n') ?? []) most = Math.max(most, t.length);
    return Math.min(most, 36) + 3;
  });
  const index = new Map(rows.map((x, i) => [x, i]));
  const cuts = [0];
  let free = 0; // the first line that no merged cell above reaches into
  lines.forEach((_, i) => {
    if (i >= free && i - cuts.at(-1) >= PART) cuts.push(i);
    for (const [top, left, bottom] of mergesAt.get(rows[i]) ?? []) {
      const size = merged.get(`${top},${left}`);
      if (size && bottom > top) free = Math.max(free, index.get(top) + size.rows);
    }
  });
  const total = widths.reduce((a, b) => a + b, 0);
  const long = make('div', ...cuts.map((from, k) => {
    const own = lines.slice(from, cuts[k + 1]);
    const part = make('div', make('table', make('colgroup', ...widths.map((w) => { const c = make('col'); c.style.width = `${w}ch`; return c; })), ...own));
    part.style.width = `${total}ch`;
    part.style.containIntrinsicHeight = `auto ${own.length * 42}px`;
    return part;
  }));
  long.className = 'rlong';
  return long;
}

async function readXlsx(buf) {
  const zip = await (await zipLib()).loadAsync(buf);
  const main = linkTo(await linksOf(zip, ''), 'officeDocument') ?? 'xl/workbook.xml';
  const book = await xmlOf(zip, main);
  if (!book) throw new Error('This .xlsx has no sheets.');
  const links = await linksOf(zip, main);
  const unescape = (s) => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\r\n?/g, '\n');
  // Rich text comes in runs; "rPh" is a pronunciation guide, not part of the text.
  const stringOf = (el) => unescape(inside(el, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join(''));
  const strings = inside(await xmlOf(zip, linkTo(links, 'sharedStrings') ?? ''), 'si').map(stringOf);
  const styles = await xmlOf(zip, linkTo(links, 'styles') ?? '');
  const codes = new Map(inside(kid(styles?.documentElement, 'numFmts'), 'numFmt').map((f) => [+f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
  const bold = kids(kid(styles?.documentElement, 'fonts'), 'font').map((f) => { const b = kid(f, 'b'); return !!b && !['0', 'false'].includes(b.getAttribute('val')); });
  const looks = kids(kid(styles?.documentElement, 'cellXfs'), 'xf').map((x) => ({
    code: codes.get(+x.getAttribute('numFmtId')) ?? BUILT_IN_FORMATS[+x.getAttribute('numFmtId')],
    bold: bold[+x.getAttribute('fontId')] ?? false,
  }));
  const from1904 = isOn(inside(book, 'workbookPr')[0]?.getAttribute('date1904'));

  const sections = [];
  const left = { sheet: 0, row: 0, column: 0 };
  for (const s of inside(book, 'sheet')) {
    const link = links.get(refOf(s));
    if (link?.type !== 'worksheet') continue; // a chart on a sheet of its own
    if (/hidden/i.test(s.getAttribute('state') ?? '')) { left.sheet++; continue; }
    const xml = await xmlOf(zip, link.path);
    if (!xml) continue;
    const name = s.getAttribute('name');
    const table = readSheet(xml);
    const el = make('div', make('h2', name), table);
    el.className = 'rsheet';
    sections.push({ el, name });
  }
  return richDoc(sections, 'xlsx', 'Sheet', leftOut(left));

  function readSheet(xml) {
    const column = (ref) => [...ref.replace(/[^A-Z]/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
    const line = (ref) => +ref.replace(/\D/g, '');
    const hiddenColumns = inside(xml, 'col').filter((c) => isOn(c.getAttribute('hidden'))).map((c) => [+c.getAttribute('min'), +c.getAttribute('max')]);
    const isHidden = (c) => hiddenColumns.some(([a, b]) => c >= a && c <= b);
    const grid = new Map(); // row -> column -> { text, bold, number }
    const lost = new Set();
    let r = 0;
    for (const row of inside(xml, 'row')) {
      r = +(row.getAttribute('r') ?? r + 1);
      const cells = new Map();
      let c = 0;
      for (const cell of kids(row, 'c')) {
        const ref = cell.getAttribute('r');
        c = ref ? column(ref) : c + 1;
        const value = valueOf(cell);
        if (value.text.trim()) cells.set(c, value);
      }
      if (!cells.size) continue;
      if (isOn(row.getAttribute('hidden'))) { left.row++; continue; }
      for (const at of [...cells.keys()]) {
        if (isHidden(at)) { lost.add(at); cells.delete(at); }
      }
      if (cells.size) grid.set(r, cells);
    }
    left.column += lost.size;
    return gridTable(grid, inside(xml, 'mergeCell').map((m) => {
      const [a, b = a] = m.getAttribute('ref').split(':');
      return [line(a), column(a), line(b), column(b)];
    }));
  }

  function valueOf(cell) {
    const type = cell.getAttribute('t') ?? 'n';
    const v = kid(cell, 'v')?.textContent ?? '';
    const look = looks[+(cell.getAttribute('s') ?? 0)] ?? {};
    const text = type === 's' ? strings[+v] ?? ''
      : type === 'inlineStr' ? stringOf(kid(cell, 'is'))
      : type === 'b' ? (v === '1' ? 'TRUE' : v && 'FALSE')
      : type === 'd' ? v.replace('T', ' ').replace(/ 00:00:00.*$/, '')
      : type === 'n' ? showNumber(v, look.code, from1904)
      : unescape(v);
    return { text, bold: look.bold, number: type === 'n' };
  }
}

// Excel's numbered formats. 14 and 22 follow each computer's own date order, so 12/8 could be
// read two ways: they are written year first instead.
const BUILT_IN_FORMATS = {
  1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00',
  14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'yyyy-mm-dd h:mm',
  37: '#,##0;(#,##0)', 38: '#,##0;(#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;(#,##0.00)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0',
};
/** A stored number the way Excel shows it with format `code` (dates are stored as day counts). */
function showNumber(raw, code, from1904 = false) {
  const value = Number(raw);
  if (raw === '' || !Number.isFinite(value)) return raw;
  const plain = String(Number(value.toPrecision(15)));
  if (!code || /^(general|@)$/i.test(code)) return plain;
  const sections = [''];
  for (const piece of code.match(/(?:"[^"]*"|\\.|\[[^\]]*\]|[^;])+|;/g) ?? []) {
    if (piece === ';') sections.push(''); else sections[sections.length - 1] += piece;
  }
  if (!sections[0] && sections.length > 1) sections.shift();
  const at = value < 0 && sections.length > 1 ? 1 : value === 0 && sections.length > 2 ? 2 : 0;
  const khmer = /-[0-9a-f]*453\]/i.test(sections[at]);
  // Pieces of the format: { lit } is text to copy, { f } means something.
  const pieces = [];
  for (const [t] of sections[at].matchAll(/"[^"]*"|\\.|_.|\*.|\[[^\]]*\]|AM\/PM|A\/P|general|E[+-]|y+|m+|d+|h+|s+(?:\.0+)?|[0#?.,%]|[^]/gi)) {
    if (t[0] === '"') pieces.push({ lit: t.slice(1, -1) });
    else if (t[0] === '\\') pieces.push({ lit: t.slice(1) });
    else if (t[0] === '_') pieces.push({ lit: ' ' });
    else if (t[0] === '*') continue;
    else if (/^\[(h+|m+|s+)\]$/i.test(t)) pieces.push({ f: t.toLowerCase() });
    else if (t[0] === '[') pieces.push({ lit: /^\[\$([^-\]]*)/.exec(t)?.[1] ?? '' });
    else if (/^(AM\/PM|A\/P|E[+-]|general|[ymdhs]+(\.0+)?|[0#?.,%])$/i.test(t)) pieces.push({ f: t.toLowerCase() });
    else pieces.push({ lit: t });
  }
  const has = (re) => pieces.some((p) => p.f && re.test(p.f));
  if (has(/general/)) return pieces.map((p) => p.lit ?? (p.f === 'general' ? String(Math.abs(Number(plain))) : '')).join('').trim();
  if (has(/^\[?[ymdhs]/)) return showDate(value, pieces, khmer, from1904) ?? plain;
  if (!has(/[0#?]/)) return pieces.map((p) => p.lit ?? p.f).join('').trim();
  if (has(/^e/)) {
    const dot = pieces.findIndex((p) => p.f === '.');
    const places = dot < 0 ? 0 : pieces.findIndex((p) => /^e/.test(p.f ?? '')) - dot - 1;
    return value.toExponential(places).replace(/e([+-])(\d+)$/, (_, sign, n) => `E${sign}${n.padStart(2, '0')}`);
  }
  if (pieces.some((p) => p.lit === '/')) return plain; // fractions

  const digit = (p) => p.f && /^[0#?]$/.test(p.f);
  const point = pieces.findIndex((p) => p.f === '.');
  const last = pieces.findLastIndex(digit);
  const whole = point < 0 ? pieces.slice(0, last + 1) : pieces.slice(0, point);
  const rest = pieces.slice(whole.length);
  const decimals = rest.filter(digit);
  const lastWhole = whole.findLastIndex(digit);
  const grouped = whole.slice(0, lastWhole).some((p) => p.f === ',');
  // Commas after the last digit show the number in thousands.
  const after = pieces.slice(last + 1);
  const thousands = after.findIndex((p) => p.f !== ',') < 0 ? after.length : after.findIndex((p) => p.f !== ',');
  const scaled = Math.abs(value) * 100 ** pieces.filter((p) => p.f === '%').length / 1000 ** thousands;
  // Round the decimal digits as written: 1.005 is stored a hair below, but Excel shows 1.01.
  const places = Math.min(decimals.length, 20);
  const exact = String(Number(scaled.toPrecision(15)));
  const rounded = exact.includes('e') ? scaled : Number(`${Math.round(Number(`${exact}e${places}`))}e-${places}`);
  const [int, frac = ''] = rounded.toFixed(places).split('.');
  // Fill the places from the right, so formats like 000-000-000 work for phone numbers.
  let digits = int === '0' ? '' : int;
  let written = 0;
  let out = '';
  const firstDigit = whole.findIndex(digit);
  const put = (d) => { if (grouped && written && written % 3 === 0) out = `,${out}`; out = d + out; written++; };
  for (let i = whole.length - 1; i >= 0; i--) {
    const p = whole[i];
    if (p.lit !== undefined) { out = p.lit + out; continue; }
    if (!digit(p)) continue;
    if (digits) { put(digits.at(-1)); digits = digits.slice(0, -1); } else if (p.f === '0') put('0');
    if (i === firstDigit) while (digits) { put(digits.at(-1)); digits = digits.slice(0, -1); }
  }
  let shownFrac = '';
  decimals.forEach((p, i) => { if (p.f === '0' || /[1-9]/.test(frac.slice(i))) shownFrac += frac[i] ?? ''; });
  let k = 0;
  for (const p of rest) {
    if (p.lit !== undefined) out += p.lit;
    else if (p.f === '.') out += shownFrac ? '.' : '';
    else if (p.f === '%') out += '%';
    else if (digit(p)) out += shownFrac[k++] ?? '';
  }
  const minus = value < 0 && at === 0 && /[1-9]/.test(int + frac) ? '-' : '';
  return minus + out.trim();
}
function showDate(value, pieces, khmer, from1904) {
  if (value < 0) return null;
  // Day 60 is 29 February 1900, which never existed: Excel counts it anyway.
  const day = from1904 ? value + 1462 : value < 60 ? value + 1 : value;
  const fraction = pieces.some((p) => /^s+\.0/.test(p.f ?? ''));
  const step = fraction ? 1 : 1000;
  const ms = Math.round((day * 86400000) / step) * step;
  const d = new Date(Date.UTC(1899, 11, 30) + ms);
  if (Number.isNaN(d.getTime())) return null;
  const word = (options) => new Intl.DateTimeFormat(khmer ? 'km' : 'en', { ...options, timeZone: 'UTC' }).format(d);
  const pad = (n, size) => String(n).padStart(size, '0');
  const half = pieces.some((p) => /^a/.test(p.f ?? ''));
  const total = Math.round((value * 86400000) / step) * step / 1000;
  const marks = pieces.filter((p) => p.f && /^\[?[ymdhs]/.test(p.f));
  return pieces.map((p) => {
    if (p.lit !== undefined) return p.lit;
    const f = p.f;
    const i = marks.indexOf(p);
    // "m" is minutes next to hours or seconds, months everywhere else.
    const minutes = f[0] === 'm' && f.length < 3 && (/^\[?h/.test(marks[i - 1]?.f ?? '') || /^\[?s/.test(marks[i + 1]?.f ?? ''));
    if (f[0] === '[') return pad(Math.floor(total / { h: 3600, m: 60, s: 1 }[f[1]]), f.length - 2);
    if (f[0] === 'y') return f.length > 2 ? String(d.getUTCFullYear()) : pad(d.getUTCFullYear() % 100, 2);
    if (minutes) return pad(d.getUTCMinutes(), f.length);
    if (f[0] === 'm') return f.length < 3 ? pad(d.getUTCMonth() + 1, f.length) : f.length === 3 ? word({ month: 'short' }) : word({ month: 'long' });
    if (f[0] === 'd') return f.length < 3 ? pad(d.getUTCDate(), f.length) : f.length === 3 ? word({ weekday: 'short' }) : word({ weekday: 'long' });
    if (f[0] === 'h') return pad(half ? d.getUTCHours() % 12 || 12 : d.getUTCHours(), f.length);
    if (f[0] === 's') {
      const [s, zeros] = f.split('.');
      return pad(d.getUTCSeconds(), s.length) + (zeros ? `.${pad(d.getUTCMilliseconds(), 3).slice(0, zeros.length)}` : '');
    }
    if (f === 'am/pm') return d.getUTCHours() < 12 ? 'AM' : 'PM';
    if (f === 'a/p') return d.getUTCHours() < 12 ? 'A' : 'P';
    return f;
  }).join('').trim();
}

/* LibreOffice and OpenOffice files: text, slides and sheets share one format. */
const ODF_SHAPES = new Set(['frame', 'custom-shape', 'g', 'rect', 'line', 'polyline', 'polygon', 'regular-polygon', 'path', 'circle', 'ellipse', 'connector', 'caption', 'measure', 'control', 'page-thumbnail']);
const ODF_SKIP = new Set(['tracked-changes', 'annotation', 'annotation-end', 'forms', 'notes', 'hidden-text', 'hidden-paragraph', 'script', 'ruby-text', 'event-listeners', 'title', 'desc', 'shapes', 'covered-table-cell']);
async function readOdf(buf, ext) {
  const zip = await (await zipLib()).loadAsync(buf);
  if (inside(await xmlOf(zip, 'META-INF/manifest.xml'), 'encryption-data').length) throw new Error('This file is locked with a password, so its text can\'t be read.');
  const xml = await xmlOf(zip, 'content.xml');
  const body = kid(xml?.documentElement, 'body');
  if (!body) throw new Error('This file has no text in it.');
  const shared = (await xmlOf(zip, 'styles.xml'))?.documentElement;

  // Styles, by family and name. The file's own ("automatic") ones build on the shared ones.
  const styles = new Map();
  const listStyles = new Map();
  for (const from of [kid(shared, 'styles'), kid(xml.documentElement, 'automatic-styles')]) {
    for (const s of kids(from, 'style')) styles.set(`${attrOf(s, 'family')} ${attrOf(s, 'name')}`, s);
    for (const s of kids(from, 'list-style')) listStyles.set(attrOf(s, 'name'), s);
  }
  const chain = function* (family, name) {
    for (let s = styles.get(`${family} ${name}`), n = 0; s && n < 20; s = styles.get(`${family} ${attrOf(s, 'parent-style-name')}`), n++) yield s;
  };
  const prop = (family, name, group, attr) => { for (const s of chain(family, name)) { const v = attrOf(kid(s, `${group}-properties`), attr); if (v !== null) return v; } return null; };
  const isBold = (v) => v === 'bold' || +v >= 600;
  /** How text looks under a style, starting from how the text around it looks. */
  const lookOf = (family, name, base = {}) => {
    const get = (attr) => prop(family, name, 'text', attr);
    const either = (attr, test, before) => { const [a, b] = [get(attr), get(`${attr}-complex`)]; return a === null && b === null ? before : test(a) || test(b); };
    const place = get('text-position');
    return {
      b: either('font-weight', isBold, base.b),
      i: either('font-style', (v) => v === 'italic' || v === 'oblique', base.i),
      place: place === null ? base.place : /^super|^[1-9]/.test(place) ? 'sup' : /^(sub|-)/.test(place) ? 'sub' : null,
      hidden: get('display') === 'none' || base.hidden,
    };
  };

  const notes = [];
  /** One paragraph: its text with formatting, and the shapes that hang on it. */
  function readLine(p, look = {}) {
    const root = make('span');
    const shapes = [];
    const walk = (from, to, now) => {
      for (const n of from.childNodes) {
        if (n.nodeType === Node.TEXT_NODE || n.nodeType === Node.CDATA_SECTION_NODE) {
          if (!now.hidden) addText(to, n.data.replace(/[ \t\r\n]+/g, ' '), [now.b && 'b', now.i && 'i', now.place].filter(Boolean));
          continue;
        }
        const name = n.localName;
        if (n.nodeType !== Node.ELEMENT_NODE || ODF_SKIP.has(name)) continue;
        if (ODF_SHAPES.has(name)) shapes.push(n);
        else if (name === 's') addText(to, ' '.repeat(Math.min(+(attrOf(n, 'c') ?? 1), 100)));
        else if (name === 'tab') to.append('\t');
        else if (name === 'line-break') to.append(make('br'));
        else if (name === 'span') walk(n, to, lookOf('text', attrOf(n, 'style-name'), now));
        else if (name === 'note') {
          notes.push(readBlocks(kid(n, 'note-body')));
          to.append(noteMark(notes.length));
        } else if (name === 'a') {
          const href = webAddress(attrOf(n, 'href') ?? '');
          if (!href || to !== root) { walk(n, to, now); continue; }
          const a = linkOut(href);
          walk(n, a, now);
          to.append(a);
        } else walk(n, to, now);
      }
    };
    walk(p, root, look);
    const filled = !!root.textContent.trim();
    return { content: lineContent(root), filled, shapes };
  }

  // Lists: the file stores only the levels, so the numbers are counted here.
  const byStyle = new Map(); // list style -> the numbers of the last list that used it
  const byId = new Map();
  const labelOf = (style, level, at, start) => {
    const levels = listStyles.get(style);
    const plan = [...(levels?.children ?? [])].find((l) => +attrOf(l, 'level') === level + 1);
    if (!plan || plan.localName !== 'list-level-style-number' && plan.localName !== 'outline-level-style') return '';
    const startOf = (l) => +(attrOf(l, 'start-value') ?? 1);
    at[level] = start ?? (at[level] ?? startOf(plan) - 1) + 1;
    at.length = level + 1;
    const kinds = { a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' };
    const show = (k) => {
      const l = [...levels.children].find((x) => +attrOf(x, 'level') === k + 1);
      return countIn(at[k] ?? startOf(l), kinds[attrOf(l, 'num-format')] ?? (attrOf(l, 'num-format') ? 'decimal' : 'none'));
    };
    if (!attrOf(plan, 'num-format')) return '';
    const pattern = attrOf(plan, 'num-list-format');
    if (pattern) return pattern.replace(/%(\d+)%/g, (_, k) => show(+k - 1));
    const from = Math.max(0, level + 1 - +(attrOf(plan, 'display-levels') ?? 1));
    const numbers = Array.from({ length: level + 1 - from }, (_, k) => show(from + k)).filter(Boolean).join('.');
    return `${attrOf(plan, 'num-prefix') ?? ''}${numbers}${attrOf(plan, 'num-suffix') ?? ''}`;
  };
  const outline = kid(shared, 'styles', 'outline-style');
  if (outline) listStyles.set('(headings)', outline);
  const headingNumbers = [];

  /** Everything in a body, table cell, shape or note. */
  function readBlocks(root) {
    const out = [];
    const open = [];
    const addLine = (p, item) => {
      const style = attrOf(p, 'style-name');
      const chained = [...chain('paragraph', style)];
      const isTitle = p.localName === 'p' && chained.some((s) => attrOf(s, 'name') === 'Title');
      const heading = p.localName === 'h' ? Math.min(+(attrOf(p, 'outline-level') ?? 1) + 1, 6) : isTitle ? 1 : 0;
      // Headings are bold already.
      const look = lookOf('paragraph', style);
      const { content, filled, shapes } = readLine(p, heading ? { ...look, b: false } : look);
      if (filled) {
        const centred = prop('paragraph', style, 'paragraph', 'text-align') === 'center';
        const plain = item && prop('paragraph', style, 'paragraph', 'enable-numbering') === 'false';
        const label = item && !plain ? item.label() : heading && !isTitle ? labelOf('(headings)', heading - 2, headingNumbers) : '';
        if (heading || !item || plain) {
          const block = make(heading ? `h${heading}` : 'p', ...content);
          if (heading && label) block.dataset.n = label;
          if (centred) block.style.textAlign = 'center';
          open.length = 0;
          out.push(block);
        } else if (item.li?.isConnected || item.li?.parentNode) item.li.append(make('p', ...content));
        else {
          item.li = listItem(label, content);
          addToList(out, open, item.level, label ? 'OL' : 'UL', item.li);
        }
      }
      for (const s of shapes) {
        const inShape = readShape(s);
        if (inShape.length) { open.length = 0; out.push(make('div', ...inShape)); }
      }
    };
    const addList = (list, level, style, at) => {
      const own = attrOf(list, 'style-name') ?? style;
      if (!level) {
        at = byId.get(attrOf(list, 'continue-list')) ?? (attrOf(list, 'continue-numbering') === 'true' ? byStyle.get(own) : null) ?? [];
        byStyle.set(own, at);
        if (attrOf(list, 'id')) byId.set(attrOf(list, 'id'), at);
      }
      for (const entry of list.children) {
        if (entry.localName !== 'list-item' && entry.localName !== 'list-header') continue;
        const start = attrOf(entry, 'start-value');
        let counted = entry.localName === 'list-header';
        const item = { level, li: null, label: () => {
          if (counted) return '';
          counted = true;
          return labelOf(own, level, at, start === null ? undefined : +start);
        } };
        for (const c of entry.children) {
          if (c.localName === 'list') addList(c, level + 1, own, at);
          else if (c.localName === 'p' || c.localName === 'h') addLine(c, item);
        }
      }
    };
    const each = (parent) => {
      for (const el of parent?.children ?? []) {
        const name = el.localName;
        if (ODF_SKIP.has(name) || /-source$/.test(name)) continue;
        if (name === 'p' || name === 'h') addLine(el);
        else if (name === 'list') addList(el, 0, null);
        else if (name === 'table') { const t = readTable(el); if (t.textContent.trim()) { open.length = 0; out.push(t); } }
        else if (name === 'section' && attrOf(el, 'display') === 'none') continue;
        else if (ODF_SHAPES.has(name)) out.push(...readShape(el));
        else each(el);
      }
    };
    each(root);
    return out;
  }
  /** A frame can hold the same thing in several forms (a table and a picture of it): one is enough. */
  function readShape(shape) {
    if (shape.localName !== 'frame') return readBlocks(shape);
    for (const form of shape.children) {
      const blocks = form.localName === 'table' ? [readTable(form)].filter((t) => t.textContent.trim()) : ODF_SKIP.has(form.localName) ? [] : readBlocks(form);
      if (blocks.length) return blocks;
    }
    return [];
  }

  // Rows and columns can sit in groups; each can stand for many the same.
  const parts = (el, names) => [...(el?.children ?? [])].flatMap((c) => (names.includes(c.localName) ? [c] : /^table-(header-rows|row-group|rows|header-columns|column-group|columns)$/.test(c.localName) ? parts(c, names) : []));
  const times = (el, what) => +(attrOf(el, `number-${what}-repeated`) ?? 1);
  const spanOf = (el, what) => +(attrOf(el, `number-${what}-spanned`) ?? 1);

  function readTable(tbl) {
    const table = make('table');
    let lined = false;
    for (const tr of parts(tbl, ['table-row'])) {
      const row = make('tr');
      for (const tc of kids(tr, 'table-cell')) {
        const blocks = readBlocks(tc);
        const td = make(tr.parentNode.localName === 'table-header-rows' ? 'th' : 'td', ...asLines(blocks));
        if (blocks.length && blocks.every((b) => b.style.textAlign)) td.style.textAlign = 'center';
        if (spanOf(tc, 'columns') > 1) td.colSpan = spanOf(tc, 'columns');
        if (spanOf(tc, 'rows') > 1) td.rowSpan = spanOf(tc, 'rows');
        lined ||= ['border', 'border-top', 'border-bottom', 'border-left', 'border-right'].some((b) => !/^(none|hidden)?$/.test(prop('table-cell', attrOf(tc, 'style-name'), 'table-cell', b) ?? ''));
        for (let n = Math.min(times(tc, 'columns'), 100); n > 0; n--) row.append(n > 1 ? td.cloneNode(true) : td);
      }
      for (let n = Math.min(times(tr, 'rows'), row.textContent.trim() ? 100 : 1); n > 0; n--) table.append(n > 1 ? row.cloneNode(true) : row);
    }
    if (!lined && ext === 'odt') table.className = 'noline';
    return table;
  }

  if (kid(body, 'presentation')) return readSlides(kid(body, 'presentation'));
  if (kid(body, 'spreadsheet')) return readSheets(kid(body, 'spreadsheet'));
  const text = kid(body, 'text');
  if (!text) throw new Error('This kind of file can\'t be read.');
  const blocks = readBlocks(text);
  const el = make('div', ...blocks, ...noteList(notes));
  el.className = 'rword';
  return { ...richDoc([{ el, name: null }], ext, null, ''), names: null };

  function readSlides(show) {
    const size = (v) => { const [, n, unit] = /^(-?[\d.]+)(\w*)$/.exec(v ?? '') ?? [0, 0, '']; return n * ({ mm: 0.1, in: 2.54, pt: 0.0353, pc: 0.423, px: 0.0265 }[unit] ?? 1); };
    const boxOf = (shape) => {
      const moved = /translate\s*\(\s*(\S+?)[\s,]+([^\s)]+)/.exec(attrOf(shape, 'transform') ?? '');
      return { x: size(attrOf(shape, 'x') ?? moved?.[1]), y: size(attrOf(shape, 'y') ?? moved?.[2]), w: size(attrOf(shape, 'width')), h: size(attrOf(shape, 'height')) };
    };
    const readShapes = (from) => {
      const items = [];
      for (const shape of from.children) {
        const role = attrOf(shape, 'class');
        if (!ODF_SHAPES.has(shape.localName) || ['header', 'footer', 'date-time', 'page-number'].includes(role)) continue;
        if (shape.localName === 'g') {
          const inner = readShapes(shape);
          if (!inner.length) continue;
          const [x, y] = ['x', 'y'].map((k) => Math.min(...inner.map((i) => i.box[k])));
          items.push({ content: inReadingOrder(inner).flatMap((i) => i.content), box: { x, y, w: Math.max(...inner.map((i) => i.box.x + i.box.w)) - x, h: Math.max(...inner.map((i) => i.box.y + i.box.h)) - y } });
          continue;
        }
        let content = readShape(shape);
        const title = role === 'title';
        if (title && content.length) {
          const h = make('h2', ...content.flatMap((b, i) => [...(i ? [make('br')] : []), ...b.childNodes]));
          h.querySelectorAll('b').forEach((b) => b.replaceWith(...b.childNodes));
          content = [h];
        }
        if (content.length) items.push({ content, title, box: boxOf(shape) });
      }
      return items;
    };
    const sections = [];
    let hidden = 0;
    kids(show, 'page').forEach((page, i) => {
      if (prop('drawing-page', attrOf(page, 'style-name'), 'drawing-page', 'visibility') === 'hidden') { hidden++; return; }
      const items = readShapes(page);
      const el = make('div', ...[...items.filter((s) => s.title), ...inReadingOrder(items.filter((s) => !s.title))].flatMap((s) => s.content));
      const said = kids(kid(page, 'notes'), 'frame').filter((f) => attrOf(f, 'class') === 'notes').flatMap(readShape);
      if (said.length) el.append(make('blockquote', make('h4', 'Speaker notes'), ...said));
      el.className = 'rpage';
      el.dataset.label = `Slide ${i + 1}`;
      sections.push({ el, name: `Slide ${i + 1}` });
    });
    return richDoc(sections, ext, 'Slide', hidden ? `${count(hidden, 'hidden slide')} left out` : '');
  }

  function readSheets(book) {
    const left = { sheet: 0, row: 0, column: 0 };
    const sections = [];
    const LIMIT = 1000; // how often one filled cell or row may repeat
    const isHidden = (el) => ['collapse', 'filter'].includes(attrOf(el, 'visibility'));
    // Sheets can have a hundred thousand cells, so these take the short way: text only.
    const plain = (el) => [...el.childNodes].map((n) => {
      if (n.nodeType !== Node.ELEMENT_NODE) return n.nodeType === Node.COMMENT_NODE ? '' : (n.nodeValue ?? '').replace(/[ \t\r\n]+/g, ' ');
      if (ODF_SKIP.has(n.localName) || ODF_SHAPES.has(n.localName)) return '';
      return n.localName === 's' ? ' '.repeat(Math.min(+(attrOf(n, 'c') ?? 1), 100)) : n.localName === 'tab' ? '\t' : n.localName === 'line-break' ? '\n' : plain(n);
    }).join('');
    const linesOf = (el) => kids(el, 'p').map(plain).join('\n');
    const boldStyles = new Map();
    const boldIn = (style) => {
      if (!boldStyles.has(style)) boldStyles.set(style, isBold(prop('table-cell', style, 'text', 'font-weight')) || isBold(prop('table-cell', style, 'text', 'font-weight-complex')));
      return boldStyles.get(style);
    };
    for (const sheet of kids(book, 'table')) {
      if (prop('table', attrOf(sheet, 'style-name'), 'table', 'display') === 'false') { left.sheet++; continue; }
      const columns = [];
      let from = 1;
      for (const c of parts(sheet, ['table-column'])) {
        columns.push({ from, to: (from += times(c, 'columns')) - 1, hidden: isHidden(c), style: attrOf(c, 'default-cell-style-name') });
      }
      const columnAt = (c) => columns.find((x) => c >= x.from && c <= x.to);
      const grid = new Map();
      const merges = [];
      const lost = new Set();
      let r = 1;
      for (const tr of parts(sheet, ['table-row'])) {
        const again = times(tr, 'rows');
        const cells = new Map();
        let c = 1;
        for (const tc of [...tr.children].filter((x) => /table-cell$/.test(x.localName))) {
          const across = times(tc, 'columns');
          const type = attrOf(tc, 'value-type');
          const text = tc.localName === 'table-cell' ? linesOf(tc) || (type && (attrOf(tc, 'string-value') ?? attrOf(tc, 'value'))) || '' : '';
          if (text.trim()) {
            for (let k = 0; k < Math.min(across, LIMIT); k++) {
              if (columnAt(c + k)?.hidden) { lost.add(c + k); continue; }
              const style = attrOf(tc, 'style-name') ?? attrOf(tr, 'default-cell-style-name') ?? columnAt(c + k)?.style;
              cells.set(c + k, { text, bold: boldIn(style), number: !!type && type !== 'string' && type !== 'boolean' });
            }
            const [w, h] = [spanOf(tc, 'columns'), spanOf(tc, 'rows')];
            if (w > 1 || h > 1) merges.push([r, c, r + h - 1, c + w - 1]);
          }
          c += across;
        }
        if (cells.size && isHidden(tr)) left.row += Math.min(again, LIMIT);
        else if (cells.size) for (let k = 0; k < Math.min(again, LIMIT); k++) grid.set(r + k, cells);
        r += again;
      }
      left.column += lost.size;
      const name = attrOf(sheet, 'name');
      const el = make('div', make('h2', name), gridTable(grid, merges));
      el.className = 'rsheet';
      sections.push({ el, name });
    }
    return richDoc(sections, ext, 'Sheet', leftOut(left));
  }
}

async function readEpub(buf) {
  const zip = await (await zipLib()).loadAsync(buf);
  const opfPath = inside(await xmlOf(zip, 'META-INF/container.xml'), 'rootfile')[0]?.getAttribute('full-path');
  const opf = opfPath && (await xmlOf(zip, opfPath));
  if (!opf) throw new Error('This EPUB has no table of contents.');
  const locked = inside(await xmlOf(zip, 'META-INF/encryption.xml'), 'CipherReference').some((c) => /\.x?html?$/i.test(c.getAttribute('URI') ?? ''));
  if (locked) throw new Error('This EPUB is copy-protected, so its text can\'t be read.');
  const resolve = (href, from) => { try { return decodeURIComponent(new URL(href, `http://x/${from}`).pathname.slice(1)); } catch { return ''; } };
  // EPUB pages are XHTML. Read as plain HTML, a tag like <title/> would swallow the whole page.
  const pageOf = async (path) => {
    const file = zip.file(path);
    if (!file) return null;
    const text = await file.async('string');
    const strict = new DOMParser().parseFromString(text, 'application/xhtml+xml');
    const page = inside(strict, 'parsererror').length ? new DOMParser().parseFromString(text.replace(/<(title|script|style|a|p|div|span)\b([^>]*)\/>/gi, '<$1$2></$1>'), 'text/html') : strict;
    return inside(page, 'body')[0] ?? null;
  };
  const items = new Map(inside(opf, 'item').map((it) => [it.getAttribute('id'), { path: resolve(it.getAttribute('href'), opfPath), about: `${it.getAttribute('properties') ?? ''} ${it.getAttribute('media-type') ?? ''}` }]));

  // Chapter names from the book's own contents page (EPUB 3 "nav", or the older "ncx").
  const names = new Map();
  const nameIt = (href, from, text) => {
    const path = href && resolve(href, from);
    const name = text?.replace(/\s+/g, ' ').trim();
    if (path && name && !names.has(path)) names.set(path, name);
  };
  const nav = [...items.values()].find((it) => /\bnav\b/.test(it.about));
  const ncx = [...items.values()].find((it) => /dtbncx/.test(it.about));
  if (nav) for (const a of inside(await pageOf(nav.path), 'a')) nameIt(a.getAttribute('href'), nav.path, a.textContent);
  if (ncx) for (const p of inside(await xmlOf(zip, ncx.path), 'navPoint')) nameIt(kid(p, 'content')?.getAttribute('src'), ncx.path, kid(p, 'navLabel')?.textContent);

  const sections = [];
  for (const ref of inside(opf, 'itemref')) {
    const path = items.get(ref.getAttribute('idref'))?.path;
    const body = path && (await pageOf(path));
    if (!body) continue;
    const el = safeCopy(body, null);
    if (!el.textContent.trim()) continue;
    el.className = 'rchapter';
    sections.push({ el, name: names.get(path) ?? `Chapter ${sections.length + 1}` });
  }
  return richDoc(sections, 'epub', 'Chapter', '');
}

/** Block-aware text from HTML, so paragraphs stay on their own lines. */
function htmlToText(root) {
  if (!root) return '';
  const clone = root.cloneNode(true);
  clone.querySelectorAll('script,style,noscript,template,svg').forEach((n) => n.remove());
  clone.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,tr,blockquote,section,article,br,figcaption').forEach((n) => n.append('\n'));
  return (clone.textContent ?? '').replace(/[ \t ]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function readHtml(html, url) {
  const Readability = await articleLib();
  const dom = new DOMParser().parseFromString(html, 'text/html');
  if (url) { const b = dom.createElement('base'); b.href = url; dom.head.prepend(b); }
  const title = dom.querySelector('title')?.textContent?.trim();
  let article = null;
  try { article = new Readability(dom.cloneNode(true)).parse(); } catch { article = null; }
  const articleBody = article?.content ? new DOMParser().parseFromString(article.content, 'text/html').body : null;
  const articleText = htmlToText(articleBody);
  // Readability drops short or link-heavy pages (lists, disambiguation pages).
  // Fall back to the whole page minus menus, header, footer and sidebars.
  const page = dom.body.cloneNode(true);
  page.querySelectorAll('nav,header,footer,aside,form,[role=navigation],[role=banner],[role=contentinfo]').forEach((n) => n.remove());
  const pageText = htmlToText(page);
  const useArticle = articleText.length >= 500 || articleText.length >= pageText.length * 0.25;
  const rich = safeCopy(useArticle && articleBody ? articleBody : page, url);
  const heading = article?.title?.trim() || title || '';
  if (heading && !rich.querySelector('h1') && rich.querySelector('h2')?.textContent.trim() !== heading) {
    const h1 = document.createElement('h1');
    h1.textContent = heading;
    rich.prepend(h1);
  }
  // Search exactly the text the reader shows, so every match can be marked in it.
  return { pages: [readingText(rich).text], rich, kind: 'web', title: heading };
}

function readSubtitles(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() && !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^WEBVTT/.test(l));
  return { pages: [lines.map((l) => l.replace(/<[^>]+>/g, '')).join('\n')], kind: 'subs' };
}

const decodeBytes = (bytes, charset) => { try { return new TextDecoder(charset).decode(bytes); } catch { return new TextDecoder().decode(bytes); } };
const base64Bytes = (s) => Uint8Array.from(atob(s.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
function quotedBytes(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
    else out.push(s.charCodeAt(i) & 0xff);
  }
  return new Uint8Array(out);
}
function decodePart(body, headers) {
  const enc = (/^content-transfer-encoding:\s*([\w-]+)/im.exec(headers)?.[1] ?? '').toLowerCase();
  const charset = /charset="?([\w-]+)/i.exec(headers)?.[1] ?? 'utf-8';
  if (enc === 'base64') return decodeBytes(base64Bytes(body), charset);
  if (enc === 'quoted-printable') return decodeBytes(quotedBytes(body.replace(/=\r?\n/g, '')), charset);
  return body;
}
/** Email headers write non-English text as =?UTF-8?B?...?=, often in several pieces. */
function decodeHeader(value) {
  return value.replace(/=\?[^?\s]+\?[BQ]\?[^?]*\?=(?:\s*=\?[^?\s]+\?[BQ]\?[^?]*\?=)*/gi, (run) => {
    try {
      // Join the bytes before decoding: one letter can be cut across two pieces.
      const groups = [];
      for (const [, charset, enc, data] of run.matchAll(/=\?([^?*\s]+)[^?\s]*\?([BQ])\?([^?]*)\?=/gi)) {
        const bytes = enc.toUpperCase() === 'B' ? base64Bytes(data) : quotedBytes(data.replace(/_/g, ' '));
        const last = groups[groups.length - 1];
        if (last?.charset === charset.toLowerCase()) last.bytes.push(...bytes);
        else groups.push({ charset: charset.toLowerCase(), bytes: [...bytes] });
      }
      return groups.map((g) => decodeBytes(new Uint8Array(g.bytes), g.charset)).join('');
    } catch { return run; }
  });
}
/** Headers (long ones joined back onto one line) and body of an email or one of its parts. */
function splitEmail(s) {
  if (/^\r?\n/.test(s)) return ['', s.replace(/^\r?\n/, '')];
  const i = s.search(/\r?\n\r?\n/);
  const head = i < 0 ? s : s.slice(0, i);
  return [head.replace(/\r?\n[ \t]+/g, ' '), i < 0 ? '' : s.slice(i).replace(/^\r?\n\r?\n/, '')];
}
/** The readable text of an email part, looking inside nested parts and skipping attachments. */
function emailText(head, body) {
  if (/^content-disposition:\s*attachment/im.test(head)) return '';
  const type = (/^content-type:\s*([\w.+-]+\/[\w.+-]+)/im.exec(head)?.[1] ?? 'text/plain').toLowerCase();
  const boundary = /^content-type:.*?boundary=(?:"([^"]+)"|([^;\s]+))/im.exec(head)?.slice(1).find(Boolean);
  if (type.startsWith('multipart/') && boundary) {
    const parts = [];
    let part = null;
    for (const line of body.match(/[^\n]*\n|[^\n]+/g) ?? []) {
      const mark = line.trimEnd();
      if (mark === `--${boundary}` || mark === `--${boundary}--`) {
        if (part !== null) parts.push(part);
        part = '';
        if (mark.endsWith('--') && mark !== `--${boundary}`) { part = null; break; }
      } else if (part !== null) part += line;
    }
    if (part) parts.push(part);
    const read = parts.map((p) => { const [h, b] = splitEmail(p); return { html: /^content-type:\s*text\/html/im.test(h), text: emailText(h, b).trim() }; }).filter((p) => p.text);
    // "alternative" parts say the same thing twice, so take one: plain text if there is some.
    if (type === 'multipart/alternative') return (read.find((p) => !p.html) ?? read[0])?.text ?? '';
    return read.map((p) => p.text).join('\n\n');
  }
  if (type === 'message/rfc822') return readEmail(body).pages[0];
  if (type === 'text/html') return htmlToText(new DOMParser().parseFromString(decodePart(body, head), 'text/html').body);
  return type.startsWith('text/') ? decodePart(body, head) : '';
}
function readEmail(raw) {
  const [head, body] = splitEmail(raw);
  const subject = decodeHeader(/^subject:[ \t]*(.+)$/im.exec(head)?.[1]?.trim() ?? '');
  return { pages: [`${subject}\n\n${emailText(head, body)}`.trim()], kind: 'email', title: subject };
}

/* RTF is one long line of text with commands (\b) and groups ({…}) in it. */
const RTF_CODE_PAGES = { 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
const RTF_PAGE_NAMES = { 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 874: 'windows-874', 65001: 'utf-8', 10000: 'macintosh' };
const RTF_SYMBOLS = { tab: '\t', emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', emspace: ' ', enspace: ' ', qmspace: ' ', zwbo: '\u200b', zwj: '\u200d', zwnj: '\u200c' };
// Groups that hold settings, pictures or repeats rather than text.
const RTF_SKIP = new Set(['colortbl', 'info', 'pict', 'nonshppict', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'sp', 'shprslt', 'objdata', 'xe', 'tc', 'rxe', 'filetbl', 'revtbl', 'listtable', 'listoverridetable', 'ftnsep', 'ftnsepc', 'aftnsep', 'aftnsepc', 'template', 'pn']);
// Groups marked "ignore if unknown" that are known here.
const RTF_KNOWN = new Set(['fldinst', 'ud', 'shpinst', 'footnote', 'do', 'dptxbxtext', 'pntext', 'listtext']);
function readRtf(buf) {
  let raw;
  // By rule a letter outside English is a command, but some programs write plain UTF-8.
  try { raw = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { raw = new TextDecoder('x-user-defined').decode(buf); }
  if (!/^\s*\{\\rtf/.test(raw)) throw new Error('This file is not a real .rtf file.');

  const styles = new Map();
  const fonts = new Map(); // font number -> character set
  const notes = [];
  let codePage = 'windows-1252';
  const newContext = () => ({ out: [], open: [], line: make('span'), label: null, boxes: [], table: null, cells: [], cell: [], cellOpen: [] });
  let to = newContext();
  let st = { uc: 1 };
  const stack = []; // [state, context] of the groups around this one
  let bytes = [];
  let toSkip = 0; // characters that stand in for the \u letter before them
  let row = { defs: [], def: {}, lined: false, head: false };
  let edge = false;

  const pageOf = () => { const set = fonts.get(st.f); return RTF_CODE_PAGES[set] ?? (set === 0 ? 'windows-1252' : codePage); };
  const flush = () => {
    if (!bytes.length) return;
    const all = new Uint8Array(bytes);
    bytes = [];
    put(new TextDecoder(pageOf()).decode(all));
  };
  const put = (text) => {
    if (st.skip) return;
    if (st.dest === 'style') { st.style.name += text; return; }
    if (st.dest === 'inst') { st.field.inst += text; return; }
    if (st.dest) { if (st.dest === 'label') to.label = (to.label ?? '') + (fonts.get(st.f) === 2 && text.trim() ? '•' : text); return; }
    if (st.hidden || st.deleted) return;
    let line = to.line;
    if (st.href) {
      if (line.lastChild?.href !== st.href) line.append(linkOut(st.href));
      line = line.lastChild;
    }
    addText(line, text, [st.b && 'b', st.i && 'i', st.place].filter(Boolean));
  };
  const headingOf = () => {
    if (st.outline !== undefined) return st.outline < 9 ? st.outline + 2 : 0;
    for (let s = styles.get(st.s ?? 0), n = 0; s && n < 20; s = styles.get(s.base), n++) {
      const name = s.name.toLowerCase().replace(/;\s*$/, '').trim();
      if (name === 'title') return 1;
      if (/^heading \d$/.test(name)) return +name.slice(8) + 1;
      if (s.outline !== undefined) return s.outline < 9 ? s.outline + 2 : 0;
      if (s.base === undefined || s.base === s.id) break;
    }
    return 0;
  };
  const endTable = () => { to.table = null; to.cells = []; to.cell = []; to.cellOpen = []; };
  /** The paragraph is complete: put it where it belongs. */
  const endLine = (inCell = !!st.inTable) => {
    const filled = !!to.line.textContent.trim();
    const content = lineContent(to.line);
    const label = to.label?.replace(/\s+/g, ' ').trim();
    const boxes = to.boxes;
    to.line = make('span');
    to.label = null;
    to.boxes = [];
    if (!filled && !boxes.length) return;
    if (!inCell) endTable();
    const out = inCell ? to.cell : to.out;
    const open = inCell ? to.cellOpen : to.open;
    if (filled) {
      const heading = headingOf();
      const block = heading ? make(`h${Math.min(heading, 6)}`, ...content) : label ? null : make('p', ...content);
      if (block) {
        open.length = 0;
        if (heading && label) block.dataset.n = label;
        if (st.centre) block.style.textAlign = 'center';
        out.push(block);
      } else {
        const bullet = label === 'o' || !/[\p{L}\p{N}]/u.test(label);
        addToList(out, open, st.level ?? 0, bullet ? 'UL' : 'OL', listItem(bullet ? '' : label, content));
      }
    }
    if (boxes.length) { open.length = 0; out.push(...boxes); }
  };
  const endCell = () => { endLine(true); to.cells.push(to.cell); to.cell = []; to.cellOpen = []; };
  const endRow = () => {
    if (to.cell.length || to.line.textContent.trim()) endCell();
    if (!to.cells.length) return;
    to.open.length = 0;
    if (!to.table) { to.table = make('table'); to.table.className = 'noline'; to.table.growing = new Map(); to.out.push(to.table); }
    const { table } = to;
    if (row.lined) table.className = '';
    const tr = make('tr');
    to.cells.forEach((blocks, i) => {
      const def = row.defs[i] ?? {};
      if (def.joinLeft && tr.lastChild) { tr.lastChild.colSpan++; tr.lastChild.append(...asLines(blocks)); return; }
      if (def.joinUp && table.growing.has(i)) { table.growing.get(i).rowSpan++; return; }
      const td = make(row.head ? 'th' : 'td', ...asLines(blocks));
      if (blocks.length && blocks.every((b) => b.style.textAlign)) td.style.textAlign = 'center';
      if (def.top) table.growing.set(i, td); else table.growing.delete(i);
      tr.append(td);
    });
    // A row whose cells all continue the ones above adds nothing to show.
    table.append(tr);
    to.cells = [];
  };
  const finish = () => { endLine(); if (to.cells.length) endRow(); return to.out; };

  const command = (word, n) => {
    if (st.starred) {
      st.starred = false;
      if (!RTF_KNOWN.has(word)) { st.skip = true; return; }
    }
    if (word === 'ud') { st.skip = false; return; }
    if (word === 'bin') { token.lastIndex += Math.max(0, n ?? 0); return; }
    if (word === 'uc') { st.uc = n ?? 1; return; }
    if (word === 'f') { st.f = n; if (st.dest === 'fonts') fonts.set(n, fonts.get(n) ?? 1); return; }
    if (st.skip) return;
    if (st.dest === 'fonts') { if (word === 'fcharset') fonts.set(st.f, n); return; }
    if (st.dest === 'style') {
      if (word === 's') st.style.id = n;
      else if (word === 'sbasedon') st.style.base = n;
      else if (word === 'outlinelevel') st.style.outline = n;
      return;
    }
    if (RTF_SKIP.has(word)) { st.skip = true; return; }
    const on = n !== 0;
    if (word in RTF_SYMBOLS) put(RTF_SYMBOLS[word]);
    else if (word === 'par' || word === 'sect') { if (!st.dest) endLine(); }
    else if (word === 'line') { if (!st.dest && !st.hidden) to.line.append(make('br')); }
    else if (word === 'cell') endCell();
    else if (word === 'nestcell') endLine(true);
    else if (word === 'row') endRow();
    else if (word === 'trowd') { row = { defs: [], def: {}, lined: false, head: false }; }
    else if (word === 'trhdr') row.head = true;
    else if (word === 'cellx') { row.defs.push(row.def); row.def = {}; edge = false; }
    else if (word === 'clmrg') row.def.joinLeft = true;
    else if (word === 'clvmgf') row.def.top = true;
    else if (word === 'clvmrg') row.def.joinUp = true;
    else if (/^(clbrdr[tblr]|trbrdr[tblrhv])$/.test(word)) edge = true;
    else if (/^brdr(s|th|db|dot|dash|hair|sh)$/.test(word)) { if (edge) row.lined = true; }
    else if (/^brdr(none|nil|tbl)$/.test(word)) edge = false;
    else if (word === 'pard') { edge = false; Object.assign(st, { s: undefined, outline: undefined, inTable: false, level: 0, centre: false }); }
    else if (word === 'plain') Object.assign(st, { b: false, i: false, place: null, hidden: false, deleted: false });
    else if (word === 'b' || word === 'ab') st.b = on; // Khmer follows the separate "associated" bold
    else if (word === 'i' || word === 'ai') st.i = on;
    else if (word === 'super') st.place = on ? 'sup' : null;
    else if (word === 'sub') st.place = on ? 'sub' : null;
    else if (word === 'nosupersub') st.place = null;
    else if (word === 'v') st.hidden = on;
    else if (word === 'deleted') st.deleted = on;
    else if (word === 's') st.s = n;
    else if (word === 'outlinelevel') st.outline = n;
    else if (word === 'intbl') st.inTable = true;
    else if (word === 'ilvl') st.level = n;
    else if (word === 'qc') st.centre = true;
    else if (word === 'ql' || word === 'qr' || word === 'qj') st.centre = false;
    else if (word === 'ansicpg') codePage = RTF_PAGE_NAMES[n] ?? (/^125\d$/.test(n) ? `windows-${n}` : codePage);
    else if (word === 'fonttbl') st.dest = 'fonts';
    else if (word === 'stylesheet') st.dest = 'styles';
    else if (word === 'listtext' || word === 'pntext') { st.dest = 'label'; to.label ??= ''; }
    else if (word === 'field') st.field = { inst: '' };
    else if (word === 'fldinst') { if (st.field) st.dest = 'inst'; else st.skip = true; }
    else if (word === 'fldrslt') st.href = webAddress(/HYPERLINK\s+"([^"]+)"/i.exec(st.field?.inst)?.[1] ?? '');
    else if (word === 'footnote' || word === 'shptxt' || word === 'dptxbxtext') {
      st = { ...st, owns: word === 'footnote' ? 'note' : 'box', b: false, i: false, place: null, inTable: false, s: undefined, outline: undefined, href: null, centre: false };
      to = newContext();
    }
  };

  const token = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
  for (let m; (m = token.exec(raw)); ) {
    const [, word, number, hex, symbol, brace, text] = m;
    if (hex) { if (toSkip) toSkip--; else if (!st.skip) bytes.push(parseInt(hex, 16)); continue; }
    if (text !== undefined) {
      const rest = toSkip ? text.slice(toSkip) : text;
      toSkip = Math.max(0, toSkip - text.length);
      if (st.skip || !rest) continue;
      for (const piece of rest.match(/[\uf780-\uf7ff]+|[^\uf780-\uf7ff]+/g)) {
        if (piece[0] >= '\uf780' && piece[0] <= '\uf7ff') for (const c of piece) bytes.push(c.charCodeAt(0) & 0xff);
        // The second byte of a Chinese or Japanese letter can be a plain letter.
        else if (bytes.length && /^(shift_jis|gbk|big5|euc-kr)$/.test(pageOf())) { for (const c of piece) bytes.push(c.charCodeAt(0)); flush(); }
        else { flush(); put(piece); }
      }
      continue;
    }
    if (brace) {
      flush();
      toSkip = 0;
      if (brace === '{') {
        stack.push([st, to]);
        st = { ...st, owns: null };
        if (st.dest === 'styles') { st.dest = 'style'; st.owns = 'style'; st.style = { id: 0, name: '' }; }
      } else {
        if (!stack.length) break;
        const ended = st;
        const inner = ended.owns === 'note' || ended.owns === 'box' ? finish() : null;
        if (ended.owns === 'style' && !ended.skip) styles.set(ended.style.id, ended.style);
        [st, to] = stack.pop();
        if (ended.owns === 'note' && inner.length) { notes.push(inner); to.line.append(noteMark(notes.length)); }
        if (ended.owns === 'box' && inner.length) to.boxes.push(make('div', ...inner));
        if (!stack.length) break; // anything after the document's own group is not part of it
      }
      continue;
    }
    if (word === undefined && symbol === undefined) continue; // a line break in the file itself
    flush();
    if (word === 'u') {
      if (toSkip) { toSkip--; continue; }
      put(String.fromCharCode((Number(number) + 65536) % 65536));
      toSkip = st.uc;
    } else if (word) { if (toSkip) toSkip--; else command(word, number === undefined ? undefined : Number(number)); }
    else if (symbol === '*') st.starred = true;
    else if (symbol === '\n' || symbol === '\r') { if (!st.dest && !st.skip) endLine(); }
    else if (symbol === '~') put('\u00a0');
    else if (symbol === '_') put('-');
    else if ('\\{}'.includes(symbol)) { if (toSkip) toSkip--; else put(symbol); }
  }
  flush();
  while (stack.length > 1) [, to] = stack.pop(); // a file that was cut off
  const el = make('div', ...finish(), ...noteList(notes));
  el.className = 'rword';
  return { ...richDoc([{ el, name: null }], 'rtf', null, ''), names: null };
}

// The text inside Khmer PDFs is usually damaged (missing or reordered vowel signs, legacy
// fonts), and OCR of pages or photos makes mistakes and loses the paragraphs, so both are
// turned away.
export const NO_PDF = "PDFs aren't supported, because Khmer text rarely comes out of them cleanly.";
export const NO_IMAGE = "Photos and screenshots aren't supported, because Khmer text can't be read from them reliably.";

const IMAGE = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'heic', 'heif', 'avif', 'tif', 'tiff', 'svg'];
export async function readFile(file) {
  const ext = file.name.toLowerCase().split('.').pop();
  if (ext === 'pdf') throw new Error(`${NO_PDF} Open the Word file (.docx) instead, or paste the text.`);
  if (ext === 'docx') return readDocx(await file.arrayBuffer());
  if (ext === 'pptx') return readPptx(await file.arrayBuffer());
  if (ext === 'xlsx') return readXlsx(await file.arrayBuffer());
  if (['odt', 'odp', 'ods'].includes(ext)) return readOdf(await file.arrayBuffer(), ext);
  if (ext === 'epub') return readEpub(await file.arrayBuffer());
  if (IMAGE.includes(ext) || file.type.startsWith('image/')) throw new Error(`${NO_IMAGE} Paste the text, or link to the page it came from.`);
  if (['doc', 'ppt', 'xls'].includes(ext)) throw new Error(`Old .${ext} files can't be read. Save it as .${ext}x first.`);
  if (ext === 'rtf') return readRtf(await file.arrayBuffer());
  const text = await file.text();
  if (['html', 'htm', 'xhtml'].includes(ext)) return readHtml(text);
  if (['srt', 'vtt'].includes(ext)) return readSubtitles(text);
  if (ext === 'eml') return readEmail(text);
  return { pages: [text], kind: ext.length <= 4 ? ext : 'text' };
}
