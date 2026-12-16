import { NextRequest, NextResponse } from 'next/server';
import { executeGatewayTool } from '@content-lab/core';

export const dynamic = 'force-dynamic';

function extractAuthToken(req: NextRequest): string | null {
  const auth = req.headers.get('authorization');
  if (auth && /^bearer\s+/i.test(auth)) {
    return auth.replace(/^bearer\s+/i, '').trim() || null;
  }
  const custom = req.headers.get('x-contentlab-token');
  return custom?.trim() || null;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ toolId: string }> },
) {
  const { toolId } = await context.params;
  let body: unknown = {};
  try {
    const raw = await req.text();
    body = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return NextResponse.json(
      { ok: false, code: 'INVALID_JSON', error: 'Request body must be valid JSON.' },
      { status: 400 },
    );
  }

  const result = await executeGatewayTool({
    toolId: decodeURIComponent(toolId),
    input: body,
    transport: 'rest',
    authToken: extractAuthToken(req),
  });

  const headers: Record<string, string> = {};
  if (result.meta) {
    headers['X-ContentLab-Cost-Usd'] = result.meta.costUsdDisplay;
    headers['X-ContentLab-Balance-Usd'] = result.meta.balanceUsdDisplay;
    headers['X-ContentLab-Billing-Mode'] = result.meta.billingMode;
    headers['X-ContentLab-Latency-Ms'] = String(result.meta.latencyMs);
  }

  return NextResponse.json(
    result.ok
      ? { ok: true, data: result.data, meta: result.meta }
      : {
          ok: false,
          code: result.code,
          error: result.error,
          meta: result.meta,
        },
    { status: result.status, headers },
  );
}
