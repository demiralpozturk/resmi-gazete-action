import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createIssues, issueBody, issueTitle, marker, markedIds } from '../src/issues.js';
import { filterItems } from '../src/match.js';
import { fixtureItems, noSleep } from './helpers.js';

const TOKEN = 'ghs_SECRETTOKEN123';
const API = 'https://api.github.test';
const items = filterItems(fixtureItems(), { categories: ['gumruk'], keywords: ['dahilde işleme'] });

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Minimal in-memory GitHub issues API. */
function fakeGitHub({ labels = [], issues = [], failListing } = {}) {
  const state = { labels: new Set(labels), issues: [...issues], calls: [] };
  state.fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    const path = u.pathname.replace('/repos/o/r', '');
    const method = init.method ?? 'GET';
    state.calls.push({ method, path, search: u.search, auth: init.headers?.authorization });
    if (method === 'GET' && path.startsWith('/labels/')) {
      return state.labels.has(decodeURIComponent(path.slice(8))) ? json(200, {}) : json(404, { message: 'Not Found' });
    }
    if (method === 'POST' && path === '/labels') {
      state.labels.add(JSON.parse(init.body).name);
      return json(201, {});
    }
    if (method === 'GET' && path === '/issues') {
      if (failListing) return json(failListing, { message: 'Resource not accessible by integration' });
      const label = u.searchParams.get('labels');
      const page = Number(u.searchParams.get('page'));
      const list = state.issues.filter((i) => !label || i.labels.includes(label));
      return json(200, list.slice((page - 1) * 100, page * 100));
    }
    if (method === 'POST' && path === '/issues') {
      const b = JSON.parse(init.body);
      const number = state.issues.length + 1;
      state.issues.push({ number, title: b.title, body: b.body, labels: b.labels });
      return json(201, { number, html_url: `https://github.test/o/r/issues/${number}` });
    }
    return json(404, { message: 'Not Found' });
  };
  return state;
}

const options = (gh, extra = {}) => ({
  repo: 'o/r',
  token: TOKEN,
  apiUrl: API,
  label: 'resmi-gazete',
  http: { fetchImpl: gh.fetchImpl, sleep: noSleep, retryDelayMs: 1 },
  ...extra,
});

describe('createIssues', () => {
  it('opens one labelled issue per item, oldest first, and creates the label', async () => {
    const gh = fakeGitHub();
    const out = await createIssues(items, options(gh));

    assert.deepEqual(out.skipped, []);
    assert.deepEqual(out.created.map((c) => c.id), ['20261128-1', '20261130-4', '20261130-2']);
    assert.ok(gh.labels.has('resmi-gazete'));
    assert.equal(gh.issues.length, 3);
    assert.deepEqual(gh.issues[0].labels, ['resmi-gazete']);
    assert.match(gh.issues[2].title, /^\[Resmî Gazete 30\.11\.2026\] 2026 Yılı Ekim Ayına Ait Dahilde İşleme/);
    assert.ok(gh.issues[2].body.includes(marker('20261130-2')));
    assert.ok(gh.calls.every((c) => c.auth === `Bearer ${TOKEN}`));
  });

  it('does not open the same item twice across runs', async () => {
    const gh = fakeGitHub();
    await createIssues(items, options(gh));
    const second = await createIssues(items, options(gh));
    assert.deepEqual(second.created, []);
    assert.deepEqual(second.skipped.sort(), ['20261128-1', '20261130-2', '20261130-4']);
    assert.equal(gh.issues.length, 3);
  });

  it('skips items that have a closed issue and only opens new ones', async () => {
    const gh = fakeGitHub({
      labels: ['resmi-gazete'],
      issues: [{ number: 1, state: 'closed', labels: ['resmi-gazete'], body: `old\n${marker('20261130-2')}` }],
    });
    const out = await createIssues(items, options(gh));
    assert.deepEqual(out.skipped, ['20261130-2']);
    assert.equal(out.created.length, 2);
    assert.ok(!gh.calls.some((c) => c.method === 'POST' && c.path === '/labels'), 'label already existed');
  });

  it('reads every page of existing issues', async () => {
    const filler = Array.from({ length: 150 }, (_, i) => ({ number: i + 1, labels: ['resmi-gazete'], body: null }));
    filler[140].body = marker('20261130-4');
    const gh = fakeGitHub({ labels: ['resmi-gazete'], issues: filler });
    const out = await createIssues(items, options(gh));
    assert.deepEqual(out.skipped, ['20261130-4']);
    assert.equal(gh.calls.filter((c) => c.path === '/issues' && c.method === 'GET').length, 2);
  });

  it('dedupes repeated items within one run and respects max-items', async () => {
    const gh = fakeGitHub();
    const out = await createIssues([...items, items[0]], options(gh, { maxItems: 2 }));
    assert.equal(out.created.length, 2);
    assert.equal(out.capped, 1);
    assert.deepEqual(out.created.map((c) => c.id), ['20261130-4', '20261130-2']);
  });

  it('works without a label by scanning all issues', async () => {
    const gh = fakeGitHub({ issues: [{ number: 1, labels: [], body: marker('20261128-1') }] });
    const out = await createIssues(items, options(gh, { label: '' }));
    assert.deepEqual(out.skipped, ['20261128-1']);
    assert.deepEqual(gh.issues[1].labels, []);
  });

  it('explains missing permissions without leaking the token', async () => {
    const gh = fakeGitHub({ labels: ['resmi-gazete'], failListing: 403 });
    await assert.rejects(createIssues(items, options(gh)), (err) => {
      assert.match(err.message, /Listing issues failed with HTTP 403: Resource not accessible by integration/);
      assert.match(err.message, /issues: write/);
      assert.ok(!err.message.includes(TOKEN));
      return true;
    });
  });

  it('requires a repository and a token', async () => {
    await assert.rejects(createIssues(items, { token: TOKEN }), /GITHUB_REPOSITORY/);
    await assert.rejects(createIssues(items, { repo: 'o/r', token: '' }), /github-token/);
  });
});

describe('issue content', () => {
  it('round-trips the hidden marker', () => {
    assert.deepEqual(markedIds(`a ${marker('ilan-20261130-3')} b ${marker('20261130-2')}`), ['ilan-20261130-3', '20261130-2']);
    assert.deepEqual(markedIds(null), []);
  });

  it('builds a body with the item details and the official link', () => {
    const item = items.find((i) => i.id === '20261128-1');
    const body = issueBody(item);
    assert.match(body, /^### Gümrük Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik/);
    assert.match(body, /\| Kurum \| Ticaret Bakanlığı \|/);
    assert.match(body, /\| Tür \| Yönetmelik \(YÖNETMELİKLER\) \|/);
    assert.match(body, /\| Sayı \| 33444 \|/);
    assert.match(body, /\| Eşleşen \| gumruk \|/);
    assert.match(body, /\*\*\[Resmî metni aç \(HTM\)\]\(https:\/\/www\.resmigazete\.gov\.tr\/eskiler\/2026\/11\/20261128-1\.htm\)\*\*/);
    assert.match(issueBody(item, 'en'), /\| Institution \| Ticaret Bakanlığı \|/);
  });

  it('keeps titles within GitHub limits', () => {
    const title = issueTitle({ tarih: '2026-11-30', baslik: 'x'.repeat(400) });
    assert.equal(title.length, 256);
    assert.ok(title.endsWith('…'));
  });
});
