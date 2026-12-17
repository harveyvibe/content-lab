# Content Lab Cloud Hardening, Lifetime Trial & Vercel Monetization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden Content Lab's single monorepo (`CONTENT_LAB_CLOUD_MODE=true` for Vercel vs `false`/unset for Open-Source Local) with Turso remote DB support, Better Auth + strict multi-tenant `workspace_id` isolation, a strict lifetime free tier (1 YPP audit + 3 general trials, zero daily reset), Polar.sh checkout + Standard Webhooks billing, full SSRF/CSRF/rate-limit/paywall security hardening, real YouTube ProxyPool wiring, and `AGPL-3.0-only` licensing.

**Architecture:** All domain, persistence, security, billing, and proxy logic stays in `@content-lab/core` (Drizzle ORM + `@libsql/client` supporting both local SQLite and remote Turso `libsql://`). `@content-lab/web` (Next.js 16) adds Better Auth (`apps/web/src/lib/auth.ts`), Next.js 16 `apps/web/src/proxy.ts` security guards, a unified `cloud-guard.ts` metering gate on all compute API routes, Polar.sh checkout/webhook routes, and Cloud-aware UI separation while keeping Local Mode 100% free and unauthenticated.

**Tech Stack:** TypeScript 5.8 (`strict`, `noUncheckedIndexedAccess`), Node.js >= 20.11, Next.js 16 (`proxy.ts` convention), Drizzle ORM + `@libsql/client`, `better-auth`, `standardwebhooks`, `undici` (`ProxyAgent`), Upstash Redis REST (optional with LibSQL fallback), Vitest 5.

**Spec:** [`docs/superpowers/specs/2026-12-17-cloud-vercel-monetization-design.md`](../specs/2026-12-17-cloud-vercel-monetization-design.md)

## Global Constraints
- Run all edits, installs, tests, builds, and git commits inside `.worktrees/feat-cloud-vercel-monetization` on branch `feat/cloud-vercel-monetization`.
- Shell is Windows PowerShell 5.1: chain commands with `;` and check `$LASTEXITCODE` (NEVER use `&&` or `||`).
- Next.js 16 convention: ALWAYS use `apps/web/src/proxy.ts` exporting `proxy(request: NextRequest)`, NEVER create deprecated `middleware.ts`.
- Client/server bundling boundary: `'use client'` components MUST ONLY import `@content-lab/core/client`, NEVER `@content-lab/core`.
- Integer micro-USD currency invariant: `1_000_000 = $1.00`; zero floating-point money math.
- Local Mode (`CONTENT_LAB_CLOUD_MODE !== 'true'`) MUST remain 100% free, zero-key, and login-free on `'default'` workspace (including `$1.00` local sandbox starter balance).
- Cloud Mode (`CONTENT_LAB_CLOUD_MODE === 'true'`) free allowance: new user workspaces start with `balanceMicros = 0`, `freeAuditsLimit = 1`, `freeTrialsLimit = 3` (subject to IP-hash anti-farming limit of 2 accounts/IP); quotas NEVER reset daily.
- License: root `LICENSE` is `AGPL-3.0-only`; retain MIT attribution for `.agents/skills/` (`obra/superpowers`).

## Review Focus
1. **Concurrent double-spend & daily non-reset**: Firing 20 parallel calls against `1` free audit, `3` free trials, or low credit balance MUST allow at most the exact remaining allowance, never go negative, refund on `isMiss`/`throw`, and never reset when system clock advances +48h -> pinned in `packages/core/tests/trial-and-concurrency.test.ts`.
2. **SSRF bypass & large payload protection**: `http://127.0.0.1`, `http://169.254.169.254/latest/meta-data`, `https://10.0.0.1`, `http://[::1]`, 302 redirects from public hosts to `127.0.0.1`, and >5 MB payloads MUST all throw before reading body -> pinned in `packages/core/tests/security.test.ts`.
3. **Cross-tenant isolation & forged audit reports**: Workspace B MUST NOT access/mutate Workspace A's `saved_outliers`, `watchlist_channels`, `ai_analyses`, `audit_runs`, `portfolio_monitors`, `gateway_api_keys`, or `gateway_byok_vault`; submitting forged raw JSON to `POST /api/reports` without a valid workspace-owned `auditRunId` MUST fail -> pinned in `packages/core/tests/security.test.ts` and `packages/core/tests/db.test.ts`.
4. **Polar.sh Standard Webhooks replay & tampering**: Stale `webhook-timestamp` (>300s skew), tampered body, or wrong `v1,<base64>` signature MUST return `401`; identical `webhook-id` / `order.id` retry MUST return `200 { duplicate: true, creditedMicros: 0 }` -> pinned in `packages/core/tests/polar-webhook.test.ts`.
5. **Vercel fail-fast & remote Turso compatibility**: Setting `VERCEL=1` or `CONTENT_LAB_CLOUD_MODE=true` without `TURSO_DATABASE_URL` / `LIBSQL_URL` MUST throw an explicit error before attempting `fs.mkdirSync`; `libsql://` URLs MUST NOT issue `WAL` pragma or disk directory creation -> pinned in `packages/core/tests/db-remote.test.ts`.

---

## File Structure Map

| File | Action | Responsibility |
| :--- | :--- | :--- |
| `LICENSE`, `package.json`, `README.md` | Modify | Switch license to `AGPL-3.0-only`, keep `.agents/skills/` MIT notice, document Cloud vs Local split |
| `vercel.json`, `.env.example` | Create / Modify | Monorepo Vercel build config & full Cloud/Auth/Polar/Turso/Upstash env documentation |
| `packages/core/src/config/runtime.ts` | Create | `isCloudMode()`, `isVercelRuntime()`, `resolveDatabaseConfig()`, `requireVaultSecretForCloud()` |
| `packages/core/src/db/auth-schema.ts` | Create | Drizzle SQLite/LibSQL tables (`user`, `session`, `account`, `verification`) for Better Auth |
| `packages/core/src/db/schema.ts`, `client.ts`, `repo.ts` | Modify | Remote Turso client, safe schema migrations, `workspace_id` isolation, `audit_runs`, `trial_ip_claims`, `rate_limit_buckets` |
| `packages/core/src/types.ts`, `format.ts`, `index.ts` | Modify | Trial/quota/checkout/auditRun types, re-export security, Polar, and runtime modules |
| `packages/core/src/gateway/billing.ts`, `executor.ts` | Modify | `ensureUserWorkspace`, atomic `reserveWorkspaceExecution` / `refundWorkspaceReservation`, `1 audit + 3 trials` lifetime enforcement, `audit_runs` persistence |
| `packages/core/src/gateway/crypto.ts`, `webhooks.ts`, `polar.ts` | Modify / Create | Standard Webhooks verification, Polar.sh checkout session creator, subscription & credit-pack webhook processing |
| `packages/core/src/security/ssrf.ts`, `rate-limit.ts` | Create | SSRF IP/DNS/redirect validator + `safeFetchExternal`; Upstash Redis + LibSQL rate limiter & `hashClientIp` |
| `packages/core/src/analytics/thumbnail-similarity.ts`, `ai/providers.ts` | Modify | Wire `safeFetchExternal` / `assertSafeExternalUrl` into thumbnail & AI endpoint fetches |
| `packages/core/src/youtube/proxy.ts`, `innertube.ts`, `rss.ts`, `data-api.ts`, `hybrid.ts` | Modify | Real `ProxyPool` `undici.ProxyAgent` fetch wrapper, `YOUTUBE_API_KEYS` rotation, `youtubeApiKeyOverride` support |
| `apps/web/src/lib/auth.ts`, `auth-client.ts`, `cloud-guard.ts` | Create | Better Auth server/client setup + unified Cloud session/metering/rate-limit gatekeeper |
| `apps/web/src/proxy.ts`, `apps/web/next.config.ts` | Create / Modify | Next.js 16 CSRF origin guard + `/settings` redirect in Cloud Mode; security response headers |
| `apps/web/src/app/api/auth/**`, `api/billing/checkout/route.ts` | Create | Better Auth handler, `/api/auth/me` quota endpoint, Polar.sh checkout endpoint |
| `apps/web/src/app/api/**/*` | Modify | Gate all compute, console, settings, reports, health, MCP, and webhook routes; add `export const maxDuration = 60` |
| `apps/web/src/components/PaywallModal.tsx`, `Sidebar.tsx`, `ConsoleClient.tsx`, `SettingsClient.tsx` | Create / Modify | Cloud quota & sign-in UI, Polar checkout triggers, dynamic origin MCP snippets |
| `apps/web/src/app/page.tsx`, `layout.tsx`, `demonetization/page.tsx`, `login/page.tsx`, `pricing/page.tsx`, `terms/page.tsx`, `privacy/page.tsx` | Create / Modify | Direct browser thumbnail upload (PNG/WebP/JPEG), chunked Portfolio audit, Trust/Auth/Pricing pages |

---

### Task 1: AGPL-3.0 License, Runtime Configuration & Remote Turso DB Support

**Files:**
- Modify: `LICENSE`
- Modify: `package.json`
- Create: `packages/core/src/config/runtime.ts`
- Modify: `packages/core/src/db/client.ts`
- Modify: `packages/core/src/gateway/crypto.ts`
- Modify: `packages/core/src/index.ts`
- Test: `packages/core/tests/db-remote.test.ts`

**Interfaces:**
- Produces (`packages/core/src/config/runtime.ts`):
  - `export function isCloudMode(env?: NodeJS.ProcessEnv): boolean`
  - `export function isVercelRuntime(env?: NodeJS.ProcessEnv): boolean`
  - `export interface ResolvedDatabaseConfig { url: string; authToken?: string; isRemote: boolean; isMemory: boolean; displayPath: string }`
  - `export function resolveDatabaseConfig(env?: NodeJS.ProcessEnv): ResolvedDatabaseConfig`
  - `export function requireVaultSecretForCloud(env?: NodeJS.ProcessEnv): string`

- [ ] **Step 1: Write the failing test (`packages/core/tests/db-remote.test.ts`)**

```typescript
import { afterEach, describe, expect, it } from 'vitest';
import {
  isCloudMode,
  requireVaultSecretForCloud,
  resetDbForTesting,
  resolveDatabaseConfig,
  resolveVaultMasterKey,
} from '../src/index.js';

const SAVED_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...SAVED_ENV };
  resetDbForTesting();
});

describe('config/runtime & remote database resolution', () => {
  it('resolves remote Turso URL with authToken without local file path', () => {
    const cfg = resolveDatabaseConfig({
      TURSO_DATABASE_URL: 'libsql://content-lab-prod.turso.io',
      TURSO_AUTH_TOKEN: 'turso-token-abc',
      CONTENT_LAB_CLOUD_MODE: 'true',
      VERCEL: '1',
    });
    expect(cfg.isRemote).toBe(true);
    expect(cfg.isMemory).toBe(false);
    expect(cfg.url).toBe('libsql://content-lab-prod.turso.io');
    expect(cfg.authToken).toBe('turso-token-abc');
    expect(cfg.displayPath).toBe('remote:libsql');
  });

  it('fails fast on Vercel or Cloud mode when remote DB URL is missing', () => {
    expect(() =>
      resolveDatabaseConfig({ VERCEL: '1', NODE_ENV: 'production' }),
    ).toThrow(/TURSO_DATABASE_URL/);

    expect(() =>
      resolveDatabaseConfig({ CONTENT_LAB_CLOUD_MODE: 'true', NODE_ENV: 'production' }),
    ).toThrow(/TURSO_DATABASE_URL/);
  });

  it('requires >= 32 char CONTENT_LAB_VAULT_SECRET in Cloud Mode and blocks DB seed fallback', async () => {
    process.env.CONTENT_LAB_CLOUD_MODE = 'true';
    expect(isCloudMode()).toBe(true);
    process.env.CONTENT_LAB_VAULT_SECRET = 'too-short';
    expect(() => requireVaultSecretForCloud()).toThrow(/32 characters/);
    await expect(resolveVaultMasterKey()).rejects.toThrow(/CONTENT_LAB_VAULT_SECRET/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `.worktrees/feat-cloud-vercel-monetization`):
`npm --workspace @content-lab/core run test -- tests/db-remote.test.ts`
Expected: FAIL (`resolveDatabaseConfig` / `isCloudMode` not exported).

- [ ] **Step 3: Implement AGPL-3.0 license + runtime config + Turso remote DB support**

1. Replace `LICENSE` with the official **GNU Affero General Public License v3.0 (`AGPL-3.0-only`)** text, and update `"license": "AGPL-3.0-only"` in `package.json`.
2. Implement `packages/core/src/config/runtime.ts`:
   - `isCloudMode`: returns `env.CONTENT_LAB_CLOUD_MODE?.trim() === 'true'`.
   - `isVercelRuntime`: returns `env.VERCEL === '1' || env.VERCEL === 'true'`.
   - `resolveDatabaseConfig`: checks `TURSO_DATABASE_URL` or `LIBSQL_URL`; if remote (`libsql://`, `https://`, `http://`, `wss://`, `ws://`), returns `{ url, authToken, isRemote: true, isMemory: false, displayPath: 'remote:libsql' }`. If missing and `(isVercelRuntime(env) || isCloudMode(env))` and `env.NODE_ENV !== 'test'` and `env.CONTENT_LAB_DB_PATH !== ':memory:'`, throws `new Error('TURSO_DATABASE_URL (or LIBSQL_URL) is required in Vercel/Cloud mode.')`. Otherwise resolves local `CONTENT_LAB_DB_PATH` or `<repo>/data/content-lab.db`.
   - `requireVaultSecretForCloud`: throws if `isCloudMode(env)` and `(env.CONTENT_LAB_VAULT_SECRET?.trim() ?? '').length < 32`.
3. Update `packages/core/src/db/client.ts`:
   - `getRawLibsqlClient()` calls `resolveDatabaseConfig()`, tracks cache key `${cfg.url}|${cfg.authToken ?? ''}`, only runs `fs.mkdirSync` when `!cfg.isRemote && !cfg.isMemory`, and passes `{ url: cfg.url, authToken: cfg.authToken }` to `createClient`.
   - `ensureDbReady()` skips `PRAGMA journal_mode = WAL;` and `PRAGMA busy_timeout = 5000;` when `cfg.isRemote === true`.
   - `resolveDbPath()` preserves existing behavior in local mode and returns `'remote:libsql'` when remote.
4. Update `packages/core/src/gateway/crypto.ts`:
   - In `resolveVaultMasterKey()`, if `isCloudMode()`, ALWAYS call `requireVaultSecretForCloud()` and derive SHA-256 key from it (never fall back to `settings` table).
5. Export the new runtime functions from `packages/core/src/index.ts`.

- [ ] **Step 4: Run test & typecheck to verify pass**

Run: `npm --workspace @content-lab/core run test -- tests/db-remote.test.ts; npm --workspace @content-lab/core run typecheck`
Expected: PASS (3/3 tests, exit 0).

- [ ] **Step 5: Commit**

```powershell
git add LICENSE package.json packages/core/src/config/runtime.ts packages/core/src/db/client.ts packages/core/src/gateway/crypto.ts packages/core/src/index.ts packages/core/tests/db-remote.test.ts; git commit -m "feat(core): switch license to AGPL-3.0, add runtime guard and Turso remote LibSQL support"
```

---

### Task 2: Multi-Tenant Schema Migration, Better Auth Tables & `workspace_id` Repository Isolation

**Files:**
- Create: `packages/core/src/db/auth-schema.ts`
- Modify: `packages/core/src/db/schema.ts`
- Modify: `packages/core/src/db/client.ts`
- Modify: `packages/core/src/db/repo.ts`
- Modify: `packages/core/src/types.ts`
- Modify: `packages/core/src/index.ts`
- Test: `packages/core/tests/db.test.ts`

**Interfaces:**
- Produces (`packages/core/src/db/auth-schema.ts` & `packages/core/src/index.ts`):
  - Drizzle tables `user`, `session`, `account`, `verification` matching Better Auth SQLite/LibSQL core schema (`id`, `email`, `name`, `emailVerified`, `image`, `createdAt`, `updatedAt`, etc.), re-exported from `packages/core/src/index.ts` as `export * as authSchema from './db/auth-schema.js'`.
- Produces (`packages/core/src/db/schema.ts` & `packages/core/src/types.ts`):
  - Tables: `auditRuns`, `trialIpClaims`, `rateLimitBuckets`
  - Extended `GatewayWorkspaceRecord`: adds `ownerUserId: string | null`, `freeAuditsLimit: number`, `freeAuditsUsed: number`, `freeTrialsLimit: number`, `freeTrialsUsed: number`, `proExpiresAt: string | null`
  - Extended `DemonetizationAuditResult`: optional `auditRunId?: string`
  - `AuditRunRecord`: `{ id: string; workspaceId: string; channelId: string; audit: DemonetizationAuditResult; createdAt: string }`
- Produces (`packages/core/src/db/repo.ts`):
  - Updated signatures (backward-compatible default `workspaceId = 'default'`):
    - `listSavedOutliers(workspaceId = 'default'): Promise<SavedOutlierRecord[]>`
    - `getSavedOutlier(videoId: string, workspaceId = 'default'): Promise<SavedOutlierRecord | null>`
    - `getSavedVideoIds(videoIds: string[], workspaceId = 'default'): Promise<Set<string>>`
    - `saveOutlier(input: { workspaceId?: string; videoId: string; channelId: string; outlierScore: number; notes?: string; tags?: string[] }): Promise<SavedOutlierRecord>`
    - `updateSavedOutlier(input: { workspaceId?: string; videoId: string; notes?: string; tags?: string[] }): Promise<SavedOutlierRecord | null>`
    - `removeSavedOutlier(videoId: string, workspaceId = 'default'): Promise<boolean>`
    - `listWatchlistChannels(workspaceId = 'default'): Promise<WatchlistChannelRecord[]>`
    - `isChannelInWatchlist(channelId: string, workspaceId = 'default'): Promise<boolean>`
    - `addWatchlistChannel(input: { workspaceId?: string; channelId: string; handle?: string | null; title: string; avatarUrl?: string | null; nicheTag?: string | null }): Promise<WatchlistChannelRecord>`
    - `touchWatchlistChannel(channelId: string, workspaceId = 'default'): Promise<void>`
    - `removeWatchlistChannel(channelId: string, workspaceId = 'default'): Promise<boolean>`
    - `saveAiAnalysis(input: { workspaceId?: string; videoId: string; taskType: AiTaskType; provider: AiProviderId; model: string; result: AiAnalysisRecord['result'] }): Promise<AiAnalysisRecord>`
    - `getAiAnalysesForVideo(videoId: string, workspaceId = 'default'): Promise<AiAnalysisRecord[]>`
    - `saveAuditRun(audit: DemonetizationAuditResult, workspaceId = 'default'): Promise<AuditRunRecord>`
    - `getAuditRun(id: string, workspaceId = 'default'): Promise<AuditRunRecord | null>`

- [ ] **Step 1: Write failing multi-tenant isolation & audit_runs tests in `packages/core/tests/db.test.ts`**

Add a test block to `packages/core/tests/db.test.ts`:
```typescript
it('isolates saved_outliers, watchlist_channels, ai_analyses, and audit_runs across workspaces', async () => {
  await saveOutlier({
    workspaceId: 'ws-a',
    videoId: 'vid00000001',
    channelId: 'UCchan000000000000000001',
    outlierScore: 3.2,
    notes: 'Alpha note',
  });
  await saveOutlier({
    workspaceId: 'ws-b',
    videoId: 'vid00000001',
    channelId: 'UCchan000000000000000001',
    outlierScore: 5.0,
    notes: 'Beta note',
  });

  expect((await listSavedOutliers('ws-a'))[0]?.notes).toBe('Alpha note');
  expect((await listSavedOutliers('ws-b'))[0]?.notes).toBe('Beta note');
  expect(await removeSavedOutlier('vid00000001', 'ws-a')).toBe(true);
  expect(await listSavedOutliers('ws-b')).toHaveLength(1);

  await addWatchlistChannel({
    workspaceId: 'ws-a',
    channelId: 'UCchan000000000000000001',
    title: 'Test Creator',
  });
  expect(await listWatchlistChannels('ws-b')).toHaveLength(0);
  expect(await removeWatchlistChannel('UCchan000000000000000001', 'ws-b')).toBe(false);

  await saveAiAnalysis({
    workspaceId: 'ws-a',
    videoId: 'vid00000001',
    taskType: 'outlier_breakdown',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    result: { summary: 'Workspace A only' },
  });
  expect(await getAiAnalysesForVideo('vid00000001', 'ws-a')).toHaveLength(1);
  expect(await getAiAnalysesForVideo('vid00000001', 'ws-b')).toHaveLength(0);

  await upsertPortfolioChannel({
    workspaceId: 'ws-a',
    channelId: 'UCchan000000000000000001',
    channelTitle: 'Test Creator',
  });
  expect(await listPortfolioChannels('ws-b')).toHaveLength(0);
  expect(await removePortfolioChannel('UCchan000000000000000001', 'ws-b')).toBe(false);

  const run = await saveAuditRun(
    {
      channel: {
        id: 'UCchan000000000000000001',
        handle: '@TestCreator',
        title: 'Test Creator',
        description: null,
        avatarUrl: null,
        bannerUrl: null,
        subscriberCount: 1000,
        totalViews: 10000,
        videoCount: 10,
        country: 'US',
        medianViewsLong: 1000,
        medianViewsShort: null,
        medianVphLong: 10,
        fetchedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      overallRiskScore: 22,
      verdict: 'low_risk',
      redFlagCount: 0,
      warningCount: 0,
      safeCount: 9,
      signals: [],
      protectiveMoves: [],
      sampledVideosCount: 10,
      sampledThumbnailsCount: 10,
      sampledTranscriptsCount: 2,
      thumbnailSimilarityAvg: 0.4,
      thumbnailSamples: [],
      disclaimer: 'Test',
      aiDeepReview: null,
      auditedAt: new Date().toISOString(),
    },
    'ws-a',
  );
  expect(await getAuditRun(run.id, 'ws-a')).not.toBeNull();
  expect(await getAuditRun(run.id, 'ws-b')).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm --workspace @content-lab/core run test -- tests/db.test.ts`
Expected: FAIL (`saveAuditRun` / `getAuditRun` undefined, `workspaceId` missing).

- [ ] **Step 3: Implement schemas, safe SQLite migration helpers, and `workspace_id`-scoped `repo.ts`**

1. Create `packages/core/src/db/auth-schema.ts` defining Better Auth tables (`user`, `session`, `account`, `verification`).
2. Update `packages/core/src/db/schema.ts`:
   - Re-export `auth-schema` tables so Drizzle schema includes them.
   - Add `workspaceId` to `savedOutliers` (unique index on `(workspaceId, videoId)`), `watchlistChannels` (composite unique index `(workspaceId, channelId)` and surrogate `id` autoincrement PK), and `aiAnalyses` (index `(workspaceId, videoId)`).
   - Add `ownerUserId`, `freeAuditsLimit`, `freeAuditsUsed`, `freeTrialsLimit`, `freeTrialsUsed`, `proExpiresAt` to `gatewayWorkspaces`.
   - Add `auditRuns`, `trialIpClaims`, and `rateLimitBuckets`.
3. Update `packages/core/src/db/client.ts` `ensureDbReady()`:
   - Add idempotent migration step using `PRAGMA table_info(<table>)`:
     - If `saved_outliers` lacks `workspace_id`, safely migrate existing rows (`workspace_id = 'default'`) into rebuilt table with `UNIQUE(workspace_id, video_id)`.
     - If `watchlist_channels` lacks `workspace_id`, safely migrate existing rows (`workspace_id = 'default'`) into rebuilt table with `UNIQUE(workspace_id, channel_id)`.
     - `ALTER TABLE ai_analyses ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'default'` if absent.
     - `ALTER TABLE gateway_workspaces ADD COLUMN ...` for `owner_user_id`, `free_audits_limit`, `free_audits_used`, `free_trials_limit`, `free_trials_used`, `pro_expires_at` if absent.
   - Create `audit_runs`, `trial_ip_claims`, `rate_limit_buckets`, `user`, `session`, `account`, `verification` tables (`CREATE TABLE IF NOT EXISTS ...`).
4. Update `packages/core/src/db/repo.ts`, `packages/core/src/types.ts`, and `packages/core/src/index.ts` with `workspaceId`-scoped queries and `saveAuditRun` / `getAuditRun`.

- [ ] **Step 4: Run test & typecheck to verify pass**

Run: `npm --workspace @content-lab/core run test -- tests/db.test.ts; npm --workspace @content-lab/core run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add packages/core/src/db/auth-schema.ts packages/core/src/db/schema.ts packages/core/src/db/client.ts packages/core/src/db/repo.ts packages/core/src/types.ts packages/core/src/index.ts packages/core/tests/db.test.ts; git commit -m "feat(core): add multi-tenant workspace isolation, audit_runs, and Better Auth tables"
```

---

### Task 3: Lifetime Free Trial (`1 Audit + 3 Trials`, No Daily Reset), IP Anti-Farm & Atomic Billing

**Files:**
- Modify: `packages/core/src/types.ts`
- Modify: `packages/core/src/gateway/billing.ts`
- Modify: `packages/core/src/gateway/executor.ts`
- Modify: `packages/core/src/index.ts`
- Create: `packages/core/tests/trial-and-concurrency.test.ts`
- Modify: `packages/core/tests/gateway.test.ts`

**Interfaces:**
- Consumes: `isCloudMode()` (Task 1), `saveAuditRun`, `workspaceId`-scoped `repo.ts` functions (Task 2).
- Produces:
  - `GatewayBillingMode` adds `'free_audit' | 'free_trial' | 'pro_included'`
  - `GatewayExecutionMeta` adds `freeAuditsRemaining: number; freeTrialsRemaining: number`
  - `export const FREE_AUDIT_TOOL_IDS: ReadonlySet<string>` (`new Set(['ypp.audit_channel'])`)
  - `export const FREE_TRIAL_TOOL_IDS: ReadonlySet<string>` (`new Set(['youtube.search_niche_outliers', 'youtube.analyze_channel_outliers', 'youtube.get_video_breakdown', 'youtube.research_keywords', 'youtube.retention_heatmap', 'youtube.mine_comments', 'youtube.sponsor_intel', 'ypp.pre_publish_check'])`)
  - `export const MAX_FREE_TRIAL_ACCOUNTS_PER_IP = 2`
  - `export async function ensureUserWorkspace(userId: string, name: string, clientIpHash?: string | null): Promise<GatewayWorkspaceRecord>`
  - `export async function setWorkspaceProStatus(workspaceId: string, proExpiresAt: string | null): Promise<GatewayWorkspaceRecord>`
  - `export interface ReservedExecutionHandle { billingMode: GatewayBillingMode; costMicros: number; workspace: GatewayWorkspaceRecord; ledgerCommitted?: boolean }`
  - `export async function reserveWorkspaceExecution(input: { workspaceId: string; toolId: string; priceUsdMicros: number; byokFreeEligible: boolean; hasVaultOrLocalByok: boolean; allowFreeQuota: boolean; isFreeAction?: boolean }): Promise<{ ok: true; reservation: ReservedExecutionHandle } | { ok: false; status: 402 | 429; code: string; error: string }>`
  - `export async function refundWorkspaceReservation(reservation: ReservedExecutionHandle): Promise<GatewayWorkspaceRecord>`
  - `export async function commitWorkspaceCreditLedger(reservation: ReservedExecutionHandle, description: string): Promise<void>`

- [ ] **Step 1: Write failing lifetime trial, IP anti-farm, non-reset clock & 20-way concurrency tests (`packages/core/tests/trial-and-concurrency.test.ts`)**

```typescript
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createGatewayApiKey,
  ensureDbReady,
  ensureUserWorkspace,
  executeGatewayTool,
  getDecryptedByokSecret,
  getWorkspace,
  listByokVaultSecrets,
  listGatewayApiKeys,
  resetDbForTesting,
  revokeGatewayApiKey,
  upsertByokVaultSecret,
} from '../src/index.js';

let tempDir = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-lab-trial-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'trial.db');
  process.env.CONTENT_LAB_CLOUD_MODE = 'true';
  process.env.CONTENT_LAB_VAULT_SECRET = '0123456789abcdef0123456789abcdef';
  resetDbForTesting();
  await ensureDbReady();
});

beforeEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  vi.useRealTimers();
  delete process.env.CONTENT_LAB_CLOUD_MODE;
  delete process.env.CONTENT_LAB_DB_PATH;
  delete process.env.CONTENT_LAB_VAULT_SECRET;
  resetDbForTesting();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('lifetime trial quotas & atomic concurrency guard', () => {
  it('grants 1 lifetime YPP audit + 3 lifetime trials with $0 balance and NEVER resets across +48h', async () => {
    const ws = await ensureUserWorkspace('u_trial_1', 'User One', 'iphash_1');
    expect(ws.balanceMicros).toBe(0);
    expect(ws.freeAuditsLimit).toBe(1);
    expect(ws.freeTrialsLimit).toBe(3);

    // 1st YPP audit succeeds under free_audit
    const a1 = await executeGatewayTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: { overallRiskScore: 15 } }),
    });
    expect(a1.ok).toBe(true);
    expect(a1.meta?.billingMode).toBe('free_audit');
    expect(a1.meta?.freeAuditsRemaining).toBe(0);

    // 2nd YPP audit immediately rejected (402 FREE_AUDIT_EXHAUSTED)
    const a2 = await executeGatewayTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: {} }),
    });
    expect(a2.ok).toBe(false);
    expect(a2.status).toBe(402);
    expect(a2.code).toBe('FREE_AUDIT_EXHAUSTED');

    // Advance system clock +48 hours -> MUST NOT reset free audits or free trials!
    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.now() + 48 * 3_600_000));

    const a3After48h = await executeGatewayTool({
      toolId: 'ypp.audit_channel',
      input: { channel: '@Fireship' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: {} }),
    });
    expect(a3After48h.status).toBe(402);
    expect(a3After48h.code).toBe('FREE_AUDIT_EXHAUSTED');

    // Non-trial AI tool without BYOK rejected immediately
    const aiNoKey = await executeGatewayTool({
      toolId: 'ai.analyze_outlier',
      input: { video: 'dQw4w9WgXcQ', task: 'outlier_breakdown' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: {} }),
    });
    expect(aiNoKey.status).toBe(402);
  });

  it('prevents concurrent double-spend across 20 parallel calls on 3 free trials and refunds on miss', async () => {
    const ws = await ensureUserWorkspace('u_conc_1', 'Concurrent User', 'iphash_conc');

    // 1 miss should NOT consume a trial slot
    const miss = await executeGatewayTool({
      toolId: 'youtube.search_niche_outliers',
      input: { query: 'empty niche' },
      transport: 'web',
      workspaceId: ws.id,
      enforceBilling: true,
      handlerOverride: async () => ({ data: { count: 0 }, isMiss: true }),
    });
    expect(miss.ok).toBe(true);
    expect((await getWorkspace(ws.id)).freeTrialsUsed).toBe(0);

    // Fire 20 parallel trial requests -> strictly 3 succeed, 17 get 402 TRIAL_EXHAUSTED
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        executeGatewayTool({
          toolId: 'youtube.search_niche_outliers',
          input: { query: 'ai' },
          transport: 'web',
          workspaceId: ws.id,
          enforceBilling: true,
          handlerOverride: async () => ({ data: { count: 5 } }),
        }),
      ),
    );
    const okCount = results.filter((r) => r.ok).length;
    const deniedCount = results.filter((r) => r.status === 402 && r.code === 'TRIAL_EXHAUSTED').length;
    expect(okCount).toBe(3);
    expect(deniedCount).toBe(17);
    expect((await getWorkspace(ws.id)).freeTrialsUsed).toBe(3);
  });

  it('isolates BYOK vault secrets and API keys strictly per workspace', async () => {
    const wA = await ensureUserWorkspace('u_iso_a', 'User A', 'ip_iso_a');
    const wB = await ensureUserWorkspace('u_iso_b', 'User B', 'ip_iso_b');
    await upsertByokVaultSecret(wA.id, 'openai', 'sk-secret-workspace-a');
    const { record: keyA } = await createGatewayApiKey(wA.id, 'Key A');

    expect(await listByokVaultSecrets(wB.id)).toHaveLength(0);
    expect(await getDecryptedByokSecret(wB.id, 'openai')).toBeNull();
    expect(await listGatewayApiKeys(wB.id)).toHaveLength(0);
    expect(await revokeGatewayApiKey(wB.id, keyA.id)).toBe(false);
  });

  it('caps free-trial grants to 2 accounts per IP hash', async () => {
    const w1 = await ensureUserWorkspace('u_ip_1', 'U1', 'same_ip_hash');
    const w2 = await ensureUserWorkspace('u_ip_2', 'U2', 'same_ip_hash');
    const w3 = await ensureUserWorkspace('u_ip_3', 'U3', 'same_ip_hash');
    expect(w1.freeAuditsLimit).toBe(1);
    expect(w2.freeTrialsLimit).toBe(3);
    expect(w3.freeAuditsLimit).toBe(0);
    expect(w3.freeTrialsLimit).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm --workspace @content-lab/core run test -- tests/trial-and-concurrency.test.ts`
Expected: FAIL (`ensureUserWorkspace` not defined, starter balance is `$1.00`).

- [ ] **Step 3: Implement atomic billing, lifetime trials, IP anti-farm & workspace-scoped `executor.ts`**

1. In `packages/core/src/gateway/billing.ts`:
   - Keep `ensureDefaultWorkspace()` granting `$1.00` sandbox ONLY when `!isCloudMode()`, and `0` when `isCloudMode()`.
   - Implement `ensureUserWorkspace(userId, name, clientIpHash?)`: atomically claims IP quota in `trial_ip_claims` (`accounts_granted < 2`); creates `ws_user_${userId}` with `balanceMicros = 0`, `plan = 'free_trial'`, `freeAuditsLimit = claimed ? 1 : 0`, `freeTrialsLimit = claimed ? 3 : 0`.
   - Implement atomic SQL conditional updates (`UPDATE ... WHERE ... RETURNING`) in `reserveWorkspaceExecution(...)` and atomic rollback in `refundWorkspaceReservation(...)` (also handling credit refunds cleanly).
   - Export `setWorkspaceProStatus(workspaceId, proExpiresAt)`.
2. In `packages/core/src/gateway/executor.ts`:
   - Add `workspace.manage_watchlist` read/add/remove (`action !== 'refresh'`) as free for authenticated workspaces (`isFreeAction`).
   - Route `workspace.manage_swipe_file`, `workspace.manage_watchlist`, and `ypp.audit_portfolio` using `workspace.id`!
   - When `ypp.audit_channel` succeeds (and `!handlerOverride`), persist the authoritative snapshot via `saveAuditRun(audit, workspace.id)` and attach `auditRunId` onto returned `data`.
   - Use `reserveWorkspaceExecution` BEFORE running the handler, `refundWorkspaceReservation` on `isMiss` or thrown error, and `commitWorkspaceCreditLedger` on charged success.
   - Return `freeAuditsRemaining` & `freeTrialsRemaining` in `GatewayExecutionMeta`.
   - Update `packages/core/tests/gateway.test.ts` only if any new `GatewayWorkspaceRecord` fields need assertions while ensuring all existing Local Mode gateway tests stay green.

- [ ] **Step 4: Run tests & typecheck to verify pass**

Run: `npm --workspace @content-lab/core run test -- tests/trial-and-concurrency.test.ts tests/gateway.test.ts; npm --workspace @content-lab/core run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add packages/core/src/types.ts packages/core/src/gateway/billing.ts packages/core/src/gateway/executor.ts packages/core/src/index.ts packages/core/tests/trial-and-concurrency.test.ts packages/core/tests/gateway.test.ts; git commit -m "feat(billing): enforce lifetime 1-audit + 3-trial policy, IP anti-farm, and atomic reserve-refund"
```

---

### Task 4: SSRF Guard (`ssrf.ts`) & Distributed Rate Limiter (`rate-limit.ts`)

**Files:**
- Create: `packages/core/src/security/ssrf.ts`
- Create: `packages/core/src/security/rate-limit.ts`
- Modify: `packages/core/src/analytics/thumbnail-similarity.ts`
- Modify: `packages/core/src/ai/providers.ts`
- Modify: `packages/core/src/index.ts`
- Create: `packages/core/tests/security.test.ts`

**Interfaces:**
- Produces (`packages/core/src/security/ssrf.ts`):
  - `export class SsrfBlockedError extends Error`
  - `export function isPrivateOrReservedIp(ip: string): boolean`
  - `export async function assertSafeExternalUrl(rawUrl: string, options?: { allowHttpLocalhost?: boolean; dnsLookup?: (host: string) => Promise<Array<{ address: string }>> }): Promise<URL>`
  - `export async function safeFetchExternal(rawUrl: string, options?: { maxBytes?: number; timeoutMs?: number; allowHttpLocalhost?: boolean; init?: RequestInit }): Promise<{ res: Response; bodyBuffer: Buffer }>`
- Produces (`packages/core/src/security/rate-limit.ts`):
  - `export function hashClientIp(rawIp: string, salt?: string): string`
  - `export async function checkRateLimit(input: { key: string; limit: number; windowSeconds: number }): Promise<{ allowed: boolean; remaining: number; resetAtMs: number }>`

- [ ] **Step 1: Write failing SSRF & rate-limit tests (`packages/core/tests/security.test.ts`)**

```typescript
import { describe, expect, it } from 'vitest';
import {
  assertSafeExternalUrl,
  checkRateLimit,
  ensureDbReady,
  hashClientIp,
  isPrivateOrReservedIp,
  resetDbForTesting,
} from '../src/index.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('security/ssrf & rate-limit', () => {
  it('blocks private IPv4/IPv6 ranges, AWS metadata IPs, and non-HTTPS URLs in strict mode', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('10.12.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);

    await expect(assertSafeExternalUrl('http://127.0.0.1:8080/a.jpg')).rejects.toThrow();
    await expect(assertSafeExternalUrl('https://169.254.169.254/latest/meta-data')).rejects.toThrow();
    await expect(
      assertSafeExternalUrl('https://evil.example.com/thumb.jpg', {
        dnsLookup: async () => [{ address: '10.0.0.42' }],
      }),
    ).rejects.toThrow();

    const ok = await assertSafeExternalUrl('https://i.ytimg.com/vi/abc/hqdefault.jpg', {
      dnsLookup: async () => [{ address: '142.250.190.78' }],
    });
    expect(ok.hostname).toBe('i.ytimg.com');
  });

  it('enforces fixed-window rate limits and hashes IPs deterministically with salt', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clab-rl-'));
    process.env.CONTENT_LAB_DB_PATH = path.join(tmp, 'rl.db');
    resetDbForTesting();
    await ensureDbReady();

    const h1 = hashClientIp('203.0.113.9', 'salt-1');
    const h2 = hashClientIp('203.0.113.9', 'salt-1');
    expect(h1).toBe(h2);
    expect(h1).not.toContain('203.0.113.9');

    const k = `rl:test:${Date.now()}`;
    expect((await checkRateLimit({ key: k, limit: 2, windowSeconds: 60 })).allowed).toBe(true);
    expect((await checkRateLimit({ key: k, limit: 2, windowSeconds: 60 })).allowed).toBe(true);
    const third = await checkRateLimit({ key: k, limit: 2, windowSeconds: 60 });
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);

    resetDbForTesting();
    delete process.env.CONTENT_LAB_DB_PATH;
    fs.rmSync(tmp, { recursive: true, force: true });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm --workspace @content-lab/core run test -- tests/security.test.ts`
Expected: FAIL (`assertSafeExternalUrl` not exported).

- [ ] **Step 3: Implement `ssrf.ts`, `rate-limit.ts`, and wire into thumbnail & AI fetchers**

1. Create `packages/core/src/security/ssrf.ts`:
   - `isPrivateOrReservedIp`: parses IPv4, IPv6, and IPv4-mapped IPv6 (`::ffff:x.x.x.x`), blocking `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`, `::`.
   - `assertSafeExternalUrl`: checks scheme (`https:` unless `allowHttpLocalhost`), checks IP literal directly or runs `dns.lookup(hostname, { all: true })` and verifies every IP is public.
   - `safeFetchExternal`: runs `assertSafeExternalUrl`, uses `redirect: 'manual'` (up to 2 redirects, re-checking each `Location`), enforces `timeoutMs` (default 6000) and `maxBytes` (default `5 * 1024 * 1024`) while reading response stream.
2. Create `packages/core/src/security/rate-limit.ts`:
   - `hashClientIp(rawIp, salt)`: SHA-256 hex digest using `salt ?? process.env.CONTENT_LAB_TRIAL_IP_SALT ?? 'content-lab-default-salt'`.
   - `checkRateLimit`: uses Upstash Redis REST (`INCR` + `EXPIRE` pipeline) when `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` are set; falls back to LibSQL `rate_limit_buckets`.
3. Update `fetchSingleThumbnailVector` in `packages/core/src/analytics/thumbnail-similarity.ts` to call `safeFetchExternal(url, { maxBytes: 5 * 1024 * 1024, timeoutMs: 4000 })`.
4. Update `packages/core/src/ai/providers.ts`: in `callOpenAiCompatible` and `callOllama`, if `isCloudMode()` and `req.provider === 'custom'`, validate `baseUrl` via `assertSafeExternalUrl(baseUrl)` before `fetch`; if `isCloudMode()` and `req.provider === 'ollama'`, throw explicit error `'Local Ollama is disabled in Cloud Mode.'`.
5. Export `security/ssrf.ts` and `security/rate-limit.ts` in `packages/core/src/index.ts`.

- [ ] **Step 4: Run test & typecheck to verify pass**

Run: `npm --workspace @content-lab/core run test -- tests/security.test.ts; npm --workspace @content-lab/core run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add packages/core/src/security/ssrf.ts packages/core/src/security/rate-limit.ts packages/core/src/analytics/thumbnail-similarity.ts packages/core/src/ai/providers.ts packages/core/src/index.ts packages/core/tests/security.test.ts; git commit -m "feat(security): add SSRF validation, Upstash/LibSQL rate limiting, and AI/thumbnail fetch guards"
```

---

### Task 5: Real `ProxyPool` Wiring (`undici` `ProxyAgent`), `YOUTUBE_API_KEYS` Pool & YouTube BYOK Vault

**Files:**
- Modify: `packages/core/package.json` (add `"undici": "^7.10.0"` or latest compatible)
- Modify: `packages/core/src/youtube/proxy.ts`
- Modify: `packages/core/src/youtube/innertube.ts`
- Modify: `packages/core/src/youtube/rss.ts`
- Modify: `packages/core/src/youtube/data-api.ts`
- Modify: `packages/core/src/youtube/hybrid.ts`
- Modify: `packages/core/src/gateway/executor.ts`
- Modify: `packages/core/src/index.ts`
- Modify: `packages/core/tests/proxy.test.ts`

**Interfaces:**
- Consumes: `ProxyPool`, `defaultProxyPool` (existing `proxy.ts`).
- Produces (`packages/core/src/youtube/proxy.ts`):
  - `export function createProxiedFetch(pool: ProxyPool, options?: { maxRetries?: number; baseFetch?: typeof fetch; agentFactory?: (proxyUrl: string) => unknown }): typeof fetch`
  - `export const proxiedFetch: typeof fetch`
- Produces (`packages/core/src/youtube/hybrid.ts`):
  - Optional `youtubeApiKeyOverride?: string` on `getChannelBreakdown`, `searchNicheOutliers`, `getVideoDetail`, `researchKeywords`, `auditChannelDemonetization`, `runPrePublishCheck`, `getVideoHeatmap`, `mineVideoComments`, `getVideoSponsorIntel`.
  - `export function getSystemYouTubeApiKeyPool(): string[]` (`YOUTUBE_API_KEYS` comma-separated + `YOUTUBE_API_KEY` fallback).

- [ ] **Step 1: Add failing `createProxiedFetch` rotation & failover test to `packages/core/tests/proxy.test.ts`**

```typescript
it('retries across proxies on 429/503 and marks failed/healthy nodes accurately', async () => {
  const pool = new ProxyPool(['http://10.0.0.1:8080', 'http://10.0.0.2:8080']);
  const seenDispatchers: string[] = [];
  const pFetch = createProxiedFetch(pool, {
    agentFactory: (url) => ({ proxyUrl: url }),
    baseFetch: (async (_input: RequestInfo | URL, init?: RequestInit & { dispatcher?: { proxyUrl: string } }) => {
      const proxy = init?.dispatcher?.proxyUrl ?? 'direct';
      seenDispatchers.push(proxy);
      if (proxy === 'http://10.0.0.1:8080') {
        return new Response('rate limited', { status: 429 });
      }
      return new Response('ok', { status: 200 });
    }) as typeof fetch,
  });

  const res = await pFetch('https://www.youtube.com/youtubei/v1/browse');
  expect(res.status).toBe(200);
  expect(seenDispatchers).toEqual(['http://10.0.0.1:8080', 'http://10.0.0.2:8080']);
  expect(pool.getStats().healthyProxies).toBe(1);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm --workspace @content-lab/core run test -- tests/proxy.test.ts`
Expected: FAIL (`createProxiedFetch` not exported).

- [ ] **Step 3: Install `undici` and implement real proxy fetch, API key pool & YouTube BYOK Vault wiring**

1. Run `npm --workspace @content-lab/core install undici`.
2. In `packages/core/src/youtube/proxy.ts`: implement `createProxiedFetch(pool, options)` caching `new ProxyAgent(url)` from `undici`, rotating proxies when `pool.hasProxies` is true, calling `pool.markFailed` + retrying next proxy on `429`/`403`/`5xx` or network throw, and calling `pool.markSuccess` on `2xx`; when `!pool.hasProxies`, delegates cleanly to `baseFetch`.
3. In `packages/core/src/youtube/innertube.ts`:
   - Pass `fetch: proxiedFetch` to `Innertube.create({ lang, location, ..., fetch: proxiedFetch })` in both `getFastInnertube` and `getPlayerInnertube`.
   - Use `proxiedFetch` for timedtext caption fetches (`${chosen.base_url}&fmt=json3`).
4. In `packages/core/src/youtube/rss.ts`: use `proxiedFetch` in `fetchChannelRssFeed`.
5. In `packages/core/src/youtube/hybrid.ts`:
   - Add `getSystemYouTubeApiKeyPool()` reading `YOUTUBE_API_KEYS` + `YOUTUBE_API_KEY`.
   - Resolve active YouTube key list in priority order: `[youtubeApiKeyOverride, stored.youtubeApiKey, ...systemPool]` (deduplicated) and retry next key on `YouTubeDataApiError` with status `403` before falling back to InnerTube.
   - Forward `youtubeApiKeyOverride` through `searchNicheOutliers`, `getChannelBreakdown`, `getVideoDetail`, `researchKeywords`, `auditChannelDemonetization`, `runPrePublishCheck`, `getVideoHeatmap`, `mineVideoComments`, `getVideoSponsorIntel`.
6. In `packages/core/src/gateway/executor.ts`: look up `await getDecryptedByokSecret(workspace.id, 'youtube')` once per `runDefaultToolHandler` call and pass `youtubeApiKeyOverride` into YouTube/YPP `hybridYouTube` methods.
7. Export `createProxiedFetch` and `proxiedFetch` from `packages/core/src/index.ts`.

- [ ] **Step 4: Run test & typecheck to verify pass**

Run: `npm --workspace @content-lab/core run test -- tests/proxy.test.ts; npm --workspace @content-lab/core run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add package-lock.json packages/core/package.json packages/core/src/youtube/proxy.ts packages/core/src/youtube/innertube.ts packages/core/src/youtube/rss.ts packages/core/src/youtube/hybrid.ts packages/core/src/gateway/executor.ts packages/core/src/index.ts packages/core/tests/proxy.test.ts; git commit -m "feat(youtube): wire ProxyPool ProxyAgent into Innertube/RSS and add YouTube key pool + BYOK support"
```

---

### Task 6: Polar.sh Standard Webhooks Verification & Checkout Service

**Files:**
- Modify: `packages/core/package.json` (add `"standardwebhooks": "^1.0.0"`)
- Modify: `packages/core/src/gateway/crypto.ts`
- Modify: `packages/core/src/gateway/webhooks.ts`
- Create: `packages/core/src/gateway/polar.ts`
- Modify: `packages/core/src/types.ts`
- Modify: `packages/core/src/index.ts`
- Create: `packages/core/tests/polar-webhook.test.ts`

**Interfaces:**
- Consumes: `creditWorkspace`, `setWorkspaceProStatus`, `getWorkspace` (Task 3).
- Produces (`packages/core/src/gateway/crypto.ts`):
  - `export function verifyPolarStandardWebhook(input: { rawBody: string; headers: { webhookId?: string | null; webhookTimestamp?: string | null; webhookSignature?: string | null }; secret: string; nowMs?: number }): boolean`
- Produces (`packages/core/src/gateway/webhooks.ts`):
  - Updated `processBillingWebhook(input: { rawBody: string; signatureHeader?: string | null; webhookId?: string | null; webhookTimestamp?: string | null; customHmacHeader?: string | null; webhookSecret?: string; nowMs?: number }): Promise<BillingWebhookResult>`
- Produces (`packages/core/src/gateway/polar.ts`):
  - `export type CheckoutPackId = 'pack_5' | 'pack_20' | 'pack_50' | 'pro_monthly'`
  - `export async function createPolarCheckoutSession(input: { packId: CheckoutPackId; workspaceId: string; customerEmail?: string | null; successUrl: string; fetchFn?: typeof fetch }): Promise<{ checkoutUrl: string; checkoutId: string }>`

- [ ] **Step 1: Write failing Polar Standard Webhooks & checkout tests (`packages/core/tests/polar-webhook.test.ts`)**

```typescript
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createPolarCheckoutSession,
  ensureDbReady,
  ensureUserWorkspace,
  getWorkspace,
  processBillingWebhook,
  resetDbForTesting,
} from '../src/index.js';

let tempDir = '';

function signStandardWebhook(secret: string, id: string, tsSec: number, body: string): string {
  const keyBytes = secret.startsWith('polar_whs_')
    ? Buffer.from(secret.slice('polar_whs_'.length), 'utf8')
    : Buffer.from(secret, 'base64');
  const sig = crypto
    .createHmac('sha256', keyBytes)
    .update(`${id}.${tsSec}.${body}`)
    .digest('base64');
  return `v1,${sig}`;
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clab-polar-'));
  process.env.CONTENT_LAB_DB_PATH = path.join(tempDir, 'polar.db');
  process.env.CONTENT_LAB_CLOUD_MODE = 'true';
  process.env.CONTENT_LAB_VAULT_SECRET = '0123456789abcdef0123456789abcdef';
  resetDbForTesting();
  await ensureDbReady();
});

afterAll(async () => {
  delete process.env.CONTENT_LAB_CLOUD_MODE;
  delete process.env.CONTENT_LAB_DB_PATH;
  delete process.env.CONTENT_LAB_VAULT_SECRET;
  resetDbForTesting();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('gateway/polar webhooks & checkout', () => {
  it('verifies Standard Webhooks signatures, rejects stale replay (>5m), and handles credit + pro events idempotently', async () => {
    const ws = await ensureUserWorkspace('u_polar', 'Polar User');
    const secret = Buffer.from('super-secret-polar-key-32-bytes!!').toString('base64');
    const nowSec = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      type: 'order.paid',
      data: {
        id: 'ord_std_001',
        amount: 2000, // $20.00
        metadata: { workspaceId: ws.id, packId: 'pack_20' },
      },
    });

    // Stale timestamp (> 5 min old) MUST return 401
    const staleSig = signStandardWebhook(secret, 'msg_stale', nowSec - 600, body);
    const staleRes = await processBillingWebhook({
      rawBody: body,
      signatureHeader: staleSig,
      webhookId: 'msg_stale',
      webhookTimestamp: String(nowSec - 600),
      webhookSecret: secret,
    });
    expect(staleRes.ok).toBe(false);
    expect(staleRes.status).toBe(401);

    // Valid signature credits $20.00 once
    const validSig = signStandardWebhook(secret, 'msg_ok_1', nowSec, body);
    const ok1 = await processBillingWebhook({
      rawBody: body,
      signatureHeader: validSig,
      webhookId: 'msg_ok_1',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(ok1.ok).toBe(true);
    expect(ok1.creditedMicros).toBe(20_000_000);
    expect((await getWorkspace(ws.id)).balanceMicros).toBe(20_000_000);

    // Duplicate retry MUST NOT double-credit
    const ok2 = await processBillingWebhook({
      rawBody: body,
      signatureHeader: validSig,
      webhookId: 'msg_ok_1',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(ok2.duplicate).toBe(true);
    expect(ok2.creditedMicros).toBe(0);

    // Subscription active promotes workspace to Pro; canceled reverts it
    const subBody = JSON.stringify({
      type: 'subscription.active',
      data: {
        id: 'sub_001',
        current_period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        metadata: { workspaceId: ws.id },
      },
    });
    const subSig = signStandardWebhook(secret, 'msg_sub_1', nowSec, subBody);
    const subRes = await processBillingWebhook({
      rawBody: subBody,
      signatureHeader: subSig,
      webhookId: 'msg_sub_1',
      webhookTimestamp: String(nowSec),
      webhookSecret: secret,
    });
    expect(subRes.ok).toBe(true);
    expect((await getWorkspace(ws.id)).plan).toBe('pro');
  });

  it('creates Polar.sh checkout session carrying workspaceId metadata', async () => {
    process.env.POLAR_ACCESS_TOKEN = 'polar_oat_test';
    process.env.POLAR_PRODUCT_CREDIT_5 = 'prod_5_id';
    let capturedBody = '';
    const session = await createPolarCheckoutSession({
      packId: 'pack_5',
      workspaceId: 'ws_user_123',
      customerEmail: 'creator@example.com',
      successUrl: 'https://contentlab.app/console?checkout=success',
      fetchFn: (async (_url, init) => {
        capturedBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({ id: 'chk_123', url: 'https://polar.sh/checkout/chk_123' }),
          { status: 201 },
        );
      }) as typeof fetch,
    });
    expect(session.checkoutUrl).toBe('https://polar.sh/checkout/chk_123');
    expect(JSON.parse(capturedBody).metadata.workspaceId).toBe('ws_user_123');
    delete process.env.POLAR_ACCESS_TOKEN;
    delete process.env.POLAR_PRODUCT_CREDIT_5;
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm --workspace @content-lab/core run test -- tests/polar-webhook.test.ts`
Expected: FAIL (`createPolarCheckoutSession` not exported; Standard Webhooks check rejects base64 `v1,...`).

- [ ] **Step 3: Implement Polar.sh Standard Webhooks & checkout session creator**

1. Install `standardwebhooks` in `@content-lab/core` (`npm --workspace @content-lab/core install standardwebhooks`).
2. Update `packages/core/src/gateway/crypto.ts`:
   - Add `verifyPolarStandardWebhook`: validates `webhookId` + `webhookTimestamp` within ±300 seconds, supports Polar base64 secret (`standardwebhooks` `Webhook`) as well as raw/prefixed `polar_whs_` secrets via `crypto.timingSafeEqual`.
3. Update `packages/core/src/gateway/webhooks.ts`:
   - Require `verifyPolarStandardWebhook` when `webhookId` & `webhookTimestamp` are present (or in Cloud Mode), while preserving `verifyHmacSha256Signature` ONLY when an explicit legacy `x-contentlab-webhook-signature` / test `signatureHeader` without `webhookId` is supplied in non-standard callers.
   - Handle `subscription.active` / `subscription.updated` -> `setWorkspaceProStatus(workspaceId, currentPeriodEnd)` and `subscription.canceled` / `subscription.revoked` -> `setWorkspaceProStatus(workspaceId, null)`.
   - Handle `order.paid` / `checkout.succeeded` / `credit.topup` with pack micro mapping (`pack_5 -> 5_000_000`, `pack_20 -> 20_000_000`, `pack_50 -> 50_000_000`, or `amount * 10_000`).
4. Create `packages/core/src/gateway/polar.ts`: `createPolarCheckoutSession` posting to `https://api.polar.sh/v1/checkouts/` (or `POLAR_API_BASE_URL` for sandbox) using `POLAR_ACCESS_TOKEN` and `POLAR_PRODUCT_*` env vars.
5. Export from `packages/core/src/index.ts`.

- [ ] **Step 4: Run tests & typecheck to verify pass**

Run: `npm --workspace @content-lab/core run test -- tests/polar-webhook.test.ts tests/gateway.test.ts; npm --workspace @content-lab/core run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add package-lock.json packages/core/package.json packages/core/src/gateway/crypto.ts packages/core/src/gateway/webhooks.ts packages/core/src/gateway/polar.ts packages/core/src/types.ts packages/core/src/index.ts packages/core/tests/polar-webhook.test.ts; git commit -m "feat(billing): support Polar.sh checkout sessions and Standard Webhooks verification"
```

---

### Task 7: Better Auth Integration in `@content-lab/web` & Login UI

**Files:**
- Modify: `apps/web/package.json` (add `"better-auth"`)
- Create: `apps/web/src/lib/auth.ts`
- Create: `apps/web/src/lib/auth-client.ts`
- Create: `apps/web/src/app/api/auth/[...all]/route.ts`
- Create: `apps/web/src/app/api/auth/me/route.ts`
- Create: `apps/web/src/app/login/page.tsx`

**Interfaces:**
- Consumes: `getDb`, `ensureDbReady`, `authSchema` (`user`, `session`, `account`, `verification`), `ensureUserWorkspace`, `ensureDefaultWorkspace`, `isCloudMode`, `hashClientIp` (Tasks 1–4).
- Produces (`apps/web/src/lib/auth.ts`):
  - `export function getAuth()`: lazily initializes `betterAuth` with `drizzleAdapter(getDb(), { provider: 'sqlite', schema: authSchema })`, `emailAndPassword: { enabled: true }`, optional `socialProviders.google`, and `databaseHooks.user.create.after` calling `ensureUserWorkspace(user.id, user.name || user.email, ipHash)`.
  - `export async function getServerSessionFromHeaders(headers: Headers): Promise<{ user: { id: string; email: string; name: string }; workspace: GatewayWorkspaceRecord } | null>`

- [ ] **Step 1: Install `better-auth` in `@content-lab/web`**

Run: `npm --workspace @content-lab/web install better-auth`

- [ ] **Step 2: Create `apps/web/src/lib/auth.ts` & `apps/web/src/lib/auth-client.ts`**

- `auth.ts`:
  - Uses `BETTER_AUTH_SECRET` (validated when `isCloudMode()`) and `BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL`.
  - Runs `await ensureDbReady()` before `auth.handler` or `auth.api.getSession` so tables always exist on cold Vercel boot.
  - Exposes `getServerSessionFromHeaders(reqHeaders)` returning `{ user, workspace }` (calling `ensureUserWorkspace(session.user.id, ...)` if missing).
- `auth-client.ts`:
  - Uses `createAuthClient` from `better-auth/react` exporting `signIn`, `signUp`, `signOut`, `useSession`.

- [ ] **Step 3: Create auth routes (`api/auth/[...all]/route.ts`, `api/auth/me/route.ts`) & `/login` page**

- `apps/web/src/app/api/auth/[...all]/route.ts`: wraps `toNextJsHandler(getAuth())` after `await ensureDbReady()` + IP rate limiting (`checkRateLimit`, 20 req/min/IP on `POST`).
- `apps/web/src/app/api/auth/me/route.ts`: returns `{ cloudMode, authenticated, user, workspace }` (`freeAuditsRemaining`, `freeTrialsRemaining`, `balanceMicros`, `plan`, `proExpiresAt`). In Local Mode returns `{ cloudMode: false, authenticated: true, user: null, workspace: defaultWorkspace }`.
- `apps/web/src/app/login/page.tsx`: clean dark UI supporting Sign In / Create Account (email + password) and `"Continue with Google"` button (shown when Google OAuth is enabled), noting the `1 free YPP Audit + 3 free research trials` starter allowance.

- [ ] **Step 4: Run web typecheck**

Run: `npm --workspace @content-lab/web run typecheck`
Expected: PASS (exit 0).

- [ ] **Step 5: Commit**

```powershell
git add package-lock.json apps/web/package.json apps/web/src/lib/auth.ts apps/web/src/lib/auth-client.ts apps/web/src/app/api/auth/[...all]/route.ts apps/web/src/app/api/auth/me/route.ts apps/web/src/app/login/page.tsx; git commit -m "feat(auth): integrate Better Auth with Drizzle LibSQL adapter and login flow"
```

---

### Task 8: Cloud Gatekeeper (`cloud-guard.ts`), Next.js 16 `proxy.ts`, Security Headers & Admin/Report Lockdown

**Files:**
- Create: `apps/web/src/lib/cloud-guard.ts`
- Create: `apps/web/src/proxy.ts`
- Modify: `apps/web/next.config.ts`
- Modify: `apps/web/src/app/api/console/route.ts`
- Modify: `apps/web/src/app/api/settings/route.ts`
- Modify: `apps/web/src/app/api/settings/test/route.ts`
- Modify: `apps/web/src/app/api/settings/cache/route.ts`
- Modify: `apps/web/src/app/api/health/route.ts`
- Modify: `apps/web/src/app/api/reports/route.ts`
- Modify: `apps/web/src/app/api/reports/[slug]/route.ts`
- Modify: `apps/web/src/app/api/v1/billing/webhook/route.ts`
- Create: `apps/web/src/app/api/billing/checkout/route.ts`

**Interfaces:**
- Consumes: `getServerSessionFromHeaders` (Task 7), `authenticateGatewayApiKey`, `checkRateLimit`, `hashClientIp`, `isCloudMode`, `getAuditRun`, `publishAuditReport`, `createPolarCheckoutSession`, `processBillingWebhook` (Tasks 1–6).
- Produces (`apps/web/src/lib/cloud-guard.ts`):
  - `export interface WebRequestContext { cloudMode: boolean; workspaceId: string; userId: string | null; userEmail: string | null; authToken: string | null; clientIpHash: string }`
  - `export async function resolveWebRequestContext(req: NextRequest, options?: { rateLimitBucket?: string; rateLimitMax?: number }): Promise<{ ok: true; ctx: WebRequestContext } | { ok: false; response: NextResponse }>`
  - `export function extractGatewayBearerToken(req: NextRequest): string | null`
  - `export function buildGatewayMetaHeaders(meta?: GatewayExecutionMeta): Record<string, string>`

- [ ] **Step 1: Implement `apps/web/src/lib/cloud-guard.ts`**

- Extracts client IP from `x-forwarded-for` / `x-real-ip` and hashes it via `hashClientIp`.
- In Local Mode (`!isCloudMode()`): resolves `'default'` workspace immediately without requiring auth.
- In Cloud Mode (`isCloudMode()`): checks `Bearer` / `X-ContentLab-Token` API key first (`authenticateGatewayApiKey`), else `getServerSessionFromHeaders(req.headers)`. If neither exists -> returns `401 { ok: false, code: 'AUTH_REQUIRED', error: 'Sign in or supply a Content Lab API token to continue.' }`.
- Runs `checkRateLimit` on `${bucket}:${ctx.workspaceId}:${ctx.clientIpHash}` -> returns `429` with `Retry-After` if exceeded.

- [ ] **Step 2: Create Next.js 16 `apps/web/src/proxy.ts` & add security headers in `apps/web/next.config.ts`**

- `apps/web/src/proxy.ts` exports `export function proxy(request: NextRequest)`:
  - When `process.env.CONTENT_LAB_CLOUD_MODE === 'true'` and pathname is `/settings`, returns `NextResponse.redirect(new URL('/console', request.url))`.
  - For mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`) NOT starting with `/api/v1/`, `/api/mcp`, `/mcp`, or `/api/auth/`: if `Origin` header is present, verifies `new URL(origin).host === request.headers.get('host')`; if `Origin` is absent while a session cookie is present, checks `Referer` host against `host` (rejecting missing/mismatched origin on cookie-authenticated mutations with `403 { error: 'Invalid request origin' }`).
- `apps/web/next.config.ts`: add `async headers()` applying `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Strict-Transport-Security: max-age=31536000; includeSubDomains`.

- [ ] **Step 3: Lock down `/api/console`, `/api/settings*`, `/api/health`, `/api/reports*`, and wire `/api/billing/checkout` + Polar `/api/v1/billing/webhook`**

- `/api/console/route.ts`: uses `resolveWebRequestContext` and scopes ALL workspace reads/writes/revocations/vault secrets to `ctx.workspaceId` (replacing `ensureDefaultWorkspace()` / `DEFAULT_WORKSPACE_ID`). Keeps `sandbox_topup` `403` in Cloud Mode.
- `/api/settings/route.ts`, `/api/settings/test/route.ts`, `/api/settings/cache/route.ts`: immediately return `403 { error: 'Local settings are disabled in Cloud Mode. Manage BYOK keys in /console.' }` when `isCloudMode()`.
- `/api/health/route.ts`: when `isCloudMode()`, omits `stats.dbPath` (returns `{ ok: true, cloudMode: true }` only).
- `/api/reports/route.ts`:
  - `GET`: uses `resolveWebRequestContext`, lists reports for `ctx.workspaceId`.
  - `POST`: uses `resolveWebRequestContext`, requires `{ auditRunId: z.string().min(1) }` ONLY (rejects raw `audit` JSON with `400`), loads `getAuditRun(auditRunId, ctx.workspaceId)` -> `404` if missing or owned by another workspace -> calls `publishAuditReport(run.audit, ctx.workspaceId)`.
- `/api/v1/billing/webhook/route.ts`: extracts `webhook-id`, `webhook-timestamp`, `webhook-signature`, and `x-contentlab-webhook-signature` and passes them into `processBillingWebhook(...)`.
- Create `apps/web/src/app/api/billing/checkout/route.ts`: authenticated `POST` accepting `{ packId: 'pack_5' | 'pack_20' | 'pack_50' | 'pro_monthly' }`, deriving `origin` safely from request headers/env, calling `createPolarCheckoutSession({ packId, workspaceId: ctx.workspaceId, customerEmail: ctx.userEmail, successUrl })`.

- [ ] **Step 4: Run typecheck to verify pass**

Run: `npm --workspace @content-lab/web run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/lib/cloud-guard.ts apps/web/src/proxy.ts apps/web/next.config.ts apps/web/src/app/api/console/route.ts apps/web/src/app/api/settings/route.ts apps/web/src/app/api/settings/test/route.ts apps/web/src/app/api/settings/cache/route.ts apps/web/src/app/api/health/route.ts apps/web/src/app/api/reports/route.ts apps/web/src/app/api/reports/[slug]/route.ts apps/web/src/app/api/v1/billing/webhook/route.ts apps/web/src/app/api/billing/checkout/route.ts; git commit -m "feat(security): add cloud-guard, Next.js 16 proxy.ts CSRF guard, settings lockdown, and server-verified audit reports"
```

---

### Task 9: Gate All Compute Web API Routes Through Unified Cloud Metering & Add `maxDuration = 60`

**Files:**
- Modify: `apps/web/src/app/api/outliers/search/route.ts`
- Modify: `apps/web/src/app/api/outliers/channel/route.ts`
- Modify: `apps/web/src/app/api/keywords/route.ts`
- Modify: `apps/web/src/app/api/video/[id]/route.ts`
- Modify: `apps/web/src/app/api/video/[id]/intel/route.ts`
- Modify: `apps/web/src/app/api/demonetization/route.ts`
- Modify: `apps/web/src/app/api/demonetization/pre-publish/route.ts`
- Modify: `apps/web/src/app/api/demonetization/portfolio/route.ts`
- Modify: `apps/web/src/app/api/ai/analyze/route.ts`
- Modify: `apps/web/src/app/api/swipe-file/route.ts`
- Modify: `apps/web/src/app/api/watchlist/route.ts`
- Modify: `apps/web/src/app/api/watchlist/refresh/route.ts`
- Modify: `apps/web/src/app/api/v1/call/[toolId]/route.ts`
- Modify: `apps/web/src/app/mcp/route.ts`
- Modify: `apps/web/src/app/api/mcp/route.ts`

**Interfaces:**
- Consumes: `resolveWebRequestContext`, `buildGatewayMetaHeaders` (Task 8), `executeGatewayTool` (Task 3), `hybridYouTube`, `saveAuditRun` (Task 2).

- [ ] **Step 1: Route compute endpoints through `resolveWebRequestContext` + `executeGatewayTool` in Cloud Mode**

For each compute endpoint (`/api/outliers/search`, `/api/outliers/channel`, `/api/keywords`, `/api/video/[id]`, `/api/video/[id]/intel`, `/api/demonetization`, `/api/demonetization/pre-publish`, `/api/demonetization/portfolio` `audit_all`, `/api/ai/analyze`, `/api/watchlist/refresh`):
1. Export `export const maxDuration = 60;` on every route listed above plus `/api/v1/call/[toolId]`, `/mcp`, and `/api/mcp`.
2. Call `resolveWebRequestContext(req)` (rate-limited, authenticated in Cloud Mode).
3. In Cloud Mode (`ctx.cloudMode === true`):
   - Execute via `executeGatewayTool({ toolId, input, transport: 'web', workspaceId: ctx.workspaceId, authToken: ctx.authToken, enforceBilling: true })` (OR for `/api/outliers/search`, `/api/outliers/channel`, `/api/keywords`, `/api/video/[id]` which return the full UI result shape rather than compact MCP summary, wrap the `hybridYouTube` call inside `executeGatewayTool({ ..., handlerOverride: async () => ... })` so the frontend payload shape stays 100% compatible while still enforcing `1 audit + 3 trials`, BYOK `$0`, `Miss = $0`, atomic reserve-refund, and call logging!).
   - On `/api/demonetization`: ensure `auditRunId` is returned on the JSON payload in both Local and Cloud modes (`saveAuditRun`) so `Share Public Report` always has a valid `auditRunId`.
   - On `/api/demonetization/portfolio`:
     - Scope `GET`, `POST action:'add'`, and `DELETE` by `ctx.workspaceId`.
     - For `POST action:'audit_all'` in Cloud Mode, enforce `targets.length <= 3` (returning `400 { error: 'Cloud Mode supports up to 3 channels per batch request.' }` if exceeded) and meter via `ypp.audit_portfolio`.
   - On `/api/swipe-file` and `/api/watchlist`: require `resolveWebRequestContext` and pass `ctx.workspaceId` to all `repo.ts` calls (`listSavedOutliers`, `saveOutlier`, `updateSavedOutlier`, `removeSavedOutlier`, `listWatchlistChannels`, `addWatchlistChannel`, `removeWatchlistChannel`, `listRecentPackagingChanges`).
   - On `/api/v1/call/[toolId]`, `/mcp`, `/api/mcp`: apply `checkRateLimit` per token/IP and include `X-ContentLab-Free-Audits-Remaining` & `X-ContentLab-Free-Trials-Remaining` headers.

- [ ] **Step 2: Run full `typecheck` across all workspaces**

Run: `npm run typecheck`
Expected: PASS across `core`, `mcp`, `cli`, and `web`.

- [ ] **Step 3: Commit**

```powershell
git add apps/web/src/app/api apps/web/src/app/mcp/route.ts; git commit -m "feat(api): route compute endpoints through Cloud metering, add maxDuration=60, and enforce workspace isolation"
```

---

### Task 10: UX Hardening — Direct Browser Thumbnail Upload, `auditRunId` Sharing, Chunked Portfolio & Dynamic MCP URL

**Files:**
- Modify: `apps/web/src/app/demonetization/page.tsx`
- Modify: `apps/web/src/components/SettingsClient.tsx`
- Modify: `apps/web/src/app/settings/page.tsx`

- [ ] **Step 1: Upgrade `/demonetization` (`apps/web/src/app/demonetization/page.tsx`)**

1. **Tab 1 (`Share Public Report`)**: update `handleShareReport` to send `JSON.stringify({ auditRunId: result.auditRunId })` to `POST /api/reports` (falling back cleanly with an error banner if missing).
2. **Tab 2 (`Pre-Publish Flight Check`)**:
   - Add `<input type="file" accept="image/png,image/jpeg,image/webp" />` dropzone + thumbnail preview + Clear button.
   - Browser helper `normalizeImageFileToJpegBase64(file: File)` loads image via `URL.createObjectURL` + HTML5 `<canvas>` (max `320x180`) -> `canvas.toDataURL('image/jpeg', 0.85)` -> populates `ppThumbBase64` state and submits `{ thumbnailBase64 }` alongside optional `thumbnailUrl`.
3. **Tab 3 (`Batch Portfolio Monitor`)**:
   - Update `handleAuditAllPortfolio` to split `portfolioChannels` into chunks of `2` and send sequential `POST /api/demonetization/portfolio` requests with `{ action: 'audit_all', channels: chunk }`, displaying live progress (`Audited X / Y channels...`) and aggregating `batchSummary`.
4. **Cloud Paywall Error Hook**: whenever `/api/demonetization*` returns `401` or `402`, surface a clear action event (`window.dispatchEvent(new CustomEvent('clab:paywall', { detail: { status, code, error } }))`) so `PaywallModal` opens automatically!

- [ ] **Step 2: Fix local URL/path leaks in `SettingsClient.tsx` & `settings/page.tsx`**

- `apps/web/src/components/SettingsClient.tsx`: replace hardcoded `'http://content-lab.localhost/mcp'` with `${origin}/mcp` using `window.location.origin` in `useEffect`.
- `apps/web/src/app/settings/page.tsx`: if `isCloudMode()`, call `redirect('/console')` server-side as defense in depth alongside `proxy.ts`.

- [ ] **Step 3: Run web typecheck**

Run: `npm --workspace @content-lab/web run typecheck`
Expected: PASS.

- [ ] **Step 4: Commit**

```powershell
git add apps/web/src/app/demonetization/page.tsx apps/web/src/components/SettingsClient.tsx apps/web/src/app/settings/page.tsx; git commit -m "feat(web): add direct PNG/WebP/JPEG thumbnail upload, chunked portfolio audit, and dynamic MCP origin"
```

---

### Task 11: Cloud vs Local UI Separation, `PaywallModal`, Console Checkout & Trust Pages

**Files:**
- Create: `apps/web/src/components/PaywallModal.tsx`
- Create: `apps/web/src/app/pricing/page.tsx`
- Create: `apps/web/src/app/terms/page.tsx`
- Create: `apps/web/src/app/privacy/page.tsx`
- Modify: `apps/web/src/app/layout.tsx`
- Modify: `apps/web/src/components/Sidebar.tsx`
- Modify: `apps/web/src/components/ConsoleClient.tsx`
- Modify: `apps/web/src/app/page.tsx`
- Modify: `apps/web/src/app/channel/page.tsx`
- Modify: `apps/web/src/app/keywords/page.tsx`
- Modify: `apps/web/src/components/VideoStudioClient.tsx`
- Modify: `apps/web/src/components/AiAnalysisPanel.tsx`
- Modify: `apps/web/src/app/video/[id]/page.tsx`

- [ ] **Step 1: Create `PaywallModal.tsx` & wire global `401`/`402` listener**

- Listens for `clab:paywall` events dispatched from `OutlierFinder`, `ChannelBreakdown`, `Keywords`, `VideoStudioClient`, `AiAnalysisPanel`, and `DemonetizationPage` whenever any API responds `401` (`AUTH_REQUIRED`) or `402` (`FREE_AUDIT_EXHAUSTED`, `TRIAL_EXHAUSTED`, `INSUFFICIENT_CREDITS`).
- If `status === 401`: shows **"Sign in to unlock your 1 free YPP Audit + 3 free research trials"** linking to `/login`.
- If `status === 402`: clearly states lifetime free trials do not reset daily and presents:
  - Polar Checkout buttons (`Top Up $5`, `Top Up $20`, `Creator Pro $15/mo`) calling `POST /api/billing/checkout` and redirecting to `checkoutUrl`.
  - Link to `/console` BYOK Vault (`$0/call` when using own AI/YouTube keys).

- [ ] **Step 2: Separate Cloud vs Local chrome in `layout.tsx`, `Sidebar.tsx`, `page.tsx`, `ConsoleClient.tsx`, and `video/[id]/page.tsx`**

- `layout.tsx`: reads `isCloudMode()` server-side, passes `cloudMode` to `<Sidebar cloudMode={cloudMode} />` and mounts `<PaywallModal cloudMode={cloudMode} />`.
- `Sidebar.tsx`:
  - Fetches `/api/auth/me` alongside `/api/health` when `cloudMode === true`.
  - In Cloud Mode: hides `BYOK Settings & MCP` (`/settings`), hides Ko-fi link and `"Local SQLite"` footer, adds `Pricing` (`/pricing`) nav link, shows signed-in user badge + remaining lifetime allowance (`Audits: X/1 · Trials: Y/3` or Balance / `PRO` badge) + Sign In / Sign Out button.
- `app/page.tsx`: receives or fetches `/api/auth/me` status; in Cloud Mode replaces `"100% Free & Open-Source"` badge with `"Cloud Intelligence · 1 Free Audit + 3 Trials"` and dispatches `clab:paywall` on `401`/`402` responses (same dispatch added to `channel/page.tsx`, `keywords/page.tsx`, `VideoStudioClient.tsx`, `AiAnalysisPanel.tsx`).
- `ConsoleClient.tsx`:
  - Displays a **Lifetime Free Allowance** card (`Free YPP Audits: used/limit`, `Free Research Trials: used/limit` with explicit `"Lifetime allowance — does not reset daily"` note).
  - In Cloud Mode replaces Sandbox Top-Up buttons with real Polar Checkout buttons (`Top Up $5`, `Top Up $20`, `Top Up $50`, `Upgrade to Pro $15/mo`) wired to `POST /api/billing/checkout`.
- `app/video/[id]/page.tsx`: when `isCloudMode()`, loads BYOK readiness from authenticated workspace's Vault (`listByokVaultSecrets(session.workspace.id)`) instead of global `getPublicSettings()`.

- [ ] **Step 3: Create `/pricing`, `/terms`, and `/privacy` pages**

- `apps/web/src/app/pricing/page.tsx`: transparent comparison of **Free Trial** (1 lifetime YPP Audit + 3 lifetime research trials, no credit card), **Pay-As-You-Go Credits** (`$5 / $20 / $50` non-expiring, `Miss = $0`, `BYOK = $0`), **Creator Pro ($15/mo)**, and **Open-Source Self-Hosted (AGPL-3.0, Free Forever)**.
- `apps/web/src/app/terms/page.tsx` & `apps/web/src/app/privacy/page.tsx`: standard terms covering YPP heuristic disclaimer, credit/refund policy, AES-256-GCM BYOK key encryption, and IP-hash anti-abuse disclosure.

- [ ] **Step 4: Run web typecheck**

Run: `npm --workspace @content-lab/web run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/components/PaywallModal.tsx apps/web/src/components/Sidebar.tsx apps/web/src/components/ConsoleClient.tsx apps/web/src/components/VideoStudioClient.tsx apps/web/src/components/AiAnalysisPanel.tsx apps/web/src/app/layout.tsx apps/web/src/app/page.tsx apps/web/src/app/channel/page.tsx apps/web/src/app/keywords/page.tsx apps/web/src/app/video/[id]/page.tsx apps/web/src/app/pricing/page.tsx apps/web/src/app/terms/page.tsx apps/web/src/app/privacy/page.tsx; git commit -m "feat(web): separate Cloud vs Local UI, add PaywallModal, Polar checkout buttons, and Pricing/Legal pages"
```

---

### Task 12: Vercel Monorepo Config (`vercel.json`), `.env.example`, `README.md` & Full Verification

**Files:**
- Create: `vercel.json`
- Modify: `.env.example`
- Modify: `README.md`

- [ ] **Step 1: Add `vercel.json` & update `.env.example` and `README.md`**

- `vercel.json`:
```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "installCommand": "npm ci",
  "buildCommand": "npm run build",
  "outputDirectory": "apps/web/.next"
}
```
- `.env.example`: document `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CONTENT_LAB_VAULT_SECRET`, `CONTENT_LAB_TRIAL_IP_SALT`, `CONTENT_LAB_PROXY_URLS`, `YOUTUBE_API_KEYS`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `POLAR_ACCESS_TOKEN`, `POLAR_PRODUCT_CREDIT_5`, `POLAR_PRODUCT_CREDIT_20`, `POLAR_PRODUCT_CREDIT_50`, `POLAR_PRODUCT_PRO_MONTHLY`, `CONTENT_LAB_WEBHOOK_SECRET`.
- `README.md`: update license badge/footer to **AGPL-3.0**, document Local Self-Hosted (`CONTENT_LAB_CLOUD_MODE=false`) vs Hosted Cloud on Vercel (`CONTENT_LAB_CLOUD_MODE=true`), and list Vercel deployment steps.

- [ ] **Step 2: Run complete verification suite**

Run inside `.worktrees/feat-cloud-vercel-monetization`:
```powershell
npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run build
```
Expected:
- `typecheck` passes across `@content-lab/core`, `@content-lab/mcp`, `@content-lab/cli`, `@content-lab/web`.
- All Vitest suites pass (`db-remote.test.ts`, `db.test.ts`, `trial-and-concurrency.test.ts`, `security.test.ts`, `proxy.test.ts`, `polar-webhook.test.ts`, `gateway.test.ts`, `demonetization.test.ts`, `pre-publish.test.ts`, `video-intel.test.ts`, `outlier.test.ts`, `parser.test.ts`, `mcp-http.test.ts`, `cli.test.ts`).
- `npm run build` compiles `core`, `mcp`, `cli`, and Next.js 16 production `.next` bundle cleanly with exit code `0`.

- [ ] **Step 3: Commit**

```powershell
git add vercel.json .env.example README.md; git commit -m "chore(deploy): add Vercel monorepo config, cloud env template, and AGPL-3.0 docs"
```
