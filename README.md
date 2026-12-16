<div align="center">
  <img src="assets/icon.svg" width="72" height="72" alt="Content Lab icon" />
  <h1>Content Lab</h1>
  <p>
    <strong>Free, Open-Source, Local-First & BYOK Alternative to YTOutlier, 1of10, vidIQ, and vidIQ MCP.</strong>
  </p>
  <p>
    Discover breakout YouTube outliers, audit channel baselines, research blue-ocean keywords, run BYOK AI packaging & thumbnail vision audits, and connect Claude / Cursor / Antigravity via MCP & Creator Agent Skills.
  </p>
  <p>
    <a href="https://ko-fi.com/harveyhuang0112" target="_blank" rel="noopener noreferrer">
      <img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-Ko--fi-FF5E5B?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Support on Ko-fi" />
    </a>
  </p>
</div>

---

## Why Content Lab?

Creator intelligence tools like **vidIQ**, **1of10**, and **YTOutlier** charge recurring monthly subscriptions for data analysis and AI credits. **Content Lab** puts the entire creator intelligence stack on your own machine:

| Capability | Paid Tools (vidIQ / 1of10 / YTOutlier) | Content Lab (Open-Source) |
| :--- | :--- | :--- |
| **Outlier Finder & Multiplier** | Paid tier | **Free (Zero-Key Hybrid Engine)** — leave-one-out trimmed median, Long-form vs Shorts isolation, VPH & `1 of 10` rank |
| **Channel Breakdown & Title Lift** | Paid tier | **Free** — interactive views vs baseline chart + automated title pattern lift analysis |
| **YPP Shield Pro (9-Signal Audit + Pre-Publish + Fleet Monitor)** | Paid niche checkers | **Free Local / Pay-Per-Call Cloud** — visual thumbnail `dHash` similarity, Pre-Publish Flight Check, Batch Portfolio Monitor & shareable `/audit/[slug]` reports |
| **Deep Video Intel (Heatmap, Comments, Sponsors)** | Fragmented paid tools | **Free Zero-Key** — Most Replayed retention peaks + transcript alignment, Comment Idea Miner (EN+VI), SponsorBlock + coupon extraction |
| **Keyword Explorer & Competition** | Credit/query limits | **Free** — YouTube Autocomplete expansion + top-10 small-channel breakthrough scoring |
| **Title / Thumbnail A/B Tracking** | Paid monitoring | **Free** — automatic local SQLite snapshots detect when rivals swap titles or thumbnails |
| **AI Packaging & Thumbnail Vision** | Marked-up AI credits | **BYOK (Zero Markup = $0)** — OpenAI, Gemini, Anthropic Claude, OpenRouter, **100% Free Local Ollama**, or encrypted Console BYOK Vault |
| **Remote HTTP MCP, CLI & Pay-Per-Call Gateway** | $69–$89/mo SaaS | **Included (`treg.to`-style)** — Remote Streamable HTTP `/mcp` + `stdio` (15 tools), `@content-lab/cli` (`clab`), `/llms.txt`, `/catalog`, `/console` (Micro-USD wallet, Spend Cap, Miss = $0) |

---

## Architecture

```text
content-lab/
├── packages/
│   ├── core/          # @content-lab/core — Hybrid YouTube Engine, Outlier/SEO/YPP Shield Pro,
│   │                  # Retention Heatmap, Comment Miner, SponsorBlock Intel, Gateway Billing/BYOK Vault, Proxy Pool
│   ├── mcp/           # @content-lab/mcp — Shared stdio + Streamable HTTP MCP server (15 tools)
│   ├── cli/           # @content-lab/cli — CLI (`clab` / `content-lab`) for local & remote gateway calls
│   └── extension/     # Phase 2 Chrome/Edge/Brave MV3 overlay extension roadmap
├── apps/
│   └── web/           # @content-lab/web — Next.js 16 Creator Studio, Tool Catalog (/catalog),
│                      # Developer Console (/console), Remote MCP (/mcp), /llms.txt, & Shareable Audit Reports (/audit/[slug])
├── skills/            # Portable Creator Agent Skills (SKILL.md)
│   ├── content-lab-gateway/
│   ├── youtube-outlier-research/
│   ├── youtube-packaging-coach/
│   ├── youtube-demonetization-audit/
│   ├── ypp-pre-publish-guardian/
│   ├── video-retention-and-sponsors/
│   └── competitor-intelligence/
├── docs/              # Product design specs & milestone plans
├── .agents/skills/    # Git & engineering workflow skills from obra/superpowers (MIT)
└── scripts/
    └── smoke-test.ts  # Live end-to-end verification (YouTube + Transcript + MCP)
```

---

## Quick Start

### Prerequisites
- **Node.js `>= 20.11`** (tested on Node `v22.14.0`)
- **npm `>= 10`**
- Zero API keys required to start!

### Install & Run

```bash
git clone <your-fork-url> content-lab
cd content-lab
npm install
npm run dev
```

Open **http://content-lab.localhost** (or **http://127.0.0.1:31300**) in your browser — the web server binds `127.0.0.1:31300` by default (override with `HOST=127.0.0.1` / `PORT=31300` in your environment). Your local SQLite database is created automatically at `data/content-lab.db`.

---

## Data Modes & BYOK Configuration

### 1. YouTube Data Engine (Hybrid Zero-Key by Default)
Content Lab runs immediately **without any API key** using:
- **YouTube InnerTube (`youtubei.js`)**: Channel feeds, Shorts, video search, full metadata, and timed transcripts.
- **Public YouTube RSS**: Upgrades relative timestamps (`1d ago`) into exact ISO dates for velocity (VPH) precision.
- **Google/YouTube Autocomplete**: Free keyword & question expansion across regions (`hl` / `gl`).

Optionally, open **Settings (`/settings`)** (or copy `.env.example` to `.env`) to add a free **YouTube Data API v3 Key** from Google Cloud Console. In **Hybrid mode**, channel breakdowns use a quota-efficient **3-unit pipeline** (`channels.list` + `playlistItems.list` + `videos.list`) and automatically fall back to InnerTube if quota is exceeded.

### 2. AI Studio (BYOK — Bring Your Own Key)
Configure any AI provider in **`/settings`**:
- **Google Gemini** (`gemini-2.5-flash` — fast, supports multimodal Thumbnail Vision)
- **OpenAI** (`gpt-4o-mini` / `gpt-4o` — supports Thumbnail Vision)
- **Anthropic Claude** (`claude-3-7-sonnet-latest` — supports Thumbnail Vision)
- **OpenRouter** (access any frontier model)
- **Ollama (100% Free & Offline)** (`llama3.2`, `qwen2.5vl`, `llava`)
- **Custom OpenAI-Compatible Endpoint** (LM Studio, vLLM, Groq, Together, etc.)

---

## MCP Server & Creator Agent Skills

Build the monorepo first so `packages/mcp/dist/index.js` is compiled:

```bash
npm run build
```

Then add Content Lab to **Claude Desktop, Claude Code, Cursor, Codex, or Antigravity** (you can copy the exact ready-to-paste JSON snippet from `/settings`):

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

### Exposed MCP Tools (15 Tools — `stdio` & Remote Streamable HTTP `/mcp`)
1. `catalog_search` — Discover tools, live micro-USD prices, BYOK coverage & telemetry
2. `catalog_get_tool` — Inspect parameters, pricing & sample payloads for any tool
3. `search_niche_outliers` — 2-stage niche search + channel baseline hydration
4. `analyze_channel_outliers` — Channel breakdown, baselines, 1-of-10 ranks & title pattern lift
5. `get_video_breakdown` — Metadata, outlier score, SEO audit, A/B snapshots & transcript
6. `research_keywords` — Autocomplete expansion + top-10 competition/opportunity scoring
7. `get_video_retention_heatmap` — Most Replayed heatmap peaks correlated with transcript excerpts
8. `mine_video_comments` — Unanswered questions, pain points, objections & next-video idea clusters
9. `get_video_sponsor_intel` — SponsorBlock ad segments, placement timing, brands & promo codes
10. `audit_channel_demonetization` — 9-signal YPP repetitive-content & AI-slop demonetization risk audit
11. `pre_publish_ypp_check` — Pre-publish draft title, thumbnail, script & duration YPP flight check
12. `audit_channel_portfolio` — Batch audit 1–25 channels with Portfolio risk delta tracking
13. `ai_analyze_outlier` — Run BYOK or metered AI analysis (`outlier_breakdown`, `thumbnail_audit`, `packaging_remix`, `hook_pacing`)
14. `manage_swipe_file` — List, save, or remove outlier inspiration in SQLite
15. `manage_watchlist` — Track competitor channels, refresh baselines & inspect A/B swaps

### Remote HTTP MCP, `/llms.txt` & CLI (`clab`)
- **Remote Streamable HTTP MCP**: `http://content-lab.localhost/mcp` (or `<origin>/mcp`)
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

### Git & Engineering Workflow Skills (`.agents/skills/`)
Workspace agent workflow skills from [`obra/superpowers`](https://github.com/obra/superpowers) (MIT) are installed under `.agents/skills/` (including `using-git-worktrees`, `finishing-a-development-branch`, `brainstorming`, `writing-plans`, `verification-before-completion`).

---

## Development & Verification Scripts

```bash
npm run test       # Run Vitest unit tests (parser, outlier math, SQLite snapshots/CRUD)
npm run typecheck  # TypeScript check across core, mcp, and web
npm run build      # Compile core, mcp, and Next.js production web app
npm run smoke      # Live integration check against YouTube + MCP stdio server
```

---

## Roadmap

- **Phase 1 (Current MVP)**: Monorepo (`@content-lab/core`, `@content-lab/mcp`, `@content-lab/web`), Hybrid Zero-Key YouTube Engine, Outlier & Velocity Scoring, Keyword Opportunity Explorer, BYOK AI Studio (including Vision & local Ollama), Swipe File & Watchlist A/B Snapshot Tracker, and 3 Creator Agent Skills.
- **Phase 2**: [`@content-lab/extension`](packages/extension/README.md) — Chrome/Edge/Brave Manifest V3 extension overlaying Outlier Scores and 1-of-10 badges directly on YouTube feeds.

---

## Support Content Lab

Content Lab is 100% free, open-source, and local-first. If it saves you money on YouTube research subscriptions or helps you find your next breakout video, consider buying me a coffee to support ongoing development:

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/harveyhuang0112)

---

## License

MIT © [Content Lab Contributors](LICENSE)
