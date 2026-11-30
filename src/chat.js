import { filterLine, headline, itemMeta, labels, safeUrl } from './format.js';

const MAX_TITLE_LENGTH = 600;

const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Per-platform syntax and message size limits. */
export const DIALECTS = {
  slack: {
    limit: 3500,
    escape: (s) => escapeHtml(s),
    bold: (s) => `*${s}*`,
    link: (text, url) => `<${url}|${text.replace(/\|/g, '¦')}>`,
  },
  discord: {
    limit: 1900,
    escape: (s) => String(s).replace(/([\\*_~`|[\]<>#])/g, '\\$1'),
    bold: (s) => `**${s}**`,
    // <url> keeps Discord from rendering a large embed for every link.
    link: (text, url) => `[${text}](<${url}>)`,
  },
  telegram: {
    limit: 3800,
    escape: (s) => escapeHtml(s),
    bold: (s) => `<b>${s}</b>`,
    link: (text, url) => `<a href="${escapeHtml(url).replace(/"/g, '&quot;')}">${text}</a>`,
  },
};

function truncate(text, max) {
  const s = String(text ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Splits blocks into messages no longer than `limit` characters. */
export function chunkBlocks(blocks, limit, separator = '\n\n') {
  const chunks = [];
  let current = '';
  for (const block of blocks) {
    const piece = block.length > limit ? `${block.slice(0, limit - 1)}…` : block;
    if (!current) current = piece;
    else if (current.length + separator.length + piece.length <= limit) current += separator + piece;
    else {
      chunks.push(current);
      current = piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Builds the chat messages for one platform. Returns an array of strings,
 * each within the platform's size limit.
 */
export function chatMessages(result, platform, { language = 'tr', maxItems = 50, runUrl } = {}) {
  const d = DIALECTS[platform];
  if (!d) throw new Error(`Unknown platform: ${platform}`);
  const L = labels(language);

  const blocks = [`${d.bold(d.escape(headline(result, language)))}\n${d.escape(filterLine(result, language))}`];
  for (const item of result.items.slice(0, maxItems)) {
    const title = d.escape(truncate(item.baslik, MAX_TITLE_LENGTH));
    const url = safeUrl(item.url);
    blocks.push(`${d.bold(url ? d.link(title, url) : title)}\n${d.escape(itemMeta(item, language))}`);
  }

  const rest = result.items.length - maxItems;
  const footer = [];
  if (rest > 0) {
    const more = d.escape(L.more(rest));
    footer.push(runUrl ? d.link(more, runUrl) : more);
  }
  footer.push(d.escape(L.unofficialShort));
  blocks.push(footer.join('\n'));

  return chunkBlocks(blocks, d.limit);
}
