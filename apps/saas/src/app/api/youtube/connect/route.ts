import { NextRequest, NextResponse } from 'next/server';
import {
  buildYouTubeConnectUrl,
  createSignedOAuthState,
  isYouTubeOAuthConfigured,
  resolveAuthBaseUrl,
  resolveSaasRequestContext,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';

const OAUTH_STATE_COOKIE = 'clab_yt_oauth_state';
const OAUTH_STATE_MAX_AGE_SEC = 15 * 60;

function sanitizeReturnTo(raw: string | null): string {
  const trimmed = raw?.trim() ?? '';
  if (!['/creator', '/my-channel'].includes(trimmed)) {
    return '/creator';
  }
  return trimmed;
}

export async function GET(req: NextRequest) {
  await ensureSaasReady();

  const origin = resolveAuthBaseUrl();
  if (!origin)
    return NextResponse.json(
      { error: 'Configure BETTER_AUTH_URL first.' },
      { status: 503 },
    );
  const returnTo = sanitizeReturnTo(req.nextUrl.searchParams.get('returnTo'));
  const acceptsHtml = req.headers.get('accept')?.includes('text/html') ?? false;

  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'youtube_oauth_connect',
    rateLimitMax: 20,
  });

  if (!auth.ok) {
    if (auth.response.status === 401 && acceptsHtml) {
      const loginUrl = new URL('/login', origin);
      loginUrl.searchParams.set('next', returnTo);
      return NextResponse.redirect(loginUrl);
    }
    return auth.response;
  }

  if (auth.ctx.authToken) return new Response(null, { status: 403 });
  if (!isYouTubeOAuthConfigured()) {
    const message =
      'Google YouTube OAuth is not configured on this server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).';
    if (acceptsHtml) {
      const dest = new URL(returnTo, origin);
      dest.searchParams.set('error', message);
      return NextResponse.redirect(dest);
    }
    return NextResponse.json(
      { ok: false, code: 'OAUTH_NOT_CONFIGURED', error: message },
      { status: 503 },
    );
  }

  try {
    const state = createSignedOAuthState({
      workspaceId: auth.ctx.workspaceId,
      userId: auth.ctx.userId ?? auth.ctx.workspaceId,
      returnTo,
    });

    const connectUrl = buildYouTubeConnectUrl({ origin, state });
    const response = NextResponse.redirect(connectUrl);
    response.cookies.set(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: origin.startsWith('https://'),
      path: '/api/youtube/callback',
      maxAge: OAUTH_STATE_MAX_AGE_SEC,
    });

    return response;
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Failed to start YouTube OAuth flow.';
    if (acceptsHtml) {
      const dest = new URL(returnTo, origin);
      dest.searchParams.set('error', message);
      return NextResponse.redirect(dest);
    }
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
