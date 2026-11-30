import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_BASE_URL } from '../src/data.js';
import { ConfigError, readConfig } from '../src/inputs.js';

const from = (values) => (name) => values[name] ?? '';
const NOW = new Date('2026-11-30T05:00:00Z');

describe('readConfig', () => {
  it('applies defaults', () => {
    const c = readConfig(from({}), { now: NOW });
    assert.equal(c.date, '2026-11-30');
    assert.equal(c.lookbackDays, 0);
    assert.equal(c.failIfNone, false);
    assert.equal(c.matchMode, 'any');
    assert.equal(c.diacritics, 'ignore');
    assert.equal(c.language, 'tr');
    assert.equal(c.baseUrl, DEFAULT_BASE_URL);
    assert.deepEqual(c.keywords, []);
  });

  it('parses lists, dates and booleans', () => {
    const c = readConfig(
      from({
        keywords: 'gümrük,\nithalat',
        categories: 'gumruk, dis-ticaret',
        date: '2026-11-27',
        'lookback-days': '3',
        'fail-if-none': 'TRUE',
        'match-mode': 'ALL',
      }),
      { now: NOW },
    );
    assert.deepEqual(c.keywords, ['gümrük', 'ithalat']);
    assert.deepEqual(c.categories, ['gumruk', 'dis-ticaret']);
    assert.equal(c.date, '2026-11-27');
    assert.equal(c.lookbackDays, 3);
    assert.equal(c.failIfNone, true);
    assert.equal(c.matchMode, 'all');
  });

  it('accepts "latest" and "today"', () => {
    assert.equal(readConfig(from({ date: 'latest' }), { now: NOW }).date, 'latest');
    assert.equal(readConfig(from({ date: 'Today' }), { now: NOW }).date, '2026-11-30');
  });

  it('rejects invalid values with clear errors', () => {
    assert.throws(() => readConfig(from({ date: '30.11.2026' })), ConfigError);
    assert.throws(() => readConfig(from({ 'lookback-days': '-1' })), /whole number/);
    assert.throws(() => readConfig(from({ 'lookback-days': '91' })), /between 0 and 90/);
    assert.throws(() => readConfig(from({ 'fail-if-none': 'maybe' })), /true or false/);
    assert.throws(() => readConfig(from({ 'match-mode': 'some' })), /any, all/);
    assert.throws(() => readConfig(from({ 'base-url': 'file:///etc' })), /base-url/);
  });
});
