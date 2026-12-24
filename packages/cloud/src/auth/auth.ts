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
    image: string | null;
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

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.localhost')
  );
}

function normalizeOrigin(
  raw?: string | null,
  forceHttpsForPublic = false,
): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const candidate =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (
      forceHttpsForPublic &&
      parsed.protocol === 'http:' &&
      !isLocalHostname(parsed.hostname)
    ) {
      parsed.protocol = 'https:';
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function expandOriginVariants(origin: string): string[] {
  const out = new Set<string>();
  try {
    const parsed = new URL(origin);
    out.add(parsed.origin);

    if (!isLocalHostname(parsed.hostname)) {
      const httpsOrigin = `https://${parsed.host}`;
      out.add(httpsOrigin);

      if (!parsed.hostname.endsWith('.vercel.app')) {
        if (parsed.hostname.startsWith('www.')) {
          const apexHost = parsed.host.replace(/^www\./i, '');
          out.add(`https://${apexHost}`);
        } else if (parsed.hostname.includes('.')) {
          out.add(`https://www.${parsed.host}`);
        }
      }
    }
  } catch {
    out.add(origin);
  }
  return Array.from(out);
}

export function resolveAuthBaseUrl(): string | undefined {
  const forceHttpsForPublic = process.env.VERCEL === '1';

  const candidates = [
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeOrigin(candidate, forceHttpsForPublic);
    if (normalized) {
      return normalized;
    }
  }

  return undefined;
}

export function resolveTrustedOrigins(baseURL?: string): string[] {
  const strict = isStrictCloudEnv();
  const trusted = new Set<string>();

  const addCandidate = (raw?: string | null) => {
    const trimmed = raw?.trim();
    if (!trimmed) return;
    if (trimmed.includes('*')) {
      trusted.add(trimmed);
      return;
    }
    const normalized = normalizeOrigin(trimmed, false);
    if (!normalized) return;
    for (const variant of expandOriginVariants(normalized)) {
      trusted.add(variant);
    }
  };

  addCandidate(baseURL);
  addCandidate(process.env.BETTER_AUTH_URL);
  addCandidate(process.env.NEXT_PUBLIC_APP_URL);
  addCandidate(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  addCandidate(process.env.VERCEL_BRANCH_URL);
  addCandidate(process.env.VERCEL_URL);

  const extraOrigins = process.env.BETTER_AUTH_TRUSTED_ORIGINS?.trim();
  if (extraOrigins) {
    for (const entry of extraOrigins.split(',')) {
      addCandidate(entry);
    }
  }

  if (!strict) {
    trusted.add('http://localhost:*');
    trusted.add('http://127.0.0.1:*');
    trusted.add('http://*.localhost');
    trusted.add('http://*.localhost:*');
  }

  return Array.from(trusted);
}

export function resolveRequestTrustedOrigins(
  request?: Request | null,
  baseURL?: string,
): string[] {
  const trusted = new Set<string>(resolveTrustedOrigins(baseURL));
  if (!request) {
    return Array.from(trusted);
  }

  const forwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();

  let requestProto = 'http';
  try {
    requestProto = new URL(request.url).protocol.replace(/:$/, '');
  } catch {
    // keep default
  }

  const proto =
    forwardedProto === 'https' || forwardedProto === 'http'
      ? forwardedProto
      : requestProto === 'https'
        ? 'https'
        : 'http';

  const hostCandidates = [
    ...(request.headers.get('x-forwarded-host')?.split(',') ?? []),
    request.headers.get('host') ?? '',
  ];

  for (const rawHost of hostCandidates) {
    const host = rawHost.trim().toLowerCase();
    if (!host || /[\s/\\]/.test(host)) continue;
    const normalized = normalizeOrigin(`${proto}://${host}`, false);
    if (!normalized) continue;
    for (const variant of expandOriginVariants(normalized)) {
      trusted.add(variant);
    }
  }

  return Array.from(trusted);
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

  return betterAuth({
    secret,
    ...(baseURL ? { baseURL } : {}),
    trustedOrigins: (request) =>
      resolveRequestTrustedOrigins(request, baseURL),
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: authSchema,
    }),
    emailAndPassword: {
      enabled: true,
    },
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ['google'],
      },
    },
    ...(googleEnabled
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
              prompt: 'select_account',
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
  const trustedOriginsKey = resolveTrustedOrigins(baseURL || undefined).join(',');
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  const db = getCloudDb();
  const cacheKey = `${strict}|${envSecret}|${baseURL}|${trustedOriginsKey}|${googleClientId}|${googleClientSecret}`;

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
      image: session.user.image ?? null,
    },
    workspace,
  };
}
