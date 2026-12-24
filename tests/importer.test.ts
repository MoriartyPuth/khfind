/// <reference lib="dom" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-ignore -- the Worker is plain JavaScript
import worker from '../worker/src/index.js';

const SITE = 'https://demo.example.com';
let used: string[];
const env = (success = true) => ({
  ALLOWED_ORIGINS: SITE,
  LIMITER: { limit: async ({ key }: { key: string }) => (used.push(key), { success }) },
});

/** Stands in for the internet. */
let pages: Record<string, () => Response | Promise<Response>>;
let visited: string[];
const page = (body: BodyInit, type = 'text/html; charset=utf-8') => () => new Response(body, { headers: { 'Content-Type': type } });
const redirect = (to: string, status = 302) => () => new Response(null, { status, headers: { Location: to } });

const ask = (url: string, { headers = {}, e = env() as object }: { headers?: Record<string, string>; e?: object } = {}): Promise<Response> =>
  worker.fetch(new Request(`https://reader.example.com/fetch?url=${encodeURIComponent(url)}`, { headers: { Origin: SITE, ...headers } }), e);

beforeEach(() => {
  used = [];
  visited = [];
  pages = { 'https://news.com/a': page('<p>ភ្នំពេញ</p>') };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    visited.push(url);
    const found = pages[url];
    if (!found) throw new TypeError('no such site');
    if (init.redirect !== 'manual') throw new Error('redirects must be checked one at a time');
    return found();
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('web link importer', () => {
  it('returns a page, marked so that it cannot run as part of this site', async () => {
    const res = await ask('https://news.com/a#part');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<p>ភ្នំពេញ</p>');
    expect(res.headers.get('X-Final-Url')).toBe('https://news.com/a');
    expect(res.headers.get('Content-Security-Policy')).toContain('sandbox');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
  });

  it.each([
    'http://localhost/', 'http://localhost./', 'http://LOCALHOST../', 'http://a.localhost/', 'http://printer.local/',
    'http://metadata.google.internal/', 'http://metadata.google.internal./', 'http://router.lan/', 'http://intranet/',
    'http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://0x7f000001/', 'http://0177.0.0.1/', 'http://127.0.0.1./',
    'http://１２７.0.0.1/', 'http://10.0.0.1/', 'http://100.64.1.1/', 'http://169.254.169.254/latest/meta-data/', 'http://198.18.0.1/', 'http://8.8.8.8/',
    'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[fd00::1]/',
    'https://news.com:8443/a', 'https://user:pw@news.com/a', 'https://reader.example.com/fetch', 'https://reader.example.com./',
    'ftp://news.com/a', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi', '', 'news',
    `https://news.com/${'a'.repeat(5000)}`,
  ])('refuses %s without visiting it', async (url) => {
    const res = await ask(url);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBeTruthy();
    expect(visited).toEqual([]);
  });

  it('accepts ordinary addresses that only look unusual', async () => {
    for (const url of ['https://news.com:443/a', 'https://km.wikipedia.org/wiki/%E1%9E%97', 'https://24h.com.kh/', 'https://localhost.news.com/', 'https://local.com.kh/']) {
      pages[new URL(url).href] = page('ok');
      expect((await ask(url)).status, url).toBe(200);
    }
  });

  it('follows redirects, including relative ones', async () => {
    pages['http://news.com/old'] = redirect('https://news.com/old', 301);
    pages['https://news.com/old'] = redirect('/a', 308);
    const res = await ask('http://news.com/old');
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Final-Url')).toBe('https://news.com/a');
  });

  it.each(['http://127.0.0.1/', 'http://localhost./', '//169.254.169.254/x', 'file:///etc/passwd'])('never visits a redirect to %s', async (to) => {
    pages['https://news.com/trick'] = redirect(to);
    expect((await ask('https://news.com/trick')).status).toBe(400);
    expect(visited).toEqual(['https://news.com/trick']);
  });

  it('gives up on endless redirects', async () => {
    pages['https://news.com/loop'] = redirect('/loop');
    expect((await ask('https://news.com/loop')).status).toBe(502);
    expect(visited).toHaveLength(6);
  });

  it('answers properly when a site stalls or breaks off halfway', async () => {
    for (const [name, message] of [['TimeoutError', 'too long'], ['TypeError', 'Could not reach']] as const) {
      pages['https://news.com/stall'] = () => {
        let sent = false;
        return new Response(new ReadableStream({
          pull(c) {
            if (sent) c.error(new DOMException('stopped', name));
            else c.enqueue(new TextEncoder().encode('<p>'));
            sent = true;
          },
        }), { headers: { 'Content-Type': 'text/html' } });
      };
      const res = await ask('https://news.com/stall');
      expect(res.status).toBe(504);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
      expect((await res.json()).error).toContain(message);
    }
  });

  it('only passes on text pages', async () => {
    for (const [type, message] of [['image/png', 'picture'], ['application/pdf', 'PDF'], ['video/mp4', 'under Files'], ['application/zip', 'under Files'], ['text/javascript', 'under Files']] as const) {
      pages['https://news.com/file'] = page('x', type);
      const res = await ask('https://news.com/file');
      expect(res.status, type).toBe(415);
      expect((await res.json()).error).toContain(message);
    }
  });

  it('stops at 5 MB, whether or not the site says how large the page is', async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    pages['https://news.com/big'] = () => new Response(new ReadableStream({ pull(c) { sent++; c.enqueue(chunk); } }), { headers: { 'Content-Type': 'text/html' } });
    expect((await ask('https://news.com/big')).status).toBe(413);
    expect(sent).toBeLessThan(10);
    pages['https://news.com/big'] = () => new Response('x', { headers: { 'Content-Type': 'text/html', 'Content-Length': '99999999' } });
    expect((await ask('https://news.com/big')).status).toBe(413);
  });

  it('limits each visitor, and stops when the limiter is missing', async () => {
    const res = await ask('https://news.com/a', { e: env(false) });
    expect(res.status).toBe(429);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect((await ask('https://news.com/a', { e: { ALLOWED_ORIGINS: SITE } })).status).toBe(500);
    expect(visited).toEqual([]);
  });

  it('counts one IPv6 network as one visitor', async () => {
    for (const ip of ['203.0.113.7', '2001:db8:1:2:aaaa::1', '2001:0db8:0001:0002:bbbb:1:2:3', '2001:db8::5']) await ask('https://news.com/a', { headers: { 'CF-Connecting-IP': ip } });
    expect(used).toEqual(['203.0.113.7', '2001:db8:1:2', '2001:db8:1:2', '2001:db8:0:0']);
  });

  it('serves the pages of its own site, which send no Origin', async () => {
    const own = async (headers: Record<string, string>) => (await ask('https://news.com/a', { headers: { Origin: '', ...headers }, e: { LIMITER: env(true).LIMITER } })).status;
    expect(await own({ 'Sec-Fetch-Site': 'same-origin' })).toBe(200);
    expect(await own({ Referer: 'https://reader.example.com/demo/' })).toBe(200);
    visited.length = 0;
    expect(await own({ 'Sec-Fetch-Site': 'cross-site', Referer: 'https://reader.example.com/demo/' })).toBe(403);
    expect(await own({ 'Sec-Fetch-Site': 'same-site' })).toBe(403);
    expect(await own({ 'Sec-Fetch-Site': 'none' })).toBe(403);
    expect(await own({ Referer: 'https://evil.com/' })).toBe(403);
    expect(await own({})).toBe(403);
    expect(visited).toEqual([]);
  });

  it('serves only the listed sites', async () => {
    const res = await ask('https://news.com/a', { headers: { Origin: 'https://evil.com' } });
    expect(res.status).toBe(403);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(visited).toEqual([]);
  });
});
