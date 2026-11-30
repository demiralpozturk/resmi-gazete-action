import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildMatcher, filterItems, matchItem } from '../src/match.js';
import { fixtureItems } from './helpers.js';

const items = fixtureItems();
const ids = (list) => list.map((i) => i.id);

describe('keyword matching', () => {
  it('is case-insensitive the Turkish way (İ/ı)', () => {
    // Title is "İTHALAT REJİMİ KARARINA EK KARAR"
    assert.deepEqual(ids(filterItems(items, { keywords: ['ithalat rejimi'] })), ['20261128M1-1']);
    assert.deepEqual(ids(filterItems(items, { keywords: ['İthalat'], diacritics: 'strict' })), ['20261128M1-1']);
    // "Işık Üniversitesi": lower-case ı must match upper-case I
    assert.deepEqual(ids(filterItems(items, { keywords: ['ışık'], diacritics: 'strict' })), ['20261128-2']);
    assert.deepEqual(ids(filterItems(items, { keywords: ['IŞIK'], diacritics: 'strict' })), ['20261128-2']);
  });

  it('ignores diacritics by default, but not in strict mode', () => {
    const loose = filterItems(items, { keywords: ['gumruk yonetmeligi'] });
    assert.deepEqual(ids(loose), ['20261128-1']);
    const strict = filterItems(items, { keywords: ['gumruk yonetmeligi'], diacritics: 'strict' });
    assert.deepEqual(ids(strict), []);
  });

  it('does not treat dotted i and dotless ı as equal in strict mode', () => {
    // "ISIK" lower-cases to "ısık" in Turkish, which is not "ışık".
    const strict = buildMatcher({ keywords: ['ISIK'], diacritics: 'strict' });
    assert.equal(matchItem({ baslik: 'Işık Üniversitesi' }, strict).matched, false);
    const loose = buildMatcher({ keywords: ['ISIK'] });
    assert.equal(matchItem({ baslik: 'Işık Üniversitesi' }, loose).matched, true);
  });

  it('matches institution and type fields, and reports which keywords hit', () => {
    const result = filterItems(items, { keywords: ['ticaret bakanlığı', 'dahilde işleme'] });
    assert.deepEqual(ids(result), ['20261130-2', '20261130-4', '20261128-1']);
    assert.deepEqual(result[0].match.keywords, ['dahilde işleme']);
    assert.deepEqual(result[2].match.keywords, ['ticaret bakanlığı']);
    assert.deepEqual(ids(filterItems(items, { keywords: ['yargı kararı'] })), ['20261130-6']);
  });

  it('matches circumflex spellings ("ilanları" finds "İlânları")', () => {
    const result = filterItems(items, { keywords: ['ihale ilanları'], diacritics: 'strict' });
    assert.deepEqual(ids(result), ['ilan-20261130-3', 'ilan-20261129-3']);
  });
});

describe('category filter', () => {
  it('keeps only items in the selected categories', () => {
    const result = filterItems(items, { categories: ['gumruk'] });
    assert.deepEqual(ids(result), ['20261130-2', '20261130-4', '20261128-1']);
    assert.deepEqual(result[0].match.categories, ['gumruk']);
  });

  it('combines keywords OR categories in "any" mode', () => {
    const result = filterItems(items, { keywords: ['Merkez Bankası'], categories: ['dis-ticaret'] });
    assert.deepEqual(ids(result), ['ilan-20261130-5', 'ilan-20261129-5', '20261128M1-1']);
  });

  it('requires keyword AND category in "all" mode', () => {
    const result = filterItems(items, { keywords: ['yönetmelik'], categories: ['egitim'], matchMode: 'all' });
    assert.deepEqual(ids(result), ['20261130-1', '20261128-2']);
  });

  it('returns every item when no filter is given', () => {
    assert.equal(filterItems(items, {}).length, items.length);
  });

  it('copes with items that have no categories or institution', () => {
    const matcher = buildMatcher({ keywords: ['x'], categories: ['gumruk'] });
    assert.equal(matchItem({ baslik: 'y', kurum: null }, matcher).matched, false);
  });
});
