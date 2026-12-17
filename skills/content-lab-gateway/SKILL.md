---
name: content-lab-gateway
description: Discover Content Lab's local open-source YouTube Outlier Research, 9-Signal YPP Shield, Retention Heatmap, Comment Miner, Sponsor Intel, and BYOK AI Studio tools via stdio MCP or the clab CLI.
---

# Content Lab Tool Discovery & CLI Skill

Content Lab provides 13 local-first YouTube Creator Intelligence & YPP Compliance tools accessible via **stdio MCP (`@content-lab/mcp`)** or the **`clab` CLI (`@content-lab/cli`)** with zero required API keys and optional BYOK AI providers (OpenAI, Gemini, Anthropic, OpenRouter, or local Ollama).

## Agent Protocol

1. **Discover Available Tools & Schemas**
   - Call `catalog_search` (filter by `ypp_shield`, `youtube_intel`, `ai_studio`, `workspace`) or `catalog_get_tool` via MCP before chaining research calls.
   - Via CLI: `clab catalog list` or `clab catalog get ypp.audit_channel`.
2. **Run Core Research & YPP Audits**
   - `clab audit @ChannelHandle` — Run a 9-signal YPP repetitive-content audit.
   - `clab pre-publish @ChannelHandle --title "Draft Title" --duration 480` — Evaluate a draft before publishing.
   - `clab heatmap <videoId>` / `clab comments <videoId>` / `clab sponsors <videoId>` — Extract retention peaks, viewer pain points, and sponsorship intelligence.
3. **Generate Local MCP Config**
   - Run `clab mcp-config` to print a ready-to-paste stdio MCP config for Claude Code, Cursor, or Windsurf.
