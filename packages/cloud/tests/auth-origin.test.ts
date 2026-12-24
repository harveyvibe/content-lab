import { afterEach, describe, expect, it } from 'vitest';
import {
  getAuth,
  isGoogleAuthEnabled,
  resolveAuthBaseUrl,
  resolveRequestTrustedOrigins,
  resolveTrustedOrigins,
} from '../src/index.js';

const ENV_KEYS = [
  'BETTER_AUTH_URL',
  'NEXT_PUBLIC_APP_URL',
  'BETTER_AUTH_TRUSTED_ORIGINS',
  'VERCEL',
  'VERCEL_URL',
  'VERCEL_BRANCH_URL',
  'VERCEL_PROJECT_PRODUCTION_URL',
  'CONTENT_LAB_CLOUD_MODE',
  'NODE_ENV',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
] as const;

const savedEnv: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) {
  savedEnv[key] = process.env[key];
}

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedEnv[key];
    }
  }
});

describe('auth origin resolution', () => {
  it('upgrades http public domain to https on Vercel and trusts apex + www', () => {
    process.env.VERCEL = '1';
    process.env.BETTER_AUTH_URL = 'http://usecontentlab.me/';
    process.env.NEXT_PUBLIC_APP_URL = 'http://usecontentlab.me';
    process.env.VERCEL_URL = 'content-lab-preview.vercel.app';
    process.env.VERCEL_BRANCH_URL = 'content-lab-git-master.vercel.app';
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'usecontentlab.me';

    const baseURL = resolveAuthBaseUrl();
    expect(baseURL).toBe('https://usecontentlab.me');

    const trusted = resolveTrustedOrigins(baseURL);
    expect(trusted).toContain('https://usecontentlab.me');
    expect(trusted).toContain('https://www.usecontentlab.me');
    expect(trusted).toContain('https://content-lab-preview.vercel.app');
    expect(trusted).toContain('https://content-lab-git-master.vercel.app');
    expect(trusted).not.toContain('http://localhost:*');
  });

  it('supports apex expansion when configured with www and custom BETTER_AUTH_TRUSTED_ORIGINS', () => {
    process.env.VERCEL = '1';
    process.env.BETTER_AUTH_URL = 'https://www.usecontentlab.me';
    process.env.BETTER_AUTH_TRUSTED_ORIGINS =
      'https://staging.usecontentlab.me, https://*.preview.usecontentlab.me';

    const baseURL = resolveAuthBaseUrl();
    const trusted = resolveTrustedOrigins(baseURL);

    expect(trusted).toContain('https://www.usecontentlab.me');
    expect(trusted).toContain('https://usecontentlab.me');
    expect(trusted).toContain('https://staging.usecontentlab.me');
    expect(trusted).toContain('https://*.preview.usecontentlab.me');
  });

  it('includes local dev wildcard origins outside strict cloud mode', () => {
    delete process.env.VERCEL;
    delete process.env.CONTENT_LAB_CLOUD_MODE;
    process.env.NODE_ENV = 'development';
    process.env.BETTER_AUTH_URL = 'http://127.0.0.1:31301';

    const baseURL = resolveAuthBaseUrl();
    expect(baseURL).toBe('http://127.0.0.1:31301');

    const trusted = resolveTrustedOrigins(baseURL);
    expect(trusted).toContain('http://127.0.0.1:31301');
    expect(trusted).toContain('http://localhost:*');
    expect(trusted).toContain('http://127.0.0.1:*');
    expect(trusted).toContain('http://*.localhost');
    expect(trusted).toContain('http://*.localhost:*');
  });

  it('trusts self-hosted reverse-proxy host/proto headers without trusting arbitrary Origin', () => {
    delete process.env.VERCEL;
    delete process.env.BETTER_AUTH_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    process.env.CONTENT_LAB_CLOUD_MODE = 'true';
    process.env.NODE_ENV = 'production';

    const req = new Request('http://127.0.0.1:31301/api/auth/sign-in/email', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:31301',
        'x-forwarded-host': 'usecontentlab.me',
        'x-forwarded-proto': 'https',
        origin: 'https://evil.com',
      },
    });

    const trusted = resolveRequestTrustedOrigins(req);
    expect(trusted).toContain('https://usecontentlab.me');
    expect(trusted).toContain('https://www.usecontentlab.me');
    expect(trusted).not.toContain('https://evil.com');
  });

  it('preserves http baseURL on non-Vercel self-hosted deployments', () => {
    delete process.env.VERCEL;
    process.env.NODE_ENV = 'production';
    process.env.BETTER_AUTH_URL = 'http://usecontentlab.me';

    const baseURL = resolveAuthBaseUrl();
    expect(baseURL).toBe('http://usecontentlab.me');

    const trusted = resolveTrustedOrigins(baseURL);
    expect(trusted).toContain('http://usecontentlab.me');
    expect(trusted).toContain('https://usecontentlab.me');
    expect(trusted).toContain('https://www.usecontentlab.me');
  });
});

describe('Google OAuth configuration', () => {
  it('enables Google auth only when both client ID and secret are configured', () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    expect(isGoogleAuthEnabled()).toBe(false);

    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = '';
    expect(isGoogleAuthEnabled()).toBe(false);

    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    expect(isGoogleAuthEnabled()).toBe(true);
  });

  it('registers Google social provider with select_account and trusted account linking', () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    const authWithoutGoogle = getAuth();
    expect(authWithoutGoogle.options.socialProviders?.google).toBeUndefined();
    expect(authWithoutGoogle.options.account?.accountLinking?.enabled).toBe(true);
    expect(
      authWithoutGoogle.options.account?.accountLinking?.trustedProviders,
    ).toContain('google');

    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    const authWithGoogle = getAuth();
    expect(authWithGoogle).not.toBe(authWithoutGoogle);
    expect(authWithGoogle.options.socialProviders?.google).toMatchObject({
      clientId: 'test-google-client-id.apps.googleusercontent.com',
      clientSecret: 'test-google-client-secret',
      prompt: 'select_account',
    });
  });
});
