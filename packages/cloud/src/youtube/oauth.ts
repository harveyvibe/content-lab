import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { isStrictCloudEnv } from '../config/runtime.js';
import { ensureCloudDbReady } from '../db/init.js';
import { youtubeConnections } from '../db/schema.js';
import {
  decryptVaultSecret,
  encryptVaultSecret,
  resolveVaultMasterKey,
} from '../gateway/crypto.js';
import type { YouTubeConnectionRecord } from '../types.js';

export const YOUTUBE_CONNECT_SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
] as const;

const GOOGLE_OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_OAUTH_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const YOUTUBE_CHANNELS_MINE_URL =
  'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true';

const ACCESS_TOKEN_REFRESH_BUFFER_MS = 2 * 60_000;
const CLOCK_SKEW_TOLERANCE_MS = 60_000;

export class YouTubeReconnectRequiredError extends Error {
  readonly code = 'YOUTUBE_RECONNECT_REQUIRED' as const;
  readonly connection: YouTubeConnectionRecord | null;

  constructor(
    message = 'Your YouTube connection expired or was revoked. Please reconnect your channel.',
    connection: YouTubeConnectionRecord | null = null,
  ) {
    super(message);
    this.name = 'YouTubeReconnectRequiredError';
    this.connection = connection;
  }
}

export interface YouTubeOAuthStatePayload {
  workspaceId: string;
  userId: string;
  returnTo?: string;
  iat: number;
  nonce: string;
}

export interface YouTubeOAuthTokenResult {
  accessToken: string;
  refreshToken: string | null;
  expiresInSec: number;
  tokenExpiresAt: string;
  scopes: string[];
  tokenType: string;
}

export interface OwnedYouTubeChannelInfo {
  channelId: string;
  channelTitle: string;
  channelHandle: string | null;
  channelAvatarUrl: string | null;
  subscriberCount: number | null;
}

export interface SaveYouTubeConnectionInput {
  workspaceId: string;
  channelId: string;
  channelTitle: string;
  channelHandle?: string | null;
  channelAvatarUrl?: string | null;
  subscriberCount?: number | null;
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null;
  scopes?: string[];
  status?: 'connected' | 'reconnect_required';
}

function resolveGoogleOAuthCredentials(): {
  clientId: string;
  clientSecret: string;
} {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  if (!clientId || !clientSecret) {
    throw new Error(
      'Google YouTube OAuth is not configured (missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET).',
    );
  }
  return { clientId, clientSecret };
}

function resolveOAuthStateSecret(): string {
  const envSecret =
    process.env.BETTER_AUTH_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.CONTENT_LAB_VAULT_SECRET?.trim() ||
    '';

  if (envSecret) {
    return envSecret;
  }

  if (isStrictCloudEnv()) {
    throw new Error(
      'BETTER_AUTH_SECRET or CONTENT_LAB_VAULT_SECRET is required to sign YouTube OAuth state in Cloud production deployments.',
    );
  }

  return 'content-lab-local-dev-youtube-oauth-state-secret-32chars!';
}

function sanitizeReturnTo(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return undefined;
  }
  return trimmed;
}

function parseScopesJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (s): s is string => typeof s === 'string' && s.trim().length > 0,
      );
    }
  } catch {
    // ignore malformed JSON
  }
  return [];
}

function mapConnectionRow(
  row: typeof youtubeConnections.$inferSelect,
): YouTubeConnectionRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    channelId: row.channelId,
    channelTitle: row.channelTitle,
    channelHandle: row.channelHandle ?? null,
    channelAvatarUrl: row.channelAvatarUrl ?? null,
    subscriberCount: row.subscriberCount ?? null,
    scopes: parseScopesJson(row.scopesJson),
    status:
      row.status === 'reconnect_required' ? 'reconnect_required' : 'connected',
    lastSyncedAt: row.lastSyncedAt ?? null,
    connectedAt: row.connectedAt,
    updatedAt: row.updatedAt,
  };
}

export function isYouTubeOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
    process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
}

export function createSignedOAuthState(
  payload: { workspaceId: string; userId: string; returnTo?: string },
  nowMs = Date.now(),
): string {
  const secret = resolveOAuthStateSecret();
  const safeReturnTo = sanitizeReturnTo(payload.returnTo);
  const fullPayload: YouTubeOAuthStatePayload = {
    workspaceId: payload.workspaceId,
    userId: payload.userId,
    ...(safeReturnTo ? { returnTo: safeReturnTo } : {}),
    iat: nowMs,
    nonce: crypto.randomBytes(12).toString('base64url'),
  };

  const encodedPayload = Buffer.from(
    JSON.stringify(fullPayload),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload, 'utf8')
    .digest('base64url');

  return `${encodedPayload}.${sig}`;
}

export function verifySignedOAuthState(
  token: string,
  maxAgeMs = 15 * 60_000,
  nowMs = Date.now(),
): YouTubeOAuthStatePayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  let secret: string;
  try {
    secret = resolveOAuthStateSecret();
  } catch {
    return null;
  }

  const expectedSigBuf = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload, 'utf8')
    .digest();

  let providedSigBuf: Buffer;
  try {
    providedSigBuf = Buffer.from(providedSig, 'base64url');
  } catch {
    return null;
  }

  if (
    providedSigBuf.toString('base64url') !== providedSig ||
    providedSigBuf.length !== expectedSigBuf.length ||
    !crypto.timingSafeEqual(providedSigBuf, expectedSigBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<YouTubeOAuthStatePayload>;

    if (
      typeof parsed.workspaceId !== 'string' ||
      !parsed.workspaceId.trim() ||
      typeof parsed.userId !== 'string' ||
      !parsed.userId.trim() ||
      typeof parsed.iat !== 'number' ||
      !Number.isFinite(parsed.iat) ||
      typeof parsed.nonce !== 'string' ||
      !parsed.nonce.trim()
    ) {
      return null;
    }

    const ageMs = nowMs - parsed.iat;
    if (ageMs > maxAgeMs || ageMs < -CLOCK_SKEW_TOLERANCE_MS) {
      return null;
    }

    const safeReturnTo = sanitizeReturnTo(parsed.returnTo);
    return {
      workspaceId: parsed.workspaceId,
      userId: parsed.userId,
      ...(safeReturnTo ? { returnTo: safeReturnTo } : {}),
      iat: parsed.iat,
      nonce: parsed.nonce,
    };
  } catch {
    return null;
  }
}

export function buildYouTubeConnectUrl(input: {
  origin: string;
  state: string;
}): string {
  const { clientId } = resolveGoogleOAuthCredentials();
  const normalizedOrigin = input.origin.trim().replace(/\/+$/, '');
  const redirectUri = `${normalizedOrigin}/api/youtube/callback`;

  const url = new URL(GOOGLE_OAUTH_AUTH_URL);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', YOUTUBE_CONNECT_SCOPES.join(' '));
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', input.state);

  return url.toString();
}

export async function exchangeYouTubeOAuthCode(input: {
  code: string;
  redirectUri: string;
  fetchFn?: typeof fetch;
}): Promise<YouTubeOAuthTokenResult> {
  const { clientId, clientSecret } = resolveGoogleOAuthCredentials();
  const fetchImpl = input.fetchFn ?? fetch;

  const body = new URLSearchParams({
    code: input.code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: input.redirectUri,
    grant_type: 'authorization_code',
  });

  const res = await fetchImpl(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
  });

  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !json.access_token) {
    const detail = json.error_description || json.error || `HTTP ${res.status}`;
    throw new Error(`Failed to exchange Google OAuth code: ${detail}`);
  }

  const expiresInSec =
    typeof json.expires_in === 'number' && json.expires_in > 0
      ? Math.floor(json.expires_in)
      : 3600;
  const tokenExpiresAt = new Date(
    Date.now() + expiresInSec * 1000,
  ).toISOString();
  const scopes = json.scope
    ? json.scope
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [...YOUTUBE_CONNECT_SCOPES];

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token?.trim() || null,
    expiresInSec,
    tokenExpiresAt,
    scopes,
    tokenType: json.token_type || 'Bearer',
  };
}

export async function fetchOwnedYouTubeChannel(
  accessToken: string,
  fetchFn?: typeof fetch,
): Promise<OwnedYouTubeChannelInfo> {
  const fetchImpl = fetchFn ?? fetch;
  const res = await fetchImpl(YOUTUBE_CHANNELS_MINE_URL, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  const json = (await res.json().catch(() => ({}))) as {
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
      statistics?: {
        subscriberCount?: string;
        hiddenSubscriberCount?: boolean;
      };
    }>;
    error?: { message?: string; status?: string };
  };

  if (!res.ok) {
    const msg =
      json.error?.message || `YouTube API returned HTTP ${res.status}`;
    throw new Error(`Failed to fetch owned YouTube channel: ${msg}`);
  }

  const item = json.items?.[0];
  if (!item?.id) {
    throw new Error(
      'No YouTube channel was found on this Google account. Create or select a YouTube channel and try again.',
    );
  }

  const rawHandle = item.snippet?.customUrl?.trim() || null;
  const channelHandle = rawHandle
    ? rawHandle.startsWith('@') || rawHandle.includes('/')
      ? rawHandle
      : `@${rawHandle}`
    : null;

  const channelAvatarUrl =
    item.snippet?.thumbnails?.medium?.url ||
    item.snippet?.thumbnails?.high?.url ||
    item.snippet?.thumbnails?.default?.url ||
    null;

  const rawSub = item.statistics?.subscriberCount;
  const parsedSub =
    !item.statistics?.hiddenSubscriberCount && rawSub !== undefined
      ? Number.parseInt(rawSub, 10)
      : Number.NaN;
  const subscriberCount = Number.isFinite(parsedSub) ? parsedSub : null;

  return {
    channelId: item.id,
    channelTitle: item.snippet?.title?.trim() || 'YouTube Channel',
    channelHandle,
    channelAvatarUrl,
    subscriberCount,
  };
}

export async function saveYouTubeConnection(
  input: SaveYouTubeConnectionInput,
): Promise<YouTubeConnectionRecord> {
  const db = await ensureCloudDbReady();
  const masterKey = await resolveVaultMasterKey();
  const now = new Date().toISOString();

  const encAccess = encryptVaultSecret(input.accessToken, masterKey);
  const encRefresh = input.refreshToken
    ? encryptVaultSecret(input.refreshToken, masterKey)
    : null;

  const existingRows = await db
    .select()
    .from(youtubeConnections)
    .where(eq(youtubeConnections.workspaceId, input.workspaceId))
    .limit(1);

  const existing = existingRows[0];
  if (existing && existing.channelId !== input.channelId)
    throw new Error(
      'Disconnect your current channel before switching channels.',
    );
  const scopesJson = JSON.stringify(
    input.scopes && input.scopes.length > 0
      ? input.scopes
      : existing
        ? parseScopesJson(existing.scopesJson)
        : [...YOUTUBE_CONNECT_SCOPES],
  );
  const status = input.status ?? 'connected';

  if (existing) {
    await db
      .update(youtubeConnections)
      .set({
        channelId: input.channelId,
        channelTitle: input.channelTitle,
        channelHandle: input.channelHandle ?? null,
        channelAvatarUrl: input.channelAvatarUrl ?? null,
        subscriberCount:
          input.subscriberCount ?? existing.subscriberCount ?? null,
        encryptedAccessToken: encAccess.encryptedSecret,
        accessIv: encAccess.iv,
        accessAuthTag: encAccess.authTag,
        encryptedRefreshToken:
          encRefresh?.encryptedSecret ?? existing.encryptedRefreshToken,
        refreshIv: encRefresh?.iv ?? existing.refreshIv,
        refreshAuthTag: encRefresh?.authTag ?? existing.refreshAuthTag,
        tokenExpiresAt: input.tokenExpiresAt ?? existing.tokenExpiresAt,
        scopesJson,
        status,
        updatedAt: now,
      })
      .where(eq(youtubeConnections.workspaceId, input.workspaceId));
  } else {
    await db.insert(youtubeConnections).values({
      workspaceId: input.workspaceId,
      channelId: input.channelId,
      channelTitle: input.channelTitle,
      channelHandle: input.channelHandle ?? null,
      channelAvatarUrl: input.channelAvatarUrl ?? null,
      subscriberCount: input.subscriberCount ?? null,
      encryptedAccessToken: encAccess.encryptedSecret,
      accessIv: encAccess.iv,
      accessAuthTag: encAccess.authTag,
      encryptedRefreshToken: encRefresh?.encryptedSecret ?? null,
      refreshIv: encRefresh?.iv ?? null,
      refreshAuthTag: encRefresh?.authTag ?? null,
      tokenExpiresAt: input.tokenExpiresAt ?? null,
      scopesJson,
      status,
      lastSyncedAt: null,
      connectedAt: now,
      updatedAt: now,
    });
  }

  const saved = await getYouTubeConnection(input.workspaceId);
  if (!saved) {
    throw new Error('Failed to persist YouTube connection.');
  }
  return saved;
}

export async function getYouTubeConnection(
  workspaceId: string,
): Promise<YouTubeConnectionRecord | null> {
  const db = await ensureCloudDbReady();
  const rows = await db
    .select()
    .from(youtubeConnections)
    .where(eq(youtubeConnections.workspaceId, workspaceId))
    .limit(1);

  const row = rows[0];
  return row ? mapConnectionRow(row) : null;
}

export async function disconnectYouTubeConnection(
  workspaceId: string,
  fetchFn?: typeof fetch,
): Promise<boolean> {
  const db = await ensureCloudDbReady();
  const rows = await db
    .select()
    .from(youtubeConnections)
    .where(eq(youtubeConnections.workspaceId, workspaceId))
    .limit(1);

  const existing = rows[0];
  if (!existing) {
    return false;
  }

  // Best-effort remote token revocation at Google
  try {
    const masterKey = await resolveVaultMasterKey();
    let tokenToRevoke: string | null = null;
    if (
      existing.encryptedRefreshToken &&
      existing.refreshIv &&
      existing.refreshAuthTag
    ) {
      tokenToRevoke = decryptVaultSecret(
        {
          encryptedSecret: existing.encryptedRefreshToken,
          iv: existing.refreshIv,
          authTag: existing.refreshAuthTag,
        },
        masterKey,
      );
    } else if (
      existing.encryptedAccessToken &&
      existing.accessIv &&
      existing.accessAuthTag
    ) {
      tokenToRevoke = decryptVaultSecret(
        {
          encryptedSecret: existing.encryptedAccessToken,
          iv: existing.accessIv,
          authTag: existing.accessAuthTag,
        },
        masterKey,
      );
    }

    if (tokenToRevoke) {
      const fetchImpl = fetchFn ?? fetch;
      const body = new URLSearchParams({ token: tokenToRevoke });
      await fetchImpl(GOOGLE_OAUTH_REVOKE_URL, {
        signal: AbortSignal.timeout(8000),
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      }).catch(() => undefined);
    }
  } catch {
    // Best-effort revocation must never block local disconnection
  }

  await db
    .delete(youtubeConnections)
    .where(eq(youtubeConnections.workspaceId, workspaceId));

  return true;
}

async function markReconnectRequired(
  workspaceId: string,
): Promise<YouTubeConnectionRecord | null> {
  const db = await ensureCloudDbReady();
  const now = new Date().toISOString();
  await db
    .update(youtubeConnections)
    .set({
      status: 'reconnect_required',
      updatedAt: now,
    })
    .where(eq(youtubeConnections.workspaceId, workspaceId));

  return getYouTubeConnection(workspaceId);
}

export async function getValidYouTubeAccessToken(
  workspaceId: string,
  fetchFn?: typeof fetch,
): Promise<{ accessToken: string; connection: YouTubeConnectionRecord }> {
  const db = await ensureCloudDbReady();
  const rows = await db
    .select()
    .from(youtubeConnections)
    .where(eq(youtubeConnections.workspaceId, workspaceId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new Error('No YouTube channel is connected for this workspace.');
  }

  const connection = mapConnectionRow(row);
  if (connection.status === 'reconnect_required') {
    throw new YouTubeReconnectRequiredError(
      'Your YouTube authorization expired or was revoked. Please reconnect your channel.',
      connection,
    );
  }

  const masterKey = await resolveVaultMasterKey();
  const currentAccessToken = decryptVaultSecret(
    {
      encryptedSecret: row.encryptedAccessToken,
      iv: row.accessIv,
      authTag: row.accessAuthTag,
    },
    masterKey,
  );

  const expiresAtMs = row.tokenExpiresAt
    ? Date.parse(row.tokenExpiresAt)
    : Number.NaN;
  const needsRefresh =
    !Number.isFinite(expiresAtMs) ||
    expiresAtMs - Date.now() <= ACCESS_TOKEN_REFRESH_BUFFER_MS;

  if (!needsRefresh) {
    return { accessToken: currentAccessToken, connection };
  }

  if (!row.encryptedRefreshToken || !row.refreshIv || !row.refreshAuthTag) {
    const updated = await markReconnectRequired(workspaceId);
    throw new YouTubeReconnectRequiredError(
      'Your YouTube access token expired and no refresh token is stored. Please reconnect your channel.',
      updated,
    );
  }

  const refreshToken = decryptVaultSecret(
    {
      encryptedSecret: row.encryptedRefreshToken,
      iv: row.refreshIv,
      authTag: row.refreshAuthTag,
    },
    masterKey,
  );

  const { clientId, clientSecret } = resolveGoogleOAuthCredentials();
  const fetchImpl = fetchFn ?? fetch;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetchImpl(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
  });

  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !json.access_token) {
    const errCode = (json.error || '').toLowerCase();
    const errDesc =
      json.error_description || json.error || `HTTP ${res.status}`;
    if (
      errCode === 'invalid_grant' ||
      errCode === 'unauthorized_client' ||
      /revoked|expired/i.test(errDesc)
    ) {
      const updated = await markReconnectRequired(workspaceId);
      throw new YouTubeReconnectRequiredError(
        'Your YouTube authorization was revoked or expired (e.g., password reset). Please reconnect your channel.',
        updated,
      );
    }
    throw new Error(`Failed to refresh YouTube access token: ${errDesc}`);
  }

  const expiresInSec =
    typeof json.expires_in === 'number' && json.expires_in > 0
      ? Math.floor(json.expires_in)
      : 3600;
  const nextExpiresAt = new Date(
    Date.now() + expiresInSec * 1000,
  ).toISOString();
  const now = new Date().toISOString();

  const encNewAccess = encryptVaultSecret(json.access_token, masterKey);
  const encNewRefresh = json.refresh_token?.trim()
    ? encryptVaultSecret(json.refresh_token.trim(), masterKey)
    : null;

  await db
    .update(youtubeConnections)
    .set({
      encryptedAccessToken: encNewAccess.encryptedSecret,
      accessIv: encNewAccess.iv,
      accessAuthTag: encNewAccess.authTag,
      ...(encNewRefresh
        ? {
            encryptedRefreshToken: encNewRefresh.encryptedSecret,
            refreshIv: encNewRefresh.iv,
            refreshAuthTag: encNewRefresh.authTag,
          }
        : {}),
      tokenExpiresAt: nextExpiresAt,
      status: 'connected',
      updatedAt: now,
    })
    .where(
      and(
        eq(youtubeConnections.id, row.id),
        eq(youtubeConnections.workspaceId, workspaceId),
      ),
    );

  const refreshedConn = await getYouTubeConnection(workspaceId);
  return {
    accessToken: json.access_token,
    connection: refreshedConn ?? {
      ...connection,
      status: 'connected',
      updatedAt: now,
    },
  };
}
