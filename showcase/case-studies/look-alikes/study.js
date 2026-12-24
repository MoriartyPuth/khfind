// The interactive parts of this page. Counts come from data.js; the drawing test runs in your browser.
import { findMatches, highlight } from '../../demo/khmer-fuzzy.js';

const $ = id => document.getElementById(id);
const { words, bases } = window.STUDY;
const n = x => x.toLocaleString('en-US');
const pct = (a, b) => Math.round(100 * a / b);

/* ---------- 1. Look closely ---------- */
const NAMES = { '\u17d2': 'join under', '\u178a': 'ដ da', '\u178f': 'ត ta' };
const chips = word => [...word].map((ch, i, all) => {
  const under = all[i - 1] === '\u17d2' && NAMES[ch];
  return `<span class="cp${under ? ' diff' : ''}"><b lang="km">${ch === '\u17d2' ? '្' : ch}</b><small>U+${ch.codePointAt(0).toString(16).toUpperCase()}</small></span>`;
}).join('');
const FONTS = [['Noto Sans Khmer', 400], ['Noto Serif Khmer', 500], ['Kantumruy Pro', 400]];

function pixels(font, weight, text) {
  const c = document.createElement('canvas');
  c.width = 760; c.height = 240;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.font = `${weight} 90px "${font}"`;
  x.fillText(text, 20, 125);
  return x.getImageData(0, 0, c.width, c.height).data;
}
async function drawTest(w) {
  const rows = await Promise.all(FONTS.map(async ([font, weight]) => {
    const loaded = await document.fonts.load(`${weight} 90px "${font}"`, w.da).catch(() => []);
    if (!loaded.length) return `<li>${font}: not loaded, so not tested</li>`;
    const a = pixels(font, weight, w.da), b = pixels(font, weight, w.ta);
    let ink = 0, off = 0;
    for (let i = 3; i < a.length; i += 4) { if (a[i] || b[i]) ink++; if (a[i] !== b[i]) off++; }
    return `<li>${font}: <b>${n(off)}</b> of ${n(ink)} pixels differ</li>`;
  }));
  $('draw-result').innerHTML = rows.join('');
}
function look(i) {
  const w = words[i];
  [...$('pick').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  $('pair').innerHTML = [['with ដ underneath', w.da], ['with ត underneath', w.ta]].map(([label, word]) =>
    `<div class="twin"><small>${label}</small><p lang="km">${word}</p><div class="cps">${chips(word)}</div></div>`).join('');
  $('look-says').innerHTML = `Same: <b>${w.da === w.ta}</b>, says the computer. Meaning: ${w.meaning}.`;
  drawTest(w);
}
const PICK = ['កណ្ដាល', 'ម្ដាយ', 'ក្ដៅ', 'ស្ដាប់', 'ខេត្ដ'].map(p => words.findIndex(w => w.da === p));
$('pick').innerHTML = PICK.map(i => `<button type="button" lang="km">${words[i].da}</button>`).join('');
[...$('pick').children].forEach((b, k) => b.addEventListener('click', () => { look(PICK[k]); [...$('pick').children].forEach((x, j) => x.setAttribute('aria-pressed', j === k)); }));
$('pick').children[0].click();

/* ---------- 2. Be the search box ---------- */
const TEXT = 'ខេត្តកណ្ដាលនៅជុំវិញរាជធានីភ្នំពេញ។ ទីរួមខេត្តកណ្តាលគឺក្រុងតាខ្មៅ។';
const kandal = words[PICK[0]];
function search(typed) {
  const q = kandal[typed];
  [...$('typed').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.v === typed));
  const at = TEXT.indexOf(q), exact = [{ start: at, end: at + q.length }], sound = findMatches(TEXT, q);
  $('exact').innerHTML = highlight(TEXT, exact);
  $('sound').innerHTML = highlight(TEXT, sound);
  $('exact-n').textContent = `${exact.length} of 2 found`;
  $('sound-n').textContent = `${sound.length} of 2 found`;
}
[...$('typed').children].forEach(b => b.addEventListener('click', () => search(b.dataset.v)));
search('da');

/* ---------- 3. How often ---------- */
const sorted = [...words].sort((a, b) => Math.min(b.countDa, b.countTa) / (b.countDa + b.countTa) - Math.min(a.countDa, a.countTa) / (a.countDa + a.countTa));
$('counts').innerHTML = sorted.map(w => {
  const all = w.countDa + w.countTa;
  return `<div class="split"><span><b lang="km">${w.da}</b> ${w.meaning}</span><div class="split-bar" title="${n(w.countDa)} with ដ, ${n(w.countTa)} with ត"><i class="da" style="width:${100 * w.countDa / all}%"></i><i class="ta" style="width:${100 * w.countTa / all}%"></i></div><small>${n(w.countDa)} / ${n(w.countTa)}</small></div>`;
}).join('');
$('bases').innerHTML = bases.map(b => `<tr><td lang="km">${b.base}</td><td lang="km">${b.base}្ដ</td><td class="n">${n(b.da)}</td><td class="n">${n(b.ta)}</td><td class="n">${pct(b.da, b.da + b.ta)}%</td></tr>`).join('');
