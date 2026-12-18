import crypto from 'node:crypto';
import { getRawLibsqlClient } from '@content-lab/core';
import { ensureCloudDbReady } from '../db/init.js';

export interface CheckRateLimitInput {
  key: string;
  limit: number;
  windowSeconds: number;
}

export interface CheckRateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

export function hashClientIp(rawIp: string, salt?: string): string {
  const resolvedSalt =
    salt ??
    process.env.CONTENT_LAB_TRIAL_IP_SALT ??
    'content-lab-default-salt';
  const normalizedIp = rawIp.trim() || 'unknown';
  return crypto
    .createHash('sha256')
    .update(`${resolvedSalt}:${normalizedIp}`)
    .digest('hex');
}

async function checkRateLimitUpstash(
  key: string,
  limit: number,
  windowSeconds: number,
  nowMs: number,
  upstashUrl: string,
  upstashToken: string,
): Promise<CheckRateLimitResult | null> {
  const windowMs = windowSeconds * 1000;
  const bucketIndex = Math.floor(nowMs / windowMs);
  const resetAtMs = (bucketIndex + 1) * windowMs;
  const redisKey = `${key}:${bucketIndex}`;
  const endpoint = `${upstashUrl.replace(/\/+$/, '')}/pipeline`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(4000),
      headers: {
        Authorization: `Bearer ${upstashToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', redisKey],
        ['EXPIRE', redisKey, windowSeconds],
      ]),
    });

    if (!res.ok) return null;

    const payload = (await res.json()) as Array<{
      result?: number | string;
      error?: string;
    }>;
    const rawCount = payload?.[0]?.result;
    const count =
      typeof rawCount === 'number'
        ? rawCount
        : Number.parseInt(String(rawCount ?? ''), 10);
    if (!Number.isFinite(count) || count <= 0) {
      return null;
    }

    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAtMs,
    };
  } catch {
    return null;
  }
}

export async function checkRateLimit(
  input: CheckRateLimitInput,
): Promise<CheckRateLimitResult> {
  const nowMs = Date.now();
  const windowSeconds = Math.max(1, Math.floor(input.windowSeconds));
  const windowMs = windowSeconds * 1000;
  const limit = Math.max(0, Math.floor(input.limit));

  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (upstashUrl && upstashToken) {
    const redisRes = await checkRateLimitUpstash(
      input.key,
      limit,
      windowSeconds,
      nowMs,
      upstashUrl,
      upstashToken,
    );
    if (redisRes) {
      return redisRes;
    }
  }

  await ensureCloudDbReady();
  const client = getRawLibsqlClient();
  const nextResetAtMs = nowMs + windowMs;

  const res = await client.execute({
    sql: `
      INSERT INTO rate_limit_buckets (key, count, reset_at_ms)
      VALUES (?, 1, ?)
      ON CONFLICT(key) DO UPDATE SET
        count = CASE
          WHEN rate_limit_buckets.reset_at_ms <= ? THEN 1
          ELSE rate_limit_buckets.count + 1
        END,
        reset_at_ms = CASE
          WHEN rate_limit_buckets.reset_at_ms <= ? THEN ?
          ELSE rate_limit_buckets.reset_at_ms
        END
      RETURNING count, reset_at_ms
    `,
    args: [input.key, nextResetAtMs, nowMs, nowMs, nextResetAtMs],
  });

  const row = res.rows[0];
  const count = Number(row?.count ?? 1);
  const resetAtMs = Number(row?.reset_at_ms ?? nextResetAtMs);

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    resetAtMs,
  };
}
