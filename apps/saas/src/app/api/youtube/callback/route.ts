import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  exchangeYouTubeOAuthCode,
  YOUTUBE_CONNECT_SCOPES,
  fetchOwnedYouTubeChannel,
  getServerSessionFromHeaders,
  resolveAuthBaseUrl,
  saveYouTubeConnection,
  verifySignedOAuthState,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const OAUTH_STATE_COOKIE = 'clab_yt_oauth_state';

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function redirectAndClearState(
  origin: string,
  path: string,
  params: Record<string, string>,
): NextResponse {
  const safePath = ['/creator', '/my-channel'].includes(path)
    ? path
    : '/creator';
  const dest = new URL(safePath, origin);
  for (const [key, val] of Object.entries(params)) {
    dest.searchParams.set(key, val);
  }
  const response = NextResponse.redirect(dest);
  response.cookies.set(OAUTH_STATE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https://'),
    path: '/api/youtube/callback',
    maxAge: 0,
  });
  return response;
}

export async function GET(req: NextRequest) {
  await ensureSaasReady();

  const origin = resolveAuthBaseUrl();
  if (!origin)
    return NextResponse.json(
      { error: 'Configure BETTER_AUTH_URL first.' },
      { status: 503 },
    );
  const oauthError = req.nextUrl.searchParams.get('error');
  const code = req.nextUrl.searchParams.get('code')?.trim() ?? '';
  const stateParam = req.nextUrl.searchParams.get('state')?.trim() ?? '';
  const stateCookie = req.cookies.get(OAUTH_STATE_COOKIE)?.value?.trim() ?? '';

  if (oauthError) {
    const friendly =
      oauthError === 'access_denied'
        ? 'YouTube channel connection was cancelled.'
        : `Google OAuth returned an error: ${oauthError}`;
    return redirectAndClearState(origin, '/creator', { error: friendly });
  }

  if (!code || !stateParam || !stateCookie) {
    return redirectAndClearState(origin, '/creator', {
      error:
        'Missing or expired YouTube OAuth state. Please try connecting again.',
    });
  }

  if (!timingSafeStringEqual(stateParam, stateCookie)) {
    return redirectAndClearState(origin, '/creator', {
      error:
        'OAuth state verification failed. Please retry connecting your YouTube channel.',
    });
  }

  const verifiedState = verifySignedOAuthState(stateParam);
  if (!verifiedState) {
    return redirectAndClearState(origin, '/creator', {
      error:
        'YouTube OAuth session expired or was tampered with. Please try again.',
    });
  }

  const returnTo = verifiedState.returnTo || '/creator';

  const session = await getServerSessionFromHeaders(req.headers);
  if (
    !session ||
    session.workspace.id !== verifiedState.workspaceId ||
    session.user.id !== verifiedState.userId
  ) {
    return redirectAndClearState(origin, returnTo, {
      error: 'Sign in again to connect this channel.',
    });
  }
  try {
    const redirectUri = `${origin}/api/youtube/callback`;
    const tokens = await exchangeYouTubeOAuthCode({
      code,
      redirectUri,
    });

    if (
      !YOUTUBE_CONNECT_SCOPES.every((scope) => tokens.scopes.includes(scope))
    ) {
      return redirectAndClearState(origin, returnTo, {
        error:
          'Grant read-only access to both YouTube and Analytics to connect.',
      });
    }
    const channel = await fetchOwnedYouTubeChannel(tokens.accessToken);

    await saveYouTubeConnection({
      workspaceId: verifiedState.workspaceId,
      channelId: channel.channelId,
      channelTitle: channel.channelTitle,
      channelHandle: channel.channelHandle,
      channelAvatarUrl: channel.channelAvatarUrl,
      subscriberCount: channel.subscriberCount,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      tokenExpiresAt: tokens.tokenExpiresAt,
      scopes: tokens.scopes,
      status: 'connected',
    });

    return redirectAndClearState(origin, returnTo, { connected: '1' });
  } catch {
    return redirectAndClearState(origin, returnTo, {
      error:
        'Could not link this YouTube channel. Check access or disconnect your previous channel first.',
    });
  }
}
