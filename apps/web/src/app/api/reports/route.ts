import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getAuditRun,
  listPublishedAuditReports,
  publishAuditReport,
} from '@content-lab/core';
import { resolveWebRequestContext } from '@/lib/cloud-guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const publishReportSchema = z
  .object({
    auditRunId: z.string().trim().min(1),
  })
  .strict();

export async function GET(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'reports_list',
    rateLimitMax: 60,
  });
  if (!auth.ok) return auth.response;

  try {
    const reports = await listPublishedAuditReports(auth.ctx.workspaceId);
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
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'reports_publish',
    rateLimitMax: 10,
  });
  if (!auth.ok) return auth.response;

  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'Request body must be valid JSON.' },
        { status: 400 },
      );
    }

    const parsed = publishReportSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Valid { auditRunId } payload is required. Raw client audit payloads are not accepted.',
        },
        { status: 400 },
      );
    }

    const run = await getAuditRun(
      parsed.data.auditRunId,
      auth.ctx.workspaceId,
    );
    if (!run) {
      return NextResponse.json(
        { error: 'Audit run not found for this workspace.' },
        { status: 404 },
      );
    }

    const report = await publishAuditReport(run.audit, auth.ctx.workspaceId);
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
