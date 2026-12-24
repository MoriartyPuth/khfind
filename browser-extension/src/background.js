/*
 * Opens the search bar on the page in front, and does the searching for it. Searching here and
 * not in the page keeps long pages smooth. The text goes from the page to this file and no
 * further: the extension makes no network requests.
 */
import { DEFAULT_TEXT_THRESHOLD, findMatches, knownSpellingsFor } from './khfind.js';

const TITLE = 'Search this page by sound';

chrome.action.onClicked.addListener(async (tab) => {
  let ok = true;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['find.js'] });
  } catch {
    ok = false; // the browser's own pages, its extension store and PDFs are closed to extensions
  }
  await chrome.action.setBadgeText({ tabId: tab.id, text: ok ? '' : '!' });
  await chrome.action.setTitle({ tabId: tab.id, title: ok ? TITLE : "khfind can't search this page" });
});

// When nothing is close, look once more for words that only sound similar ("masahari" for
// ម៉ាសាហារឹ), and keep the ones about as close as the closest. Same as the search tool.
const SIMILAR_TOLERANCE = 0.2;
const SIMILAR_MARGIN = 0.03;

export function find(text, query) {
  let hits = findMatches(text, query, { threshold: DEFAULT_TEXT_THRESHOLD });
  let similar = false;
  if (!hits.length) {
    const loose = findMatches(text, query, { threshold: SIMILAR_TOLERANCE });
    const best = Math.min(...loose.map((h) => h.score));
    hits = loose.filter((h) => h.score <= best + SIMILAR_MARGIN);
    similar = hits.length > 0;
  }
  return { hits: hits.map((h) => [h.start, h.end]).sort((a, b) => a[0] - b[0]), similar, also: knownSpellingsFor(query) };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id === chrome.runtime.id && message?.type === 'find') reply(find(message.text, message.query));
});
