import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ensureCloudDbReady, resetCloudDbForTesting } from '../src/db/init.js';
import { youtubeConnections } from '../src/db/schema.js';
import {
  buildYouTubeConnectUrl,
  createSignedOAuthState,
  disconnectYouTubeConnection,
  getValidYouTubeAccessToken,
  getYouTubeConnection,
  isYouTubeOAuthConfigured,
  saveYouTubeConnection,
  verifySignedOAuthState,
  YOUTUBE_CONNECT_SCOPES,
  YouTubeReconnectRequiredError,
} from '../src/youtube/oauth.js';

let tempDir = '';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-yt-oauth-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'yt-oauth.db');
  process.env.CONTENT_LAB_VAULT_SECRET =
    'unit-test-vault-secret-for-yt-oauth-2026';
  process.env.BETTER_AUTH_SECRET =
    'unit-test-better-auth-secret-32chars-minimum!';
  process.env.GOOGLE_CLIENT_ID =
    'test-google-client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
  resetCloudDbForTesting();
  await ensureCloudDbReady();
});

beforeEach(() => {
  process.env.GOOGLE_CLIENT_ID =
    'test-google-client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
});

afterAll(async () => {
  resetCloudDbForTesting();
  delete process.env.CONTENT_LAB_DB_PATH;
  delete process.env.CONTENT_LAB_VAULT_SECRET;
  delete process.env.BETTER_AUTH_SECRET;
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  await new Promise((r) => setTimeout(r, 50));
  if (tempDir && fs.existsSync(tempDir)) {
    try {
      fs.rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
    } catch {
      // Windows libsql file handle release can lag past test exit
    }
  }
});

describe('youtube/oauth signed state & URL builder', () => {
  it('roundtrips signed OAuth state and rejects tampering or expiration', () => {
    const fixedNow = 1_750_000_000_000;
    const token = createSignedOAuthState(
      {
        workspaceId: 'ws_creator_1',
        userId: 'user_42',
        returnTo: '/my-channel',
      },
      fixedNow,
    );

    const verified = verifySignedOAuthState(
      token,
      15 * 60_000,
      fixedNow + 5_000,
    );
    expect(verified).not.toBeNull();
    expect(verified?.workspaceId).toBe('ws_creator_1');
    expect(verified?.userId).toBe('user_42');
    expect(verified?.returnTo).toBe('/my-channel');
    expect(verified?.iat).toBe(fixedNow);

    // Tampered payload
    const [payloadB64, sigB64] = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        workspaceId: 'ws_attacker',
        userId: 'user_42',
        iat: fixedNow,
        nonce: 'fake',
      }),
      'utf8',
    ).toString('base64url');
    expect(
      verifySignedOAuthState(
        `${tamperedPayload}.${sigB64}`,
        15 * 60_000,
        fixedNow,
      ),
    ).toBeNull();

    // Tampered signature
    const flippedSig =
      sigB64!.slice(0, -1) + (sigB64!.endsWith('a') ? 'b' : 'a');
    expect(
      verifySignedOAuthState(
        `${payloadB64}.${flippedSig}`,
        15 * 60_000,
        fixedNow,
      ),
    ).toBeNull();

    // Expired state
    expect(
      verifySignedOAuthState(token, 15 * 60_000, fixedNow + 15 * 60_000 + 1),
    ).toBeNull();

    // Malformed state
    expect(verifySignedOAuthState('not-a-valid-token')).toBeNull();
    expect(verifySignedOAuthState('')).toBeNull();
  });

  it('builds incremental Google OAuth connect URL with offline consent and read-only scopes', () => {
    expect(isYouTubeOAuthConfigured()).toBe(true);
    const urlStr = buildYouTubeConnectUrl({
      origin: 'https://contentlab.example.com/',
      state: 'signed.state',
    });
    const parsed = new URL(urlStr);
    expect(parsed.origin + parsed.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    expect(parsed.searchParams.get('client_id')).toBe(
      'test-google-client-id.apps.googleusercontent.com',
    );
    expect(parsed.searchParams.get('redirect_uri')).toBe(
      'https://contentlab.example.com/api/youtube/callback',
    );
    expect(parsed.searchParams.get('access_type')).toBe('offline');
    expect(parsed.searchParams.get('prompt')).toBe('consent');
    expect(parsed.searchParams.get('include_granted_scopes')).toBe('true');
    expect(parsed.searchParams.get('state')).toBe('signed.state');
    expect(parsed.searchParams.get('scope')).toBe(
      YOUTUBE_CONNECT_SCOPES.join(' '),
    );
  });
});

describe('youtube/oauth encrypted persistence, token refresh & invalid_grant', () => {
  it('encrypts tokens at rest, never leaks them on read, refreshes near expiry, and flags invalid_grant', async () => {
    const workspaceId = 'ws_oauth_flow';
    const rawAccess = 'ya29.initial-secret-access-token';
    const rawRefresh = '1//initial-secret-refresh-token';

    const saved = await saveYouTubeConnection({
      workspaceId,
      channelId: 'UC_TEST_123',
      channelTitle: 'Creator Lab',
      channelHandle: '@creatorlab',
      channelAvatarUrl: 'https://yt3.ggpht.com/avatar.jpg',
      subscriberCount: 850,
      accessToken: rawAccess,
      refreshToken: rawRefresh,
      tokenExpiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      scopes: [...YOUTUBE_CONNECT_SCOPES],
    });

    expect(saved.channelId).toBe('UC_TEST_123');
    expect(saved.status).toBe('connected');
    expect(JSON.stringify(saved)).not.toContain(rawAccess);
    expect(JSON.stringify(saved)).not.toContain(rawRefresh);

    // Verify ciphertext at rest in DB
    const db = await ensureCloudDbReady();
    const [rawRow] = await db
      .select()
      .from(youtubeConnections)
      .where(eq(youtubeConnections.workspaceId, workspaceId))
      .limit(1);
    expect(rawRow).toBeDefined();
    expect(rawRow!.encryptedAccessToken).not.toContain(rawAccess);
    expect(rawRow!.encryptedRefreshToken).not.toContain(rawRefresh);

    // Fresh token returns without hitting Google
    let fetchCalls = 0;
    const noFetch: typeof fetch = async () => {
      fetchCalls += 1;
      return jsonResponse({});
    };
    const valid = await getValidYouTubeAccessToken(workspaceId, noFetch);
    expect(valid.accessToken).toBe(rawAccess);
    expect(fetchCalls).toBe(0);

    // Move expiry within 2 minutes -> triggers refresh
    await db
      .update(youtubeConnections)
      .set({ tokenExpiresAt: new Date(Date.now() + 30_000).toISOString() })
      .where(eq(youtubeConnections.workspaceId, workspaceId));

    const refreshFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      expect(url).toBe('https://oauth2.googleapis.com/token');
      expect(init?.method).toBe('POST');
      const bodyStr = String(init?.body ?? '');
      expect(bodyStr).toContain('grant_type=refresh_token');
      expect(bodyStr).toContain(encodeURIComponent(rawRefresh));
      return jsonResponse({
        access_token: 'ya29.refreshed-access-token',
        expires_in: 3600,
        token_type: 'Bearer',
      });
    };

    const refreshed = await getValidYouTubeAccessToken(
      workspaceId,
      refreshFetch,
    );
    expect(refreshed.accessToken).toBe('ya29.refreshed-access-token');
    expect(refreshed.connection.status).toBe('connected');

    // Expire token again and simulate Google invalid_grant (e.g., password reset)
    await db
      .update(youtubeConnections)
      .set({ tokenExpiresAt: new Date(Date.now() - 60_000).toISOString() })
      .where(eq(youtubeConnections.workspaceId, workspaceId));

    const invalidGrantFetch: typeof fetch = async () =>
      jsonResponse(
        {
          error: 'invalid_grant',
          error_description: 'Token has been expired or revoked.',
        },
        400,
      );

    await expect(
      getValidYouTubeAccessToken(workspaceId, invalidGrantFetch),
    ).rejects.toBeInstanceOf(YouTubeReconnectRequiredError);

    const afterRevoke = await getYouTubeConnection(workspaceId);
    expect(afterRevoke?.status).toBe('reconnect_required');

    // Disconnect revokes best-effort and deletes row
    let revokeCalled = false;
    const revokeFetch: typeof fetch = async (input) => {
      if (String(input).includes('oauth2.googleapis.com/revoke')) {
        revokeCalled = true;
      }
      return new Response(null, { status: 200 });
    };
    const disconnected = await disconnectYouTubeConnection(
      workspaceId,
      revokeFetch,
    );
    expect(disconnected).toBe(true);
    expect(revokeCalled).toBe(true);
    expect(await getYouTubeConnection(workspaceId)).toBeNull();
  });
});
