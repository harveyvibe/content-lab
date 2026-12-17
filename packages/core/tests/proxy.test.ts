import { afterEach, describe, expect, it } from 'vitest';
import {
  createProxiedFetch,
  createProxyPoolFromEnv,
  maskProxyUrl,
  ProxyPool,
} from '../src/index.js';
import { getSystemYouTubeApiKeyPool } from '../src/youtube/hybrid.js';

describe('youtube/proxy', () => {
  it('rotates round-robin across proxies and masks credentials in stats', () => {
    const pool = createProxyPoolFromEnv(
      'http://user1:secretpass@10.0.0.1:8080, http://user2:otherpass@10.0.0.2:8080',
    );
    expect(pool.hasProxies).toBe(true);

    expect(pool.nextProxy(1000)).toBe('http://user1:secretpass@10.0.0.1:8080');
    expect(pool.nextProxy(1000)).toBe('http://user2:otherpass@10.0.0.2:8080');
    expect(pool.nextProxy(1000)).toBe('http://user1:secretpass@10.0.0.1:8080');

    const stats = pool.getStats(1000);
    expect(stats.totalProxies).toBe(2);
    expect(stats.healthyProxies).toBe(2);
    expect(JSON.stringify(stats)).not.toContain('secretpass');
    expect(JSON.stringify(stats)).not.toContain('otherpass');
    expect(maskProxyUrl('http://u:p@1.2.3.4:9000')).not.toContain('p@');
  });

  it('cools down failed proxies and recovers once cooldown expires', () => {
    const pool = new ProxyPool([
      'http://10.0.0.1:8080',
      'http://10.0.0.2:8080',
    ]);

    pool.markFailed('http://10.0.0.1:8080', 30_000, 10_000);
    expect(pool.getStats(15_000).healthyProxies).toBe(1);
    expect(pool.nextProxy(15_000)).toBe('http://10.0.0.2:8080');
    expect(pool.nextProxy(15_000)).toBe('http://10.0.0.2:8080');

    // After cooldown expires, node 1 is eligible again
    expect(pool.getStats(45_000).healthyProxies).toBe(2);
    pool.markSuccess('http://10.0.0.1:8080');
    expect(pool.getStats(45_000).proxies[0]?.successCount).toBe(1);
  });

  it('retries across proxies on 429/503 and marks failed/healthy nodes accurately', async () => {
    const pool = new ProxyPool([
      'http://10.0.0.1:8080',
      'http://10.0.0.2:8080',
    ]);
    const seenDispatchers: string[] = [];
    const pFetch = createProxiedFetch(pool, {
      agentFactory: (url) => ({ proxyUrl: url }),
      baseFetch: (async (
        _input: RequestInfo | URL,
        init?: RequestInit & { dispatcher?: { proxyUrl: string } },
      ) => {
        const proxy = init?.dispatcher?.proxyUrl ?? 'direct';
        seenDispatchers.push(proxy);
        if (proxy === 'http://10.0.0.1:8080') {
          return new Response('rate limited', { status: 429 });
        }
        return new Response('ok', { status: 200 });
      }) as typeof fetch,
    });

    const res = await pFetch('https://www.youtube.com/youtubei/v1/browse');
    expect(res.status).toBe(200);
    expect(seenDispatchers).toEqual([
      'http://10.0.0.1:8080',
      'http://10.0.0.2:8080',
    ]);
    expect(pool.getStats().healthyProxies).toBe(1);
    expect(pool.getStats().proxies[0]?.failCount).toBe(1);
    expect(pool.getStats().proxies[1]?.successCount).toBe(1);
  });

  it('delegates directly to baseFetch when pool has no proxies and handles Request retries on 503/network throw', async () => {
    const emptyPool = new ProxyPool([]);
    let calledWithoutDispatcher = false;
    const directFetch = createProxiedFetch(emptyPool, {
      baseFetch: (async (
        _input: RequestInfo | URL,
        init?: RequestInit & { dispatcher?: unknown },
      ) => {
        calledWithoutDispatcher = init?.dispatcher === undefined;
        return new Response('direct', { status: 200 });
      }) as typeof fetch,
    });

    const directRes = await directFetch('https://www.youtube.com/feeds/videos.xml');
    expect(directRes.status).toBe(200);
    expect(calledWithoutDispatcher).toBe(true);

    const pool = new ProxyPool([
      'http://10.0.0.1:8080',
      'http://10.0.0.2:8080',
      'http://10.0.0.3:8080',
    ]);
    let agentCreates = 0;
    const seenProxies: string[] = [];
    const pFetch = createProxiedFetch(pool, {
      maxRetries: 2,
      agentFactory: (url) => {
        agentCreates += 1;
        return { proxyUrl: url };
      },
      baseFetch: (async (
        _input: RequestInfo | URL,
        init?: RequestInit & { dispatcher?: { proxyUrl: string } },
      ) => {
        const proxy = init?.dispatcher?.proxyUrl ?? 'direct';
        seenProxies.push(proxy);
        if (proxy === 'http://10.0.0.1:8080') {
          throw new Error('ECONNRESET');
        }
        if (proxy === 'http://10.0.0.2:8080') {
          return new Response('unavailable', { status: 503 });
        }
        return new Response('ok', { status: 200 });
      }) as typeof fetch,
    });

    const req = new Request('https://www.youtube.com/youtubei/v1/player', {
      method: 'POST',
      body: JSON.stringify({ videoId: 'dQw4w9WgXcQ' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const retryRes = await pFetch(req);
    expect(retryRes.status).toBe(200);
    expect(seenProxies).toEqual([
      'http://10.0.0.1:8080',
      'http://10.0.0.2:8080',
      'http://10.0.0.3:8080',
    ]);
    expect(agentCreates).toBe(3);

    // Calling again reuses cached agent for healthy proxy 3
    await pFetch('https://www.youtube.com/youtubei/v1/next');
    expect(agentCreates).toBe(3);
  });

  describe('getSystemYouTubeApiKeyPool', () => {
    const savedKeys = process.env.YOUTUBE_API_KEYS;
    const savedSingle = process.env.YOUTUBE_API_KEY;

    afterEach(() => {
      if (savedKeys === undefined) delete process.env.YOUTUBE_API_KEYS;
      else process.env.YOUTUBE_API_KEYS = savedKeys;
      if (savedSingle === undefined) delete process.env.YOUTUBE_API_KEY;
      else process.env.YOUTUBE_API_KEY = savedSingle;
    });

    it('parses YOUTUBE_API_KEYS comma-separated pool with YOUTUBE_API_KEY fallback deduplicated', () => {
      const keys = getSystemYouTubeApiKeyPool({
        YOUTUBE_API_KEYS: 'keyA, keyB , keyA',
        YOUTUBE_API_KEY: 'keyC',
      });
      expect(keys).toEqual(['keyA', 'keyB', 'keyC']);

      const fallbackOnly = getSystemYouTubeApiKeyPool({
        YOUTUBE_API_KEY: 'keySingle',
      });
      expect(fallbackOnly).toEqual(['keySingle']);
    });
  });
});
