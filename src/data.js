import { dateRange } from './dates.js';
import { getJson } from './http.js';
import { foldText } from './text.js';

export const DEFAULT_BASE_URL = 'https://demiralpozturk.github.io/resmi-gazete-takip/';

export function normalizeBaseUrl(value) {
  const raw = String(value || DEFAULT_BASE_URL).trim();
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('base-url must be an http(s) URL');
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.toString();
}

export function dayUrl(baseUrl, isoDate) {
  const [y, m, d] = isoDate.split('-');
  return new URL(`data/${y}/${m}/${d}.json`, baseUrl).toString();
}

function assertDay(data, source) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.maddeler)) {
    throw new Error(`Unexpected data format in ${source} (missing "maddeler" array)`);
  }
  return data;
}

/** Sort newest day first, then main issue before repeated issues, then by position. */
export function compareItems(a, b) {
  return (
    String(b.tarih).localeCompare(String(a.tarih)) ||
    (a.mukerrer ?? 0) - (b.mukerrer ?? 0) ||
    (a.sira ?? 0) - (b.sira ?? 0)
  );
}

/** Removes items whose id was already seen (first occurrence wins). */
export function dedupeById(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = item?.id ?? `${item?.tarih}|${item?.url}|${item?.baslik}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Loads the gazette items for `date` (YYYY-MM-DD or "latest") and the
 * `lookbackDays` days before it, from the open JSON of resmi-gazete-takip.
 */
export async function loadItems({ baseUrl, date, lookbackDays = 0, http = {} }) {
  let endDate = date;
  let preloaded = null;
  if (date === 'latest') {
    const source = new URL('data/latest.json', baseUrl).toString();
    preloaded = assertDay(await getJson(source, http), source);
    endDate = preloaded.tarih;
  }

  const days = [];
  for (const day of dateRange(endDate, lookbackDays)) {
    const source = dayUrl(baseUrl, day);
    const data = preloaded && day === endDate ? preloaded : await getJson(source, http);
    if (data) assertDay(data, source);
    days.push({
      date: day,
      found: Boolean(data),
      issues: data?.sayilar ?? [],
      items: data?.maddeler ?? [],
    });
  }

  const items = dedupeById(days.flatMap((d) => d.items)).sort(compareItems);
  return { endDate, startDate: days[days.length - 1].date, days, items };
}

export async function loadCategories({ baseUrl, http = {} }) {
  const source = new URL('data/kategoriler.json', baseUrl).toString();
  const data = await getJson(source, http);
  if (!Array.isArray(data)) throw new Error(`Unexpected data format in ${source}`);
  return data;
}

/**
 * Maps user input (slug like "gumruk" or name like "Gümrük") to category
 * slugs. Returns { slugs, unknown }.
 */
export function resolveCategories(requested, catalog) {
  const bySlug = new Map();
  const byName = new Map();
  for (const c of catalog ?? []) {
    if (!c?.kod) continue;
    bySlug.set(foldText(c.kod), c.kod);
    if (c.ad) byName.set(foldText(c.ad), c.kod);
  }
  const slugs = [];
  const unknown = [];
  for (const entry of requested) {
    const key = foldText(entry);
    const slug = bySlug.get(key) ?? byName.get(key);
    if (slug) {
      if (!slugs.includes(slug)) slugs.push(slug);
    } else {
      unknown.push(entry);
    }
  }
  return { slugs, unknown };
}
