/*
 * The search bar itself. It is a page of the extension shown in a frame, so the web page being
 * searched can't see what is typed here. It tells find.js, in that page, what to do.
 */
(async () => {
  const input = document.querySelector('input');
  const count = document.querySelector('output');
  const note = document.querySelector('p');
  const button = (name) => document.querySelector(`[data-do="${name}"]`);

  const tab = await chrome.tabs.getCurrent();
  const tell = (what, more) => chrome.tabs.sendMessage(tab.id, { type: 'bar', what, ...more }).catch(() => {});
  let searched = '';
  let typing;

  function search() {
    clearTimeout(typing);
    searched = input.value.trim();
    tell('search', { query: searched });
  }

  // Every open bar hears every message: take only those from the page this one is in.
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id || sender.tab?.id !== tab.id || message?.type !== 'page') return;
    if (message.what === 'open') {
      if (message.query) input.value = message.query;
      input.focus();
      input.select();
      search();
    } else if (message.what === 'state') {
      count.textContent = message.count;
      note.textContent = message.note;
      button('previous').disabled = button('next').disabled = !message.found;
      tell('height', { height: document.body.offsetHeight });
    }
  });

  input.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(search, 150); });
  document.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); clearTimeout(typing); tell('close'); }
    if (e.key === 'Enter' && e.target === input) {
      e.preventDefault();
      if (input.value.trim() !== searched) search(); else tell(e.shiftKey ? 'previous' : 'next');
    }
  });
  document.addEventListener('click', (e) => {
    const what = e.target.closest('button')?.dataset.do;
    if (what) tell(what);
  });
  tell('ready');
})();
