import {
  executeTool,
  type AiProviderId,
  type ToolAiOverride,
} from '@content-lab/core';
import { resolveManagedAiConfig } from '../config/runtime.js';
import { ensureCloudDbReady } from '../db/init.js';
import { formatMicroUsd, microsToCredits } from '../format.js';
import type {
  ByokVaultProvider,
  GatewayBillingMode,
  GatewayExecutionResult,
  GatewayTransport,
  GatewayWorkspaceRecord,
} from '../types.js';

const AI_BYOK_PROVIDERS: ByokVaultProvider[] = [
  'gemini',
  'openai',
  'anthropic',
  'openrouter',
  'custom',
];
import {
  authenticateGatewayApiKey,
  commitWorkspaceCreditLedger,
  ensureWorkspace,
  findMatchingVaultByok,
  getDecryptedByokSecret,
  getTodaySpendMicros,
  recordToolCallLog,
  refundWorkspaceReservation,
  reserveWorkspaceExecution,
  type ReservedExecutionHandle,
} from './billing.js';
import { getCloudCatalogTool } from './catalog.js';

export interface ExecuteGatewayToolRequest {
  toolId: string;
  input: unknown;
  transport: GatewayTransport;
  authToken?: string | null;
  workspaceId?: string;
  enforceBilling?: boolean;
  handlerOverride?: (
    toolId: string,
    parsedInput: Record<string, unknown>,
  ) => Promise<{ data: unknown; isMiss?: boolean; cacheHit?: boolean }>;
}

function remainingCounts(workspace: GatewayWorkspaceRecord): {
  freeAuditsRemaining: number;
  freeTrialsRemaining: number;
} {
  return {
    freeAuditsRemaining: Math.max(
      0,
      workspace.freeAuditsLimit - workspace.freeAuditsUsed,
    ),
    freeTrialsRemaining: Math.max(
      0,
      workspace.freeTrialsLimit - workspace.freeTrialsUsed,
    ),
  };
}

export async function executeGatewayTool(
  req: ExecuteGatewayToolRequest,
): Promise<GatewayExecutionResult> {
  const startMs = Date.now();
  await ensureCloudDbReady();

  const tool = getCloudCatalogTool(req.toolId);
  if (!tool) {
    return {
      ok: false,
      status: 404,
      code: 'TOOL_NOT_FOUND',
      error: `Unknown tool "${req.toolId}". Query /api/v1/catalog or catalog_search for valid tool IDs.`,
    };
  }

  const parsed = tool.inputSchema.safeParse(req.input ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      error: parsed.error.issues[0]?.message || 'Invalid tool input.',
    };
  }

  const rawToken = req.authToken?.trim() || '';
  const explicitWorkspaceId = req.workspaceId?.trim() || '';

  let workspace: GatewayWorkspaceRecord;
  let apiKeyId: string | null = null;

  if (rawToken) {
    const auth = await authenticateGatewayApiKey(rawToken);
    if (!auth) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_API_KEY',
        error: 'Invalid or revoked Content Lab API token.',
      };
    }
    workspace = auth.workspace;
    apiKeyId = auth.apiKey.id;
  } else if (explicitWorkspaceId) {
    workspace = await ensureWorkspace(explicitWorkspaceId);
  } else {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      error:
        'Authorization Bearer token or signed-in session is required. Create an API key in Account -> Developer API.',
    };
  }

  const billingActive = req.enforceBilling !== false;

  const vaultByok =
    tool.byokFree && tool.byokProviders.length > 0
      ? await findMatchingVaultByok(workspace.id, tool.byokProviders)
      : null;

  const watchlistAction =
    tool.id === 'workspace.manage_watchlist'
      ? String(parsed.data.action ?? '')
      : '';
  const isFreeAction =
    tool.priceUsdMicros === 0 ||
    (tool.id === 'workspace.manage_watchlist' && watchlistAction !== 'refresh');

  const isAiReviewAudit =
    tool.id === 'ypp.audit_channel' &&
    Boolean((parsed.data as Record<string, unknown>).includeAiReview);
  const aiReviewVaultByok = isAiReviewAudit
    ? await findMatchingVaultByok(workspace.id, AI_BYOK_PROVIDERS)
    : null;
  const loggedToolId = tool.id;

  let reservation: ReservedExecutionHandle;
  if (!billingActive) {
    const plannedMode: GatewayBillingMode = isFreeAction
      ? 'free'
      : vaultByok
        ? 'byok_free'
        : 'local_free';
    reservation = {
      billingMode: plannedMode,
      costMicros: 0,
      workspace,
      toolId: loggedToolId,
    };
  } else {
    const reserved = await reserveWorkspaceExecution({
      workspaceId: workspace.id,
      toolId: tool.id,
      priceUsdMicros: tool.priceUsdMicros,
      byokFreeEligible: tool.byokFree,
      hasVaultOrLocalByok: Boolean(vaultByok),
      allowFreeQuota: true,
      isFreeAction,
      extraAiToolId:
        isAiReviewAudit && !aiReviewVaultByok ? 'ypp.ai_review' : undefined,
    });
    if (!reserved.ok) {
      const latencyMs = Date.now() - startMs;
      await recordToolCallLog({
        workspaceId: workspace.id,
        apiKeyId,
        toolId: loggedToolId,
        transport: req.transport,
        status: 'denied',
        billingMode: 'denied',
        costMicros: 0,
        latencyMs,
        cacheHit: false,
        errorMessage: reserved.code,
      });
      return {
        ok: false,
        status: reserved.status,
        code: reserved.code,
        error: reserved.error,
      };
    }
    reservation = reserved.reservation;
    workspace = reservation.workspace;
  }

  let todaySpendMicros = await getTodaySpendMicros(workspace.id);

  // Resolve AI override: Workspace BYOK Vault wins ($0); otherwise fallback to platform Managed AI env so SaaS users get AI out of the box!
  let aiOverride: ToolAiOverride | null = null;
  const effectiveAiVault = vaultByok ?? aiReviewVaultByok;
  if (effectiveAiVault && effectiveAiVault.provider !== 'youtube') {
    aiOverride = {
      provider: effectiveAiVault.provider as AiProviderId,
      apiKey: effectiveAiVault.secret,
    };
  } else {
    const managed = resolveManagedAiConfig();
    if (managed) {
      aiOverride = {
        provider: managed.provider,
        apiKey: managed.apiKey,
        model: managed.model,
        baseUrl: managed.baseUrl || undefined,
      };
    }
  }

  const youtubeApiKeyOverride =
    (await getDecryptedByokSecret(workspace.id, 'youtube')) ?? undefined;

  const coreRes = await executeTool({
    toolId: tool.id,
    input: parsed.data,
    workspaceId: workspace.id,
    youtubeApiKeyOverride,
    aiOverride,
    strictSsrf: true,
    allowLocalOllama: false,
    handlerOverride: req.handlerOverride,
  });

  if (!coreRes.ok) {
    if (billingActive) {
      workspace = await refundWorkspaceReservation(reservation);
    }
    const latencyMs = Date.now() - startMs;
    const message = coreRes.error || 'Tool execution failed.';
    await recordToolCallLog({
      workspaceId: workspace.id,
      apiKeyId,
      toolId: loggedToolId,
      transport: req.transport,
      status: 'error',
      billingMode: 'miss_free',
      costMicros: 0,
      latencyMs,
      cacheHit: false,
      errorMessage: message.slice(0, 400),
      reservationLogId: reservation.proReservationLogId,
      extraReservationLogId: reservation.proExtraReservationLogId,
    });
    return {
      ok: false,
      status: coreRes.status,
      code: coreRes.code || 'EXECUTION_ERROR',
      error: message,
      meta: {
        toolId: tool.id,
        mcpName: tool.mcpName,
        workspaceId: workspace.id,
        billingMode: 'miss_free',
        costMicros: 0,
        costCredits: 0,
        costUsdDisplay: '$0.00',
        balanceMicros: workspace.balanceMicros,
        balanceCredits: microsToCredits(workspace.balanceMicros),
        balanceUsdDisplay: formatMicroUsd(workspace.balanceMicros),
        todaySpendMicros,
        dailySpendCapMicros: workspace.dailySpendCapMicros,
        ...remainingCounts(workspace),
        latencyMs,
        cacheHit: false,
      },
    };
  }

  const latencyMs = Date.now() - startMs;
  const cacheHit = Boolean(coreRes.cacheHit);

  if (coreRes.isMiss) {
    if (billingActive) {
      workspace = await refundWorkspaceReservation(reservation);
    }
    await recordToolCallLog({
      workspaceId: workspace.id,
      apiKeyId,
      toolId: loggedToolId,
      transport: req.transport,
      status: 'miss',
      billingMode: 'miss_free',
      costMicros: 0,
      latencyMs,
      cacheHit,
      reservationLogId: reservation.proReservationLogId,
      extraReservationLogId: reservation.proExtraReservationLogId,
    });
    return {
      ok: true,
      status: 200,
      data: coreRes.data,
      meta: {
        toolId: tool.id,
        mcpName: tool.mcpName,
        workspaceId: workspace.id,
        billingMode: 'miss_free',
        costMicros: 0,
        costCredits: 0,
        costUsdDisplay: '$0.00',
        balanceMicros: workspace.balanceMicros,
        balanceCredits: microsToCredits(workspace.balanceMicros),
        balanceUsdDisplay: formatMicroUsd(workspace.balanceMicros),
        todaySpendMicros,
        dailySpendCapMicros: workspace.dailySpendCapMicros,
        ...remainingCounts(workspace),
        latencyMs,
        cacheHit,
      },
    };
  }

  if (
    billingActive &&
    reservation.billingMode === 'credit_charged' &&
    reservation.costMicros > 0
  ) {
    await commitWorkspaceCreditLedger(
      reservation,
      `Gateway call: ${tool.id}`,
    );
    todaySpendMicros += reservation.costMicros;
  }

  await recordToolCallLog({
    workspaceId: workspace.id,
    apiKeyId,
    toolId: loggedToolId,
    transport: req.transport,
    status: 'ok',
    billingMode: reservation.billingMode,
    costMicros: reservation.costMicros,
    latencyMs,
    cacheHit,
    reservationLogId: reservation.proReservationLogId,
    extraReservationLogId: reservation.proExtraReservationLogId,
  });

  return {
    ok: true,
    status: 200,
    data: coreRes.data,
    meta: {
      toolId: tool.id,
      mcpName: tool.mcpName,
      workspaceId: workspace.id,
      billingMode: reservation.billingMode,
      costMicros: reservation.costMicros,
      costCredits: microsToCredits(reservation.costMicros),
      costUsdDisplay: formatMicroUsd(reservation.costMicros),
      balanceMicros: workspace.balanceMicros,
      balanceCredits: microsToCredits(workspace.balanceMicros),
      balanceUsdDisplay: formatMicroUsd(workspace.balanceMicros),
      todaySpendMicros,
      dailySpendCapMicros: workspace.dailySpendCapMicros,
      ...remainingCounts(workspace),
      latencyMs,
      cacheHit,
    },
  };
}
