import { setTimeout as delay } from "node:timers/promises";

export const APP_USER_AGENT =
  "UltraCyclingStats/1.0 (+https://github.com/vapomarkt/ultracyclingstats; self-hosted cycling stats)";

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024; // 16 MB (allows 6.8 MB Grand Tour pages)
const DEFAULT_MIN_HOST_DELAY_MS = 350;
const DEFAULT_RETRIES = 2;

export class HttpError extends Error {
  readonly status: number;
  readonly url: string;

  constructor(message: string, status: number, url: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.url = url;
  }
}

export class HttpBlockedError extends HttpError {
  constructor(message: string, status: number, url: string) {
    super(message, status, url);
    this.name = "HttpBlockedError";
  }
}

export class HttpGuardError extends Error {
  readonly url: string;

  constructor(message: string, url: string) {
    super(message);
    this.name = "HttpGuardError";
    this.url = url;
  }
}

export interface PoliteFetchOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  minDelayMs?: number;
  retries?: number;
  maxBytes?: number;
  useBotUserAgent?: boolean;
  accept?: string;
}

export interface FetchTextResult {
  text: string;
  status: number;
  finalUrl: string;
  contentType: string;
}

// Per-host rate-limiter state stored on globalThis so dev HMR preserves politeness.
interface RateLimiterState {
  hostNextAllowedAt: Map<string, number>;
  hostQueue: Map<string, Promise<void>>;
}

const globalForHttp = globalThis as unknown as {
  __ucsHttpLimiter?: RateLimiterState;
};

function getLimiterState(): RateLimiterState {
  if (!globalForHttp.__ucsHttpLimiter) {
    globalForHttp.__ucsHttpLimiter = {
      hostNextAllowedAt: new Map<string, number>(),
      hostQueue: new Map<string, Promise<void>>(),
    };
  }
  return globalForHttp.__ucsHttpLimiter;
}

/**
 * Hard URL guardrails per source-specs.md:
 * 1. Never call Cloudflare-gated FirstCycling /ranking.php*, /race.php, /rider.php
 * 2. Never call Domestique /en/cycling-teams/{slug}/ (50 MB OOM payload)
 */
export function assertUrlAllowed(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new HttpGuardError(`Invalid URL: ${rawUrl}`, rawUrl);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new HttpGuardError(
      `Unsupported protocol "${parsed.protocol}"`,
      rawUrl
    );
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();

  if (host === "firstcycling.com" || host === "www.firstcycling.com") {
    if (
      pathname.startsWith("/ranking.php") ||
      pathname.startsWith("/race.php") ||
      pathname.startsWith("/rider.php")
    ) {
      throw new HttpGuardError(
        `Blocked FirstCycling endpoint by guardrail (WAF/Cloudflare-gated): ${parsed.pathname}`,
        rawUrl
      );
    }
  }

  if (
    host === "domestiquecycling.com" ||
    host === "www.domestiquecycling.com"
  ) {
    if (/^\/en\/cycling-teams\/[^/]+\/?$/.test(pathname)) {
      throw new HttpGuardError(
        `Blocked Domestique team detail page by guardrail (50MB payload hazard): ${parsed.pathname}`,
        rawUrl
      );
    }
  }

  return parsed;
}

async function acquireHostSlot(hostname: string, minDelayMs: number): Promise<void> {
  if (minDelayMs <= 0) return;

  const state = getLimiterState();
  const previous = state.hostQueue.get(hostname) ?? Promise.resolve();

  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  state.hostQueue.set(hostname, previous.then(() => next));

  await previous;
  try {
    const now = Date.now();
    const nextAllowed = state.hostNextAllowedAt.get(hostname) ?? 0;
    const waitMs = nextAllowed - now;
    if (waitMs > 0) {
      await delay(waitMs);
    }
    state.hostNextAllowedAt.set(hostname, Date.now() + minDelayMs);
  } finally {
    release();
  }
}

function isCloudflareChallenge(
  status: number,
  headers: Headers,
  bodySample?: string
): boolean {
  if (headers.get("cf-mitigated")?.toLowerCase().includes("challenge")) {
    return true;
  }
  if (status === 403 && bodySample) {
    const lower = bodySample.slice(0, 4096).toLowerCase();
    if (
      lower.includes("<title>just a moment") ||
      lower.includes("cf-browser-verification") ||
      lower.includes("challenge-platform") ||
      lower.includes("verify you are human")
    ) {
      return true;
    }
  }
  return false;
}

async function readResponseTextCapped(
  response: Response,
  maxBytes: number,
  url: string
): Promise<string> {
  const clHeader = response.headers.get("content-length");
  if (clHeader) {
    const declared = Number.parseInt(clHeader, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpGuardError(
        `Response Content-Length (${declared} bytes) exceeds cap (${maxBytes} bytes)`,
        url
      );
    }
  }

  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new HttpGuardError(
          `Response body exceeded cap (${maxBytes} bytes)`,
          url
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

/**
 * Polite HTTP fetch returning UTF-8 text.
 * - Enforces per-host rate limiting (>= 250ms default 350ms)
 * - Enforces URL guardrails & max response size
 * - Retries ONLY on network failures or HTTP 5xx (NEVER 403/404/Cloudflare)
 */
export async function fetchText(
  url: string,
  options: PoliteFetchOptions = {}
): Promise<FetchTextResult> {
  const parsed = assertUrlAllowed(url);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const minDelayMs = options.minDelayMs ?? DEFAULT_MIN_HOST_DELAY_MS;
  const maxRetries = Math.max(0, options.retries ?? DEFAULT_RETRIES);
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const method = options.method ?? "GET";

  const headers: Record<string, string> = {
    "User-Agent": options.useBotUserAgent ? APP_USER_AGENT : BROWSER_USER_AGENT,
    Accept:
      options.accept ??
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9,de;q=0.8",
    ...options.headers,
  };

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    await acquireHostSlot(parsed.hostname.toLowerCase(), minDelayMs);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: options.body,
        redirect: "follow",
        signal: controller.signal,
      });

      const contentType = response.headers.get("content-type") ?? "";

      if (response.status === 403) {
        let sample = "";
        try {
          sample = await readResponseTextCapped(response, 32 * 1024, url);
        } catch {
          // Ignore body read error on 403
        }
        const blocked = isCloudflareChallenge(403, response.headers, sample);
        throw new HttpBlockedError(
          blocked
            ? `Blocked by bot/Cloudflare challenge (HTTP 403): ${url}`
            : `Access forbidden (HTTP 403): ${url}`,
          403,
          url
        );
      }

      if (response.status === 404 || response.status === 410) {
        throw new HttpError(
          `Resource not found (HTTP ${response.status}): ${url}`,
          response.status,
          url
        );
      }

      if (response.status >= 400 && response.status < 500) {
        throw new HttpError(
          `Client error (HTTP ${response.status}): ${url}`,
          response.status,
          url
        );
      }

      if (response.status >= 500) {
        const err = new HttpError(
          `Server error (HTTP ${response.status}): ${url}`,
          response.status,
          url
        );
        if (attempt < maxRetries) {
          lastError = err;
          await delay(500 * Math.pow(2, attempt));
          continue;
        }
        throw err;
      }

      const text = await readResponseTextCapped(response, maxBytes, url);

      if (isCloudflareChallenge(response.status, response.headers, text)) {
        throw new HttpBlockedError(
          `Blocked by Cloudflare challenge page: ${url}`,
          403,
          url
        );
      }

      return {
        text,
        status: response.status,
        finalUrl: response.url || url,
        contentType,
      };
    } catch (error) {
      if (
        error instanceof HttpBlockedError ||
        error instanceof HttpGuardError ||
        (error instanceof HttpError && error.status < 500)
      ) {
        throw error;
      }

      lastError = error;
      if (attempt < maxRetries) {
        await delay(500 * Math.pow(2, attempt));
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to fetch ${url}`);
}

/**
 * Polite GET request returning parsed JSON.
 */
export async function fetchJson<T>(
  url: string,
  options: PoliteFetchOptions = {}
): Promise<T> {
  const { text } = await fetchText(url, {
    ...options,
    accept: options.accept ?? "application/json, text/plain, */*",
  });
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    const snippet = text.slice(0, 160).replace(/\s+/g, " ");
    throw new Error(
      `Invalid JSON from ${url}: ${error instanceof Error ? error.message : String(error)} (body: ${snippet})`
    );
  }
}

/**
 * Polite POST application/x-www-form-urlencoded request returning parsed JSON.
 * Used for UCI DataRide Kendo/AJAX endpoints.
 */
export async function fetchPostFormJson<T>(
  url: string,
  formBody: string | URLSearchParams,
  options: PoliteFetchOptions = {}
): Promise<T> {
  const body =
    typeof formBody === "string" ? formBody : formBody.toString();
  const { text } = await fetchText(url, {
    ...options,
    method: "POST",
    body,
    accept: options.accept ?? "application/json, text/javascript, */*; q=0.01",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "X-Requested-With": "XMLHttpRequest",
      ...options.headers,
    },
  });

  try {
    return JSON.parse(text) as T;
  } catch (error) {
    const snippet = text.slice(0, 160).replace(/\s+/g, " ");
    throw new Error(
      `Invalid JSON response from POST ${url}: ${error instanceof Error ? error.message : String(error)} (body: ${snippet})`
    );
  }
}

/**
 * Extracts a JSON object or array assigned to an inline JS variable like
 * `var race_calendar = {...};` or `var rider_data = {...};` using O(n)
 * balanced brace/bracket scanning with full string/escape awareness.
 * Safe for multi-megabyte embedded payloads (e.g. 6.8 MB Grand Tour pages).
 */
export function extractJsVarJson<T>(html: string, varName: string): T | null {
  if (!html || !varName) return null;

  const escaped = varName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?:\\b(?:var|let|const)\\s+${escaped}|\\bwindow\\.${escaped})\\s*=\\s*`,
    "g"
  );

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    let idx = match.index + match[0].length;
    const len = html.length;

    while (idx < len) {
      const ch = html.charCodeAt(idx);
      // space, tab, LF, CR
      if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
        idx++;
      } else {
        break;
      }
    }

    if (idx >= len) return null;

    const openChar = html.charCodeAt(idx);
    // Must begin with '{' (123) or '[' (91)
    if (openChar !== 123 && openChar !== 91) {
      continue;
    }

    const startIdx = idx;
    let depth = 0;
    let inString = false;
    let escapedChar = false;
    let endIdx = -1;

    for (let i = startIdx; i < len; i++) {
      const code = html.charCodeAt(i);

      if (inString) {
        if (escapedChar) {
          escapedChar = false;
        } else if (code === 92) {
          // '\\'
          escapedChar = true;
        } else if (code === 34) {
          // '"'
          inString = false;
        }
        continue;
      }

      if (code === 34) {
        // '"'
        inString = true;
      } else if (code === 123 || code === 91) {
        // '{' or '['
        depth++;
      } else if (code === 125 || code === 93) {
        // '}' or ']'
        depth--;
        if (depth === 0) {
          endIdx = i;
          break;
        }
        if (depth < 0) {
          break;
        }
      }
    }

    if (endIdx > startIdx) {
      const rawJson = html.slice(startIdx, endIdx + 1);
      try {
        return JSON.parse(rawJson) as T;
      } catch {
        // Keep scanning in case an earlier comment/snippet matched
        continue;
      }
    }
  }

  return null;
}

/**
 * Resolves relative or protocol-relative (`//host/...`) URLs cleanly against a base URL.
 */
export function resolveUrl(href: string | null | undefined, baseUrl: string): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed || trimmed === "#" || trimmed.startsWith("javascript:")) {
    return null;
  }
  try {
    if (trimmed.startsWith("//")) {
      const base = new URL(baseUrl);
      return `${base.protocol}${trimmed}`;
    }
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return null;
  }
}

/**
 * Resets internal per-host rate limiter state (primarily for unit tests).
 */
export function resetHttpLimiterForTests(): void {
  const state = getLimiterState();
  state.hostNextAllowedAt.clear();
  state.hostQueue.clear();
}
