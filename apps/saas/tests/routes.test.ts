import { afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '../src/app/api/creator/route';
import { GET as cron } from '../src/app/api/creator/cron/route';
import { GET as callback } from '../src/app/api/youtube/callback/route';
const exchange = vi.hoisted(() => vi.fn());
vi.mock('@/lib/cloud-init', () => ({ ensureSaasReady: vi.fn() }));
vi.mock('@content-lab/cloud', async () => ({
  ...(await import('../../../packages/cloud/src/creator/model')),
  resolveSaasRequestContext: async () => ({
    ok: true,
    ctx: { authToken: 'test' },
  }),
  resolveAuthBaseUrl: () => 'https://example.org',
  verifySignedOAuthState: () => ({ workspaceId: 'one', userId: 'user' }),
  getServerSessionFromHeaders: async () => ({
    workspace: { id: 'two' },
    user: { id: 'user' },
  }),
  exchangeYouTubeOAuthCode: exchange,
}));
afterEach(() => vi.unstubAllEnvs());
it('rejects token reads and writes', async () => {
  const url = 'https://example.org/api/creator';
  expect((await GET(new Request(url))).status).toBe(403);
  expect(
    (
      await POST(
        new Request(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'refresh' }),
        }),
      )
    ).status,
  ).toBe(403);
});
it('rejects missing and wrong cron credentials', async () => {
  vi.stubEnv('CRON_SECRET', 'expected');
  for (const authorization of ['', 'Bearer wrong'])
    expect(
      (
        await cron(
          new Request('https://example.org/api/creator/cron', {
            headers: { authorization },
          }),
        )
      ).status,
    ).toBe(401);
});
it.each(['wrong', 'valid'])(
  'rejects a mismatched OAuth cookie or workspace (%s)',
  async (cookie) => {
    const response = await callback(
      new NextRequest(
        'https://example.org/api/youtube/callback?state=valid&code=test',
        { headers: { cookie: 'clab_yt_oauth_state=' + cookie } },
      ),
    );
    expect(
      new URL(response.headers.get('location')!).searchParams.get('error'),
    ).toContain(cookie === 'wrong' ? 'verification failed' : 'Sign in again');
    expect(exchange).not.toHaveBeenCalled();
  },
);
