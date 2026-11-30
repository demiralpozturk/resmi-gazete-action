export class HttpError extends Error {
  constructor(message, { status, retryable = false } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.retryable = retryable;
  }
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const MAX_RETRY_AFTER_MS = 60_000;

async function retryAfterMs(response) {
  const header = response.headers?.get?.('retry-after');
  if (header && !Number.isNaN(Number(header))) return Number(header) * 1000;
  try {
    const body = await response.clone().json();
    const seconds = body?.retry_after ?? body?.parameters?.retry_after;
    if (typeof seconds === 'number') return seconds * 1000;
  } catch {
    // Body is not JSON; fall back to the default back-off.
  }
  return null;
}

/**
 * fetch() with a timeout and retries for network errors, HTTP 429 and 5xx.
 *
 * `label` is used in error messages instead of the URL, so that URLs that
 * contain secrets (webhooks, bot tokens) never end up in logs.
 */
export async function fetchWithRetry(url, init = {}, options = {}) {
  const {
    fetchImpl = globalThis.fetch,
    retries = 2,
    timeoutMs = 15_000,
    retryDelayMs = 1_000,
    sleep = defaultSleep,
    label = 'request',
  } = options;

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      const reason = err?.name === 'TimeoutError' ? `timed out after ${timeoutMs} ms` : 'network error';
      lastError = new HttpError(`${label} failed: ${reason}`, { retryable: true });
      if (attempt < retries) await sleep(retryDelayMs * 2 ** attempt);
      continue;
    }

    if (response.status === 429 || response.status >= 500) {
      lastError = new HttpError(`${label} failed with HTTP ${response.status}`, {
        status: response.status,
        retryable: true,
      });
      const wait = attempt < retries && response.status === 429 ? await retryAfterMs(response) : null;
      await response.body?.cancel?.().catch(() => {});
      if (attempt < retries) await sleep(Math.min(wait ?? retryDelayMs * 2 ** attempt, MAX_RETRY_AFTER_MS));
      continue;
    }
    return response;
  }
  throw lastError;
}

/** GET a JSON document. Returns null on 404, throws HttpError otherwise. */
export async function getJson(url, options = {}) {
  const href = String(url);
  const response = await fetchWithRetry(
    href,
    { headers: { accept: 'application/json', 'user-agent': 'resmi-gazete-action' } },
    { label: `GET ${href}`, ...options },
  );
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new HttpError(`GET ${href} failed with HTTP ${response.status}`, { status: response.status });
  }
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(`GET ${href} returned invalid JSON`, { status: response.status });
  }
}
