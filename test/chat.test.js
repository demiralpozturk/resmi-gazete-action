import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chatMessages, chunkBlocks } from '../src/chat.js';
import { filterItems } from '../src/match.js';
import { fixtureItems } from './helpers.js';

const items = fixtureItems();

function result(matched) {
  return {
    endDate: '2026-11-30',
    startDate: '2026-11-28',
    days: [],
    items: matched,
    keywords: ['gümrük', 'dahilde işleme'],
    categories: ['gumruk'],
  };
}

const customs = result(filterItems(items, { categories: ['gumruk'] }));

describe('chat messages', () => {
  it('formats Slack mrkdwn with title, link, institution, type, date and number', () => {
    const [msg] = chatMessages(customs, 'slack');
    assert.match(msg, /^\*Resmî Gazete · 28\.11\.2026–30\.11\.2026 · 3 eşleşen madde\*/);
    assert.match(msg, /Anahtar kelimeler: gümrük, dahilde işleme · Kategoriler: gumruk/);
    assert.match(
      msg,
      /\*<https:\/\/www\.resmigazete\.gov\.tr\/eskiler\/2026\/11\/20261128-1\.htm\|Gümrük Yönetmeliğinde Değişiklik Yapılmasına Dair Yönetmelik>\*\nTicaret Bakanlığı · Yönetmelik · 28\.11\.2026 · Sayı 33444/,
    );
    assert.match(msg, /Gayriresmî bildirim/);
  });

  it('formats Discord markdown with embed-free links and escapes markdown', () => {
    const r = result(filterItems(items, { keywords: ['ithalat rejimi'] }));
    const [msg] = chatMessages(r, 'discord', { language: 'en' });
    assert.match(msg, /^\*\*Resmî Gazete · 28\.11\.2026–30\.11\.2026 · 1 matching item\*\*/);
    assert.match(
      msg,
      /\*\*\[İTHALAT REJİMİ KARARINA EK KARAR \\\[No: 2026\/1\\\]\]\(<https:\/\/www\.resmigazete\.gov\.tr\/eskiler\/2026\/11\/20261128M1-1\.pdf>\)\*\*/,
    );
    assert.match(msg, /Karar · 28\.11\.2026 · No\. 33444 \(repeated issue 1\)/);
  });

  it('formats Telegram HTML and escapes HTML in titles', () => {
    const r = result([{ ...items[0], baslik: 'A <b>&</b> B', url: 'https://x.test/a?b=1&c="2"' }]);
    const [msg] = chatMessages(r, 'telegram');
    assert.match(msg, /<b><a href="https:\/\/x\.test\/a\?b=1&amp;c=%222%22">A &lt;b&gt;&amp;&lt;\/b&gt; B<\/a><\/b>/);
  });

  it('caps the number of items and points to the run summary', () => {
    const many = result(items);
    const msgs = chatMessages(many, 'slack', { maxItems: 2, runUrl: 'https://github.com/o/r/actions/runs/1' });
    const text = msgs.join('\n');
    assert.equal((text.match(/resmigazete\.gov\.tr/g) ?? []).length, 2);
    assert.match(text, new RegExp(`<https://github\\.com/o/r/actions/runs/1\\|…ve ${items.length - 2} madde daha`));
  });

  it('splits long digests into messages within the platform limit', () => {
    const long = result(
      Array.from({ length: 60 }, (_, i) => ({ ...items[0], id: String(i), baslik: `${'Uzun başlık '.repeat(10)}${i}` })),
    );
    for (const [platform, limit] of [
      ['discord', 2000],
      ['telegram', 4096],
      ['slack', 4000],
    ]) {
      const msgs = chatMessages(long, platform, { maxItems: 60 });
      assert.ok(msgs.length > 1, `${platform} should be split`);
      for (const m of msgs) assert.ok(m.length <= limit, `${platform} message too long: ${m.length}`);
      assert.equal((msgs.join('\n').match(/başlık \d+/g) ?? []).length, 60, `${platform} lost items`);
    }
  });
});

describe('chunkBlocks', () => {
  it('packs blocks greedily and never exceeds the limit', () => {
    assert.deepEqual(chunkBlocks(['aaa', 'bbb', 'ccc'], 8), ['aaa\n\nbbb', 'ccc']);
    assert.deepEqual(chunkBlocks(['x'.repeat(10)], 5), ['xxxx…']);
    assert.deepEqual(chunkBlocks([], 5), []);
  });
});
