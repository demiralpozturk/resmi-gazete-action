import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { foldText, parseList, turkishLower } from '../src/text.js';

describe('turkishLower', () => {
  it('maps İ to i and I to ı', () => {
    assert.equal(turkishLower('İTHALAT'), 'ithalat');
    assert.equal(turkishLower('IŞIK'), 'ışık');
    assert.equal(turkishLower('ÇĞÖŞÜ'), 'çğöşü');
  });

  it('handles decomposed İ (I + combining dot)', () => {
    assert.equal(turkishLower('İTHALAT'), 'ithalat');
  });
});

describe('foldText', () => {
  it('ignores diacritics by default', () => {
    assert.equal(foldText('GÜMRÜK Yönetmeliği'), 'gumruk yonetmeligi');
    assert.equal(foldText('Işık'), 'isik');
    assert.equal(foldText('İhracat'), 'ihracat');
  });

  it('keeps Turkish letters distinct in strict mode', () => {
    assert.equal(foldText('GÜMRÜK', { diacritics: 'strict' }), 'gümrük');
    assert.equal(foldText('IŞIK', { diacritics: 'strict' }), 'ışık');
    assert.notEqual(foldText('IHRACAT', { diacritics: 'strict' }), 'ihracat');
  });

  it('always folds circumflex accents', () => {
    assert.equal(foldText('İlânları', { diacritics: 'strict' }), 'ilanları');
    assert.equal(foldText('İlânları'), 'ilanlari');
  });

  it('collapses whitespace and normalises apostrophes', () => {
    assert.equal(foldText('  Türkiye’nin \n  ihracatı '), "turkiye'nin ihracati");
  });
});

describe('parseList', () => {
  it('splits on commas and newlines, trims and drops empties', () => {
    assert.deepEqual(parseList('gümrük, ithalat\n\n ihracat ,'), ['gümrük', 'ithalat', 'ihracat']);
  });

  it('removes case-insensitive duplicates (Turkish-aware)', () => {
    assert.deepEqual(parseList('İthalat, ithalat, İTHALAT'), ['İthalat']);
  });

  it('returns an empty list for empty input', () => {
    assert.deepEqual(parseList(''), []);
    assert.deepEqual(parseList(undefined), []);
  });
});
