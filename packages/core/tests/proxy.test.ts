import { describe, expect, it } from 'vitest';
import {
  createProxyPoolFromEnv,
  maskProxyUrl,
  ProxyPool,
} from '../src/index.js';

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
});
