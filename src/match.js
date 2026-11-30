import { foldText } from './text.js';

/** Item fields that keywords are matched against. */
export const SEARCH_FIELDS = ['baslik', 'kurum', 'tur', 'tur_kisa'];

export function buildMatcher({ keywords = [], categories = [], matchMode = 'any', diacritics = 'ignore' } = {}) {
  const fold = (value) => foldText(value, { diacritics });
  return {
    keywords: keywords.map((k) => ({ raw: k, folded: fold(k) })).filter((k) => k.folded),
    categories: [...categories],
    matchMode,
    fold,
  };
}

/**
 * Returns { matched, keywords, categories } for one item: which keywords and
 * which selected categories hit it.
 */
export function matchItem(item, matcher) {
  const haystack = matcher.fold(
    SEARCH_FIELDS.map((f) => item?.[f])
      .filter(Boolean)
      .join(' • '),
  );
  const keywordHits = matcher.keywords.filter((k) => haystack.includes(k.folded)).map((k) => k.raw);
  const itemCategories = Array.isArray(item?.kategoriler) ? item.kategoriler : [];
  const categoryHits = matcher.categories.filter((c) => itemCategories.includes(c));

  const hasKeywords = matcher.keywords.length > 0;
  const hasCategories = matcher.categories.length > 0;
  let matched;
  if (!hasKeywords && !hasCategories) {
    matched = true;
  } else if (matcher.matchMode === 'all') {
    matched = (!hasKeywords || keywordHits.length > 0) && (!hasCategories || categoryHits.length > 0);
  } else {
    matched = keywordHits.length > 0 || categoryHits.length > 0;
  }
  return { matched, keywords: keywordHits, categories: categoryHits };
}

/** Filters items and annotates each match with `match: { keywords, categories }`. */
export function filterItems(items, options) {
  const matcher = buildMatcher(options);
  const out = [];
  for (const item of items) {
    const result = matchItem(item, matcher);
    if (result.matched) {
      out.push({ ...item, match: { keywords: result.keywords, categories: result.categories } });
    }
  }
  return out;
}
