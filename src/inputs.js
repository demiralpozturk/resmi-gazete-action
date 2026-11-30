import { isValidIsoDate, todayInIstanbul } from './dates.js';
import { normalizeBaseUrl } from './data.js';
import { parseList } from './text.js';

export const MAX_LOOKBACK_DAYS = 90;

/** Inputs whose values must be masked in logs. */
export const SECRET_INPUTS = ['slack-webhook', 'discord-webhook', 'telegram-bot-token', 'github-token'];

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

function parseBoolean(name, value, fallback) {
  if (value === '') return fallback;
  const v = value.toLowerCase();
  if (['true', 'yes', '1', 'on'].includes(v)) return true;
  if (['false', 'no', '0', 'off'].includes(v)) return false;
  throw new ConfigError(`Input "${name}" must be true or false.`);
}

function parseInteger(name, value, fallback, min, max) {
  if (value === '') return fallback;
  if (!/^\d+$/.test(value)) throw new ConfigError(`Input "${name}" must be a whole number.`);
  const n = Number(value);
  if (n < min || n > max) throw new ConfigError(`Input "${name}" must be between ${min} and ${max}.`);
  return n;
}

/** Validates a webhook URL without ever echoing its value. */
function parseWebhook(name, value) {
  if (value === '') return '';
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`Input "${name}" is not a valid URL.`);
  }
  if (url.protocol !== 'https:') throw new ConfigError(`Input "${name}" must be an https URL.`);
  return value;
}

function parseChoice(name, value, choices) {
  const v = (value || choices[0]).toLowerCase();
  if (!choices.includes(v)) throw new ConfigError(`Input "${name}" must be one of: ${choices.join(', ')}.`);
  return v;
}

/**
 * Reads and validates all inputs. `getInput(name)` returns the raw string
 * (empty string when unset), e.g. @actions/core's getInput.
 */
export function readConfig(getInput, { now = new Date() } = {}) {
  const get = (name) => String(getInput(name) ?? '').trim();

  const rawDate = get('date').toLowerCase();
  let date;
  if (rawDate === '' || rawDate === 'today') date = todayInIstanbul(now);
  else if (rawDate === 'latest') date = 'latest';
  else if (isValidIsoDate(rawDate)) date = rawDate;
  else throw new ConfigError('Input "date" must be YYYY-MM-DD, "today" or "latest".');

  let baseUrl;
  try {
    baseUrl = normalizeBaseUrl(get('base-url'));
  } catch {
    throw new ConfigError('Input "base-url" must be an http(s) URL.');
  }

  const telegramBotToken = get('telegram-bot-token');
  const telegramChatId = get('telegram-chat-id');
  if (Boolean(telegramBotToken) !== Boolean(telegramChatId)) {
    throw new ConfigError('Inputs "telegram-bot-token" and "telegram-chat-id" must be set together.');
  }
  if (telegramBotToken && !/^\d+:[\w-]+$/.test(telegramBotToken)) {
    throw new ConfigError('Input "telegram-bot-token" does not look like a bot token (123456:ABC...).');
  }

  return {
    keywords: parseList(get('keywords')),
    categories: parseList(get('categories')),
    matchMode: parseChoice('match-mode', get('match-mode'), ['any', 'all']),
    diacritics: parseChoice('diacritics', get('diacritics'), ['ignore', 'strict']),
    date,
    lookbackDays: parseInteger('lookback-days', get('lookback-days'), 0, 0, MAX_LOOKBACK_DAYS),
    failIfNone: parseBoolean('fail-if-none', get('fail-if-none'), false),
    language: parseChoice('language', get('language'), ['tr', 'en']),
    baseUrl,
    maxItems: parseInteger('max-items', get('max-items'), 50, 1, 500),
    slackWebhook: parseWebhook('slack-webhook', get('slack-webhook')),
    discordWebhook: parseWebhook('discord-webhook', get('discord-webhook')),
    telegramBotToken,
    telegramChatId,
    createIssue: parseBoolean('create-issue', get('create-issue'), false),
    issueLabel: get('issue-label'),
    githubToken: get('github-token'),
  };
}
