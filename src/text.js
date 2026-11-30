const DIACRITIC_FOLD = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  â: 'a',
  î: 'i',
  û: 'u',
};

/**
 * Turkish-aware lower-casing that does not depend on the runtime's ICU data:
 * "İ" -> "i" and "I" -> "ı" (unlike the default Unicode mapping).
 */
export function turkishLower(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase();
}

/**
 * Normalises text for matching.
 * - diacritics: "ignore" (default) folds ç→c, ğ→g, ı→i, ö→o, ş→s, ü→u, so
 *   "gumruk", "GÜMRÜK" and "Gümrük" all match each other.
 * - diacritics: "strict" keeps Turkish letters distinct but still lower-cases
 *   the Turkish way ("İTHALAT" matches "ithalat", "IŞIK" matches "ışık").
 */
export function foldText(value, { diacritics = 'ignore' } = {}) {
  let text = turkishLower(value).replace(/[‘’ʼ]/g, "'");
  // Circumflex (â, î, û) is an optional accent, not a separate letter: always fold it.
  text = text.replace(/[âîû]/g, (c) => DIACRITIC_FOLD[c]);
  if (diacritics !== 'strict') {
    text = text
      .replace(/[çğıöşü]/g, (c) => DIACRITIC_FOLD[c])
      .normalize('NFD')
      .replace(/\p{M}+/gu, '');
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** Splits a comma/newline separated input into unique, trimmed entries. */
export function parseList(value) {
  const seen = new Set();
  const out = [];
  for (const raw of String(value ?? '').split(/[,\r\n]+/)) {
    const entry = raw.trim();
    if (!entry) continue;
    const key = foldText(entry, { diacritics: 'strict' });
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}
