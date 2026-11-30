import { formatDisplayDate } from './dates.js';

const LABELS = {
  tr: {
    title: 'Resmî Gazete',
    count: (n) => `${n} eşleşen madde`,
    number: 'Sayı',
    repeated: (n) => `${n}. Mükerrer`,
    keywords: 'Anahtar kelimeler',
    categories: 'Kategoriler',
    noFilter: 'Filtre yok (tüm maddeler)',
    none: 'Seçtiğiniz ölçütlere uyan madde yok.',
    missing: (dates) => `Henüz veri yok: ${dates}`,
    source: 'Kaynak',
    unofficial: 'Gayriresmî bildirim; Cumhurbaşkanlığı veya Resmî Gazete ile bağlantısı yoktur.',
    unofficialShort: 'Gayriresmî bildirim · resmi-gazete-action',
    more: (n) => `…ve ${n} madde daha (tümü iş akışı özetinde)`,
    field: {
      institution: 'Kurum',
      type: 'Tür',
      date: 'Tarih',
      issue: 'Sayı',
      section: 'Bölüm',
      categories: 'Kategoriler',
      matched: 'Eşleşen',
    },
    open: (format) => `Resmî metni aç${format ? ` (${format.toUpperCase()})` : ''}`,
  },
  en: {
    title: 'Resmî Gazete',
    count: (n) => `${n} matching item${n === 1 ? '' : 's'}`,
    number: 'No.',
    repeated: (n) => `repeated issue ${n}`,
    keywords: 'Keywords',
    categories: 'Categories',
    noFilter: 'No filter (all items)',
    none: 'No items match your criteria.',
    missing: (dates) => `No data yet for: ${dates}`,
    source: 'Source',
    unofficial: 'Unofficial notification; not affiliated with the Presidency of the Republic of Türkiye or the Resmî Gazete.',
    unofficialShort: 'Unofficial notification · resmi-gazete-action',
    more: (n) => `…and ${n} more (see the workflow run summary)`,
    field: {
      institution: 'Institution',
      type: 'Type',
      date: 'Date',
      issue: 'Issue',
      section: 'Section',
      categories: 'Categories',
      matched: 'Matched',
    },
    open: (format) => `Open the official text${format ? ` (${format.toUpperCase()})` : ''}`,
  },
};

export const SOURCE_NAME = 'Resmî Gazete Takip';

export function labels(language = 'tr') {
  return LABELS[language] ?? LABELS.tr;
}

/** Only allow http(s) links coming from the data. */
export function safeUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function dateLabel(result) {
  const end = formatDisplayDate(result.endDate);
  if (!result.startDate || result.startDate === result.endDate) return end;
  return `${formatDisplayDate(result.startDate)}–${end}`;
}

/** "Ticaret Bakanlığı · Tebliğ · 30.11.2026 · Sayı 33446 (1. Mükerrer)" */
export function itemMeta(item, language = 'tr') {
  const L = labels(language);
  let issue = item.sayi ? `${L.number} ${item.sayi}` : '';
  if (item.mukerrer) issue += `${issue ? ' ' : ''}(${L.repeated(item.mukerrer)})`;
  return [item.kurum, item.tur_kisa || item.tur, formatDisplayDate(item.tarih), issue]
    .map((part) => (part == null ? '' : String(part).trim()))
    .filter(Boolean)
    .join(' · ');
}

export function headline(result, language = 'tr') {
  const L = labels(language);
  return `${L.title} · ${dateLabel(result)} · ${L.count(result.items.length)}`;
}

export function filterLine(result, language = 'tr') {
  const L = labels(language);
  const parts = [];
  if (result.keywords?.length) parts.push(`${L.keywords}: ${result.keywords.join(', ')}`);
  if (result.categories?.length) parts.push(`${L.categories}: ${result.categories.join(', ')}`);
  return parts.length ? parts.join(' · ') : L.noFilter;
}

export function escapeMarkdown(value) {
  return String(value ?? '').replace(/([\\`*_{}[\]<>|#])/g, '\\$1');
}

/** Markdown summary used for the `markdown` output and the job summary. */
export function toMarkdown(result, { language = 'tr', baseUrl } = {}) {
  const L = labels(language);
  const lines = [`### ${escapeMarkdown(headline(result, language))}`, '', `_${escapeMarkdown(filterLine(result, language))}_`, ''];

  if (result.items.length === 0) {
    lines.push(L.none, '');
  } else {
    result.items.forEach((item, i) => {
      const title = escapeMarkdown(item.baslik);
      const url = safeUrl(item.url);
      lines.push(`${i + 1}. **${url ? `[${title}](${url})` : title}**  `);
      lines.push(`   ${escapeMarkdown(itemMeta(item, language))}`);
    });
    lines.push('');
  }

  const missing = (result.days ?? []).filter((d) => !d.found).map((d) => formatDisplayDate(d.date));
  if (missing.length) lines.push(`> ${L.missing(missing.join(', '))}`, '');

  const source = baseUrl ? `[${SOURCE_NAME}](${baseUrl})` : SOURCE_NAME;
  lines.push(`<sub>${L.source}: ${source} · ${L.unofficial}</sub>`);
  return lines.join('\n');
}
