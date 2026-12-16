# Content Lab v2 — Product Design Specification: YPP Shield Pro & Pay-Per-Call Creator Intelligence Gateway

**Date:** 2026-12-16  
**Status:** Approved Architecture Blueprint  
**Branch:** `feat/creator-intelligence-gateway`

---

## 1. Executive Vision & Positioning

Content Lab evolves from a local-first YouTube Outlier & BYOK studio into a **Vertical `treg.to` for the Creator Economy**:

> **1 Token, 1 Remote MCP, Pay-Per-Call Creator Intelligence — with 100% Free Local Open-Source & BYOK ("Your Key Always Wins").**

Instead of forcing creators and AI automation builders into **$49–$89/month** SaaS subscriptions (1of10, vidIQ, Viewstats Pro, OutlierKit) or selling raw un-synthesized scraper JSON (`treg.to`, Apify, ScrapeCreators), Content Lab combines:

1. **Group 2B Growth & High-LTV Wedge — YPP Inauthentic / AI-Slop Shield Pro**:
   - Directly addresses YouTube's **Inauthentic / Repetitious Content Policy** enforcement across faceless, AI-assisted, and multi-channel automation studios.
   - Features: 9-Signal Channel Risk Audit, **Pre-Publish Flight Check** (test draft title, script, runtime, and thumbnail before publishing), **Batch Channel Portfolio Monitor** (track 10–50+ channels with risk delta history), and **Public Shareable Audit Reports (`/audit/[slug]`)** for organic distribution.
2. **Deep Zero-Key Video Intelligence Moat**:
   - **Most Replayed Retention Heatmap + Transcript Alignment**: extracts InnerTube `heatMarkers` and aligns local peaks with timed transcript excerpts.
   - **Comment Pain-Point & Idea Miner**: extracts top/newest comments via InnerTube and deterministically classifies unanswered questions, audience pain points/requests, and objections/debates into actionable video idea clusters (EN + VI).
   - **SponsorBlock + Description Brand Intelligence**: queries SponsorBlock K-anonymity API (`/api/skipSegments/{sha256Prefix}`) and pairs segments with description link/coupon/brand extraction.
3. **Group 1 Distribution & Monetization Engine (`treg.to` Architecture)**:
   - **Declarative 13-Tool Catalog** with integer micro-USD pricing (`1_000_000 micros = $1.00`).
   - **Pay-Per-Call Execution Gateway**: Prepaid micro-credit wallet + append-only ledger, configurable Daily Spend Cap (`429`), Insufficient Credit guard (`402`), **Miss = $0** auto-waiver (zero charge on errors or empty misses), and **AES-256-GCM BYOK Key Vault** ("Your Key Always Wins = $0").
   - **Multi-Surface Access**: Shared **Remote Streamable HTTP MCP (`/mcp` & `/api/mcp`)** with 15 tools (13 executable + 2 catalog discovery), REST API (`/api/v1/call/:toolId`), **`@content-lab/cli` (`clab`)**, **`/llms.txt` & `/skill.md`** for instant agent onboarding, and expanded `skills/` playbooks.

---

## 2. Competitive Landscape & Market Moat

| Segment | Players | Pricing / Friction | Content Lab Advantage |
| :--- | :--- | :--- | :--- |
| **Creator SaaS (Group 2A Red Ocean)** | vidIQ ($19–$49/mo), 1of10 ($69–$89/mo for MCP), Viewstats Pro ($49.99/mo), TubeLab, OutlierKit | Recurring monthly lock-in, expensive KOL marketing, high churn from casual creators | Avoid direct cold-start red ocean; offer Pay-Per-Call ($0.002–$0.020/call) + Free Local BYOK |
| **Raw Scraping Gateways (Group 1A)** | `treg.to`, Apify, ScrapeCreators, Supadata | Return raw scraped JSON without outlier baselines, YPP compliance math, or Creator Studio UI | Domain-synthesized intelligence: trimmed-median outliers, visual `dHash` thumbnail similarity, retention & sponsor forensics |
| **YPP / Faceless Compliance (Group 2B Blue Ocean)** | Thin metadata wrappers (YTLarge, TubePilot) or emerging niche tools | Shallow "is ads enabled?" checks; lack pre-publish checks or multi-channel portfolio risk tracking | Real 9-signal empirical check + Pre-Publish Flight Check + Batch Portfolio Monitor + viral `/audit/[slug]` reports |

---

## 3. Architectural Approaches Considered

1. **Option A — Pure Monthly SaaS**: Gate everything behind Stripe subscriptions ($29–$79/mo). *Rejected*: blocks AI agent builders and low-frequency creators; loses the viral open-source + pay-per-call loop of `treg.to`.
2. **Option B — Pure Raw Scraper Proxy**: Expose un-opinionated YouTube endpoints with zero analytics. *Rejected*: commoditized race-to-the-bottom against `treg.to` and ScrapeCreators.
3. **Option C — Hybrid Vertical Gateway + Open-Source Local Core (Selected)**:
   - **Local Mode (`CONTENT_LAB_CLOUD_MODE !== 'true'`)**: 100% free forever with SQLite/LibSQL (`@libsql/client`), Zero-Key InnerTube + RSS + Google Suggest, and local BYOK AI.
   - **Cloud Gateway Mode (`CONTENT_LAB_CLOUD_MODE === 'true'`)**: Multi-tenant workspace billing, API token authentication (`clab_live_...`), server-side encrypted BYOK Vault (`$0`), prepaid micro-credits (`$1.00` starter credit), daily spend caps, rotating proxy pool, and Polar.sh/Paddle webhook top-ups + optional Cloud Pro ($19/mo) / Agency ($79/mo) recurring automation.

---

## 4. Monetization, Pricing & Billing Rules

### 4.1 Tiers
- **Tier 1 — Open-Source Local & Cloud BYOK (`$0 forever`)**: Local SQLite mode or Cloud Vault with user's own keys (`youtube`, `gemini`, `openai`, `anthropic`, `openrouter`). **Your Key Always Wins**: matched BYOK tools always execute at `$0`.
- **Tier 2 — Pay-As-You-Go Micro-Credits (`$1.00` starter balance; `$5 / $20 / $50` top-ups)**: No monthly seat fees. Shared cache reduces actual upstream scraping cost by ~70–85%, yielding healthy unit economics while staying ~20x cheaper than monthly tools for agent & indie workflows.
- **Tier 3 — Cloud Pro (`$19/mo`) & Agency (`$79/mo`)**: Scheduled Watchlist A/B alerts, automated weekly Batch Portfolio YPP risk scans (10–50 channels), and monthly credit bundles.

### 4.2 Complete 13-Tool Catalog & Integer Micro-USD Pricing (`1_000_000 = $1.00`)

| Tool ID | MCP Tool Name | Category | Price (USD) | Micros | BYOK Free |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `youtube.search_niche_outliers` | `search_niche_outliers` | `youtube_intel` | `$0.008` | `8000` | No (YouTube Engine) |
| `youtube.analyze_channel_outliers` | `analyze_channel_outliers` | `youtube_intel` | `$0.005` | `5000` | No |
| `youtube.get_video_breakdown` | `get_video_breakdown` | `youtube_intel` | `$0.003` | `3000` | No |
| `youtube.research_keywords` | `research_keywords` | `youtube_intel` | `$0.006` | `6000` | No |
| `youtube.retention_heatmap` | `get_video_retention_heatmap` | `youtube_intel` | `$0.004` | `4000` | No |
| `youtube.mine_comments` | `mine_video_comments` | `youtube_intel` | `$0.005` | `5000` | No |
| `youtube.sponsor_intel` | `get_video_sponsor_intel` | `youtube_intel` | `$0.004` | `4000` | No |
| `ypp.audit_channel` | `audit_channel_demonetization` | `ypp_shield` | `$0.015` | `15000` | No (BYOK optional for AI review) |
| `ypp.pre_publish_check` | `pre_publish_ypp_check` | `ypp_shield` | `$0.012` | `12000` | No |
| `ypp.audit_portfolio` | `audit_channel_portfolio` | `ypp_shield` | `$0.010` | `10000` | No |
| `ai.analyze_outlier` | `ai_analyze_outlier` | `ai_studio` | `$0.020` | `20000` | **Yes** (`openai`, `anthropic`, `gemini`, `openrouter`, `ollama`, `custom`) |
| `workspace.manage_swipe_file` | `manage_swipe_file` | `workspace` | `$0.000` | `0` | Free |
| `workspace.manage_watchlist` | `manage_watchlist` | `workspace` | `$0.002` | `2000` | No |

### 4.3 Execution & Billing Invariants
1. **Integer Micro-USD Accounting**: Zero floating-point drift; all balances, prices, caps, and ledger amounts are integer `micros`.
2. **Miss = $0**: Any execution returning `{ isMiss: true }` or throwing an error logs `costMicros = 0` (`miss_free` or `error`) and never deducts credits.
3. **Daily Spend Cap (`429 DAILY_SPEND_CAP_EXCEEDED`)**: Protects users from runaway agent loops; defaults to `$5.00/day` (`5_000_000 micros`) and is user-configurable in `/console`.
4. **Insufficient Credits (`402 INSUFFICIENT_CREDITS`)**: Rejects metered calls cleanly before execution when `balanceMicros < priceUsdMicros`.
5. **Idempotent Billing Webhooks**: `POST /api/v1/billing/webhook` verifies HMAC-SHA256 (`timingSafeEqual`) and deduplicates on `reference_id` in `gateway_credit_ledger` so webhook retries never double-credit.

---

## 5. Cloud Infrastructure & Multi-Tenancy Strategy

### 5.1 3-Layer Anti-Rate-Limit Ingestion
1. **Layer 1 — Shared Cache (6–12h TTL)**: Channels, search results, transcripts, heatmaps, comments, and SponsorBlock responses are cached in DB (`cache_entries`) so popular lookups execute once across tenants.
2. **Layer 2 — YouTube Data API v3 Pool + Public RSS**: Official API enrichment + zero-key RSS timestamp upgrading reduces InnerTube requests.
3. **Layer 3 — Rotating Proxy Pool (`CONTENT_LAB_PROXY_URLS`)**: Round-robin residential/ISP proxy selection with automatic failure cooldown (60s) and credential-redacted telemetry.

### 5.2 Database & Workspace Isolation
All new cloud tables carry `workspace_id` (`gateway_workspaces`, `gateway_api_keys`, `gateway_byok_vault`, `gateway_credit_ledger`, `gateway_call_logs`, `published_audit_reports`, `portfolio_monitors`) on Drizzle ORM (`@libsql/client`), enabling seamless promotion from local SQLite (`data/content-lab.db`) to remote LibSQL/Turso or PostgreSQL without rewriting business logic.

---

## 6. Website Sitemap & Distribution Channels

- `/` — Outlier Finder (with quick navigation to YPP Shield & Catalog)
- `/demonetization` — **YPP Shield Pro**: Tab 1 (9-Signal Audit + Share Public Report), Tab 2 (Pre-Publish Flight Check), Tab 3 (Batch Portfolio Monitor)
- `/audit/[slug]` — Viral Public Shareable Audit Report (SEO + community sharing loop)
- `/video/[id]` — Video Studio with 5 tabs: AI Studio, Transcript, Retention Heatmap, Comment Miner, Sponsor Intel
- `/catalog` & `/catalog/[toolId]` — Interactive Tool Catalog (pricing, telemetry, Try Live playground, MCP/CLI/REST/n8n snippets)
- `/console` — Developer & Billing Console (Credit Wallet, Daily Spend Cap, API Keys, AES-256-GCM BYOK Vault, Call Logs & Ledger)
- `/settings` — Local BYOK Settings, Local MCP (`stdio`) & Remote HTTP MCP Config
- `/llms.txt` & `/skill.md` — Agent self-onboarding specifications
- `/mcp` & `/api/mcp` — Stateless Streamable HTTP MCP transport (15 tools: 13 executable + `catalog_search` + `catalog_get_tool`)
- `@content-lab/cli` (`clab` / `content-lab`) — Local + remote CLI binary

---

## 7. Sub-Problem Decomposition (6 Tracked Milestones)

1. **Milestone 1**: Product Design Spec, Implementation Plan & 6 GitHub Issues.
2. **Milestone 2**: YPP Shield Pro Core (Pre-Publish Flight Check, Batch Portfolio Monitor, Shareable Audit Reports + DB schema & unit tests).
3. **Milestone 3**: Deep Video Intelligence Core (Most Replayed Heatmap + Transcript Alignment, Comment Idea Miner, SponsorBlock + Brand/Coupon Intel + unit tests).
4. **Milestone 4**: `treg.to`-Style Gateway Core (13-Tool Catalog, Micro-Credit Wallet + Ledger, Daily Spend Cap, AES-256-GCM BYOK Vault, Rotating Proxy Pool, Polar.sh/HMAC Webhooks, `/llms.txt` & `/skill.md` renderers + unit tests).
5. **Milestone 5**: Distribution Layer (Remote Streamable HTTP MCP `/mcp` + Stdio MCP wrapper with 15 tools, `@content-lab/cli` package, expanded `skills/` playbooks, root `smoke-test.ts` & integration tests).
6. **Milestone 6**: Monetizable Web Platform UI (`/catalog`, `/catalog/[toolId]`, `/console`, `/audit/[slug]`, upgraded `/demonetization` & `/video/[id]`, API routes, Sidebar & Settings updates, `README.md`, end-to-end verification).
