// The home page's overview: the install box and the figure.
// Overview.start(examples) draws the figure. Each example names a layout; a layout is a function
// that returns the slide's HTML and its thumbnail. Add your own with Overview.layouts['name'] = fn.
window.Overview = (function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const layouts = {};

  // Scrambled text on top, clean text revealed underneath.
  // { before, after, beforeLabel, afterLabel, beforeMono, lang, note (HTML), thumb }
  layouts['before-after'] = ex => {
    const lang = ex.lang ? ` lang="${esc(ex.lang)}"` : '';
    return {
      body: `<div class="out bad"><small>${esc(ex.beforeLabel || 'before')}</small><div class="txt${ex.beforeMono ? ' mono' : ''}">${esc(ex.before)}</div></div>
        <div class="out good"><small>${esc(ex.afterLabel || 'after')}</small><div class="scan"><div class="txt"${lang}>${esc(ex.after)}</div></div></div>
        ${ex.note ? `<div class="reason">${ex.note}</div>` : ''}`,
      thumb: `<span${lang}>${esc(ex.thumb || '')}</span>`,
    };
  };

  // Marks light up in a sentence while their rows appear in a results table.
  // { text, marks: [{start, end, label, score}], labels, call, gloss, lang, empty }
  // start and end count characters the way Python does. labels fixes the colour order.
  layouts['marked-text'] = ex => {
    const chars = Array.from(ex.text), marks = [...ex.marks].sort((a, b) => a.start - b.start);
    const labels = ex.labels || [...new Set(marks.map(m => m.label))];
    const part = (a, b) => esc(chars.slice(a, b).join(''));
    const colour = m => `--c:var(--mark-${labels.indexOf(m.label) % 4 + 1})`;
    const lang = ex.lang ? ` lang="${esc(ex.lang)}"` : '';
    let text = '', at = 0;
    marks.forEach((m, k) => {
      text += part(at, m.start) + `<span class="mk" data-k="${k}" style="--k:${k};${colour(m)}">${part(m.start, m.end)}<sub>${esc(m.label)}</sub></span>`;
      at = m.end;
    });
    text += part(at);
    const rows = marks.map((m, k) => `<div class="row" data-k="${k}" style="--k:${k};${colour(m)}"><b>${esc(m.label)}</b><span class="nm"${lang}>${part(m.start, m.end)}</span><span class="num">${m.start}–${m.end}</span><span class="num">${m.score == null ? '' : m.score.toFixed(2)}</span></div>`).join('');
    return {
      body: `<div class="reads"><p${lang}>${text}</p>${ex.gloss ? `<small>${esc(ex.gloss)}</small>` : ''}</div>
        <div class="gets">${ex.call ? `<code>${esc(ex.call)}</code>` : ''}${rows
          ? `<div class="row head"><span>label</span><span>text</span><span class="num">position</span><span class="num">${marks.some(m => m.score != null) ? 'score' : ''}</span></div>${rows}`
          : `<p class="none">${esc(ex.empty || 'Nothing found in this text.')}</p>`}</div>`,
      thumb: `<i>${marks.map(m => `<u style="${colour(m)};left:${100 * m.start / chars.length}%;width:${100 * (m.end - m.start) / chars.length}%"></u>`).join('')}</i>`,
    };
  };

  function installBox() {
    const box = $('install');
    if (!box) return;
    if (!SITE.install) { box.remove(); return; }
    box.innerHTML = `<b>$</b><code>${esc(SITE.install)}</code><button class="copy" type="button">Copy</button>`;
    const btn = box.querySelector('button');
    btn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(SITE.install); btn.textContent = 'Copied'; }
      catch (e) { btn.textContent = 'Select it'; }
      setTimeout(() => (btn.textContent = 'Copy'), 1400);
    });
  }

  function start(examples) {
    installBox();
    const fig = $('figure'), tabs = $('fig-tabs'), body = $('fig-body'), bar = $('fig-bar'), play = $('fig-play');
    let current = 0;

    // Every slide sits in the same grid cell, so the figure's height never jumps.
    const slides = examples.map((ex, i) => {
      const draw = typeof ex.layout === 'function' ? ex.layout : layouts[ex.layout];
      if (!draw) throw new Error(`Example ${i + 1}: unknown layout "${ex.layout}"`);
      return draw(ex, { esc });
    });
    body.innerHTML = slides.map((s, i) => `<div class="slide" role="tabpanel" id="fig-panel-${i}" aria-labelledby="fig-tab-${i}">${s.body}</div>`).join('');
    tabs.innerHTML = slides.map((s, i) => `<button type="button" role="tab" id="fig-tab-${i}" aria-controls="fig-panel-${i}"><span class="thumb" aria-hidden="true">${s.thumb || ''}</span><span class="name">${esc(examples[i].tab)}</span></button>`).join('');

    const setAuto = on => {
      fig.classList.toggle('auto', on);
      play.textContent = on ? 'pause' : 'play';
      play.setAttribute('aria-label', on ? 'Pause the examples' : 'Play the examples');
    };
    const show = i => {
      current = i;
      $('fig-no').textContent = 'fig. ' + (i + 1);
      $('fig-title').textContent = examples[i].title || examples[i].tab;
      [...tabs.children].forEach((b, n) => { b.setAttribute('aria-selected', n === i); b.tabIndex = n === i ? 0 : -1; });
      [...body.children].forEach((p, n) => p.classList.toggle('on', n === i));
      bar.style.animation = 'none';   // restart the timer: when the bar's animation ends, the next example shows
      void bar.offsetWidth;
      bar.style.animation = '';
    };
    tabs.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) { setAuto(false); show([...tabs.children].indexOf(b)); }
    });
    tabs.addEventListener('keydown', e => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      setAuto(false);
      show((current + step + examples.length) % examples.length);
      tabs.children[current].focus();
    });
    bar.addEventListener('animationend', () => show((current + 1) % examples.length));
    play.addEventListener('click', () => setAuto(!fig.classList.contains('auto')));

    // Anything sharing a data-k inside a slide highlights together.
    const hot = on => e => {
      const n = e.target.closest('[data-k]');
      if (n) n.closest('.slide').querySelectorAll(`[data-k="${n.dataset.k}"]`).forEach(x => x.classList.toggle('hot', on));
    };
    body.addEventListener('mouseover', hot(true));
    body.addEventListener('mouseout', hot(false));

    const still = examples.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches;
    play.hidden = still;
    setAuto(!still);
    show(0);
  }
  return { layouts, start };
})();
