import * as core from '@actions/core';
import { loadCategories, loadItems, resolveCategories } from './data.js';
import { formatDisplayDate } from './dates.js';
import { toMarkdown } from './format.js';
import { ConfigError, readConfig, SECRET_INPUTS } from './inputs.js';
import { filterItems } from './match.js';
import { createIssues } from './issues.js';
import { notifyAll, redact } from './notify.js';

function runUrl(env = process.env) {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = env;
  if (!GITHUB_SERVER_URL || !GITHUB_REPOSITORY || !GITHUB_RUN_ID) return undefined;
  return `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
}

/**
 * Loads the requested days and returns the matching items:
 * { endDate, startDate, days, total, items, keywords, categories }
 */
export async function findMatches(config, { http = {}, log = () => {}, warn = () => {} } = {}) {
  let categories = [];
  if (config.categories.length) {
    let catalog = null;
    try {
      catalog = await loadCategories({ baseUrl: config.baseUrl, http });
    } catch (err) {
      warn(`Could not load the category list (${err.message}); using the categories as given.`);
    }
    if (catalog) {
      const { slugs, unknown } = resolveCategories(config.categories, catalog);
      if (unknown.length) {
        const valid = catalog.map((c) => c.kod).join(', ');
        throw new ConfigError(`Unknown category: ${unknown.join(', ')}. Valid categories: ${valid}.`);
      }
      categories = slugs;
    } else {
      categories = config.categories.map((c) => c.toLowerCase());
    }
  }

  const loaded = await loadItems({
    baseUrl: config.baseUrl,
    date: config.date,
    lookbackDays: config.lookbackDays,
    http,
  });
  for (const day of loaded.days) {
    if (day.found) {
      const issues = day.issues.map((s) => (s.mukerrer ? `${s.sayi} (mükerrer ${s.mukerrer})` : s.sayi)).join(', ');
      log(`${day.date}: ${day.items.length} items${issues ? ` in issue ${issues}` : ''}`);
    } else {
      log(`${day.date}: no data published (yet)`);
    }
  }

  const items = filterItems(loaded.items, {
    keywords: config.keywords,
    categories,
    matchMode: config.matchMode,
    diacritics: config.diacritics,
  });

  return {
    endDate: loaded.endDate,
    startDate: loaded.startDate,
    days: loaded.days,
    total: loaded.items.length,
    items,
    keywords: config.keywords,
    categories,
  };
}

async function writeJobSummary(markdown) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  try {
    await core.summary.addRaw(markdown, true).write();
  } catch (err) {
    core.warning(`Could not write the job summary: ${err.message}`);
  }
}

export async function run() {
  try {
    // Mask secrets before anything else can log them.
    for (const name of SECRET_INPUTS) {
      const value = core.getInput(name).trim();
      if (value) core.setSecret(value);
    }

    const config = readConfig((name) => core.getInput(name));
    const result = await findMatches(config, { log: core.info, warn: core.warning });

    if (result.days.every((d) => !d.found)) {
      core.warning(
        `No gazette data found for ${formatDisplayDate(result.endDate)}. ` +
          'The open data is usually updated around 07:15 Europe/Istanbul.',
      );
    }

    const markdown = toMarkdown(result, { language: config.language, baseUrl: config.baseUrl });
    core.setOutput('count', String(result.items.length));
    core.setOutput('items', JSON.stringify(result.items));
    core.setOutput('markdown', markdown);
    await writeJobSummary(markdown);

    core.info(`Matched ${result.items.length} of ${result.total} items.`);
    for (const item of result.items) core.info(`- ${item.baslik} <${item.url}>`);

    const problems = [];
    const hasChatTarget = Boolean(config.slackWebhook || config.discordWebhook || config.telegramBotToken);
    if (hasChatTarget && result.items.length > 0) {
      const { failed } = await notifyAll(result, config, { runUrl: runUrl(), log: core.info });
      for (const f of failed) problems.push(`${f.target}: ${f.error}`);
    } else if (hasChatTarget) {
      core.info('Nothing matched; no notifications sent.');
    }

    let issues = [];
    if (config.createIssue && result.items.length > 0) {
      try {
        const out = await createIssues(result.items, {
          repo: process.env.GITHUB_REPOSITORY,
          apiUrl: process.env.GITHUB_API_URL || 'https://api.github.com',
          token: config.githubToken,
          label: config.issueLabel,
          maxItems: config.maxItems,
          language: config.language,
          log: core.info,
        });
        issues = out.created;
        core.info(`Issues: ${out.created.length} opened, ${out.skipped.length} already existed.`);
        if (out.capped > 0) core.warning(`${out.capped} more item(s) were not opened as issues because of max-items.`);
      } catch (err) {
        problems.push(`GitHub issues: ${redact(err?.message ?? err, [config.githubToken])}`);
      }
    }
    core.setOutput('issues', JSON.stringify(issues));

    if (config.failIfNone && result.items.length === 0) {
      problems.push('No matching items found (fail-if-none is true).');
    }
    if (problems.length) core.setFailed(problems.join('\n'));
  } catch (err) {
    core.setFailed(err instanceof Error ? err.message : String(err));
  }
}
