/**
 * khmer-fuzzy reader proxy.
 *
 * Browsers can't fetch other websites from a page (CORS), so the demo asks this Worker
 * to fetch an article or file for it:  GET /fetch?url=https://example.com/article
 *
 * It only serves the origins listed in ALLOWED_ORIGINS, only fetches public http(s)
 * URLs, and caps each response's size and time, so it can't be used as an open proxy.
 * It keeps no logs of its own and stores nothing.
 */

const MAX_BYTES = 15 * 1024 * 1024; // 15 MB
const TIMEOUT_MS = 15_000;

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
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

/** Refuse anything that isn't a public web address. */
function checkTarget(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return 'That is not a valid URL.';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'Only http and https links can be imported.';
  if (url.username || url.password) return 'Links with a username or password are not allowed.';
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) ||
    /^\d+$/.test(host) || // integer-encoded IPv4
    host.includes(':') // IPv6 literals
  ) {
    return 'Local and private network addresses are not allowed.';
  }
  return null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = allowedOrigins(env);
    const okOrigin = allowed.includes(origin) ? origin : '';

    if (request.method === 'OPTIONS') {
      return okOrigin ? new Response(null, { status: 204, headers: cors(okOrigin) }) : fail(403, 'Origin not allowed.');
    }
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/' || pathname === '/health') {
      return new Response('khmer-fuzzy reader proxy is running.\n', { headers: { 'Content-Type': 'text/plain' } });
    }
    if (pathname !== '/fetch') return fail(404, 'Not found.', okOrigin);
    if (request.method !== 'GET') return fail(405, 'Only GET is supported.', okOrigin);
    if (!okOrigin) return fail(403, 'This proxy only serves the khmer-fuzzy demo.');

    const target = searchParams.get('url') || '';
    const problem = checkTarget(target);
    if (problem) return fail(400, problem, okOrigin);

    let upstream;
    try {
      upstream = await fetch(target, {
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; khmer-fuzzy-reader/1.0)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
          'Accept-Language': 'km,en;q=0.8',
        },
      });
    } catch (err) {
      const timedOut = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return fail(504, timedOut ? 'The site took too long to answer.' : 'Could not reach that site.', okOrigin);
    }

    // Redirects must also land on a public address.
    const finalProblem = checkTarget(upstream.url || target);
    if (finalProblem) return fail(400, finalProblem, okOrigin);
    if (!upstream.ok) return fail(502, `The site answered with error ${upstream.status}.`, okOrigin);

    const declared = Number(upstream.headers.get('Content-Length') || 0);
    if (declared > MAX_BYTES) return fail(413, 'That file is larger than 15 MB.', okOrigin);

    // Read with a hard cap, in case Content-Length is missing or wrong.
    const reader = upstream.body?.getReader();
    const chunks = [];
    let total = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BYTES) {
          await reader.cancel();
          return fail(413, 'That file is larger than 15 MB.', okOrigin);
        }
        chunks.push(value);
      }
    }
    const body = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      body.set(c, offset);
      offset += c.byteLength;
    }

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': upstream.headers.get('Content-Type') || 'application/octet-stream',
        'X-Final-Url': upstream.url || target,
        'Cache-Control': 'public, max-age=600',
        ...cors(okOrigin),
      },
    });
  },
};
