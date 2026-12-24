/**
 * The khfind site. Cloudflare serves the pages in ../site itself; this code only gets the
 * addresses that aren't a page.
 *
 * Browsers can't fetch other websites from a page (CORS), so the search tool asks this
 * Worker to fetch an article for it:  GET /fetch?url=https://example.com/article
 *
 * What keeps it from being used as an open proxy:
 * - Browsers may only call it from this site, or from the ones in ALLOWED_ORIGINS (for local
 *   work). Other programs can fake that, so each visitor also gets a limited number of
 *   imports a minute (LIMITER).
 * - It only visits ordinary public site names, and checks every redirect before following it.
 * - It only passes on text pages, with a cap on size and time.
 * It keeps no logs of its own and stores nothing.
 */

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB of text is far more than any article
const TIMEOUT_MS = 15_000; // for the whole import, redirects and download included
const MAX_REDIRECTS = 5;
const MAX_URL = 4000; // Khmer addresses are long: each letter takes nine characters

/** A problem to show the visitor. */
class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Whether one of this site's own pages is asking. Browsers send no Origin for that. */
function fromThisSite(request) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site) return site === 'same-origin';
  try { // browsers from before 2023
    return new URL(request.headers.get('Referer')).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Expose-Headers': 'Content-Type, X-Final-Url',
    Vary: 'Origin',
  };
}

function fail(status, message, origin) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...(origin ? cors(origin) : {}) },
  });
}

// Endings that only exist inside private networks, or never lead to a site.
const PRIVATE_ENDINGS = /\.(localhost|local|localdomain|internal|intranet|private|corp|home|lan|arpa|test|invalid|onion)$/;

/** The address as a URL, or an error if it isn't an ordinary public web address. */
function checkTarget(raw, ownHost, base) {
  let url;
  try {
    url = new URL(raw, base);
  } catch {
    throw new Refused(400, 'That is not a valid URL.');
  }
  if (url.href.length > MAX_URL) throw new Refused(400, 'That link is too long.');
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Refused(400, 'Only http and https links can be imported.');
  if (url.username || url.password) throw new Refused(400, 'Links with a username or password are not allowed.');
  if (url.port) throw new Refused(400, 'Links with a port number are not allowed.');
  // "localhost." with a dot at the end is the same place as "localhost".
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');
  // URL has already turned every way of writing an IPv4 address (hex, a single number…) into
  // 1.2.3.4. News sites have names, so all raw addresses are refused, not only the private ones.
  if (host.startsWith('[') || /(^|\.)\d+$/.test(host)) throw new Refused(400, 'Use the site\'s name, not a numeric address.');
  if (!host.includes('.') || PRIVATE_ENDINGS.test(host)) throw new Refused(400, 'Local and private network addresses are not allowed.');
  if (host === ownHost) throw new Refused(400, 'This site can\'t import itself.');
  url.hash = '';
  return url;
}

/** Who is asking. An IPv6 visitor owns a whole /64 block, so the block counts as one visitor. */
function visitorKey(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::').map((part) => part.split(':').filter(Boolean));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':');
}

/** Follows redirects one at a time, so that none is visited before it has been checked. */
async function visit(raw, ownHost, signal) {
  let url = checkTarget(raw, ownHost);
  for (let hop = 0; ; hop++) {
    const res = await fetch(url.href, {
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; khfind-reader/1.0)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
        'Accept-Language': 'km,en;q=0.8',
      },
    });
    const next = [301, 302, 303, 307, 308].includes(res.status) && res.headers.get('Location');
    if (!next) return { res, url };
    drop(res);
    if (hop >= MAX_REDIRECTS) throw new Refused(502, 'That link redirects too many times.');
    url = checkTarget(next, ownHost, url);
  }
}

/** Stop downloading a response that won't be used. */
function drop(res) {
  res.body?.cancel().catch(() => {});
}

function checkType(type) {
  const kind = type.split(';')[0].trim().toLowerCase();
  if (!kind || /^text\/(html|plain|markdown|xml)$|^application\/(xhtml\+xml|xml)$/.test(kind)) return;
  if (kind.includes('pdf')) throw new Refused(415, 'PDF files can\'t be imported. Link to the web page instead.');
  if (kind.startsWith('image/')) throw new Refused(415, 'That link is a picture. Link to the web page instead.');
  throw new Refused(415, 'That link is a file, not a web page. Download it and open it under Files instead.');
}

/** The whole body, giving up as soon as it is too large. */
async function readBody(res) {
  const tooLarge = () => new Refused(413, 'That page is larger than 5 MB.');
  if (Number(res.headers.get('Content-Length') || 0) > MAX_BYTES) throw tooLarge();
  // The length can be missing or wrong, so count as well.
  const chunks = [];
  let total = 0;
  const reader = res.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(value);
  }
  return new Blob(chunks);
}

async function importPage(target, ownHost) {
  const { res, url } = await visit(target, ownHost, AbortSignal.timeout(TIMEOUT_MS));
  try {
    if (!res.ok) throw new Refused(502, `The site answered with error ${res.status}.`);
    const type = res.headers.get('Content-Type') || '';
    checkType(type);
    return { body: await readBody(res), type: type || 'text/plain', url };
  } catch (err) {
    if (!res.body?.locked) drop(res);
    throw err;
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const okOrigin = allowedOrigins(env).includes(origin) ? origin : '';

    if (request.method === 'OPTIONS') {
      return okOrigin ? new Response(null, { status: 204, headers: cors(okOrigin) }) : fail(403, 'Origin not allowed.');
    }
    const { pathname, searchParams, hostname } = new URL(request.url);
    if (pathname !== '/fetch') return env.ASSETS ? env.ASSETS.fetch(request) : fail(404, 'Not found.', okOrigin); // the 404 page
    if (request.method !== 'GET') return fail(405, 'Only GET is supported.', okOrigin);
    if (!okOrigin && !fromThisSite(request)) return fail(403, 'Only the khfind site can import pages here.');

    try {
      // Without the limiter this would be open to abuse, so a missing one stops it.
      if (!env.LIMITER) throw new Refused(500, 'The reader service is not set up correctly.');
      if (!(await env.LIMITER.limit({ key: visitorKey(request) })).success) {
        throw new Refused(429, 'Too many imports in a short time. Wait a minute and try again.');
      }
      const { body, type, url } = await importPage(searchParams.get('url') || '', hostname);
      return new Response(body, {
        headers: {
          'Content-Type': type,
          'X-Final-Url': url.href,
          'Cache-Control': 'private, max-age=600',
          // Someone else's page: if it is ever opened directly, it must not run as part of this site.
          'Content-Security-Policy': "sandbox; default-src 'none'",
          'X-Content-Type-Options': 'nosniff',
          ...(okOrigin ? cors(okOrigin) : {}),
        },
      });
    } catch (err) {
      if (err instanceof Refused) return fail(err.status, err.message, okOrigin);
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      return fail(504, timedOut ? 'The site took too long to answer.' : 'Could not reach that site.', okOrigin);
    }
  },
};
