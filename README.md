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
| **9-Signal Demonetization Audit** | Paid niche checkers | **Free** — thumbnail visual similarity (`dHash` + color histogram), title/script overlap, upload cadence, duration CV & 5-question quiz |
| **Keyword Explorer & Competition** | Credit/query limits | **Free** — YouTube Autocomplete expansion + top-10 small-channel breakthrough scoring |
| **Title / Thumbnail A/B Tracking** | Paid monitoring | **Free** — automatic local SQLite snapshots detect when rivals swap titles or thumbnails |
| **AI Packaging & Thumbnail Vision** | Marked-up AI credits | **BYOK (Zero Markup)** — OpenAI, Gemini, Anthropic Claude, OpenRouter, **100% Free Local Ollama**, or Custom OpenAI API |
| **MCP Server & Agent Skills** | Hosted paid MCP | **Included Locally** — `@content-lab/mcp` stdio server (8 tools) + 4 modular `skills/*/SKILL.md` playbooks + `.agents/skills/` (`obra/superpowers`) |

---

## Architecture

```text
content-lab/
├── packages/
│   ├── core/          # @content-lab/core — Hybrid YouTube Engine (InnerTube + RSS + Data API v3 + Suggest),
│   │                  # Outlier/SEO math, SQLite/Drizzle persistence, Multi-provider BYOK AI engine
│   ├── mcp/           # @content-lab/mcp — Stdio MCP server exposing 8 creator research & AI tools
│   └── extension/     # Phase 2 Chrome/Edge/Brave MV3 overlay extension roadmap
├── apps/
│   └── web/           # @content-lab/web — Next.js 16 + Tailwind v4 Dark Creator Studio dashboard
├── skills/            # Portable Creator Agent Skills (SKILL.md)
│   ├── youtube-outlier-research/
│   ├── youtube-packaging-coach/
│   ├── youtube-demonetization-audit/
│   └── competitor-intelligence/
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

### Exposed MCP Tools
1. `search_niche_outliers` — 2-stage niche search + channel baseline hydration
2. `analyze_channel_outliers` — Channel breakdown, baselines, 1-of-10 ranks & title pattern lift
3. `get_video_breakdown` — Metadata, outlier score, SEO audit, A/B snapshots & transcript
4. `research_keywords` — Autocomplete expansion + top-10 competition/opportunity scoring
5. `ai_analyze_outlier` — Run configured BYOK AI provider (`outlier_breakdown`, `thumbnail_audit`, `packaging_remix`, `hook_pacing`)
6. `manage_swipe_file` — List, save, or remove outlier inspiration in SQLite
7. `manage_watchlist` — Track competitor channels, refresh baselines & inspect A/B swaps
8. `audit_channel_demonetization` — 9-signal YPP repetitive-content & AI-slop demonetization risk audit (including visual thumbnail similarity & optional 5-question quiz / BYOK AI review)

### Creator Agent Skills (`skills/`)
Copy or link the directories inside `skills/` into your agent's skills folder (e.g., `.claude/skills/`):
- [`skills/youtube-outlier-research/SKILL.md`](skills/youtube-outlier-research/SKILL.md)
- [`skills/youtube-packaging-coach/SKILL.md`](skills/youtube-packaging-coach/SKILL.md)
- [`skills/youtube-demonetization-audit/SKILL.md`](skills/youtube-demonetization-audit/SKILL.md)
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
