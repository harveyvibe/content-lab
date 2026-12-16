# Content Lab v2 — Creator Intelligence Gateway Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and verify Content Lab v2 combining YPP Shield Pro (Pre-Publish Flight Check, Batch Portfolio Monitor, Public Shareable Reports), Deep Video Intelligence (Heatmap, Comment Miner, SponsorBlock Intel), and a `treg.to`-style Pay-Per-Call Creator Intelligence Gateway (Catalog, Micro-Credit Wallet, Daily Spend Cap, AES-256-GCM BYOK Vault, Proxy Pool, Webhooks, Remote Streamable HTTP MCP, CLI, `/llms.txt`, and Web UI).

**Architecture:** All domain logic lives in `@content-lab/core` (Drizzle + LibSQL/SQLite, pure analytics modules, gateway billing/executor, proxy pool), shared identically across `@content-lab/mcp` (both stdio and WebStandard Streamable HTTP), `@content-lab/cli`, and `@content-lab/web` (Next.js 16 + Tailwind v4). Client components strictly import `@content-lab/core/client`.

**Tech Stack:** TypeScript 5.8 (`strict`, `noUncheckedIndexedAccess`), Node.js 22, Drizzle ORM + `@libsql/client`, `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport`), Next.js 16, Tailwind CSS v4, Recharts, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-creator-intelligence-gateway-design.md`

## Global Constraints
- Run all edits, installs, tests, builds, and git commits inside `.worktrees/feat-creator-intelligence-gateway` (`feat/creator-intelligence-gateway`).
- Shell is Windows PowerShell 5.1: use `;` and `$LASTEXITCODE`, never `&&` or `||`.
- All currency values (tool prices, balances, daily caps, ledger entries) are integer micro-USD (`1_000_000 = $1.00`).
- Local-first mode (`CONTENT_LAB_CLOUD_MODE !== 'true'`) remains 100% free and zero-key by default.
- Never import `@content-lab/core` from `'use client'` files; always use `@content-lab/core/client`.

## Review Focus
1. Missing or invalid `Accept` header on Streamable HTTP MCP `POST /mcp` -> normalize headers in `packages/mcp/src/http.ts` so `application/json`-only clients succeed instead of getting `406`.
2. Replay of identical billing webhook `referenceId` -> deduplicate inside `creditWorkspace` so balances are never double-credited.
3. Runaway AI agent calls or tool execution failures -> enforce `429` Daily Spend Cap before execution and guarantee `costMicros = 0` (`miss_free` / `error`) when upstream misses or throws.
4. Secret leakage in API responses or logs -> mask API keys, BYOK vault entries, and proxy URLs with embedded credentials before returning telemetry.
5. Client/server bundling split in Next.js 16 -> export all new types and pure formatters via `@content-lab/core/client`.

---

### Milestone 1: Design Spec, Plan & GitHub Issues
- [x] Write design spec at `docs/superpowers/specs/2026-12-16-creator-intelligence-gateway-design.md`
- [x] Write implementation plan at `docs/superpowers/plans/2026-12-16-creator-intelligence-gateway.md`
- [ ] Create 6 tracked GitHub issues on `harveyvibe/content-lab`
- [ ] Commit docs on `feat/creator-intelligence-gateway`

### Milestone 2: YPP Shield Pro (Pre-Publish, Portfolio Monitor, Shareable Audit Reports)
- [ ] Add YPP Shield Pro & `formatMicroUsd` types/formatters (`packages/core/src/types.ts`, `format.ts`)
- [ ] Add `published_audit_reports` and `portfolio_monitors` tables (`schema.ts`, `client.ts`)
- [ ] Export target thumbnail vector comparison (`thumbnail-similarity.ts`) and build `analytics/pre-publish.ts`
- [ ] Add `runPrePublishCheck`, `auditChannelPortfolio`, and repo persistence (`hybrid.ts`, `db/repo.ts`)
- [ ] Write & pass TDD unit tests (`packages/core/tests/pre-publish.test.ts`), then commit

### Milestone 3: Deep Video Intelligence (Heatmap, Comment Miner, SponsorBlock)
- [ ] Add video intelligence types (`packages/core/src/types.ts`)
- [ ] Implement `analytics/heatmap.ts`, `analytics/comments.ts`, `analytics/sponsors.ts`
- [ ] Add InnerTube heatmap/comment fetchers (`innertube.ts`) & cached `hybrid.ts` methods
- [ ] Write & pass TDD unit tests (`packages/core/tests/video-intel.test.ts`), then commit

### Milestone 4: Pay-Per-Call Gateway, BYOK Vault, Proxy Pool & Webhooks
- [ ] Add 5 gateway tables to `schema.ts` & `client.ts` + types to `types.ts`
- [ ] Implement `youtube/proxy.ts`, `gateway/crypto.ts`, `gateway/catalog.ts`, `gateway/billing.ts`, `gateway/executor.ts`, `gateway/webhooks.ts`, `gateway/llms.ts`
- [ ] Write & pass TDD unit tests (`proxy.test.ts`, `gateway.test.ts`), then commit

### Milestone 5: Remote HTTP MCP, CLI Package & Creator Agent Skills
- [ ] Refactor `@content-lab/mcp` into `server.ts` (15 tools), `http.ts` (`handleMcpHttpRequest`), and `index.ts` (stdio), plus `mcp-http.test.ts`
- [ ] Create `@content-lab/cli` (`package.json`, `tsconfig.json`, `src/parser.ts`, `src/index.ts`, `tests/cli.test.ts`)
- [ ] Update root `package.json`, `scripts/smoke-test.ts`, `.env.example`, and expand `skills/`
- [ ] Link workspaces via `npm install`, test & build `core`, `mcp`, `cli`, then commit

### Milestone 6: Monetizable Web Platform UI & Verification
- [ ] Wire `@content-lab/mcp` & `@modelcontextprotocol/sdk` into `apps/web`
- [ ] Add protocol & gateway API routes (`/mcp`, `/api/mcp`, `/llms.txt`, `/skill.md`, `/api/v1/...`, `/api/console`, `/api/demonetization/pre-publish`, `/api/demonetization/portfolio`, `/api/reports`, `/api/video/[id]/intel`)
- [ ] Build `/catalog`, `/catalog/[toolId]`, `/console`, `/audit/[slug]`, and upgrade `/demonetization`, `/video/[id]`, `Sidebar.tsx`, `SettingsClient.tsx`, and `README.md`
- [ ] Run full `npm test`, `npm run typecheck`, `npm run build`, CLI checks, and live HTTP + Remote MCP verification via `localports`
- [ ] Push branch and open GitHub PR linking all 6 issues
