import { NextRequest, NextResponse } from 'next/server';
import { getPublishedAuditReport } from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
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
        error:
          err instanceof Error ? err.message : 'Failed to load audit report',
      },
      { status: 500 },
    );
  }
}
