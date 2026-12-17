import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  checkRateLimit,
  ensureCloudDbReady,
  hashClientIp,
  resetCloudDbForTesting,
} from '../src/index.js';

let tempDir = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clab-rl-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'ratelimit.db');
  resetCloudDbForTesting();
  await ensureCloudDbReady();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

afterAll(async () => {
  delete process.env.CONTENT_LAB_DB_PATH;
  resetCloudDbForTesting();
  await new Promise((r) => setTimeout(r, 50));
  if (tempDir && fs.existsSync(tempDir)) {
    try {
      fs.rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
    } catch {
      // Windows libsql file handle release can lag past test exit
    }
  }
});

describe('security/rate-limit', () => {
  it('enforces fixed-window rate limits and hashes IPs deterministically with salt', async () => {
    const h1 = hashClientIp('203.0.113.9', 'salt-1');
    const h2 = hashClientIp('203.0.113.9', 'salt-1');
    const h3 = hashClientIp('203.0.113.9', 'salt-2');
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toContain('203.0.113.9');

    const k = `rl:test:${Date.now()}`;
    const first = await checkRateLimit({ key: k, limit: 2, windowSeconds: 60 });
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);

    const second = await checkRateLimit({ key: k, limit: 2, windowSeconds: 60 });
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);

    const third = await checkRateLimit({ key: k, limit: 2, windowSeconds: 60 });
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
  });

  it('uses Upstash Redis REST pipeline (INCR + EXPIRE) when configured', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.upstash.example.com';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'upstash-test-token';

    let capturedUrl = '';
    let capturedAuth = '';
    let capturedCommands: unknown = null;
    vi.stubGlobal(
      'fetch',
      (async (url: RequestInfo | URL, init?: RequestInit) => {
        capturedUrl = String(url);
        const headers = new Headers(init?.headers);
        capturedAuth = headers.get('authorization') ?? '';
        capturedCommands = JSON.parse(String(init?.body ?? '[]'));
        return new Response(JSON.stringify([{ result: 3 }, { result: 1 }]), {
          status: 200,
        });
      }) as typeof fetch,
    );

    const res = await checkRateLimit({
      key: 'rl:upstash:test',
      limit: 5,
      windowSeconds: 60,
    });
    expect(res.allowed).toBe(true);
    expect(res.remaining).toBe(2);
    expect(capturedUrl).toBe('https://redis.upstash.example.com/pipeline');
    expect(capturedAuth).toBe('Bearer upstash-test-token');
    expect(Array.isArray(capturedCommands)).toBe(true);
    expect((capturedCommands as unknown[][])[0]?.[0]).toBe('INCR');
    expect((capturedCommands as unknown[][])[1]?.[0]).toBe('EXPIRE');
  });
});
