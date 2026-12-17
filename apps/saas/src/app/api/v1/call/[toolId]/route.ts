import { NextRequest, NextResponse } from 'next/server';
import {
  buildGatewayMetaHeaders,
  enforceGatewayTokenRateLimit,
  executeGatewayTool,
  extractGatewayBearerToken,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ toolId: string }> },
) {
  await ensureSaasReady();
  const rateLimited = await enforceGatewayTokenRateLimit(
    req,
    'api_v1_call',
    30,
  );
  if (rateLimited) return rateLimited;

  const { toolId } = await context.params;
  let body: unknown = {};
  try {
    const raw = await req.text();
    body = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: 'INVALID_JSON',
        error: 'Request body must be valid JSON.',
      },
      { status: 400 },
    );
  }

  const result = await executeGatewayTool({
    toolId: decodeURIComponent(toolId),
    input: body,
    transport: 'rest',
    authToken: extractGatewayBearerToken(req),
  });

  const headers = buildGatewayMetaHeaders(result.meta);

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
