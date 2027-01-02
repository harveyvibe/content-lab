import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DELETE } from '../src/app/api/account/route';

const resolveCtx = vi.hoisted(() => vi.fn());
const getWorkspace = vi.hoisted(() => vi.fn());
const disconnectYouTube = vi.hoisted(() => vi.fn());
const deleteAccount = vi.hoisted(() => vi.fn());

vi.mock('@/lib/cloud-init', () => ({ ensureSaasReady: vi.fn() }));
vi.mock('@content-lab/cloud', () => ({
  resolveSaasRequestContext: resolveCtx,
  getWorkspace,
  disconnectYouTubeConnection: disconnectYouTube,
  deleteUserAccountAndWorkspace: deleteAccount,
}));

function makeReq(body: unknown) {
  return new NextRequest('https://example.org/api/account', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  disconnectYouTube.mockResolvedValue(true);
});

it('returns 401 when unauthenticated', async () => {
  resolveCtx.mockResolvedValue({
    ok: false,
    response: new Response(JSON.stringify({ ok: false }), { status: 401 }),
  });
  expect((await DELETE(makeReq({ confirm: 'DELETE' }))).status).toBe(401);
  expect(disconnectYouTube).not.toHaveBeenCalled();
  expect(deleteAccount).not.toHaveBeenCalled();
});

it('rejects API bearer tokens with 403', async () => {
  resolveCtx.mockResolvedValue({
    ok: true,
    ctx: { workspaceId: 'ws1', userId: 'u1', authToken: 'clab_tok' },
  });
  expect((await DELETE(makeReq({ confirm: 'DELETE' }))).status).toBe(403);
  expect(disconnectYouTube).not.toHaveBeenCalled();
  expect(deleteAccount).not.toHaveBeenCalled();
});

it('requires exact DELETE confirmation (400)', async () => {
  resolveCtx.mockResolvedValue({
    ok: true,
    ctx: { workspaceId: 'ws1', userId: 'u1', authToken: null },
  });
  expect((await DELETE(makeReq({ confirm: 'NOPE' }))).status).toBe(400);
  expect(disconnectYouTube).not.toHaveBeenCalled();
  expect(deleteAccount).not.toHaveBeenCalled();
});

it('blocks deletion while a Creator Pro subscription is still active (409)', async () => {
  resolveCtx.mockResolvedValue({
    ok: true,
    ctx: { workspaceId: 'ws1', userId: 'u1', authToken: null },
  });
  getWorkspace.mockResolvedValue({
    id: 'ws1',
    plan: 'pro',
    proExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  const res = await DELETE(makeReq({ confirm: 'DELETE' }));
  expect(res.status).toBe(409);
  expect(disconnectYouTube).not.toHaveBeenCalled();
  expect(deleteAccount).not.toHaveBeenCalled();
});

it('revokes YouTube OAuth before deleting account and workspace for non-Pro browser session (200)', async () => {
  const callOrder: string[] = [];
  disconnectYouTube.mockImplementation(async () => {
    callOrder.push('disconnect');
    return true;
  });
  deleteAccount.mockImplementation(async () => {
    callOrder.push('delete');
    return { deleted: true };
  });
  resolveCtx.mockResolvedValue({
    ok: true,
    ctx: { workspaceId: 'ws1', userId: 'u1', authToken: null },
  });
  getWorkspace.mockResolvedValue({
    id: 'ws1',
    plan: 'free',
    proExpiresAt: null,
  });
  const res = await DELETE(makeReq({ confirm: 'DELETE' }));
  expect(res.status).toBe(200);
  expect(disconnectYouTube).toHaveBeenCalledWith('ws1');
  expect(deleteAccount).toHaveBeenCalledWith('ws1', 'u1');
  expect(callOrder).toEqual(['disconnect', 'delete']);
});
