<div align="center">
  <img src="assets/icon.svg" width="72" height="72" alt="Content Lab icon" />
  <h1>Content Lab</h1>
  <p>
    <strong>Open-Core YouTube Outlier Finder, YPP Shield Pro &amp; Pay-Per-Call Creator Intelligence Gateway.</strong>
  </p>
  <p>
    Discover breakout YouTube outliers, audit channel baselines &amp; YPP demonetization risks, research blue-ocean keywords, run BYOK AI packaging &amp; thumbnail vision audits, and connect Claude / Cursor / Antigravity via MCP &amp; Creator Agent Skills.
  </p>
  <p>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-AGPL--3.0--only-blue?style=for-the-badge" alt="License: AGPL-3.0-only" />
    </a>
    <a href="https://ko-fi.com/harveyhuang0112" target="_blank" rel="noopener noreferrer">
      <img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-Ko--fi-FF5E5B?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Support on Ko-fi" />
    </a>
  </p>
</div>

---

## Open-Source Local vs. Hosted Cloud Mode

Content Lab runs from a **single open-core monorepo** controlled at runtime by `CONTENT_LAB_CLOUD_MODE`:

| Capability | Open-Source Local (`CONTENT_LAB_CLOUD_MODE=false` / unset) | Hosted Cloud on Vercel (`CONTENT_LAB_CLOUD_MODE=true`) |
| :--- | :--- | :--- |
| **Database** | Local SQLite at `data/content-lab.db` | Remote **Turso / LibSQL** (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`), zero local disk writes |
| **Auth &amp; Tenancy** | Single `'default'` workspace, zero login required | **Better Auth** (Email/Password + Google OAuth) or `clab_live_...` API key; strict `workspace_id` isolation |
| **Free Allowance** | **100% Free &amp; Unlimited** local execution + `$1.00` sandbox credit testing | **1 lifetime YPP Channel Audit + 3 lifetime research trials** (never resets daily; IP-hash anti-farming guard) |
| **YouTube Transport** | Zero-Key Hybrid Engine (`youtubei.js` + RSS + Suggest) | Rotating `ProxyPool` (`undici.ProxyAgent`) + rotating `YOUTUBE_API_KEYS` pool + Workspace YouTube BYOK Vault |
| **AI Studio &amp; Settings** | `/settings` unlocked, local **Ollama** &amp; custom endpoints allowed | `/settings` redirects to `/console`, local Ollama disabled, AES-256-GCM BYOK Vault (`$0` on matched tools) |
| **Billing &amp; Quotas** | Local sandbox top-up testing in `/console` | **Polar.sh** Checkout (`$5 / $20 / $50` credits &amp; **Creator Pro $15/mo**) + Standard Webhooks verification |
| **Security Hardening** | Standard local safeguards | Unified `cloud-guard` metering, Upstash Redis / LibSQL rate limits, SSRF validator, CSRF origin guard, `audit_runs` verification |

---

## Why Content Lab?

| Capability | Paid Tools (vidIQ / 1of10 / YTOutlier) | Content Lab |
| :--- | :--- | :--- |
| **Outlier Finder &amp; Multiplier** | Paid tier | **Zero-Key Hybrid Engine** — leave-one-out trimmed median, Long-form vs Shorts isolation, VPH &amp; `1 of 10` rank |
| **Channel Breakdown &amp; Title Lift** | Paid tier | Interactive views vs baseline chart + automated title pattern lift analysis |
| **YPP Shield Pro (9-Signal Audit + Pre-Publish + Fleet Monitor)** | Paid niche checkers | Visual thumbnail `dHash` similarity, direct PNG/WebP/JPEG Pre-Publish Flight Check, Batch Portfolio Monitor &amp; shareable `/audit/[slug]` reports |
| **Deep Video Intel (Heatmap, Comments, Sponsors)** | Fragmented paid tools | Most Replayed retention peaks + transcript alignment, Comment Idea Miner (EN+VI), SponsorBlock + coupon extraction |
| **Keyword Explorer &amp; Competition** | Credit/query limits | YouTube Autocomplete expansion + top-10 small-channel breakthrough scoring |
| **Title / Thumbnail A/B Tracking** | Paid monitoring | Automatic workspace-scoped snapshots detect when rivals swap titles or thumbnails |
| **AI Packaging &amp; Thumbnail Vision** | Marked-up AI credits | **BYOK ($0 Markup)** — OpenAI, Gemini, Anthropic Claude, OpenRouter, Local Ollama (Local Mode), or encrypted `/console` BYOK Vault |
| **Remote HTTP MCP, CLI &amp; Gateway** | $69–$89/mo SaaS | Remote Streamable HTTP `/mcp` + `stdio` (15 tools), `@content-lab/cli` (`clab`), `/llms.txt`, `/catalog`, `/console` (Micro-USD wallet, Spend Cap, `Miss = $0`) |

---

## Architecture

```text
content-lab/
├── packages/
│   ├── core/          # @content-lab/core — Hybrid YouTube Engine, Outlier/SEO/YPP Shield Pro,
│   │                  # Retention Heatmap, Comment Miner, SponsorBlock Intel, Gateway Billing/Polar/BYOK Vault,
│   │                  # SSRF & Rate-Limit Security, undici ProxyPool
│   ├── mcp/           # @content-lab/mcp — Shared stdio + Streamable HTTP MCP server (15 tools)
│   ├── cli/           # @content-lab/cli — CLI (`clab` / `content-lab`) for local & remote gateway calls
│   └── extension/     # Phase 2 Chrome/Edge/Brave MV3 overlay extension roadmap
├── apps/
│   └── web/           # @content-lab/web — Next.js 16 Creator Studio, Better Auth (/login),
│                      # Tool Catalog (/catalog), Developer Console (/console), Remote MCP (/mcp),
│                      # /pricing, /terms, /privacy, & Shareable Audit Reports (/audit/[slug])
├── skills/            # Portable Creator Agent Skills (SKILL.md)
├── docs/              # Product design specs & milestone plans
├── .agents/skills/    # Git & engineering workflow skills from obra/superpowers (MIT)
├── vercel.json        # Monorepo Vercel build configuration
└── scripts/
    └── smoke-test.ts  # Live end-to-end verification (YouTube + Transcript + MCP)
```

---

## Quick Start (Open-Source Local Mode)

### Prerequisites
- **Node.js `>= 20.11`** (tested on Node `v22.14.0`)
- **npm `>= 10`**
- Zero API keys required to start!

### Install &amp; Run Locally

```bash
git clone <your-fork-url> content-lab
cd content-lab
npm install
npm run dev
```

Open **http://127.0.0.1:31300** (or **http://content-lab.localhost**) in your browser — the web server binds `127.0.0.1:31300` by default (override with `HOST` / `PORT`). Your local SQLite database is created automatically at `data/content-lab.db`.

---

## Deploying Hosted Cloud Mode to Vercel

1. **Provision Infrastructure**:
   - **Turso (LibSQL)**: Create a database and obtain `TURSO_DATABASE_URL` (`libsql://...`) and `TURSO_AUTH_TOKEN`.
   - **Polar.sh**: Create products for `$5`, `$20`, `$50` prepaid credit packs and **Creator Pro ($15/mo)**, configure a Standard Webhooks endpoint pointing to `https://<your-domain>/api/v1/billing/webhook`, and copy the signing secret (`CONTENT_LAB_WEBHOOK_SECRET`).
   - **Upstash Redis** (recommended): Create a Redis REST database (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) for distributed rate limiting (LibSQL fallback is automatic if omitted).
   - **Google OAuth** (optional): Create OAuth 2.0 Web credentials with callback `https://<your-domain>/api/auth/callback/google`.
2. **Configure Vercel Environment Variables** (see [`.env.example`](.env.example)):
   - `CONTENT_LAB_CLOUD_MODE=true`
   - `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`
   - `BETTER_AUTH_SECRET` (>= 32 random chars), `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`
   - `CONTENT_LAB_VAULT_SECRET` (>= 32 random chars), `CONTENT_LAB_TRIAL_IP_SALT`
   - `POLAR_ACCESS_TOKEN`, `POLAR_PRODUCT_CREDIT_5`, `POLAR_PRODUCT_CREDIT_20`, `POLAR_PRODUCT_CREDIT_50`, `POLAR_PRODUCT_PRO_MONTHLY`, `CONTENT_LAB_WEBHOOK_SECRET`
   - Optional anti-block pool: `CONTENT_LAB_PROXY_URLS`, `YOUTUBE_API_KEYS`
   - Optional OAuth &amp; Redis: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
3. **Deploy**:
   - Root [`vercel.json`](vercel.json) runs `npm ci` and `npm run build` (compiling `@content-lab/core`, `@content-lab/mcp`, `@content-lab/cli`, and `@content-lab/web` in order) and outputs `apps/web/.next`.

---

## Data Modes &amp; BYOK Configuration

### 1. YouTube Data Engine (Hybrid Zero-Key by Default)
Content Lab runs immediately **without any API key** using:
- **YouTube InnerTube (`youtubei.js`)**: Channel feeds, Shorts, video search, full metadata, and timed transcripts (routed through `ProxyPool` when `CONTENT_LAB_PROXY_URLS` is configured).
- **Public YouTube RSS**: Upgrades relative timestamps (`1d ago`) into exact ISO dates for velocity (VPH) precision.
- **Google/YouTube Autocomplete**: Free keyword &amp; question expansion across regions (`hl` / `gl`).

In **Local Mode**, configure a YouTube Data API v3 key in `/settings` or `.env`. In **Cloud Mode**, store a personal YouTube key in `/console` **BYOK Vault** or set `YOUTUBE_API_KEYS` (comma-separated rotating key pool on `403` quota errors).

### 2. AI Studio (BYOK — Bring Your Own Key)
- **Local Mode (`/settings`)**: Google Gemini, OpenAI, Anthropic Claude, OpenRouter, **Ollama (100% Free &amp; Offline)**, or Custom OpenAI-Compatible Endpoints.
- **Cloud Mode (`/console` BYOK Vault)**: Encrypted AES-256-GCM workspace vault supporting `youtube`, `openai`, `anthropic`, `gemini`, `openrouter`, and HTTPS `custom` endpoints (SSRF-validated; local Ollama is disabled).

---

## MCP Server &amp; Creator Agent Skills

Build the monorepo first so `packages/mcp/dist/index.js` is compiled:

```bash
npm run build
```

Then add Content Lab (`stdio` for local, or `<origin>/mcp` for Remote Streamable HTTP) to **Claude Desktop, Claude Code, Cursor, Codex, or Antigravity**:

```json
{
  "mcpServers": {
    "content-lab": {
      "command": "node",
      "args": ["/ABS/PATH/TO/content-lab/packages/mcp/dist/index.js"]
    }
  }
}
```

### Exposed MCP Tools (15 Tools — `stdio` &amp; Remote Streamable HTTP `/mcp`)
1. `catalog_search` — Discover tools, live micro-USD prices, BYOK coverage &amp; telemetry
2. `catalog_get_tool` — Inspect parameters, pricing &amp; sample payloads for any tool
3. `search_niche_outliers` — 2-stage niche search + channel baseline hydration
4. `analyze_channel_outliers` — Channel breakdown, baselines, 1-of-10 ranks &amp; title pattern lift
5. `get_video_breakdown` — Metadata, outlier score, SEO audit, A/B snapshots &amp; transcript
6. `research_keywords` — Autocomplete expansion + top-10 competition/opportunity scoring
7. `get_video_retention_heatmap` — Most Replayed heatmap peaks correlated with transcript excerpts
8. `mine_video_comments` — Unanswered questions, pain points, objections &amp; next-video idea clusters
9. `get_video_sponsor_intel` — SponsorBlock ad segments, placement timing, brands &amp; promo codes
10. `audit_channel_demonetization` — 9-signal YPP repetitive-content &amp; AI-slop demonetization risk audit
11. `pre_publish_ypp_check` — Pre-publish draft title, thumbnail, script &amp; duration YPP flight check
12. `audit_channel_portfolio` — Batch audit channels with Portfolio risk delta tracking
13. `ai_analyze_outlier` — Run BYOK or metered AI analysis (`outlier_breakdown`, `thumbnail_audit`, `packaging_remix`, `hook_pacing`)
14. `manage_swipe_file` — List, save, or remove outlier inspiration scoped to your workspace
15. `manage_watchlist` — Track competitor channels, refresh baselines &amp; inspect A/B swaps

### Remote HTTP MCP, `/llms.txt` &amp; CLI (`clab`)
- **Remote Streamable HTTP MCP**: `<origin>/mcp` (in local mode `http://127.0.0.1:31300/mcp` or `http://content-lab.localhost/mcp`)
- **Agent Discovery**: `<origin>/llms.txt`, `<origin>/skill.md`, and interactive `<origin>/catalog`
- **CLI**: `npm run cli -- catalog list` or `npx @content-lab/cli audit @Fireship`

### Creator Agent Skills (`skills/`)
Copy or link the directories inside `skills/` into your agent's skills folder (e.g., `.claude/skills/`):
- [`skills/content-lab-gateway/SKILL.md`](skills/content-lab-gateway/SKILL.md)
- [`skills/youtube-outlier-research/SKILL.md`](skills/youtube-outlier-research/SKILL.md)
- [`skills/youtube-packaging-coach/SKILL.md`](skills/youtube-packaging-coach/SKILL.md)
- [`skills/youtube-demonetization-audit/SKILL.md`](skills/youtube-demonetization-audit/SKILL.md)
- [`skills/ypp-pre-publish-guardian/SKILL.md`](skills/ypp-pre-publish-guardian/SKILL.md)
- [`skills/video-retention-and-sponsors/SKILL.md`](skills/video-retention-and-sponsors/SKILL.md)
- [`skills/competitor-intelligence/SKILL.md`](skills/competitor-intelligence/SKILL.md)

### Git &amp; Engineering Workflow Skills (`.agents/skills/`)
Workspace agent workflow skills from [`obra/superpowers`](https://github.com/obra/superpowers) are installed under `.agents/skills/` and retain their upstream **MIT** license attribution.

---

## Development &amp; Verification Scripts

```bash
npm run test       # Run Vitest unit tests across core, mcp, and cli
npm run typecheck  # TypeScript check across core, mcp, cli, and web
npm run build      # Compile core, mcp, cli, and Next.js production web app
npm run smoke      # Live integration check against YouTube + MCP stdio server
```

---

## Support Content Lab

If Content Lab helps your channel research or creator workflow, consider buying me a coffee to support ongoing development:

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/harveyhuang0112)

---

## License

`AGPL-3.0-only` © [Content Lab Contributors](LICENSE). Upstream workflow skills under `.agents/skills/` (`obra/superpowers`) retain their **MIT** license.
