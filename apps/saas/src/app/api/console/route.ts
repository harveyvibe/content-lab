import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createGatewayApiKey,
  deleteByokVaultSecret,
  getTodaySpendMicros,
  getUsageAnalyticsSummary,
  getWorkspace,
  listByokVaultSecrets,
  listCreditLedger,
  listGatewayApiKeys,
  listToolCallLogs,
  resolveSaasRequestContext,
  revokeGatewayApiKey,
  updateWorkspaceSpendCap,
  upsertByokVaultSecret,
  type ByokVaultProvider,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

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

async function buildAccountPayload(workspaceId: string) {
  const workspace = await getWorkspace(workspaceId);
  const [
    todaySpendMicros,
    apiKeys,
    vaultSecrets,
    ledger,
    callLogs,
    usageAnalytics,
  ] = await Promise.all([
    getTodaySpendMicros(workspace.id),
    listGatewayApiKeys(workspace.id),
    listByokVaultSecrets(workspace.id),
    listCreditLedger(workspace.id, 40),
    listToolCallLogs(workspace.id, 50),
    getUsageAnalyticsSummary(workspace.id, 30),
  ]);

  return {
    workspace: {
      ...workspace,
      freeAuditsRemaining: Math.max(
        0,
        workspace.freeAuditsLimit - workspace.freeAuditsUsed,
      ),
      freeTrialsRemaining: Math.max(
        0,
        workspace.freeTrialsLimit - workspace.freeTrialsUsed,
      ),
    },
    todaySpendMicros,
    apiKeys,
    vaultSecrets,
    ledger,
    callLogs,
    usageAnalytics,
  };
}

export async function GET(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'console_read',
    rateLimitMax: 60,
  });
  if (!auth.ok) return auth.response;

  try {
    return NextResponse.json(await buildAccountPayload(auth.ctx.workspaceId));
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to load account data.',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'console_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid request payload.' },
        { status: 400 },
      );
    }

    const wsId = auth.ctx.workspaceId;
    const data = parsed.data;

    if (data.action === 'create_key') {
      const created = await createGatewayApiKey(wsId, data.name);
      return NextResponse.json({
        createdKey: created,
        ...(await buildAccountPayload(wsId)),
      });
    }

    if (data.action === 'update_spend_cap') {
      await updateWorkspaceSpendCap(wsId, data.dailySpendCapMicros);
      return NextResponse.json(await buildAccountPayload(wsId));
    }

    await upsertByokVaultSecret(
      wsId,
      data.provider as ByokVaultProvider,
      data.secret,
    );
    return NextResponse.json(await buildAccountPayload(wsId));
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Account update failed.',
      },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'console_write',
    rateLimitMax: 30,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const parsed = deleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid delete payload.' },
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

    return NextResponse.json(await buildAccountPayload(wsId));
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Failed to remove resource.',
      },
      { status: 500 },
    );
  }
}
