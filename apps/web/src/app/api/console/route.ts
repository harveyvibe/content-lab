import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createGatewayApiKey,
  creditWorkspace,
  defaultProxyPool,
  deleteByokVaultSecret,
  getTodaySpendMicros,
  getWorkspace,
  isCloudMode,
  listByokVaultSecrets,
  listCreditLedger,
  listGatewayApiKeys,
  listToolCallLogs,
  revokeGatewayApiKey,
  updateWorkspaceSpendCap,
  upsertByokVaultSecret,
  type ByokVaultProvider,
} from '@content-lab/core';
import { resolveWebRequestContext } from '@/lib/cloud-guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const vaultProviderEnum = z.enum([
  'youtube',
  'openai',
  'anthropic',
  'gemini',
  'openrouter',
  'custom',
]);

const postSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_key'),
    name: z.string().trim().min(1).max(80),
  }),
  z.object({
    action: z.literal('update_spend_cap'),
    dailySpendCapMicros: z.number().int().min(0).max(1_000_000_000),
  }),
  z.object({
    action: z.literal('upsert_vault_secret'),
    provider: vaultProviderEnum,
    secret: z.string().trim().min(4).max(500),
  }),
  z.object({
    action: z.literal('sandbox_topup'),
    amountMicros: z.number().int().min(100_000).max(100_000_000),
  }),
]);

const deleteSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('revoke_key'),
    keyId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal('delete_vault_secret'),
    provider: vaultProviderEnum,
  }),
]);

async function buildConsolePayload(workspaceId: string, cloudMode: boolean) {
  const workspace = await getWorkspace(workspaceId);
  const [todaySpendMicros, apiKeys, vaultSecrets, ledger, callLogs] =
    await Promise.all([
      getTodaySpendMicros(workspace.id),
      listGatewayApiKeys(workspace.id),
      listByokVaultSecrets(workspace.id),
      listCreditLedger(workspace.id, 40),
      listToolCallLogs(workspace.id, 50),
    ]);

  const rawPool = defaultProxyPool.getStats();
  const proxyPool = cloudMode ? { ...rawPool, proxies: [] } : rawPool;

  return {
    workspace,
    todaySpendMicros,
    apiKeys,
    vaultSecrets,
    ledger,
    callLogs,
    cloudMode,
    proxyPool,
  };
}

export async function GET(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'console_read',
    rateLimitMax: 60,
  });
  if (!auth.ok) return auth.response;

  try {
    return NextResponse.json(
      await buildConsolePayload(auth.ctx.workspaceId, auth.ctx.cloudMode),
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to load console data',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'console_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid console request' },
        { status: 400 },
      );
    }

    const wsId = auth.ctx.workspaceId;
    const data = parsed.data;

    if (data.action === 'create_key') {
      const created = await createGatewayApiKey(wsId, data.name);
      return NextResponse.json({
        createdKey: created,
        ...(await buildConsolePayload(wsId, auth.ctx.cloudMode)),
      });
    }

    if (data.action === 'update_spend_cap') {
      await updateWorkspaceSpendCap(wsId, data.dailySpendCapMicros);
      return NextResponse.json(
        await buildConsolePayload(wsId, auth.ctx.cloudMode),
      );
    }

    if (data.action === 'upsert_vault_secret') {
      await upsertByokVaultSecret(
        wsId,
        data.provider as ByokVaultProvider,
        data.secret,
      );
      return NextResponse.json(
        await buildConsolePayload(wsId, auth.ctx.cloudMode),
      );
    }

    if (auth.ctx.cloudMode || isCloudMode()) {
      return NextResponse.json(
        {
          error:
            'Sandbox top-up is disabled in Cloud Mode. Use Polar.sh checkout.',
        },
        { status: 403 },
      );
    }

    await creditWorkspace({
      workspaceId: wsId,
      amountMicros: data.amountMicros,
      entryType: 'topup',
      description: 'Local Sandbox Credit Top-up',
    });
    return NextResponse.json(
      await buildConsolePayload(wsId, auth.ctx.cloudMode),
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Console operation failed',
      },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await resolveWebRequestContext(req, {
    rateLimitBucket: 'console_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const parsed = deleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid delete request' },
        { status: 400 },
      );
    }

    const wsId = auth.ctx.workspaceId;

    if (parsed.data.action === 'revoke_key') {
      await revokeGatewayApiKey(wsId, parsed.data.keyId);
    } else {
      await deleteByokVaultSecret(
        wsId,
        parsed.data.provider as ByokVaultProvider,
      );
    }

    return NextResponse.json(
      await buildConsolePayload(wsId, auth.ctx.cloudMode),
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to delete console resource',
      },
      { status: 500 },
    );
  }
}
