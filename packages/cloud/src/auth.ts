export {
  extractClientIpFromHeaders,
  getAuth,
  getServerSessionFromHeaders,
  isGoogleAuthEnabled,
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
