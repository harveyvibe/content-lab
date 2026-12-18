import { NextRequest, NextResponse } from 'next/server';
import { renderSkillMd } from '@content-lab/cloud';

export const dynamic = 'force-dynamic';

function resolveOrigin(req: NextRequest): string {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (host) {
    const proto =
      req.headers.get('x-forwarded-proto') ||
      (host.includes('localhost') || host.startsWith('127.')
        ? 'http'
        : 'https');
    return `${proto}://${host}`;
  }
  return req.nextUrl.origin;
}

export async function GET(req: NextRequest) {
  const body = renderSkillMd(resolveOrigin(req));
  return new NextResponse(body, {
    status: 200,
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
}
