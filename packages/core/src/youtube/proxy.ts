import type { ProxyPoolStats } from '../types.js';

interface ProxyNodeState {
  url: string;
  maskedUrl: string;
  successCount: number;
  failCount: number;
  cooldownUntilMs: number;
}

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
