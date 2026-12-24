// The interactive parts of this page. The results of the other tools come from data.js;
// the search box runs khmer-fuzzy here.
import { createKhmerSearch, highlight } from '../../demo/khmer-fuzzy.js';

const $ = id => document.getElementById(id);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const { names, tools, examples } = window.STUDY;

/* ---------- 1. Search all the names ---------- */
const index = createKhmerSearch(names);
function live() {
  const q = $('place').value.trim();
  const t = performance.now(), hits = q ? index.search(q, { limit: 6 }) : [], ms = performance.now() - t;
  $('place-hits').innerHTML = hits.map(h => `<li><span lang="km">${highlight(h.item, h.ranges)}</span><small>${Math.round((1 - h.score) * 100)}%</small></li>`).join('');
  $('place-says').textContent = !q ? 'Type a place name.' : hits.length ? `Best ${hits.length} of ${names.length} names, in ${ms < 1 ? 'under 1' : Math.round(ms)} ms on this device` : 'No name sounds like that.';
}
$('place').addEventListener('input', live);
$('place-try').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('place').value = b.textContent; live(); } });
live();

/* ---------- 2. The results ---------- */
$('tools').innerHTML = [...tools].reverse().map(t => `<div class="tool${/^(ours|sound)$/.test(t.id) ? ' us' : ''}"><span>${t.label}</span><div class="tool-bar"><i class="five" style="width:${t.five}%"></i><i class="first" style="width:${t.first}%"></i></div><b>${t.first}%</b><small>${t.five}%</small></div>`).join('');

/* ---------- 3. One name at a time ---------- */
$('names').innerHTML = examples.map(e => `<button type="button">${e.query}</button>`).join('');
function show(i) {
  const e = examples[i];
  [...$('names').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  const list = found => found.length ? found.map(x => `<li class="${x === e.want ? 'yes' : ''}" lang="km">${esc(x)}</li>`).join('') : '<li class="none">nothing</li>';
  $('compared').innerHTML = `<p class="target">Looking for <b lang="km">${e.want}</b></p>
    <div class="twins"><div class="twin"><small>letter by letter</small><code>${e.latin}</code><ol>${list(e.fuse)}</ol><em>Fuse.js</em></div>
    <div class="twin"><small>by sound</small><code>${e.sound}</code><ol>${list(e.ours)}</ol><em>khmer-fuzzy</em></div></div>`;
}
[...$('names').children].forEach((b, i) => b.addEventListener('click', () => show(i)));
show(0);
