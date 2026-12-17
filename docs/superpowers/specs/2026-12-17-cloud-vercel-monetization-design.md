# Content Lab Cloud Hardening, Lifetime Trial & Vercel Monetization Design Spec

**Date:** 2026-12-17  
**Branch:** `feat/cloud-vercel-monetization`  
**Status:** Design & Implementation Specification (Pending Plan Approval)  
**License:** `AGPL-3.0-only` (Open-Core Single Monorepo; `.agents/skills/` retains upstream `MIT` attribution)

---

## 1. Executive Vision & Single-Monorepo Open-Core Split

Content Lab stays in a **single monorepo** (`content-lab`) separated cleanly at runtime by `CONTENT_LAB_CLOUD_MODE`:

- **Open-Source Local Mode (`CONTENT_LAB_CLOUD_MODE !== 'true'`)**:
  - 100% free and local-first on `127.0.0.1:31300` using local SQLite (`data/content-lab.db`), Zero-Key YouTube Engine, local `/settings`, local Ollama, and stdio MCP (`@content-lab/mcp`).
  - Zero login required; keeps local `$1.00` sandbox credit testing in `/console`.
- **Hosted Cloud Mode on Vercel (`CONTENT_LAB_CLOUD_MODE === 'true'`)**:
  - Multi-tenant SaaS + Pay-Per-Call Creator Intelligence Gateway backed by **Turso (LibSQL remote)**, **Better Auth**, **Polar.sh** Checkout + Standard Webhooks, **Upstash Redis** rate limiting, rotating YouTube proxy pool, and strict security isolation.
  - Strict **Lifetime Free Allowance (NO daily reset)**:
    - **1 lifetime free YPP Channel Audit** (`ypp.audit_channel`) per account.
    - **3 lifetime free general research/check trials** shared across discovery, channel, keyword, video intel, and pre-publish check tools per account.
    - **$0.00 starting credit balance** (`balance_micros = 0` on new cloud workspaces; the `$1.00` starter grant applies ONLY to Local Sandbox mode).
    - Once exhausted, users top up prepaid micro-credits (`$5`, `$20`, `$50`) or upgrade to **Creator Pro ($15/month)** via Polar.sh, or store their own AI / YouTube keys in the encrypted BYOK Vault (`$0` on matched BYOK tools).

### Open-Source Local vs Hosted Cloud Feature Matrix

| Surface / Capability | Open-Source Local (`CONTENT_LAB_CLOUD_MODE !== 'true'`) | Hosted Cloud (`CONTENT_LAB_CLOUD_MODE === 'true'`) |
| :--- | :--- | :--- |
| **Database** | Local file `data/content-lab.db` | Remote Turso (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`), zero local disk writes |
| **Auth & Tenancy** | Single local `'default'` workspace, no login | Mandatory Better Auth session (Google + Email/Password) or API key (`clab_live_...`); strict `workspace_id` isolation |
| **Free Allowance** | Unlimited local execution | **1 lifetime YPP audit + 3 lifetime general trials** (never resets daily); IP-hash anti-farming guard |
| **Web UI Compute APIs** | Unmetered direct execution | Gated by `cloud-guard` through unified gateway metering & rate limiting (zero paywall bypass) |
| **YouTube Transport** | Direct IP (`youtubei.js` + RSS + Suggest) | Rotating `ProxyPool` via `undici` `ProxyAgent` + rotating `YOUTUBE_API_KEYS` pool + Workspace YouTube BYOK Vault + shared DB cache |
| **Pre-Publish Thumbnail** | URL / base64 | Direct browser drag/drop upload for PNG, WebP, and JPEG (canvas-normalized to JPEG base64) + URL (SSRF-guarded) |
| **Portfolio Monitor** | Up to 25 channels per request | Chunked client batches (max 3 channels/request in Cloud Mode) to avoid Vercel serverless timeouts |
| **Settings & AI** | `/settings` unlocked, local Ollama & custom endpoints allowed | `/settings*` returns `403`, `/settings` redirects to `/console`, Ollama hidden, `dbPath` & server paths redacted |
| **Billing** | Sandbox top-up buttons (`+$5/$20/$50`) | Real Polar.sh Checkout Sessions + Standard Webhooks verification (`sandbox_topup` returns `403`) |

---

## 2. Vercel Serverless & Database Architecture

### 2.1 Remote Turso / LibSQL Support (`packages/core/src/db/client.ts`)
- Add `packages/core/src/config/runtime.ts` exporting `isCloudMode()`, `isVercelRuntime()`, `resolveDatabaseConfig()`, and `requireVaultSecretForCloud()`.
- Database resolution priority:
  1. `TURSO_DATABASE_URL` or `LIBSQL_URL` (trimmed, paired with optional `TURSO_AUTH_TOKEN` / `LIBSQL_AUTH_TOKEN`).
  2. `CONTENT_LAB_DB_PATH` (including `:memory:` for Vitest) or local repo `data/content-lab.db` **only when NOT in Cloud/Vercel runtime without remote URL**.
- Remote scheme detection (`libsql://`, `https://`, `http://`, `wss://`, `ws://`):
  - **Never** call `fs.mkdirSync(...)` for remote URLs.
  - **Never** execute `PRAGMA journal_mode = WAL;` on remote Turso HTTP/WebSocket clients (incompatible with `hrana`/remote LibSQL). Only run `PRAGMA busy_timeout = 5000;` and `PRAGMA journal_mode = WAL;` when `isLocalFile === true`.
- **Fail-fast invariant**: If `(isVercelRuntime() || isCloudMode())` and no remote DB URL is configured (outside `NODE_ENV === 'test'`), throw an explicit configuration error immediately rather than crashing later with `EROFS: read-only file system`.

### 2.2 Vercel Monorepo Build & Function Timeouts
- Root `vercel.json`:
  - `installCommand`: `npm ci`
  - `buildCommand`: `npm run build` (executes `@content-lab/core` -> `@content-lab/mcp` -> `@content-lab/cli` -> `@content-lab/web` so `./dist/*` exports exist before `next build`)
  - `outputDirectory`: `apps/web/.next`
  - `framework`: `nextjs`
- Route segment config: export `export const maxDuration = 60;` on all compute/network-bound API routes and `/mcp`.

---

## 3. Authentication (Better Auth) & Multi-Tenant Data Isolation

### 3.1 Better Auth Integration
- Install `better-auth` in `@content-lab/web`.
- Auth schema defined in `packages/core/src/db/auth-schema.ts` and bootstrapped by `ensureDbReady()` (`user`, `session`, `account`, `verification` tables) so Better Auth works seamlessly against both local SQLite and remote Turso using Drizzle adapter (`provider: 'sqlite'`).
- Providers enabled in `apps/web/src/lib/auth.ts`:
  - **Email & Password** (`enabled: true`).
  - **Google OAuth** (enabled automatically when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are present).
- Database `user.create.after` hook automatically provisions a `gateway_workspaces` row (`ws_user_<userId>`) via `ensureUserWorkspace(userId, name, clientIpHash)`.
- Auth API handler at `apps/web/src/app/api/auth/[...all]/route.ts`; current-session + workspace quota endpoint at `GET /api/auth/me`; dedicated UI page at `apps/web/src/app/login/page.tsx`.
- In Local Mode (`!isCloudMode()`), auth checks transparently resolve the local `'default'` workspace without requiring login.

### 3.2 Complete `workspace_id` Multi-Tenant Schema Migration
Every user-owned table must scope rows by `workspace_id`:
- `saved_outliers`: add `workspace_id TEXT NOT NULL DEFAULT 'default'`, migrate unique constraint from `(video_id)` to composite unique `(workspace_id, video_id)` via safe table rebuild when upgrading existing DBs so existing local rows remain intact under `'default'`.
- `watchlist_channels`: add `workspace_id TEXT NOT NULL DEFAULT 'default'`, migrate primary/unique key from `(channel_id)` to composite `(workspace_id, channel_id)` via safe table rebuild.
- `ai_analyses`: add `workspace_id TEXT NOT NULL DEFAULT 'default'` + index `(workspace_id, video_id)`.
- `gateway_workspaces`: add:
  - `owner_user_id TEXT` (unique index where not null)
  - `free_audits_limit INTEGER NOT NULL DEFAULT 1`
  - `free_audits_used INTEGER NOT NULL DEFAULT 0`
  - `free_trials_limit INTEGER NOT NULL DEFAULT 3`
  - `free_trials_used INTEGER NOT NULL DEFAULT 0`
  - `pro_expires_at TEXT`
- New tables:
  - `audit_runs` (`id TEXT PRIMARY KEY`, `workspace_id TEXT NOT NULL`, `channel_id TEXT NOT NULL`, `payload_json TEXT NOT NULL`, `created_at TEXT NOT NULL`) — stores authoritative server-computed audit snapshots so `/api/reports` cannot be forged.
  - `trial_ip_claims` (`ip_hash TEXT PRIMARY KEY`, `accounts_granted INTEGER NOT NULL DEFAULT 0`, `first_seen_at TEXT NOT NULL`, `last_seen_at TEXT NOT NULL`).
  - `rate_limit_buckets` (`key TEXT PRIMARY KEY`, `count INTEGER NOT NULL`, `reset_at_ms INTEGER NOT NULL`).
- All CRUD functions in `packages/core/src/db/repo.ts` (`listSavedOutliers`, `getSavedOutlier`, `getSavedVideoIds`, `saveOutlier`, `updateSavedOutlier`, `removeSavedOutlier`, `listWatchlistChannels`, `isChannelInWatchlist`, `addWatchlistChannel`, `touchWatchlistChannel`, `removeWatchlistChannel`, `saveAiAnalysis`, `getAiAnalysesForVideo`, `saveAuditRun`, `getAuditRun`) accept `workspaceId = 'default'` and strictly filter queries/mutations by `workspace_id`.

---

## 4. Lifetime Free Trial Policy (No Daily Reset) & Atomic Billing

### 4.1 Exact Allowance Rules
When a new workspace is created in **Cloud Mode**:
- `plan = 'free_trial'`
- `balanceMicros = 0` (**no `$1.00` free credit grant**; Local Mode continues granting `1_000_000` sandbox micros on `'default'`).
- `freeAuditsLimit = 1`, `freeAuditsUsed = 0` (subject to IP anti-farming check).
- `freeTrialsLimit = 3`, `freeTrialsUsed = 0` (subject to IP anti-farming check).
- **Zero daily reset**: `free_audits_used` and `free_trials_used` only ever increment monotonically when a non-miss call succeeds; no cron or midnight reset resets these counters.

### 4.2 Tool Eligibility & Precedence Matrix
Execution billing mode resolution in Cloud Mode (in priority order):
1. **`tool.priceUsdMicros === 0`** (`workspace.manage_swipe_file`) -> `'free'` (requires authenticated workspace).
2. **`workspace.manage_watchlist`** when `action` is `'list' | 'add' | 'remove'` -> `'free'` for signed-in workspace; only `action: 'refresh'` consumes trial/credit.
3. **Matched BYOK secret in Workspace Vault** (`ai.analyze_outlier` with OpenAI/Anthropic/Gemini/OpenRouter/Custom key, or `byokProviders` match) -> `'byok_free'` (`$0`, does NOT consume trial/audit).
4. **Active Pro Subscription** (`plan === 'pro' && proExpiresAt && Date.parse(proExpiresAt) > Date.now()`) -> `'pro_included'` (`$0`, subject to fair-use rate limits).
5. **Lifetime Free Audit Pool** (ONLY `ypp.audit_channel`):
   - If `freeAuditsUsed < freeAuditsLimit` -> atomically reserve 1 audit -> `'free_audit'`.
   - If exhausted and `balanceMicros < priceUsdMicros` -> reject **HTTP 402 `FREE_AUDIT_EXHAUSTED`**.
6. **Lifetime General Trial Pool** (eligible tools: `youtube.search_niche_outliers`, `youtube.analyze_channel_outliers`, `youtube.get_video_breakdown`, `youtube.research_keywords`, `youtube.retention_heatmap`, `youtube.mine_comments`, `youtube.sponsor_intel`, `ypp.pre_publish_check`):
   - If `freeTrialsUsed < freeTrialsLimit` -> atomically reserve 1 trial -> `'free_trial'`.
   - If exhausted and `balanceMicros < priceUsdMicros` -> reject **HTTP 402 `TRIAL_EXHAUSTED`**.
7. **Non-Trial-Eligible Paid Tools** (`ai.analyze_outlier` without BYOK, `ypp.audit_portfolio`, `workspace.manage_watchlist` refresh) OR exhausted free allowances -> fall through to prepaid credits:
   - Check Daily Spend Cap -> reject **HTTP 429 `DAILY_SPEND_CAP_EXCEEDED`** if `todaySpend + price > dailySpendCap`.
   - Atomically reserve `priceUsdMicros` -> reject **HTTP 402 `INSUFFICIENT_CREDITS`** if `balanceMicros < priceUsdMicros`.

### 4.3 Atomic Reserve -> Execute -> Commit/Refund Invariant
- `reserveWorkspaceExecution(...)` executes a conditional SQL `UPDATE ... WHERE ... RETURNING`:
  - Credit: `UPDATE gateway_workspaces SET balance_micros = balance_micros - ?, updated_at = ? WHERE id = ? AND balance_micros >= ? RETURNING ...`
  - Audit: `UPDATE gateway_workspaces SET free_audits_used = free_audits_used + 1, updated_at = ? WHERE id = ? AND free_audits_used < free_audits_limit RETURNING ...`
  - Trial: `UPDATE gateway_workspaces SET free_trials_used = free_trials_used + 1, updated_at = ? WHERE id = ? AND free_trials_used < free_trials_limit RETURNING ...`
- **Before execution**, the quota or credit is already atomically held, making concurrent double-spend or negative balances impossible across 20+ parallel requests.
- **After execution**:
  - If `result.isMiss` is `true` OR the handler throws an error -> `refundWorkspaceReservation(...)` atomically decrements `free_audits_used` / `free_trials_used` (floored at 0) or restores `balance_micros` and records `'miss_free'` / `'error'` (`costMicros = 0`).
  - If credit succeeded -> insert `'tool_charge'` into `gateway_credit_ledger` with post-debit balance.

### 4.4 Anti-Farming IP Protection
- On user registration / first workspace creation in Cloud Mode, compute `ipHash = SHA-256(ip + CONTENT_LAB_TRIAL_IP_SALT)`.
- Atomically increment `trial_ip_claims` up to a configurable limit (`MAX_FREE_TRIAL_ACCOUNTS_PER_IP = 2`).
- If the IP hash has already claimed 2 free-trial workspaces, the 3rd+ account is still created cleanly, but initialized with `free_audits_limit = 0, free_trials_limit = 0` (must top up or configure BYOK to run tools).

---

## 5. Comprehensive Security Hardening

1. **Unified Cloud Gatekeeper (`apps/web/src/lib/cloud-guard.ts`)**:
   - Every compute Web API route (`/api/outliers/search`, `/api/outliers/channel`, `/api/keywords`, `/api/video/[id]`, `/api/video/[id]/intel`, `/api/demonetization`, `/api/demonetization/pre-publish`, `/api/demonetization/portfolio`, `/api/ai/analyze`, `/api/swipe-file`, `/api/watchlist`, `/api/watchlist/refresh`) calls `resolveWebAuthContext(req)`:
     - In Local Mode -> returns `{ cloudMode: false, workspaceId: 'default', userId: null }`.
     - In Cloud Mode -> requires valid Better Auth session (or `Bearer clab_live_...` API key), enforces per-IP/per-workspace rate limit, and executes tool compute via `executeGatewayTool(..., enforceBilling: true)` so **zero Web UI endpoints can bypass metering or tenancy**.
2. **Admin & Configuration Lockdown**:
   - `GET/PUT /api/settings`, `POST /api/settings/test`, `DELETE /api/settings/cache` -> return `403 Forbidden` immediately when `isCloudMode()`.
   - `/settings` route redirects to `/console` in Cloud Mode (`proxy.ts`).
   - `GET /api/health` omits `dbPath` (and `stats` internals) when `isCloudMode()`.
   - `GET/POST/DELETE /api/console` requires authenticated session in Cloud Mode, strictly operates on `session.workspaceId`, and blocks `sandbox_topup` (`403`).
   - `resolveVaultMasterKey()` **requires** `CONTENT_LAB_VAULT_SECRET` (>= 32 chars) in Cloud Mode — never falls back to storing a seed in the `settings` table.
3. **SSRF Protection (`packages/core/src/security/ssrf.ts`)**:
   - `assertSafeExternalUrl(rawUrl, options)` & `safeFetchExternal(rawUrl, options)` enforce:
     - Protocol allowlist (`https:` only in Cloud Mode; `http:`/`https:` only for localhost/Ollama in Local Mode).
     - DNS lookup (`node:dns/promises` `lookup({ all: true })`) verifying every resolved IPv4/IPv6 address is strictly public (rejects `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `169.254.0.0/16`, `0.0.0.0/8`, `::1`, `fc00::/7`, `fe80::/10`, IPv4-mapped `::ffff:*`).
     - Manual redirect handling (`redirect: 'manual'`, max 2 hops) re-validating every `Location` target through `assertSafeExternalUrl`.
     - Streamed byte cap (5 MB max for draft thumbnails).
   - Wired into `fetchSingleThumbnailVector` (`thumbnail-similarity.ts`) and `runAiCompletion` / `testAiProvider` for `custom` / `ollama` URLs (`providers.ts`).
4. **Authoritative Audit Reports (`audit_runs` + `/api/reports`)**:
   - Running `ypp.audit_channel` stores a server-computed `audit_runs` record scoped to `workspaceId` and attaches `auditRunId` to the returned response (`DemonetizationAuditResult.auditRunId?: string`).
   - `POST /api/reports` in Cloud Mode (and in general once upgraded) accepts `{ auditRunId }` ONLY, looks up `getAuditRun(auditRunId, workspaceId)`, verifies ownership, and publishes `/audit/[slug]` from the server-stored payload — rejecting raw client-supplied audit JSON (`400`).
5. **Rate Limiting (`packages/core/src/security/rate-limit.ts`)**:
   - Primary driver: **Upstash Redis REST API** (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, zero extra heavy native deps).
   - Automatic fallback: LibSQL `rate_limit_buckets` fixed-window counter so rate limiting still works even without Redis env vars.
   - Default windows: `/api/auth/*` (20 req/min/IP), compute Web & `/api/v1/call/*` & `/mcp` (30 req/min/workspace+IP), `/api/reports` POST (10 req/min/workspace), public `/audit/[slug]` (60 req/min/IP).
6. **Next.js 16 `apps/web/src/proxy.ts` + Security Headers**:
   - Following Next.js 16 `proxy.ts` convention (`export function proxy(request: NextRequest)`):
     - CSRF Origin/Referer validation for cookie-authenticated `POST`/`PUT`/`PATCH`/`DELETE` requests (exempting token-authenticated `/api/v1/*`, `/mcp`, `/api/mcp`, `/api/v1/billing/webhook`, and `/api/auth/*` handled by Better Auth).
     - Redirect `/settings` -> `/console` when `CONTENT_LAB_CLOUD_MODE === 'true'`.
   - Security headers configured in `apps/web/next.config.ts` (`headers()`): `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

---

## 6. YouTube Anti-Block & Production UX Hardening

1. **Real ProxyPool Execution (`undici` `ProxyAgent`)**:
   - Enhance `ProxyPool` (`packages/core/src/youtube/proxy.ts`) with `createProxiedFetch(pool)`: creates cached `undici.ProxyAgent` dispatchers per proxy URL, calls `undici.fetch`, inspects HTTP 403/429/503 or bot-check failures to invoke `pool.markFailed(proxyUrl)` and retry up to 2 backup proxies before failing, and calls `pool.markSuccess(proxyUrl)` on healthy responses.
   - Pass `createProxiedFetch(defaultProxyPool)` into `Innertube.create({ fetch })` (`innertube.ts`), caption timedtext fetches (`fetchTranscriptInnertube`), and `fetchChannelRssFeed` (`rss.ts`).
2. **Rotating `YOUTUBE_API_KEYS` Pool & Real YouTube BYOK Vault**:
   - Support comma-separated `YOUTUBE_API_KEYS` (rotating on `403` `quotaExceeded`/`rateLimitExceeded`) in `data-api.ts` / `hybrid.ts`.
   - Add `youtubeApiKeyOverride?: string` to `HybridYouTubeClient` channel/search/video methods; `executor.ts` decrypts workspace's `'youtube'` Vault entry (`getDecryptedByokSecret(workspace.id, 'youtube')`) and forwards it so storing a YouTube key in `/console` Vault works end-to-end.
3. **Direct Client Image Upload in Pre-Publish Flight Check**:
   - Upgrade `/demonetization` Tab 2 (`Pre-Publish Flight Check`) with an image upload dropzone (`accept="image/png,image/jpeg,image/webp"`). Browser decodes via `createImageBitmap` / `<img>` + `<canvas>`, scales down to max `320x180`, exports `image/jpeg` data URL -> sends `thumbnailBase64` directly to `/api/demonetization/pre-publish`.
4. **Chunked Portfolio Audits for Vercel**:
   - In Cloud Mode, `POST /api/demonetization/portfolio` (`action: 'audit_all'`) caps `channels` length per request at `3`.
   - `/demonetization` Tab 3 iterates saved portfolio channels in chunks of `2` sequentially and displays progress (`Auditing 4 / 10 channels...`), keeping every serverless call well under Vercel's 60s timeout.

---

## 7. Polar.sh Monetization & Cloud Trust UI

1. **Polar.sh Checkout + Standard Webhooks**:
   - Add `standardwebhooks` package to `@content-lab/core`.
   - `verifyStandardWebhookSignature` in `crypto.ts` verifies `webhook-id`, `webhook-timestamp` (rejects >300s skew), and `webhook-signature` (`v1,<base64>`) per the Standard Webhooks specification used by Polar.sh; retain legacy `x-contentlab-webhook-signature` HMAC hex support for internal custom webhooks.
   - `webhooks.ts` handles:
     - `order.paid` / `checkout.succeeded` / `credit.topup`: maps `metadata.packId` (`pack_5`, `pack_20`, `pack_50`) or Polar order amount to integer micro-USD and credits workspace idempotently (`webhook:${eventId}`).
     - `subscription.active` / `subscription.updated`: sets `plan = 'pro'` and extends `pro_expires_at`.
     - `subscription.canceled` / `subscription.revoked`: reverts `plan = 'free_trial'` and clears `pro_expires_at`.
   - `packages/core/src/gateway/polar.ts` + `POST /api/billing/checkout` creates Polar Checkout Sessions (`POLAR_ACCESS_TOKEN`, `POLAR_PRODUCT_CREDIT_5`, `POLAR_PRODUCT_CREDIT_20`, `POLAR_PRODUCT_CREDIT_50`, `POLAR_PRODUCT_PRO_MONTHLY`) embedding `metadata: { workspaceId, packId }`.
2. **Cloud vs Local UI Separation & Trust Pages**:
   - Pass `cloudMode` from `apps/web/src/app/layout.tsx` into `Sidebar.tsx` and client context.
   - Cloud Mode UI updates:
     - `Sidebar.tsx`: displays user login state or `Login` CTA, remaining `1 Free Audit · 3 Trials` / Credit balance / `PRO` badge, links to `/pricing`, hides `/settings` and `"Local SQLite"` and Ko-fi link when `cloudMode === true`.
     - `app/page.tsx`: replaces `"100% Free & Open-Source"` hero badge with Cloud status + quota CTA when `cloudMode === true` (keeps Open-Source Local copy intact when `cloudMode === false`).
     - `components/PaywallModal.tsx`: reusable modal opened whenever an API returns `401 AUTH_REQUIRED` (Sign in with Google/Email) or `402 FREE_AUDIT_EXHAUSTED` / `402 TRIAL_EXHAUSTED` / `402 INSUFFICIENT_CREDITS` (one-click Polar Checkout buttons `$5`, `$20`, `Pro $15/mo`, or BYOK Vault shortcut).
     - `ConsoleClient.tsx`: in Cloud Mode replaces sandbox buttons with real Polar Checkout top-up & Pro upgrade cards + displays lifetime `Free Audits` & `Free Trials` meters.
     - Add `apps/web/src/app/pricing/page.tsx`, `apps/web/src/app/terms/page.tsx`, and `apps/web/src/app/privacy/page.tsx`.
