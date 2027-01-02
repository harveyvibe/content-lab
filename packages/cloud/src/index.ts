import { initCloudRuntime } from './db/init.js';

// Register Turso/cloud DB adapter, cloud schema DDL/migrations, and ProxyPool YouTube fetch seam.
initCloudRuntime();

export * from './types.js';
export * from './format.js';
export * as authSchema from './db/auth-schema.js';
export * as cloudSchema from './db/schema.js';

export {
  isManagedAiConfigured,
  isStrictCloudEnv,
  isVercelRuntime,
  requireVaultSecretForCloud,
  resolveCloudDatabaseConfig,
  resolveManagedAiConfig,
} from './config/runtime.js';

export {
  CLOUD_INIT_STATEMENTS,
  CLOUD_POST_MIGRATION_STATEMENTS,
  ensureCloudDbReady,
  fullCloudSchema,
  getCloudDb,
  initCloudRuntime,
  resetCloudDbForTesting,
  runCloudSchemaMigrations,
  type CloudDb,
} from './db/init.js';

export {
  createProxiedFetch,
  createProxyPoolFromEnv,
  defaultProxyPool,
  maskProxyUrl,
  proxiedFetch,
  ProxyPool,
  type CreateProxiedFetchOptions,
} from './youtube/proxy.js';

export {
  checkRateLimit,
  hashClientIp,
  type CheckRateLimitInput,
  type CheckRateLimitResult,
} from './security/rate-limit.js';

export {
  decryptVaultSecret,
  encryptVaultSecret,
  generateGatewayApiKey,
  hashApiKey,
  resolveVaultMasterKey,
  verifyHmacSha256Signature,
  verifyPolarStandardWebhook,
} from './gateway/crypto.js';

export {
  CLOUD_TOOL_CATALOG,
  CLOUD_TOOL_CATALOG as TOOL_CATALOG,
  getCloudCatalogTool,
  getCloudCatalogTool as getCatalogTool,
  listCloudCatalogTools,
  listCloudCatalogTools as listCatalogTools,
  toPublicCloudCatalogEntry,
  toPublicCloudCatalogEntry as toPublicCatalogEntry,
  type CloudCatalogToolEntry,
} from './gateway/catalog.js';

export {
  authenticateGatewayApiKey,
  chargeWorkspaceToolCall,
  commitWorkspaceCreditLedger,
  createGatewayApiKey,
  creditWorkspace,
  DEFAULT_DAILY_SPEND_CAP_MICROS,
  DEFAULT_PRO_DAILY_AI_BUDGET_MICROS,
  DEFAULT_PRO_MONTHLY_BUDGET_MICROS,
  DEFAULT_STARTER_BALANCE_MICROS,
  DEFAULT_WORKSPACE_ID,
  deleteByokVaultSecret,
  deleteUserAccountAndWorkspace,
  ensureDefaultWorkspace,
  ensureUserWorkspace,
  ensureWorkspace,
  findMatchingVaultByok,
  FREE_AUDIT_TOOL_IDS,
  FREE_TRIAL_TOOL_IDS,
  getAllToolsTelemetry,
  getDecryptedByokSecret,
  getProFairUseStatus,
  getTodaySpendMicros,
  getUsageAnalyticsSummary,
  getWorkspace,
  listByokVaultSecrets,
  listCreditLedger,
  listGatewayApiKeys,
  listToolCallLogs,
  MAX_FREE_TRIAL_ACCOUNTS_PER_IP,
  recordToolCallLog,
  refundWorkspaceReservation,
  reserveWorkspaceExecution,
  revokeGatewayApiKey,
  setWorkspaceProStatus,
  updateWorkspaceSpendCap,
  upsertByokVaultSecret,
  type ReservedExecutionHandle,
} from './gateway/billing.js';

export {
  executeGatewayTool,
  type ExecuteGatewayToolRequest,
} from './gateway/executor.js';

export {
  processBillingWebhook,
  type BillingWebhookResult,
} from './gateway/webhooks.js';

export {
  createPolarCheckoutSession,
  createPolarCustomerPortalSession,
} from './gateway/polar.js';

export { renderLlmsTxt, renderSkillMd } from './gateway/llms.js';

export {
  extractClientIpFromHeaders,
  getAuth,
  getServerSessionFromHeaders,
  isGoogleAuthEnabled,
  resolveAuthBaseUrl,
  resolveRequestTrustedOrigins,
  resolveTrustedOrigins,
  type ServerAuthSession,
} from './auth/auth.js';

export {
  buildGatewayFailureResponse,
  buildGatewayMetaHeaders,
  enforceGatewayTokenRateLimit,
  extractGatewayBearerToken,
  resolveSaasRequestContext,
  resolveWebRequestContext,
  resolveWorkspaceYouTubeKey,
  type SaasRequestContext,
  type WebRequestContext,
} from './auth/cloud-guard.js';

export * from './youtube/oauth.js';
export * from './creator/model.js';
export * from './creator/store.js';
export * from './creator/weekly.js';
