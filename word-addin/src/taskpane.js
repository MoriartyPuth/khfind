import { DEFAULT_TEXT_THRESHOLD, highlight, knownSpellingsFor, searchDocument } from './khfind.js';
import { addPlaces, findPlace, occurrenceIndex, toPlaces } from './places.js';

/*
 * Find by sound for Word.
 *
 * The document is read paragraph by paragraph and searched with khfind. Each hit
 * says which paragraph it is in and where; to act on it in Word we search that paragraph
 * for the exact matched text and take the right occurrence, which gives a real Word
 * range to select or highlight. Nothing is sent anywhere.
 */

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let tolerance = DEFAULT_TEXT_THRESHOLD;
let hits = [];
let current = -1;
let highlighted = []; // every place highlighted from here, over all searches, so only those are cleared
let inWord = false;
let searches = 0;
let typing;

/** Word's search treats ^ as a special character. */
const wordSearchText = (s) => s.replace(/\^/g, '^^');

async function readParagraphs() {
  if (!inWord) return SAMPLE_PARAGRAPHS;
  return Word.run(async (ctx) => {
    const paragraphs = ctx.document.body.paragraphs;
    paragraphs.load('items/text');
    await ctx.sync();
    return paragraphs.items.map((p) => p.text);
  });
}

/**
 * Find the Word range for each hit and pass them to `act` inside one batch.
 * A hit whose text is no longer where it was (the document changed) gets `null`.
 */
async function withRanges(targets, act) {
  return Word.run(async (ctx) => {
    const paragraphs = ctx.document.body.paragraphs;
    paragraphs.load('items/text');
    await ctx.sync();
    const texts = paragraphs.items.map((p) => p.text);
    const jobs = targets.map((h) => {
      const p = paragraphs.items[findPlace(texts, h)];
      if (!p || h.text.length > 255) return null;
      const found = p.search(wordSearchText(h.text), { matchCase: true });
      found.load('items');
      return { found, k: occurrenceIndex(p.text, h.text, h.start) };
    });
    await ctx.sync();
    const ranges = jobs.map((j) => (j ? (j.found.items[j.k] ?? null) : null));
    const result = act(ranges);
    await ctx.sync();
    return result;
  });
}

function status(html, warn = false) {
  $('status').innerHTML = html;
  $('status').classList.toggle('warn', warn);
}

async function find() {
  clearTimeout(typing);
  const mine = ++searches;
  const query = $('q').value.trim();
  if (!query) {
    hits = [];
    draw();
    status('Type a word to find.');
    return;
  }
  try {
    const paragraphs = await readParagraphs();
    if (mine !== searches) return; // something newer was typed
    const t0 = performance.now();
    hits = toPlaces(paragraphs, searchDocument(paragraphs, query, { threshold: tolerance, limit: 500, maxPassageLength: 140 }));
    const ms = performance.now() - t0;
    const forms = knownSpellingsFor(query);
    const also = forms.length ? ` Also searching for ${forms.map((f) => `<b>${esc(f)}</b>`).join(', ')}.` : '';
    status(
      hits.length
        ? `<b>${hits.length}</b> ${hits.length === 1 ? 'place' : 'places'} in ${paragraphs.length} paragraphs (${ms.toFixed(0)} ms).${also}`
        : `Nothing in this document sounds like “${esc(query)}”. Raise the tolerance to allow looser matches.${also}`,
    );
    current = -1;
    draw();
  } catch (err) {
    if (mine === searches) status(`Could not read the document: ${esc(err.message)}`, true);
  }
}

function draw() {
  $('actions').hidden = hits.length === 0 || !inWord;
  $('clear').hidden = highlighted.length === 0;
  $('hits').innerHTML = hits.length
    ? hits
        .map(
          (h, i) => `<li class="hit${i === current ? ' on' : ''}" data-i="${i}"><button type="button">
            <div class="meta"><span>Paragraph ${h.page + 1}</span><span>${Math.round((1 - h.score) * 100)}%</span></div>
            <div class="pass">${h.passage.truncatedStart ? '… ' : ''}${highlight(h.passage.text, [h.passage.hit])}${h.passage.truncatedEnd ? ' …' : ''}</div>
          </button></li>`,
        )
        .join('')
    : '';
}

async function select(i) {
  current = i;
  draw();
  if (!inWord) return;
  try {
    const [range] = await withRanges([hits[i]], (ranges) => {
      ranges[0]?.select();
      return ranges;
    });
    if (!range) {
      status('The document changed since the search, so the results were refreshed.', true);
      await find();
    }
  } catch (err) {
    status(`Could not select that place: ${esc(err.message)}`, true);
  }
}

async function highlightAll() {
  const targets = hits; // a new search may replace them meanwhile
  try {
    const ranges = await withRanges(targets, (rs) => {
      for (const r of rs) if (r) r.font.highlightColor = 'Yellow';
      return rs;
    });
    const done = ranges.filter(Boolean).length;
    highlighted = addPlaces(highlighted, targets.filter((_, i) => ranges[i]));
    status(`Highlighted <b>${done}</b> ${done === 1 ? 'place' : 'places'}.${done < targets.length ? ' Some places changed since the search and were skipped.' : ''}`);
    draw();
  } catch (err) {
    status(`Could not highlight: ${esc(err.message)}`, true);
  }
}

async function clearHighlights() {
  try {
    const lost = await withRanges(highlighted, (rs) => {
      for (const r of rs) if (r) r.font.highlightColor = null;
      return rs.filter((r) => !r).length;
    });
    status(
      lost
        ? `Highlights removed, except <b>${lost}</b> whose text was edited since. Clear ${lost === 1 ? 'it' : 'those'} with Word's own highlighter.`
        : 'Highlights removed.',
      lost > 0,
    );
    highlighted = [];
    draw();
  } catch (err) {
    status(`Could not remove highlights: ${esc(err.message)}`, true);
  }
}

/** Searches shortly after the last change, so a long document isn't read for every letter. */
const findSoon = () => {
  clearTimeout(typing);
  typing = setTimeout(find, 250);
};
$('q').addEventListener('input', findSoon);
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  find();
});
$('tol').addEventListener('input', (e) => {
  tolerance = Number(e.target.value);
  $('tol-out').textContent = tolerance.toFixed(2);
  if ($('q').value.trim()) findSoon();
});
$('hits').addEventListener('click', (e) => {
  const li = e.target.closest('.hit');
  if (li) select(Number(li.dataset.i));
});
$('highlight').addEventListener('click', highlightAll);
$('clear').addEventListener('click', clearHighlights);

// Outside Word (opening the panel in a browser), search a sample text so the panel
// can still be tried; selecting and highlighting need Word.
const SAMPLE_PARAGRAPHS = [
  'បុណ្យអុំទូកឆ្នាំនេះទាក់ទាញភ្ញៀវទេសចរយ៉ាងច្រើន',
  'ភ្នំពេញ ៖ ព្រះរាជពិធីបុណ្យអុំទូក ត្រូវបានប្រារព្ធឡើងនៅមុខព្រះបរមរាជវាំង។ ទូកងជាងបីរយគ្រឿង បានចូលរួមប្រណាំងនៅលើទន្លេសាប។',
  'ប្រជាពលរដ្ឋជាច្រើនមកពីខេត្តកំពង់ចាម ព្រៃវែង និងតាកែវ បានធ្វើដំណើរមករាជធានីភ្នំពេញ។',
  'The Water Festival drew large crowds to the riverside in Phnom Penh.',
];

const start = (info) => {
  inWord = info?.host === Office.HostType.Word;
  if (!inWord) status('Not running inside Word: searching a sample text instead. Selecting and highlighting work in Word.');
  $('q').focus();
};
if (window.Office) Office.onReady(start);
else start(null);
