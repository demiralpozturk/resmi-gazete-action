import { chatMessages } from './chat.js';
import { fetchWithRetry, HttpError } from './http.js';

const MESSAGE_DELAY_MS = 1000;
const TELEGRAM_API = 'https://api.telegram.org';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Replaces every occurrence of the given secrets with "***". */
export function redact(text, secrets = []) {
  let out = String(text ?? '');
  for (const secret of secrets) {
    if (secret && secret.length >= 4) out = out.split(secret).join('***');
  }
  return out;
}

async function errorDetail(response) {
  try {
    const text = (await response.text()).trim();
    if (!text) return '';
    try {
      const json = JSON.parse(text);
      const message = json.description ?? json.message ?? json.error;
      if (message) return `: ${String(message).slice(0, 200)}`;
    } catch {
      // Not JSON.
    }
    return `: ${text.slice(0, 200)}`;
  } catch {
    return '';
  }
}

async function postJson(url, payload, label, http) {
  const response = await fetchWithRetry(
    url,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'resmi-gazete-action' },
      body: JSON.stringify(payload),
    },
    { ...http, label },
  );
  if (!response.ok) {
    throw new HttpError(`${label} failed with HTTP ${response.status}${await errorDetail(response)}`, {
      status: response.status,
    });
  }
  return response;
}

async function sendAll(messages, sendOne, http) {
  const sleep = http.sleep ?? defaultSleep;
  for (let i = 0; i < messages.length; i += 1) {
    if (i > 0) await sleep(http.messageDelayMs ?? MESSAGE_DELAY_MS);
    await sendOne(messages[i]);
  }
}

export function sendSlack(webhookUrl, messages, http = {}) {
  return sendAll(
    messages,
    (text) => postJson(webhookUrl, { text, unfurl_links: false, unfurl_media: false }, 'Slack webhook', http),
    http,
  );
}

export function sendDiscord(webhookUrl, messages, http = {}) {
  return sendAll(
    messages,
    (content) => postJson(webhookUrl, { content, allowed_mentions: { parse: [] } }, 'Discord webhook', http),
    http,
  );
}

export function sendTelegram(botToken, chatId, messages, http = {}) {
  const url = `${TELEGRAM_API}/bot${botToken}/sendMessage`;
  return sendAll(
    messages,
    async (text) => {
      const response = await postJson(
        url,
        { chat_id: chatId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } },
        'Telegram sendMessage',
        http,
      );
      const body = await response.json().catch(() => null);
      if (!body?.ok) {
        throw new Error(`Telegram sendMessage failed: ${body?.description ?? 'unexpected response'}`);
      }
    },
    http,
  );
}

/**
 * Sends the matches to every configured target. Never throws; returns
 * { sent: [{ target, messages }], failed: [{ target, error }] } with
 * secrets redacted from error messages.
 */
export async function notifyAll(result, config, { http = {}, runUrl, log = () => {} } = {}) {
  const options = { language: config.language, maxItems: config.maxItems, runUrl };
  const targets = [];
  if (config.slackWebhook) {
    targets.push(['Slack', 'slack', (m) => sendSlack(config.slackWebhook, m, http)]);
  }
  if (config.discordWebhook) {
    targets.push(['Discord', 'discord', (m) => sendDiscord(config.discordWebhook, m, http)]);
  }
  if (config.telegramBotToken && config.telegramChatId) {
    targets.push(['Telegram', 'telegram', (m) => sendTelegram(config.telegramBotToken, config.telegramChatId, m, http)]);
  }

  const secrets = [config.slackWebhook, config.discordWebhook, config.telegramBotToken];
  const sent = [];
  const failed = [];
  for (const [target, platform, send] of targets) {
    try {
      const messages = chatMessages(result, platform, options);
      await send(messages);
      sent.push({ target, messages: messages.length });
      log(`${target}: sent ${messages.length} message(s).`);
    } catch (err) {
      failed.push({ target, error: redact(err?.message ?? err, secrets) });
    }
  }
  return { sent, failed };
}
