import { NextRequest, NextResponse } from 'next/server';
import { toNextJsHandler } from 'better-auth/next-js';
import {
  checkRateLimit,
  extractClientIpFromHeaders,
  getAuth,
  hashClientIp,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  await ensureSaasReady();
  const { GET: handler } = toNextJsHandler(getAuth());
  return handler(req);
}

export async function POST(req: NextRequest) {
  const rawIp = extractClientIpFromHeaders(req.headers) || 'unknown';
  const ipHash = hashClientIp(rawIp);
  await ensureSaasReady();

  const rl = await checkRateLimit({
    key: `auth:${ipHash}`,
    limit: 20,
    windowSeconds: 60,
  });

  if (!rl.allowed) {
    const retryAfter = Math.max(
      1,
      Math.ceil((rl.resetAtMs - Date.now()) / 1000),
    );
    return NextResponse.json(
      {
        error:
          'Too many authentication requests. Please wait a minute and try again.',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(retryAfter) },
      },
    );
  }

  const { POST: handler } = toNextJsHandler(getAuth());
  return handler(req);
}
