import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { isStrictCloudEnv } from '../config/runtime.js';
import * as authSchema from '../db/auth-schema.js';
import { ensureCloudDbReady, getCloudDb, type CloudDb } from '../db/init.js';
import { ensureUserWorkspace } from '../gateway/billing.js';
import { hashClientIp } from '../security/rate-limit.js';
import type { GatewayWorkspaceRecord } from '../types.js';

export interface ServerAuthSession {
  user: {
    id: string;
    email: string;
    name: string;
  };
  workspace: GatewayWorkspaceRecord;
}

export function extractClientIpFromHeaders(
  reqHeaders?: Headers | null,
): string | null {
  if (!reqHeaders) return null;
  const forwarded = reqHeaders.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = reqHeaders.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const cfIp = reqHeaders.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  return null;
}

export function isGoogleAuthEnabled(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
}

function resolveAuthBaseUrl(): string | undefined {
  const configured =
    process.env.BETTER_AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured;
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return vercelUrl.startsWith('http') ? vercelUrl : `https://${vercelUrl}`;
  }
  return undefined;
}

function createAuthInstance(db: CloudDb) {
  const strict = isStrictCloudEnv();
  const envSecret =
    process.env.BETTER_AUTH_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    '';

  if (strict && envSecret.length < 32) {
    throw new Error(
      'BETTER_AUTH_SECRET (minimum 32 characters) is required in Cloud production deployments.',
    );
  }

  const secret =
    envSecret || 'content-lab-local-dev-auth-secret-32chars!';
  const baseURL = resolveAuthBaseUrl();
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  const googleEnabled = Boolean(googleClientId && googleClientSecret);

  const trustedOrigins = Array.from(
    new Set(
      [
        baseURL,
        process.env.NEXT_PUBLIC_APP_URL?.trim(),
        process.env.BETTER_AUTH_URL?.trim(),
        process.env.VERCEL_URL?.trim()
          ? `https://${process.env.VERCEL_URL.trim()}`
          : undefined,
      ].filter((v): v is string => Boolean(v)),
    ),
  );

  return betterAuth({
    secret,
    ...(baseURL ? { baseURL } : {}),
    ...(trustedOrigins.length > 0 ? { trustedOrigins } : {}),
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: authSchema,
    }),
    emailAndPassword: {
      enabled: true,
    },
    ...(googleEnabled
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          },
        }
      : {}),
    databaseHooks: {
      user: {
        create: {
          after: async (user, ctx) => {
            await ensureCloudDbReady();
            const reqHeaders = ctx?.headers ?? ctx?.request?.headers ?? null;
            const rawIp = extractClientIpFromHeaders(reqHeaders);
            const ipHash = rawIp ? hashClientIp(rawIp) : null;
            await ensureUserWorkspace(
              user.id,
              user.name || user.email || 'Creator',
              ipHash,
            );
          },
        },
      },
    },
  });
}

type AuthInstance = ReturnType<typeof createAuthInstance>;

let cachedAuth: AuthInstance | null = null;
let cachedAuthKey = '';
let cachedAuthDb: CloudDb | null = null;

export function getAuth(): AuthInstance {
  const strict = isStrictCloudEnv();
  const envSecret =
    process.env.BETTER_AUTH_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    '';
  const baseURL = resolveAuthBaseUrl() ?? '';
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  const db = getCloudDb();
  const cacheKey = `${strict}|${envSecret}|${baseURL}|${googleClientId}|${googleClientSecret}`;

  if (cachedAuth && cachedAuthKey === cacheKey && cachedAuthDb === db) {
    return cachedAuth;
  }

  cachedAuth = createAuthInstance(db);
  cachedAuthKey = cacheKey;
  cachedAuthDb = db;
  return cachedAuth;
}

export async function getServerSessionFromHeaders(
  reqHeaders: Headers,
): Promise<ServerAuthSession | null> {
  await ensureCloudDbReady();
  const auth = getAuth();
  const session = await auth.api.getSession({
    headers: reqHeaders,
  });
  if (!session?.user) {
    return null;
  }

  const rawIp = extractClientIpFromHeaders(reqHeaders);
  const ipHash = rawIp ? hashClientIp(rawIp) : null;
  const workspace = await ensureUserWorkspace(
    session.user.id,
    session.user.name || session.user.email || 'Creator',
    ipHash,
  );

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name ?? '',
    },
    workspace,
  };
}
