import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { escapeMarkdown, headline, itemMeta, safeUrl, toMarkdown } from '../src/format.js';
import { filterItems } from '../src/match.js';
import { fixtureItems } from './helpers.js';

const items = fixtureItems();
const byId = (id) => items.find((i) => i.id === id);

function result(matched, extra = {}) {
  return {
    endDate: '2026-11-30',
    startDate: '2026-11-30',
    days: [{ date: '2026-11-30', found: true }],
    items: matched,
    keywords: ['gümrük'],
    categories: [],
    ...extra,
  };
}

describe('itemMeta', () => {
  it('lists institution, type, date and issue number', () => {
    assert.equal(itemMeta(byId('20261128-1')), 'Ticaret Bakanlığı · Yönetmelik · 28.11.2026 · Sayı 33444');
  });

  it('skips a missing institution and marks repeated issues', () => {
    assert.equal(itemMeta(byId('20261128M1-1')), 'Karar · 28.11.2026 · Sayı 33444 (1. Mükerrer)');
    assert.equal(itemMeta(byId('20261128M1-1'), 'en'), 'Karar · 28.11.2026 · No. 33444 (repeated issue 1)');
  });
});

describe('headline', () => {
  it('shows a single date or a range and the count', () => {
    assert.equal(headline(result([1, 2])), 'Resmî Gazete · 30.11.2026 · 2 eşleşen madde');
    assert.equal(
      headline(result([1], { startDate: '2026-11-28' }), 'en'),
      'Resmî Gazete · 28.11.2026–30.11.2026 · 1 matching item',
    );
  });
});

describe('toMarkdown', () => {
  it('links each title to the official document', () => {
    const matched = filterItems(items, { categories: ['gumruk'] });
    const md = toMarkdown(result(matched), { baseUrl: 'https://example.test/' });
    assert.match(md, /^### Resmî Gazete · 30\.11\.2026 · 3 eşleşen madde/);
    assert.match(
      md,
      /1\. \*\*\[2026 Yılı Ekim Ayına Ait Dahilde İşleme İzin Belgelerinin \(D1\) Listesi\]\(https:\/\/www\.resmigazete\.gov\.tr\/eskiler\/2026\/11\/20261130-2\.pdf\)\*\*/,
    );
    assert.match(md, /Tebliğ · 30\.11\.2026 · Sayı 33446/);
    assert.match(md, /Gayriresmî bildirim/);
  });

  it('escapes markdown in titles', () => {
    const matched = filterItems(items, { keywords: ['ithalat rejimi'] });
    assert.match(toMarkdown(result(matched)), /KARARINA EK KARAR \\\[No: 2026\/1\\\]/);
  });

  it('says so when nothing matches and lists days without data', () => {
    const md = toMarkdown(
      result([], { days: [{ date: '2026-11-30', found: false }] }),
      { language: 'en' },
    );
    assert.match(md, /No items match your criteria\./);
    assert.match(md, /No data yet for: 30\.11\.2026/);
  });

  it('does not link non-http URLs', () => {
    const md = toMarkdown(result([{ ...byId('20261128-1'), url: 'javascript:alert(1)' }]));
    assert.ok(!md.includes('javascript:'));
  });
});

describe('helpers', () => {
  it('escapes markdown control characters', () => {
    assert.equal(escapeMarkdown('a*b_[c]|<d>'), 'a\\*b\\_\\[c\\]\\|\\<d\\>');
  });

  it('accepts only http(s) URLs', () => {
    assert.equal(safeUrl('https://www.resmigazete.gov.tr/x.pdf'), 'https://www.resmigazete.gov.tr/x.pdf');
    assert.equal(safeUrl('data:text/html,hi'), null);
    assert.equal(safeUrl(null), null);
  });
});
