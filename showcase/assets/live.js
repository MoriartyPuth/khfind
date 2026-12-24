// A live search box: <div class="live" data-query="…" data-text="…" [data-toggle] [data-tries="word: note|word: note"]></div>
// Runs the real library on the page. data-toggle adds a switch for known spellings,
// data-tries adds buttons with words to try.
// scripts/build-site.mjs puts the built library next to the demo.
import { findMatches, highlight } from '../demo/khmer-fuzzy.js';

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

for (const box of document.querySelectorAll('.live')) {
  const { query, text, toggle, tries } = box.dataset;
  const words = (tries ?? '').split('|').filter(Boolean).map(t => t.split(': '));
  box.innerHTML = `<div class="in">
      <label>Search for<input type="search" value="${esc(query)}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      ${words.length ? `<div class="words">${words.map(([w, note]) => `<button type="button" data-word="${esc(w)}"><b>${esc(w)}</b> ${esc(note)}</button>`).join('')}</div>` : ''}
      <label>In this text<textarea rows="2" lang="km" spellcheck="false">${esc(text)}</textarea></label>
      ${toggle === undefined ? '' : '<label class="switch"><input type="checkbox" checked> Use known spellings</label>'}
    </div>
    <div class="out"><p class="shown" lang="km"></p><p class="count" role="status"></p></div>`;
  const [q, area, known] = ['[type=search]', 'textarea', '[type=checkbox]'].map(s => box.querySelector(s));
  const run = () => {
    const word = q.value.trim();
    for (const b of box.querySelectorAll('[data-word]')) b.setAttribute('aria-pressed', b.dataset.word === word);
    const hits = word ? findMatches(area.value, word, known && !known.checked ? { knownSpellings: false } : {}) : [];
    box.querySelector('.shown').innerHTML = highlight(area.value, hits);
    box.querySelector('.count').innerHTML = !word ? 'Type a word to find.'
      : !hits.length ? 'Nothing here sounds like that.'
      : hits.length > 8 ? `${hits.length} found`
      : `${hits.length} found: ` + hits.map(h => `<span class="kh" lang="km">${esc(h.text)}</span> ${Math.round((1 - h.score) * 100)}%`).join(', ');
  };
  box.addEventListener('click', e => { const b = e.target.closest('[data-word]'); if (b) { q.value = b.dataset.word; run(); } });
  let wait;
  box.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(run, 120); });
  run();
}
