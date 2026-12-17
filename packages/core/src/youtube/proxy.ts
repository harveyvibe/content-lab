import { ProxyAgent, fetch as undiciFetch } from 'undici';
import type { ProxyPoolStats } from '../types.js';

interface ProxyNodeState {
  url: string;
  maskedUrl: string;
  successCount: number;
  failCount: number;
  cooldownUntilMs: number;
}

export interface CreateProxiedFetchOptions {
  maxRetries?: number;
  baseFetch?: typeof fetch;
  agentFactory?: (proxyUrl: string) => unknown;
}

type FetchInitWithDispatcher = RequestInit & { dispatcher?: unknown };

export function maskProxyUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) {
      parsed.username = parsed.username ? '***' : '';
      parsed.password = parsed.password ? '***' : '';
    }
    return parsed.toString();
  } catch {
    return '***invalid-proxy-url***';
  }
}

export class ProxyPool {
  private readonly nodes: ProxyNodeState[];
  private cursor = 0;

  constructor(proxyUrls: string[]) {
    const unique = Array.from(
      new Set(proxyUrls.map((u) => u.trim()).filter(Boolean)),
    );
    this.nodes = unique.map((url) => ({
      url,
      maskedUrl: maskProxyUrl(url),
      successCount: 0,
      failCount: 0,
      cooldownUntilMs: 0,
    }));
  }

  get hasProxies(): boolean {
    return this.nodes.length > 0;
  }

  nextProxy(nowMs = Date.now()): string | null {
    if (this.nodes.length === 0) return null;
    for (let offset = 0; offset < this.nodes.length; offset += 1) {
      const idx = (this.cursor + offset) % this.nodes.length;
      const candidate = this.nodes[idx]!;
      if (candidate.cooldownUntilMs <= nowMs) {
        this.cursor = (idx + 1) % this.nodes.length;
        return candidate.url;
      }
    }
    // If all proxies are currently cooling down, rotate to next slot anyway as last resort
    const fallback = this.nodes[this.cursor % this.nodes.length]!;
    this.cursor = (this.cursor + 1) % this.nodes.length;
    return fallback.url;
  }

  markSuccess(url: string): void {
    const node = this.nodes.find((n) => n.url === url);
    if (!node) return;
    node.successCount += 1;
    node.cooldownUntilMs = 0;
  }

  markFailed(url: string, cooldownMs = 60_000, nowMs = Date.now()): void {
    const node = this.nodes.find((n) => n.url === url);
    if (!node) return;
    node.failCount += 1;
    node.cooldownUntilMs = nowMs + Math.max(1000, cooldownMs);
  }

  getStats(nowMs = Date.now()): ProxyPoolStats {
    const proxies = this.nodes.map((n) => {
      const healthy = n.cooldownUntilMs <= nowMs;
      return {
        maskedUrl: n.maskedUrl,
        healthy,
        successCount: n.successCount,
        failCount: n.failCount,
        cooldownUntil: healthy ? null : new Date(n.cooldownUntilMs).toISOString(),
      };
    });
    return {
      enabled: this.nodes.length > 0,
      totalProxies: this.nodes.length,
      healthyProxies: proxies.filter((p) => p.healthy).length,
      proxies,
    };
  }
}

export function createProxyPoolFromEnv(
  rawEnv = process.env.CONTENT_LAB_PROXY_URLS,
): ProxyPool {
  if (!rawEnv || !rawEnv.trim()) {
    return new ProxyPool([]);
  }
  const urls = rawEnv
    .split(/[\r\n,]+/)
    .map((u) => u.trim())
    .filter(Boolean);
  return new ProxyPool(urls);
}

export const defaultProxyPool = createProxyPoolFromEnv();

async function resolveRetryableFetchArgs(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
): Promise<{ target: RequestInfo | URL; baseInit: RequestInit }> {
  if (typeof input === 'string' || input instanceof URL) {
    return { target: input, baseInit: init ?? {} };
  }

  // Request instance (e.g. from youtubei.js HTTPClient): normalize to URL + RequestInit
  // so retries across proxies never hit "body already used" or cross-realm Request mismatch.
  const method = init?.method ?? input.method;
  const rawHeaders = init?.headers ?? input.headers;
  const headers =
    rawHeaders instanceof Headers
      ? Object.fromEntries(rawHeaders.entries())
      : rawHeaders;
  const redirect = init?.redirect ?? input.redirect;
  const signal = init?.signal ?? input.signal;
  let body = init?.body;
  if (
    body === undefined &&
    input.body !== null &&
    method !== 'GET' &&
    method !== 'HEAD'
  ) {
    body = await input.clone().arrayBuffer();
  }

  const normalizedInit: RequestInit = {
    ...init,
    method,
    headers,
    redirect,
    signal,
    ...(body !== undefined ? { body } : {}),
  };

  return { target: input.url, baseInit: normalizedInit };
}

export function createProxiedFetch(
  pool: ProxyPool,
  options: CreateProxiedFetchOptions = {},
): typeof fetch {
  const maxRetries = Math.max(0, options.maxRetries ?? 2);
  const agentCache = new Map<string, unknown>();

  const getDispatcher = (proxyUrl: string): unknown => {
    let cached = agentCache.get(proxyUrl);
    if (!cached) {
      cached = options.agentFactory
        ? options.agentFactory(proxyUrl)
        : new ProxyAgent(proxyUrl);
      agentCache.set(proxyUrl, cached);
    }
    return cached;
  };

  return (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    if (!pool.hasProxies) {
      const directFetch = options.baseFetch ?? fetch;
      return directFetch(input, init);
    }

    const proxyFetch =
      options.baseFetch ?? (undiciFetch as unknown as typeof fetch);
    const { target, baseInit } = await resolveRetryableFetchArgs(input, init);

    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const proxyUrl = pool.nextProxy();
      if (!proxyUrl) {
        const directFetch = options.baseFetch ?? fetch;
        return directFetch(input, init);
      }

      const dispatcher = getDispatcher(proxyUrl);
      const nextInit: FetchInitWithDispatcher = {
        ...baseInit,
        dispatcher,
      };

      try {
        const res = await proxyFetch(target, nextInit);
        if (res.status === 429 || res.status === 403 || res.status >= 500) {
          pool.markFailed(proxyUrl);
          if (attempt < maxRetries) {
            await res.body?.cancel().catch(() => {});
            continue;
          }
          return res;
        }
        if (res.status >= 200 && res.status < 300) {
          pool.markSuccess(proxyUrl);
        }
        return res;
      } catch (err) {
        if (baseInit.signal?.aborted) {
          throw err;
        }
        pool.markFailed(proxyUrl);
        lastError = err;
        if (attempt >= maxRetries) {
          throw err;
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Proxied fetch failed across all retries.');
  }) as typeof fetch;
}

export const proxiedFetch: typeof fetch = createProxiedFetch(defaultProxyPool);
