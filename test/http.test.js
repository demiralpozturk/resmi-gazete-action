import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { loadItems } from '../src/data.js';
import { fetchWithRetry, getJson, HttpError } from '../src/http.js';
import { fixture, noSleep, startServer } from './helpers.js';

describe('network errors (local fixture server)', () => {
  let server;
  before(async () => {
    server = await startServer((req, res, hits) => {
      if (req.url === '/rg/data/2026/11/30.json') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(fixture('2026-11-30.json')));
      } else if (req.url === '/flaky.json') {
        if (hits[req.url] < 3) {
          res.writeHead(502);
          res.end('bad gateway');
        } else {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end('{"ok":true}');
        }
      } else if (req.url === '/down.json') {
        res.writeHead(503);
        res.end('unavailable');
      } else if (req.url === '/broken.json') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"maddeler": [');
      } else if (req.url === '/forbidden.json') {
        res.writeHead(403);
        res.end('no');
      } else if (req.url === '/limited.json') {
        if (hits[req.url] === 1) {
          res.writeHead(429, { 'retry-after': '0' });
          res.end('slow down');
        } else {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end('{"ok":true}');
        }
      } else if (req.url === '/slow.json') {
        setTimeout(() => {
          res.writeHead(200);
          res.end('{}');
        }, 500);
      } else {
        res.writeHead(404);
        res.end('not found');
      }
    });
  });
  after(() => server.close());

  const fast = { sleep: noSleep, retryDelayMs: 1 };

  it('loads a day file over HTTP', async () => {
    const r = await loadItems({ baseUrl: `${server.url}/rg/`, date: '2026-11-30', http: fast });
    assert.equal(r.items.length, 7);
  });

  it('treats 404 as "no data for that day"', async () => {
    assert.equal(await getJson(`${server.url}/missing.json`, fast), null);
    const r = await loadItems({ baseUrl: `${server.url}/rg/`, date: '2026-11-29', http: fast });
    assert.equal(r.days[0].found, false);
    assert.equal(r.items.length, 0);
  });

  it('retries 5xx responses and then succeeds', async () => {
    assert.deepEqual(await getJson(`${server.url}/flaky.json`, fast), { ok: true });
    assert.equal(server.hits['/flaky.json'], 3);
  });

  it('honours 429 Retry-After and then succeeds', async () => {
    assert.deepEqual(await getJson(`${server.url}/limited.json`, fast), { ok: true });
  });

  it('gives up after the configured retries', async () => {
    await assert.rejects(getJson(`${server.url}/down.json`, { ...fast, retries: 1 }), (err) => {
      assert.ok(err instanceof HttpError);
      assert.equal(err.status, 503);
      assert.match(err.message, /HTTP 503/);
      return true;
    });
    assert.equal(server.hits['/down.json'], 2);
  });

  it('fails on non-retryable status codes without retrying', async () => {
    await assert.rejects(getJson(`${server.url}/forbidden.json`, fast), /HTTP 403/);
    assert.equal(server.hits['/forbidden.json'], 1);
  });

  it('reports invalid JSON', async () => {
    await assert.rejects(getJson(`${server.url}/broken.json`, fast), /invalid JSON/);
  });

  it('times out slow responses', async () => {
    await assert.rejects(getJson(`${server.url}/slow.json`, { ...fast, retries: 0, timeoutMs: 50 }), /timed out/);
  });

  it('reports connection failures without leaking the URL', async () => {
    const closed = await startServer(() => {});
    const secretUrl = `${closed.url}/hooks/SECRET-TOKEN`;
    await closed.close();
    await assert.rejects(fetchWithRetry(secretUrl, {}, { ...fast, retries: 1, label: 'Slack webhook' }), (err) => {
      assert.match(err.message, /^Slack webhook failed: network error$/);
      assert.ok(!err.message.includes('SECRET-TOKEN'));
      return true;
    });
  });
});
