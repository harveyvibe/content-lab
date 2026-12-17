import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateGatewayApiKey,
  checkRateLimit,
  DEFAULT_WORKSPACE_ID,
  ensureDbReady,
  ensureDefaultWorkspace,
  getDecryptedByokSecret,
  hashClientIp,
  isCloudMode,
  type GatewayExecutionMeta,
  type GatewayExecutionResult,
} from '@content-lab/core';
import {
  extractClientIpFromHeaders,
  getServerSessionFromHeaders,
} from '@/lib/auth';

export interface WebRequestContext {
  cloudMode: boolean;
  workspaceId: string;
  userId: string | null;
  userEmail: string | null;
  authToken: string | null;
  clientIpHash: string;
}

export function extractGatewayBearerToken(
  req: Pick<Request, 'headers'>,
): string | null {
  const auth = req.headers.get('authorization');
  if (auth && /^bearer\s+/i.test(auth)) {
    return auth.replace(/^bearer\s+/i, '').trim() || null;
  }
  const custom = req.headers.get('x-contentlab-token');
  return custom?.trim() || null;
}

export function buildGatewayMetaHeaders(
  meta?: GatewayExecutionMeta,
): Record<string, string> {
  if (!meta) return {};
  return {
    'X-ContentLab-Cost-Usd': meta.costUsdDisplay,
    'X-ContentLab-Balance-Usd': meta.balanceUsdDisplay,
    'X-ContentLab-Billing-Mode': meta.billingMode,
    'X-ContentLab-Latency-Ms': String(meta.latencyMs),
    'X-ContentLab-Free-Audits-Remaining': String(meta.freeAuditsRemaining),
    'X-ContentLab-Free-Trials-Remaining': String(meta.freeTrialsRemaining),
  };
}

export function buildGatewayFailureResponse(
  result: GatewayExecutionResult,
  options?: { mapNotConfiguredTo400?: boolean },
): NextResponse {
  const status =
    options?.mapNotConfiguredTo400 &&
    result.status === 500 &&
    result.error?.includes('not configured')
      ? 400
      : result.status;
  return NextResponse.json(
    {
      ok: false,
      code: result.code,
      error: result.error,
      meta: result.meta,
    },
    {
      status,
      headers: buildGatewayMetaHeaders(result.meta),
    },
  );
}

export async function resolveWorkspaceYouTubeKey(
  workspaceId: string,
): Promise<string | undefined> {
  const secret = await getDecryptedByokSecret(workspaceId, 'youtube');
  return secret ?? undefined;
}

export async function enforceGatewayTokenRateLimit(
  req: Pick<Request, 'headers'>,
  bucket: string,
  limit = 30,
  windowSeconds = 60,
): Promise<NextResponse | null> {
  if (!isCloudMode()) return null;

  await ensureDbReady();
  const rawToken = extractGatewayBearerToken(req);
  const rawIp = extractClientIpFromHeaders(req.headers) || 'unknown';
  const ipHash = hashClientIp(rawIp);

  let scopeId = 'anon';
  if (rawToken) {
    const keyAuth = await authenticateGatewayApiKey(rawToken);
    if (keyAuth) {
      scopeId = keyAuth.workspace.id;
    }
  }

  const rl = await checkRateLimit({
    key: `${bucket}:${scopeId}:${ipHash}`,
    limit,
    windowSeconds,
  });

  if (!rl.allowed) {
    const retryAfter = Math.max(
      1,
      Math.ceil((rl.resetAtMs - Date.now()) / 1000),
    );
    return NextResponse.json(
      {
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Rate limit exceeded. Please wait before retrying.',
      },
      {
        status: 429,
        headers: { 'Retry-After': String(retryAfter) },
      },
    );
  }

  return null;
}

export async function resolveWebRequestContext(
  req: NextRequest,
  options?: {
    rateLimitBucket?: string;
    rateLimitMax?: number;
    windowSeconds?: number;
  },
): Promise<
  { ok: true; ctx: WebRequestContext } | { ok: false; response: NextResponse }
> {
  const rawIp = extractClientIpFromHeaders(req.headers) || 'unknown';
  const clientIpHash = hashClientIp(rawIp);
  const authToken = extractGatewayBearerToken(req);
  const cloudMode = isCloudMode();

  if (!cloudMode) {
    await ensureDefaultWorkspace();
    return {
      ok: true,
      ctx: {
        cloudMode: false,
        workspaceId: DEFAULT_WORKSPACE_ID,
        userId: null,
        userEmail: null,
        authToken,
        clientIpHash,
      },
    };
  }

  await ensureDbReady();

  let workspaceId: string | null = null;
  let userId: string | null = null;
  let userEmail: string | null = null;

  if (authToken) {
    const keyAuth = await authenticateGatewayApiKey(authToken);
    if (!keyAuth) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            code: 'AUTH_REQUIRED',
            error: 'Invalid or revoked Content Lab API token.',
          },
          { status: 401 },
        ),
      };
    }
    workspaceId = keyAuth.workspace.id;
    userId = keyAuth.workspace.ownerUserId ?? null;
  } else {
    const session = await getServerSessionFromHeaders(req.headers);
    if (!session) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            code: 'AUTH_REQUIRED',
            error: 'Sign in or supply a Content Lab API token to continue.',
          },
          { status: 401 },
        ),
      };
    }
    workspaceId = session.workspace.id;
    userId = session.user.id;
    userEmail = session.user.email;
  }

  const bucket = options?.rateLimitBucket ?? 'web';
  const limit = options?.rateLimitMax ?? 30;
  const windowSeconds = options?.windowSeconds ?? 60;

  const rl = await checkRateLimit({
    key: `${bucket}:${workspaceId}:${clientIpHash}`,
    limit,
    windowSeconds,
  });

  if (!rl.allowed) {
    const retryAfter = Math.max(
      1,
      Math.ceil((rl.resetAtMs - Date.now()) / 1000),
    );
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: 'RATE_LIMITED',
          error: 'Rate limit exceeded. Please wait before retrying.',
        },
        {
          status: 429,
          headers: { 'Retry-After': String(retryAfter) },
        },
      ),
    };
  }

  return {
    ok: true,
    ctx: {
      cloudMode: true,
      workspaceId,
      userId,
      userEmail,
      authToken,
      clientIpHash,
    },
  };
}
