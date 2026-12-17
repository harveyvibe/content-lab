import { NextRequest, NextResponse } from 'next/server';
import {
  checkRateLimit,
  ensureDbReady,
  getPublishedAuditReport,
  hashClientIp,
  isCloudMode,
} from '@content-lab/core';
import { extractClientIpFromHeaders } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const cloudMode = isCloudMode();
  try {
    if (cloudMode) {
      await ensureDbReady();
      const rawIp = extractClientIpFromHeaders(req.headers) || 'unknown';
      const ipHash = hashClientIp(rawIp);
      const rl = await checkRateLimit({
        key: `reports_public:${ipHash}`,
        limit: 60,
        windowSeconds: 60,
      });
      if (!rl.allowed) {
        const retryAfter = Math.max(
          1,
          Math.ceil((rl.resetAtMs - Date.now()) / 1000),
        );
        return NextResponse.json(
          { error: 'Rate limit exceeded. Please wait before retrying.' },
          {
            status: 429,
            headers: { 'Retry-After': String(retryAfter) },
          },
        );
      }
    }

    const { slug } = await context.params;
    const report = await getPublishedAuditReport(slug);
    if (!report) {
      return NextResponse.json(
        { error: 'Audit report not found' },
        { status: 404 },
      );
    }
    return NextResponse.json({ report });
  } catch (err) {
    return NextResponse.json(
      {
        error: cloudMode
          ? 'Failed to load audit report'
          : err instanceof Error
            ? err.message
            : 'Failed to load audit report',
      },
      { status: 500 },
    );
  }
}
