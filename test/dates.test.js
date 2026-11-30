import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dateRange, formatDisplayDate, isValidIsoDate, shiftDate, todayInIstanbul } from '../src/dates.js';

describe('dates', () => {
  it('uses the Europe/Istanbul calendar day', () => {
    assert.equal(todayInIstanbul(new Date('2026-11-29T20:59:00Z')), '2026-11-29');
    assert.equal(todayInIstanbul(new Date('2026-11-29T21:00:00Z')), '2026-11-30');
  });

  it('validates ISO dates', () => {
    assert.ok(isValidIsoDate('2026-11-30'));
    assert.ok(!isValidIsoDate('2026-02-30'));
    assert.ok(!isValidIsoDate('30.11.2026'));
  });

  it('shifts across month and year boundaries', () => {
    assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
    assert.equal(shiftDate('2027-01-01', -1), '2026-12-31');
  });

  it('builds a newest-first range', () => {
    assert.deepEqual(dateRange('2026-11-30', 2), ['2026-11-30', '2026-11-29', '2026-11-28']);
    assert.deepEqual(dateRange('2026-11-30'), ['2026-11-30']);
  });

  it('formats dates for display', () => {
    assert.equal(formatDisplayDate('2026-11-30'), '30.11.2026');
  });
});
