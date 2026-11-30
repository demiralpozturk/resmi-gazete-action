import { formatDisplayDate } from './dates.js';
import { escapeMarkdown, labels, safeUrl } from './format.js';
import { fetchWithRetry, HttpError } from './http.js';

const MARKER = 'resmi-gazete-action:item=';
const MAX_TITLE = 256;
const MAX_PAGES = 10;
const CREATE_DELAY_MS = 1000;
const LABEL_COLOR = 'b4232a';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Hidden marker that identifies the gazette item an issue was opened for. */
export function marker(id) {
  return `<!-- ${MARKER}${id} -->`;
}

/** Item ids referenced by markers in an issue body. */
export function markedIds(body) {
  const ids = [];
  const re = /<!-- resmi-gazete-action:item=([^\s>]+) -->/g;
  let m;
  while ((m = re.exec(String(body ?? ''))) !== null) ids.push(m[1]);
  return ids;
}

export function issueTitle(item) {
  const title = `[Resmî Gazete ${formatDisplayDate(item.tarih)}] ${String(item.baslik ?? '').replace(/\s+/g, ' ').trim()}`;
  return title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title;
}

export function issueBody(item, language = 'tr') {
  const L = labels(language);
  const F = L.field;
  const issue = [item.sayi, item.mukerrer ? `(${L.repeated(item.mukerrer)})` : ''].filter(Boolean).join(' ');
  const type = item.tur_kisa && item.tur && item.tur_kisa !== item.tur ? `${item.tur_kisa} (${item.tur})` : item.tur_kisa || item.tur;
  const rows = [
    [F.institution, item.kurum],
    [F.type, type],
    [F.date, formatDisplayDate(item.tarih)],
    [F.issue, issue],
    [F.section, item.bolum],
    [F.categories, (item.kategoriler ?? []).join(', ')],
    [F.matched, [...(item.match?.keywords ?? []), ...(item.match?.categories ?? [])].join(', ')],
  ].filter(([, value]) => value);

  const url = safeUrl(item.url);
  const lines = [`### ${escapeMarkdown(item.baslik)}`, '', '| | |', '|---|---|'];
  for (const [key, value] of rows) lines.push(`| ${key} | ${escapeMarkdown(value)} |`);
  lines.push('');
  if (url) lines.push(`**[${L.open(item.bicim)}](${url})**`, '');
  lines.push(`<sub>${L.unofficial}</sub>`, '', marker(item.id));
  return lines.join('\n');
}

function github({ apiUrl, repo, token, http }) {
  const base = `${apiUrl.replace(/\/$/, '')}/repos/${repo}`;
  return async (method, path, payload) => {
    const response = await fetchWithRetry(
      `${base}${path}`,
      {
        method,
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'cache-control': 'no-cache',
          'content-type': 'application/json',
          'user-agent': 'resmi-gazete-action',
          'x-github-api-version': '2022-11-28',
        },
        body: payload ? JSON.stringify(payload) : undefined,
      },
      { ...http, label: `GitHub API ${method} ${path.split('?')[0]}` },
    );
    return response;
  };
}

async function fail(response, what) {
  let detail = '';
  try {
    detail = (await response.json())?.message ?? '';
  } catch {
    // Ignore.
  }
  const hint =
    response.status === 403 || response.status === 404
      ? ' Make sure the workflow grants "permissions: issues: write" and that issues are enabled.'
      : '';
  throw new HttpError(`${what} failed with HTTP ${response.status}${detail ? `: ${detail}` : ''}.${hint}`, {
    status: response.status,
  });
}

async function ensureLabel(api, label) {
  const found = await api('GET', `/labels/${encodeURIComponent(label)}`);
  if (found.ok) return;
  if (found.status !== 404) await fail(found, `Reading label "${label}"`);
  const created = await api('POST', '/labels', {
    name: label,
    color: LABEL_COLOR,
    description: 'Resmî Gazete items found by resmi-gazete-action',
  });
  // 422: somebody created it in the meantime.
  if (!created.ok && created.status !== 422) await fail(created, `Creating label "${label}"`);
}

/** Item ids that already have an issue (open or closed). */
export async function existingItemIds(api, label) {
  const ids = new Set();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ state: 'all', per_page: '100', page: String(page) });
    if (label) query.set('labels', label);
    const response = await api('GET', `/issues?${query}`);
    if (!response.ok) await fail(response, 'Listing issues');
    const issues = await response.json();
    for (const issue of issues) for (const id of markedIds(issue.body)) ids.add(id);
    if (issues.length < 100) break;
  }
  return ids;
}

/**
 * Opens one issue per matching item, skipping items that already have an
 * issue (detected through a hidden marker in the issue body).
 * Returns { created: [{ id, number, url }], skipped: [id], capped: number }.
 */
export async function createIssues(items, { repo, token, apiUrl = 'https://api.github.com', label = '', maxItems = 50, language = 'tr', http = {}, log = () => {} }) {
  if (!repo) throw new Error('GITHUB_REPOSITORY is not set; cannot create issues.');
  if (!token) throw new Error('Input "github-token" is empty; cannot create issues.');
  const api = github({ apiUrl, repo, token, http });
  const sleep = http.sleep ?? defaultSleep;

  if (label) await ensureLabel(api, label);
  const existing = await existingItemIds(api, label);

  const skipped = [];
  const fresh = [];
  for (const item of items) {
    if (existing.has(item.id)) skipped.push(item.id);
    else if (!fresh.some((f) => f.id === item.id)) fresh.push(item);
  }
  const toCreate = fresh.slice(0, maxItems).reverse(); // oldest first, newest ends up on top
  const capped = fresh.length - toCreate.length;

  const created = [];
  for (const item of toCreate) {
    if (created.length) await sleep(http.messageDelayMs ?? CREATE_DELAY_MS);
    const response = await api('POST', '/issues', {
      title: issueTitle(item),
      body: issueBody(item, language),
      labels: label ? [label] : [],
    });
    if (!response.ok) await fail(response, `Creating an issue for ${item.id}`);
    const issue = await response.json();
    created.push({ id: item.id, number: issue.number, url: issue.html_url });
    log(`Opened issue #${issue.number} for ${item.id}.`);
  }
  return { created, skipped, capped };
}
