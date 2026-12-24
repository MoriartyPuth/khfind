// The examples in the home page's figure. `marks` is the library's real output with default settings;
// tests/showcase.test.ts fails if the library stops giving exactly this.
Overview.layouts['search'] = (ex, { esc }) => {
  const exact = ex.text.toLowerCase().split(ex.query.toLowerCase()).length - 1;
  let text = '', at = 0;
  ex.marks.forEach((m, k) => {
    text += esc(ex.text.slice(at, m.start)) + `<span class="mk" data-k="${k}" style="--k:${k};--c:var(--accent)">${esc(ex.text.slice(m.start, m.end))}</span>`;
    at = m.end;
  });
  text += esc(ex.text.slice(at));
  const rows = ex.marks.map((m, k) => `<div class="row" data-k="${k}" style="--k:${k};--c:var(--accent)"><b>${k + 1}</b><span class="nm" lang="km">${esc(ex.text.slice(m.start, m.end))}</span><span class="num">${m.start}–${m.end}</span><span class="num">${Math.round((1 - m.score) * 100)}%</span></div>`).join('');
  return {
    body: `<div class="ask"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>${esc(ex.query)}</span></div>
      <div class="reads"><p lang="km">${text}</p><small>${esc(ex.gloss)}</small></div>
      <div class="gets"><p class="versus"><span>exact search: <b>${exact}</b> found</span><span class="us">by sound: <b>${ex.marks.length}</b> found</span></p>
      <div class="row head"><span></span><span>found</span><span class="num">position</span><span class="num">match</span></div>${rows}</div>`,
    thumb: `<span lang="km">${esc(ex.query.split(',')[0])}${ex.query.includes(',') ? ' …' : ''}</span>`,
  };
};

Overview.start([
  {
    tab: "Misspelled", title: "A place name, typed the way it sounds", layout: 'search',
    query: "pnom pen",
    text: "ប្រជាពលរដ្ឋជាច្រើនមកពីខេត្តកំពង់ចាម ព្រៃវែង និងតាកែវ បានធ្វើដំណើរមករាជធានីភ្នំពេញ។",
    gloss: "Many people came from Kampong Cham, Prey Veng and Takeo to the capital, Phnom Penh.",
    marks: [{start: 74, end: 81, score: 0}],
  },
  {
    tab: "Several", title: "Several places in one search", layout: 'search',
    query: "takeo, prey veng, kompong cham",
    text: "ប្រជាពលរដ្ឋជាច្រើនមកពីខេត្តកំពង់ចាម ព្រៃវែង និងតាកែវ បានធ្វើដំណើរមករាជធានីភ្នំពេញ។",
    gloss: "Commas separate the words. The same sentence, three places.",
    marks: [{start: 27, end: 35, score: 0},{start: 36, end: 43, score: 0},{start: 47, end: 52, score: 0}],
  },
  {
    tab: "No spaces", title: "A word with no space in front of it", layout: 'search',
    query: "makara",
    text: "ពិធីបុណ្យនឹងធ្វើនៅថ្ងៃទី៧ ខែមករា ឆ្នាំ២០២៧ នៅខេត្តសៀមរាប។",
    gloss: "\"The festival will be held on 7 January 2027 in Siem Reap.\" The month is written joined to the word before it.",
    marks: [{start: 28, end: 32, score: 0}],
  },
  {
    tab: "Same sound", title: "Two words that sound the same", layout: 'search',
    query: "angkor",
    text: "យើងទៅលេងប្រាសាទអង្គរវត្ត ហើយទិញអង្ករនៅផ្សារ។",
    gloss: "\"We visited Angkor Wat, and bought rice at the market.\" Angkor scores higher than អង្ករ, rice.",
    marks: [{start: 15, end: 20, score: 0},{start: 31, end: 36, score: 0.0525}],
  },
  {
    tab: "Hidden marks", title: "Pasted text with invisible characters", layout: 'search',
    query: "កោះកុង",
    text: "ខ្ញុំ\u200Bទៅ\u200Bភ្នំ\u200Bពេញ ហើយទៅក\u17C1\u17B6\u200Bះ\u200Bកុង",
    gloss: "\"I go to Phnom Penh, then Koh Kong.\" Invisible spaces and a vowel typed in two pieces hide the name from exact search.",
    marks: [{start: 23, end: 32, score: 0}],
  },
]);
