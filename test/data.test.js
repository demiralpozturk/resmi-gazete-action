import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dayUrl, dedupeById, loadItems, normalizeBaseUrl, resolveCategories } from '../src/data.js';
import { BASE, dataRoutes, fixture, mockFetch, noSleep } from './helpers.js';

describe('dedupe', () => {
  it('keeps the first occurrence of each id', () => {
    const a = { id: '1', baslik: 'a' };
    const b = { id: '2', baslik: 'b' };
    assert.deepEqual(dedupeById([a, b, { ...a, baslik: 'again' }]), [a, b]);
  });

  it('dedupes items without id by date, url and title', () => {
    const x = { tarih: '2026-11-30', url: 'u', baslik: 't' };
    assert.equal(dedupeById([x, { ...x }]).length, 1);
  });
});

describe('urls', () => {
  it('builds day file URLs', () => {
    assert.equal(dayUrl(BASE, '2026-11-03'), `${BASE}data/2026/11/03.json`);
  });

  it('adds a trailing slash to the base URL', () => {
    assert.equal(normalizeBaseUrl('https://x.test/rg'), 'https://x.test/rg/');
    assert.throws(() => normalizeBaseUrl('ftp://x.test/'));
  });
});

describe('loadItems', () => {
  it('loads the date plus lookback days, newest first', async () => {
    const fetchImpl = mockFetch(dataRoutes());
    const r = await loadItems({ baseUrl: BASE, date: '2026-11-30', lookbackDays: 2, http: { fetchImpl } });
    assert.equal(r.endDate, '2026-11-30');
    assert.equal(r.startDate, '2026-11-28');
    assert.equal(r.items.length, 7 + 5 + 3);
    assert.equal(r.items[0].tarih, '2026-11-30');
    assert.equal(r.items.at(-1).id, '20261128M1-1', 'repeated issue sorts after the main issue');
  });

  it('marks days without data as not found instead of failing', async () => {
    const fetchImpl = mockFetch(dataRoutes());
    const r = await loadItems({ baseUrl: BASE, date: '2026-12-01', lookbackDays: 1, http: { fetchImpl } });
    assert.deepEqual(
      r.days.map((d) => [d.date, d.found]),
      [
        ['2026-12-01', false],
        ['2026-11-30', true],
      ],
    );
    assert.equal(r.items.length, 7);
  });

  it('resolves "latest" via latest.json without fetching that day twice', async () => {
    const fetchImpl = mockFetch(dataRoutes());
    const r = await loadItems({ baseUrl: BASE, date: 'latest', lookbackDays: 1, http: { fetchImpl } });
    assert.equal(r.endDate, '2026-11-30');
    assert.deepEqual(
      fetchImpl.calls.map((c) => c.url),
      [`${BASE}data/latest.json`, `${BASE}data/2026/11/29.json`],
    );
  });

  it('removes duplicate items across days', async () => {
    const day = fixture('2026-11-29.json');
    const routes = dataRoutes();
    routes[`${BASE}data/2026/11/30.json`] = { ...day, tarih: '2026-11-30' };
    const fetchImpl = mockFetch(routes);
    const r = await loadItems({ baseUrl: BASE, date: '2026-11-30', lookbackDays: 1, http: { fetchImpl } });
    assert.equal(r.items.length, 5);
  });

  it('rejects unexpected JSON shapes', async () => {
    const fetchImpl = mockFetch({ [`${BASE}data/2026/11/30.json`]: { hello: 'world' } });
    await assert.rejects(
      loadItems({ baseUrl: BASE, date: '2026-11-30', http: { fetchImpl, sleep: noSleep } }),
      /Unexpected data format/,
    );
  });
});

describe('resolveCategories', () => {
  const catalog = fixture('kategoriler.json');

  it('accepts slugs and names, case and diacritics insensitive', () => {
    const r = resolveCategories(['gumruk', 'İthalat / İhracat', 'VERGI', 'Gümrük'], catalog);
    assert.deepEqual(r.slugs, ['gumruk', 'dis-ticaret', 'vergi']);
    assert.deepEqual(r.unknown, []);
  });

  it('reports unknown categories', () => {
    assert.deepEqual(resolveCategories(['customs'], catalog).unknown, ['customs']);
  });
});
