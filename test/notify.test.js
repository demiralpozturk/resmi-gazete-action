import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { filterItems } from '../src/match.js';
import { notifyAll, redact } from '../src/notify.js';
import { fixtureItems, mockFetch, noSleep } from './helpers.js';

const SLACK = 'https://hooks.slack.test/services/T000/B000/SLACKSECRET';
const DISCORD = 'https://discord.test/api/webhooks/123/DISCORDSECRET';
const TOKEN = '123456:TELEGRAM-SECRET_token';
const TELEGRAM = `https://api.telegram.org/bot${TOKEN}/sendMessage`;

const result = {
  endDate: '2026-11-30',
  startDate: '2026-11-30',
  days: [],
  items: filterItems(fixtureItems(), { categories: ['gumruk'] }),
  keywords: [],
  categories: ['gumruk'],
};

const baseConfig = { language: 'tr', maxItems: 50 };
const http = (fetchImpl) => ({ fetchImpl, sleep: noSleep, retryDelayMs: 1 });
const body = (call) => JSON.parse(call.init.body);

describe('notifyAll', () => {
  it('posts to Slack, Discord and Telegram with the expected payloads', async () => {
    const fetchImpl = mockFetch({
      [SLACK]: { status: 200, body: 'ok' },
      [DISCORD]: { status: 204, body: '' },
      [TELEGRAM]: { status: 200, body: { ok: true, result: {} } },
    });
    const config = { ...baseConfig, slackWebhook: SLACK, discordWebhook: DISCORD, telegramBotToken: TOKEN, telegramChatId: '-100123' };
    const out = await notifyAll(result, config, { http: http(fetchImpl) });

    assert.deepEqual(out.failed, []);
    assert.deepEqual(out.sent.map((s) => s.target), ['Slack', 'Discord', 'Telegram']);

    const [slack, discord, telegram] = fetchImpl.calls;
    assert.equal(slack.init.method, 'POST');
    assert.equal(body(slack).unfurl_links, false);
    assert.match(body(slack).text, /Dahilde İşleme İzin Belgelerinin \(D1\) Listesi/);
    assert.deepEqual(body(discord).allowed_mentions, { parse: [] });
    assert.match(body(discord).content, /\(<https:\/\/www\.resmigazete\.gov\.tr\//);
    assert.equal(body(telegram).chat_id, '-100123');
    assert.equal(body(telegram).parse_mode, 'HTML');
    assert.deepEqual(body(telegram).link_preview_options, { is_disabled: true });
  });

  it('keeps going when one target fails and never leaks secrets', async () => {
    const fetchImpl = mockFetch({
      [SLACK]: { status: 404, body: 'no_service' },
      [TELEGRAM]: { status: 400, body: { ok: false, error_code: 400, description: 'Bad Request: chat not found' } },
      [DISCORD]: { status: 204, body: '' },
    });
    const config = { ...baseConfig, slackWebhook: SLACK, discordWebhook: DISCORD, telegramBotToken: TOKEN, telegramChatId: '1' };
    const out = await notifyAll(result, config, { http: http(fetchImpl) });

    assert.deepEqual(out.sent.map((s) => s.target), ['Discord']);
    assert.deepEqual(out.failed, [
      { target: 'Slack', error: 'Slack webhook failed with HTTP 404: no_service' },
      { target: 'Telegram', error: 'Telegram sendMessage failed with HTTP 400: Bad Request: chat not found' },
    ]);
    const all = JSON.stringify(out);
    for (const secret of ['SLACKSECRET', 'DISCORDSECRET', 'TELEGRAM-SECRET']) assert.ok(!all.includes(secret));
  });

  it('reports network errors by target name only', async () => {
    const fetchImpl = async () => {
      throw new TypeError(`fetch failed: ${SLACK}`);
    };
    const out = await notifyAll(result, { ...baseConfig, slackWebhook: SLACK }, { http: http(fetchImpl) });
    assert.deepEqual(out.failed, [{ target: 'Slack', error: 'Slack webhook failed: network error' }]);
  });

  it('retries after a 429 with retry_after', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return calls === 1
        ? new Response(JSON.stringify({ message: 'rate limited', retry_after: 0.01 }), { status: 429 })
        : new Response(null, { status: 204 });
    };
    const out = await notifyAll(result, { ...baseConfig, discordWebhook: DISCORD }, { http: http(fetchImpl) });
    assert.deepEqual(out.failed, []);
    assert.equal(calls, 2);
  });

  it('flags a Telegram response that is not ok', async () => {
    const fetchImpl = mockFetch({ [TELEGRAM]: { status: 200, body: { ok: false, description: 'odd' } } });
    const config = { ...baseConfig, telegramBotToken: TOKEN, telegramChatId: '1' };
    const out = await notifyAll(result, config, { http: http(fetchImpl) });
    assert.deepEqual(out.failed, [{ target: 'Telegram', error: 'Telegram sendMessage failed: odd' }]);
  });

  it('does nothing without targets', async () => {
    const fetchImpl = mockFetch({});
    const out = await notifyAll(result, baseConfig, { http: http(fetchImpl) });
    assert.deepEqual(out, { sent: [], failed: [] });
    assert.equal(fetchImpl.calls.length, 0);
  });
});

describe('redact', () => {
  it('replaces every occurrence of each secret', () => {
    assert.equal(redact('a SECRET b SECRET', ['SECRET']), 'a *** b ***');
    assert.equal(redact('abc', ['', null, 'ab']), 'abc');
  });
});
