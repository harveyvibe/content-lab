---
name: content-lab-gateway
description: Discover Content Lab tools, check live pay-per-call micro-USD pricing, verify BYOK-free coverage, and call tools over Remote Streamable HTTP MCP, CLI (clab), or REST.
---

# Content Lab Pay-Per-Call Gateway Skill

Content Lab acts as a vertical `treg.to`-style gateway for YouTube & Creator Intelligence: 1 token, 1 Remote MCP (`/mcp`), pay-per-call micro-USD pricing, **BYOK Free ("Your Key Always Wins")**, and **Miss = $0**.

## Agent Onboarding Protocol

1. **Discover Tools & Pricing First**
   - Call `catalog_search` (filter by `ypp_shield`, `youtube_intel`, `ai_studio`, `workspace`) or `catalog_get_tool` before executing multi-step research so you know exact prices and parameters.
   - Or fetch `/llms.txt` / `/skill.md` / `GET /api/v1/catalog` on the host.
2. **Respect Billing & Safety Rules**
   - **BYOK = $0**: If the workspace has a matching key stored in `/console` BYOK Vault (e.g. Gemini/OpenAI/Anthropic/OpenRouter for `ai_analyze_outlier`), it runs unmetered.
   - **Miss = $0**: Unavailable transcripts, heatmaps, comments, or empty searches incur $0.
   - **HTTP 402 / 429**: Stop retrying on `INSUFFICIENT_CREDITS` (402) or `DAILY_SPEND_CAP_EXCEEDED` (429) and direct the user to `/console`.
3. **CLI Alternative (`clab`)**
   - `clab catalog list`
   - `clab call ypp.pre_publish_check '{"channel":"@Fireship","title":"..."}' --remote <origin> --token <clab_live_...>`
