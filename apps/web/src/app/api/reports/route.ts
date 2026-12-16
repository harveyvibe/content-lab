import { NextRequest, NextResponse } from 'next/server';
import {
  listPublishedAuditReports,
  publishAuditReport,
  type DemonetizationAuditResult,
} from '@content-lab/core';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const reports = await listPublishedAuditReports();
    return NextResponse.json({ reports });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to list audit reports',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { audit?: DemonetizationAuditResult };
    if (!body?.audit || !body.audit.channel?.id) {
      return NextResponse.json(
        { error: 'Valid DemonetizationAuditResult payload is required.' },
        { status: 400 },
      );
    }
    const report = await publishAuditReport(body.audit);
    return NextResponse.json({
      slug: report.slug,
      url: `/audit/${report.slug}`,
      report,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to publish audit report',
      },
      { status: 500 },
    );
  }
}
