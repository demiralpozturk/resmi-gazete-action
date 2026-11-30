import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

export const BASE = 'https://data.example.test/rg/';

export function fixture(name) {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
}

/** Items of all fixture days, newest first. */
export function fixtureItems() {
  return ['2026-11-30.json', '2026-11-29.json', '2026-11-28.json'].flatMap((f) => fixture(f).maddeler);
}

/**
 * A fetch() stand-in that serves fixtures by URL. Unknown URLs return 404.
 * routes: { [url]: object | { status, body } | (() => Response) }
 */
export function mockFetch(routes = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const href = String(url);
    calls.push({ url: href, init });
    const route = routes[href];
    if (typeof route === 'function') return route(init);
    if (route === undefined) return new Response('not found', { status: 404 });
    if (route && typeof route === 'object' && 'status' in route) {
      const noBody = [204, 205, 304].includes(route.status);
      const json = typeof route.body === 'string' ? route.body : JSON.stringify(route.body ?? {});
      const body = noBody ? null : json;
      return new Response(body, { status: route.status, headers: route.headers });
    }
    return new Response(JSON.stringify(route), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  fn.calls = calls;
  return fn;
}

export const dataRoutes = () => ({
  [`${BASE}data/2026/11/30.json`]: fixture('2026-11-30.json'),
  [`${BASE}data/2026/11/29.json`]: fixture('2026-11-29.json'),
  [`${BASE}data/2026/11/28.json`]: fixture('2026-11-28.json'),
  [`${BASE}data/latest.json`]: fixture('2026-11-30.json'),
  [`${BASE}data/kategoriler.json`]: fixture('kategoriler.json'),
});

/** Starts a local HTTP server; handler(req, res, hits) where hits counts requests per path. */
export async function startServer(handler) {
  const hits = {};
  const server = createServer((req, res) => {
    hits[req.url] = (hits[req.url] ?? 0) + 1;
    handler(req, res, hits);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    hits,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export const noSleep = async () => {};
