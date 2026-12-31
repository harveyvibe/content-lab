<div align="center">
  <img src="assets/icon.svg" width="72" height="72" alt="Content Lab icon" />
  <h1>Content Lab</h1>
  <p>
    <strong>Open-Core YouTube Outlier Finder, 9-Signal YPP Shield, BYOK AI Packaging Studio &amp; Local MCP Server.</strong>
  </p>
  <p>
    Discover breakout YouTube outliers, audit channel baselines &amp; YPP demonetization risks, research blue-ocean keywords, run BYOK or local Ollama AI packaging &amp; thumbnail vision audits, and connect Claude, Cursor, or Codex via stdio MCP, CLI &amp; 7 Creator Agent Skills.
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

## Open-Core Monorepo: OSS Local Dev Edition &amp; Hosted Creator SaaS

Content Lab uses a clean **Open-Core monorepo** with strict compile-time separation between the public Open-Source workbench and the hosted Creator SaaS:

| Edition | App &amp; Packages | Theme &amp; UX | Storage, Auth &amp; AI |
| :--- | :--- | :--- | :--- |
| **Open-Source Local Dev Edition** | `apps/oss` (`@content-lab/oss`) + `@content-lab/core`, `@content-lab/ui`, `@content-lab/mcp`, `@content-lab/cli` | **Crisp Dark Dev Workbench** — zero login, zero paywall, dedicated `/mcp` &amp; `/settings` pages | Local SQLite, Zero-Key YouTube Engine, BYOK AI + **Local Ollama**, stdio MCP, `clab` CLI &amp; 7 Skills |
| **Hosted Creator SaaS** | `apps/saas` (`@content-lab/saas`) + `@content-lab/cloud`, `@content-lab/core`, `@content-lab/ui`, `@content-lab/mcp` | **Clean Light Creator SaaS** — landing page, 1-click sign-in, Creator Credits billing &amp; remote HTTP MCP | Multi-tenant remote DB, Better Auth, Polar Checkout, managed AI + optional BYOK Vault (configured via `.env.saas.example`) |

---

## Creator Desk (hosted SaaS)

Open `/creator` after signing in. Try a manual comparison, save production evidence or run a research brief from Saved & Watchlist. [Setup, data sources and limits](docs/creator-desk.md).

## Why Content Lab?

| Capability | Paid Tools (vidIQ / 1of10 / YTOutlier) | Content Lab (`apps/oss`) |
| :--- | :--- | :--- |
| **Outlier Finder &amp; Multiplier** | Paid tier | **Zero-Key Hybrid Engine** — leave-one-out trimmed median, Long-form vs Shorts isolation, VPH &amp; `1 of 10` rank |
| **Channel Breakdown &amp; Title Lift** | Paid tier | Interactive views vs baseline chart + automated title pattern lift analysis |
| **YPP Shield** | Paid niche checkers | 9-Signal Audit with visual thumbnail `dHash` similarity, Pre-Publish Flight Check (with local PNG/WebP/JPEG upload), Batch Portfolio Monitor &amp; shareable `/audit/[slug]` reports |
| **Deep Video Intel** | Fragmented paid tools | Most Replayed retention peaks + transcript alignment, Comment Idea Miner, SponsorBlock + coupon extraction |
| **Keyword Explorer &amp; Competition** | Credit/query limits | YouTube Autocomplete expansion + top-10 small-channel breakthrough scoring |
| **Title / Thumbnail A/B Tracking** | Paid monitoring | Automatic SQLite snapshots detect when watched channels swap titles or thumbnails |
| **AI Packaging &amp; Thumbnail Vision** | Marked-up AI credits | **BYOK &amp; Local Ollama ($0 Markup)** — Gemini, OpenAI, Anthropic Claude, OpenRouter, Ollama, or Custom OpenAI-compatible endpoints |
| **MCP Server, CLI &amp; Agent Skills** | $69–$89/mo SaaS | Local stdio MCP (`@content-lab/mcp`), `clab` CLI (`@content-lab/cli`), and 7 portable Creator Agent Skills in `skills/` |

---

## Architecture

```text
content-lab/
├── apps/
│   ├── oss/           # @content-lab/oss — Open-Source Local Dev Edition (Crisp Dark, SQLite, BYOK & Ollama, /mcp)
│   └── saas/          # @content-lab/saas — Hosted Light-Theme Creator SaaS (Vercel deployment target)
├── packages/
│   ├── core/          # @content-lab/core — Pure OSS YouTube Engine, Outlier/SEO/YPP Shield, Retention, Comments, Sponsors, Tool Catalog
│   ├── ui/            # @content-lab/ui — Theme-agnostic shared UI primitives & charts (light.css & dark.css tokens)
│   ├── mcp/           # @content-lab/mcp — Stdio + injectable HTTP MCP server
│   ├── cli/           # @content-lab/cli — Local & remote CLI (`clab`)
│   ├── cloud/         # @content-lab/cloud — SaaS-only multi-tenant DB adapter, Better Auth, Polar billing, rate limits & proxy pool
│   └── extension/     # Chrome/Edge/Brave MV3 overlay extension roadmap
├── skills/            # 7 Portable Creator Agent Skills
├── scripts/
│   ├── check-oss-boundaries.mjs  # Automated OSS leak guardrail (0 cloud/billing traces in OSS targets)
│   └── smoke-test.ts             # Live end-to-end verification
├── .env.example       # Public local OSS configuration template
└── vercel.json        # Hosted SaaS Vercel build configuration
```

---

## Quick Start (Open-Source Local Dev Edition)

### Prerequisites
- **Node.js `>= 20.11`**
- **npm `>= 10`**
- Zero API keys required to start

### Install &amp; Run Locally

```bash
git clone <repo-url> content-lab
cd content-lab
npm install
npm run dev
```

`npm run dev` starts `@content-lab/oss` (`npm run dev:oss`). By default it binds to `HOST` (`127.0.0.1`) and `PORT` (`31300`), which you can override via `.env` (see [`.env.example`](.env.example)). A local SQLite database is created automatically on first run.

---

## Data Engine &amp; BYOK / Ollama Setup

### 1. Zero-Key YouTube Data Engine
Content Lab runs out of the box **without any API key** using:
- **YouTube InnerTube (`youtubei.js`)**: Channel feeds, Shorts, video search, full metadata, Most Replayed heatmaps, comments, and timed transcripts.
- **Public YouTube RSS**: Upgrades relative timestamps into exact ISO dates for view velocity (VPH) precision.
- **Google/YouTube Autocomplete**: Free keyword &amp; question expansion across regions.

Optionally add a Google Cloud **YouTube Data API v3** key at `/settings` (or `YOUTUBE_API_KEY` in `.env`) to enable Hybrid enrichment with automatic fallback.

### 2. AI Studio (BYOK &amp; Local Ollama)
Configure your preferred AI provider interactively at `/settings` (stored locally in SQLite):
- **Google Gemini**, **OpenAI**, **Anthropic Claude**, **OpenRouter**
- **Ollama (100% Free Local)** or **Custom OpenAI-Compatible API** (vLLM / LM Studio)

---

## Local Stdio MCP Server, `clab` CLI &amp; Agent Skills

Build the workspace packages once:

```bash
npm run build:packages
```

Then visit `/mcp` in the local app for copy-paste config with your exact local path, or run:

```bash
npm run cli -- mcp-config
```

Add Content Lab to **Claude Desktop, Claude Code, Cursor, Windsurf, or Codex**:

```json
{
  "mcpServers": {
    "content-lab": {
      "command": "node",
      "args": ["/path/to/content-lab/packages/mcp/dist/index.js"]
    }
  }
}
```

### Local `clab` CLI Examples

```bash
npm run cli -- catalog list
npm run cli -- audit @Fireship
npm run cli -- pre-publish @Fireship --title "I Built an MCP Server in 100 Seconds" --duration 480
npm run cli -- heatmap <videoId>
npm run cli -- comments <videoId> --limit 60
npm run cli -- sponsors <videoId>
```

### 7 Portable Creator Agent Skills
Copy the directories inside `skills/` into your MCP agent's skills folder:
- [`skills/content-lab-gateway/SKILL.md`](skills/content-lab-gateway/SKILL.md)
- [`skills/youtube-outlier-research/SKILL.md`](skills/youtube-outlier-research/SKILL.md)
- [`skills/youtube-packaging-coach/SKILL.md`](skills/youtube-packaging-coach/SKILL.md)
- [`skills/youtube-demonetization-audit/SKILL.md`](skills/youtube-demonetization-audit/SKILL.md)
- [`skills/ypp-pre-publish-guardian/SKILL.md`](skills/ypp-pre-publish-guardian/SKILL.md)
- [`skills/video-retention-and-sponsors/SKILL.md`](skills/video-retention-and-sponsors/SKILL.md)
- [`skills/competitor-intelligence/SKILL.md`](skills/competitor-intelligence/SKILL.md)

---

## Development &amp; Verification Scripts

```bash
npm run dev:oss        # Run Open-Source Local Dev Edition (apps/oss)
npm run dev:saas       # Run Hosted Light-Theme Creator SaaS (apps/saas)
npm run build:packages # Compile core, cloud, mcp, and cli packages
npm run build:oss      # Build Open-Source Local Dev Edition
npm run build:saas     # Build Hosted Creator SaaS
npm run check:oss      # Verify 0 cloud/billing/auth boundary leaks in OSS targets
npm run test           # Run Vitest unit suites + OSS boundary check
npm run typecheck      # TypeScript checks across workspace packages
npm run smoke          # Live integration check against YouTube + MCP stdio server
```

---

## Support Content Lab

If Content Lab helps your channel research or creator workflow, consider buying me a coffee to support ongoing development:

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/harveyhuang0112)

---

## License

`AGPL-3.0-only` © [Content Lab Contributors](LICENSE).
