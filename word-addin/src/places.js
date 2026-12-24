/*
 * Finding a hit again after the document has changed.
 *
 * A "place" is a search hit plus the full text of its paragraph (`paragraph`) and which of
 * the paragraphs with that same text it is (`nth`, from 0), so it can still be found when
 * paragraphs were added or removed above it.
 */

/** Turns search hits into places. */
export function toPlaces(paragraphs, hits) {
  const seen = new Map();
  const nth = paragraphs.map((p) => {
    const n = seen.get(p) ?? 0;
    seen.set(p, n + 1);
    return n;
  });
  return hits.map((h) => ({ ...h, paragraph: paragraphs[h.page], nth: nth[h.page] }));
}

/** The number of the paragraph that holds `place` now, or -1 when its text has changed. */
export function findPlace(paragraphs, place) {
  const { page, start, end, text, paragraph, nth } = place;
  let last = -1;
  for (let i = 0, n = 0; i < paragraphs.length; i++) {
    if (paragraphs[i] !== paragraph) continue;
    last = i;
    if (n++ === nth) return i;
  }
  if (last >= 0) return last;
  // The paragraph itself was edited, but not up to this word.
  return paragraphs[page]?.slice(start, end) === text ? page : -1;
}

/** Which occurrence (0-based) of `needle` in `text` starts at `start`, counting as Word does. */
export function occurrenceIndex(text, needle, start) {
  let k = 0;
  for (let i = text.indexOf(needle); i !== -1 && i < start; i = text.indexOf(needle, i + needle.length)) k++;
  return k;
}

/** `places` with `more` added, each place once. */
export function addPlaces(places, more) {
  const key = (p) => `${p.page},${p.start},${p.end},${p.paragraph}`;
  return [...new Map([...places, ...more].map((p) => [key(p), p])).values()];
}
