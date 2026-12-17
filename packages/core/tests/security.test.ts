import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  assertSafeExternalUrl,
  checkRateLimit,
  ensureDbReady,
  fetchSingleThumbnailVector,
  hashClientIp,
  isPrivateOrReservedIp,
  resetDbForTesting,
  runAiCompletion,
  safeFetchExternal,
  SsrfBlockedError,
  testAiProvider,
} from '../src/index.js';

let tempDir = '';
const SAVED_ENV = { ...process.env };

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clab-sec-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'security.db');
  resetDbForTesting();
  await ensureDbReady();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.CONTENT_LAB_CLOUD_MODE;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
});

afterAll(async () => {
  process.env = { ...SAVED_ENV };
  resetDbForTesting();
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

describe('security/ssrf & rate-limit', () => {
  it('blocks private IPv4/IPv6 ranges, AWS metadata IPs, and non-HTTPS URLs in strict mode', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('10.12.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('100.64.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('0.0.0.0')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('fc00::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);

    await expect(assertSafeExternalUrl('http://127.0.0.1:8080/a.jpg')).rejects.toThrow(
      SsrfBlockedError,
    );
    await expect(
      assertSafeExternalUrl('https://169.254.169.254/latest/meta-data'),
    ).rejects.toThrow(SsrfBlockedError);
    await expect(assertSafeExternalUrl('https://10.0.0.1/secret')).rejects.toThrow(
      SsrfBlockedError,
    );
    await expect(assertSafeExternalUrl('http://[::1]:8080/')).rejects.toThrow(
      SsrfBlockedError,
    );
    await expect(
      assertSafeExternalUrl('https://evil.example.com/thumb.jpg', {
        dnsLookup: async () => [{ address: '10.0.0.42' }],
      }),
    ).rejects.toThrow(SsrfBlockedError);

    const ok = await assertSafeExternalUrl(
      'https://i.ytimg.com/vi/abc/hqdefault.jpg',
      {
        dnsLookup: async () => [{ address: '142.250.190.78' }],
      },
    );
    expect(ok.hostname).toBe('i.ytimg.com');

    // Local Mode opt-in allows http://localhost / 127.0.0.1 while still blocking metadata IPs
    const localUrl = await assertSafeExternalUrl('http://127.0.0.1:11434/api/chat', {
      allowHttpLocalhost: true,
    });
    expect(localUrl.hostname).toBe('127.0.0.1');
    await expect(
      assertSafeExternalUrl('http://169.254.169.254/latest/meta-data', {
        allowHttpLocalhost: true,
      }),
    ).rejects.toThrow(SsrfBlockedError);
  });

  it('blocks 302 redirects from public hosts to internal/loopback targets', async () => {
    const requestedUrls: string[] = [];
    await expect(
      safeFetchExternal('https://public.example.com/thumb.jpg', {
        dnsLookup: async (host) => {
          if (host === 'public.example.com') {
            return [{ address: '93.184.216.34' }];
          }
          return [{ address: '127.0.0.1' }];
        },
        fetchFn: (async (input) => {
          const urlStr = String(input);
          requestedUrls.push(urlStr);
          return new Response(null, {
            status: 302,
            headers: { location: 'http://127.0.0.1/latest/meta-data' },
          });
        }) as typeof fetch,
      }),
    ).rejects.toThrow(SsrfBlockedError);

    expect(requestedUrls).toEqual(['https://public.example.com/thumb.jpg']);
  });

  it('aborts and rejects payloads exceeding 5MB before buffering full body', async () => {
    // 1. Eager Content-Length rejection
    await expect(
      safeFetchExternal('https://cdn.example.com/huge.jpg', {
        maxBytes: 5 * 1024 * 1024,
        dnsLookup: async () => [{ address: '93.184.216.34' }],
        fetchFn: (async () =>
          new Response('x', {
            status: 200,
            headers: { 'content-length': String(6 * 1024 * 1024) },
          })) as typeof fetch,
      }),
    ).rejects.toThrow(SsrfBlockedError);

    // 2. Streaming chunked body > 5MB without Content-Length
    let chunksPulled = 0;
    let streamCancelled = false;
    const hugeStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (chunksPulled >= 8) {
          controller.close();
          return;
        }
        chunksPulled += 1;
        controller.enqueue(new Uint8Array(1024 * 1024));
      },
      cancel() {
        streamCancelled = true;
      },
    });

    await expect(
      safeFetchExternal('https://cdn.example.com/stream.jpg', {
        maxBytes: 5 * 1024 * 1024,
        dnsLookup: async () => [{ address: '93.184.216.34' }],
        fetchFn: (async () => new Response(hugeStream, { status: 200 })) as typeof fetch,
      }),
    ).rejects.toThrow(SsrfBlockedError);

    expect(streamCancelled).toBe(true);
    expect(chunksPulled).toBeLessThan(8);
  });

  it('enforces Cloud Mode guards on thumbnail fetch, custom AI baseUrl, and Ollama', async () => {
    await expect(
      fetchSingleThumbnailVector('vid_ssrf', 'http://127.0.0.1/internal.jpg'),
    ).rejects.toThrow(SsrfBlockedError);

    process.env.CONTENT_LAB_CLOUD_MODE = 'true';

    await expect(
      runAiCompletion({
        provider: 'ollama',
        model: 'llama3.2',
        baseUrl: 'http://127.0.0.1:11434',
        systemPrompt: 'sys',
        userPrompt: 'hi',
      }),
    ).rejects.toThrow('Local Ollama is disabled in Cloud Mode.');

    await expect(
      testAiProvider({
        provider: 'ollama',
        model: 'llama3.2',
        apiKey: '',
        baseUrl: 'http://127.0.0.1:11434',
      }),
    ).rejects.toThrow('Local Ollama is disabled in Cloud Mode.');

    await expect(
      testAiProvider({
        provider: 'custom',
        model: 'gpt-4o-mini',
        apiKey: 'sk-test',
        baseUrl: 'http://127.0.0.1:8080/v1',
      }),
    ).rejects.toThrow(SsrfBlockedError);
  });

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
