import { TOOL_CATALOG } from './catalog.js';
import { formatMicroUsd } from '../format.js';

export function renderLlmsTxt(baseUrl: string): string {
  const origin = baseUrl.replace(/\/+$/, '');
  const toolLines = TOOL_CATALOG.map(
    (t) =>
      `- \`${t.id}\` (MCP: \`${t.mcpName}\`) — ${formatMicroUsd(t.priceUsdMicros)}/call${t.byokFree ? ' [BYOK Free]' : ''} — ${t.description}`,
  ).join('\n');

  return `# Content Lab — Creator Intelligence & YPP Shield Gateway

> Vertical treg.to for the YouTube & Creator Economy.
> 1 Token. 1 Remote MCP. Pay-Per-Call (or 100% Free Local Open-Source + BYOK).

## Quick Agent Setup

- **Remote Streamable HTTP MCP**: \`${origin}/mcp\`
- **REST Tool Execution**: \`POST ${origin}/api/v1/call/<toolId>\`
- **Interactive Tool Catalog**: \`${origin}/catalog\`
- **Full Agent Protocol Guide**: \`${origin}/skill.md\`
- **CLI**: \`npx @content-lab/cli catalog list\` (or \`clab\`)

### Claude Code / Cursor / MCP Client Config

\`\`\`bash
claude mcp add --transport http content-lab ${origin}/mcp
\`\`\`

Or JSON config with Bearer token (\`clab_live_...\`):

\`\`\`json
{
  "mcpServers": {
    "content-lab": {
      "type": "http",
      "url": "${origin}/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_CONTENT_LAB_TOKEN"
      }
    }
  }
}
\`\`\`

## Billing & Safety Guarantees

- **Zero Monthly Lock-in**: Micro-USD pay-per-call pricing starting at $0.002/call.
- **Your Key Always Wins (BYOK = $0)**: Store your own Gemini / OpenAI / Anthropic / OpenRouter key in the Console Vault (\`${origin}/console\`) and \`ai.analyze_outlier\` runs completely unmetered ($0).
- **Miss = $0**: Errors and empty/unavailable lookups automatically waive all charges.
- **Daily Spend Cap Protection**: Default $5.00/day workspace cap (returns HTTP 429 before runaway agent loops drain balance).

## Available Tools (${TOOL_CATALOG.length} Tools)

${toolLines}
`;
}

export function renderSkillMd(baseUrl: string): string {
  const origin = baseUrl.replace(/\/+$/, '');
  return `---
name: content-lab-gateway
description: Use Content Lab's YPP Shield Pro, Outlier Finder, Retention Heatmap, Comment Miner, Sponsor Intel, and Pay-Per-Call Creator Intelligence Gateway via Remote MCP, CLI, or REST.
---

# Content Lab Creator Intelligence Gateway Guide

Base URL: \`${origin}\`

## 1. Authentication & Billing Rules

- Send \`Authorization: Bearer clab_live_...\` (or \`X-ContentLab-Token: clab_live_...\`) on Remote HTTP MCP (\`${origin}/mcp\`) or REST (\`${origin}/api/v1/call/:toolId\`).
- In local self-hosted mode (\`CONTENT_LAB_CLOUD_MODE !== "true"\`), calls without a token use the local workspace at **$0.00**.
- Always check tool pricing before running batch operations via \`catalog_search\` / \`catalog_get_tool\` (MCP) or \`GET ${origin}/api/v1/catalog\`.
- **Miss = $0**: Upstream errors or empty results never deduct credits.
- **HTTP 402**: Insufficient balance -> top up in \`${origin}/console\`.
- **HTTP 429**: Daily spend cap reached -> adjust cap in \`${origin}/console\`.

## 2. Core Workflows

### A. YPP Shield Pro (Faceless & YouTube Automation Compliance)
1. \`ypp.audit_channel\` (\`audit_channel_demonetization\`) — Full 9-signal YPP risk check (visual \`dHash\` thumbnail similarity, title formula overlap, duration CV, cadence, script opener overlap, AI tone, format diversity, brand identity).
2. \`ypp.pre_publish_check\` (\`pre_publish_ypp_check\`) — Test draft title, script, duration, and thumbnail against the channel's recent uploads before publishing.
3. \`ypp.audit_portfolio\` (\`audit_channel_portfolio\`) — Batch audit up to 25 channels concurrently for MCN/agency fleets.

### B. Deep Video & Niche Research
1. \`youtube.search_niche_outliers\` (\`search_niche_outliers\`) — Find breakout videos scored by trimmed-median Outlier Multiplier & VPH.
2. \`youtube.retention_heatmap\` (\`get_video_retention_heatmap\`) — Correlate Most Replayed heatmap peaks with timed transcript moments.
3. \`youtube.mine_comments\` (\`mine_video_comments\`) — Extract unanswered questions, viewer pain points, objections & next-video idea clusters.
4. \`youtube.sponsor_intel\` (\`get_video_sponsor_intel\`) — Identify SponsorBlock segments, brands, promo domains & coupon codes.
5. \`ai.analyze_outlier\` (\`ai_analyze_outlier\`) — Run packaging/thumbnail/hook AI analysis ($0 with BYOK).

## 3. REST Example

\`\`\`bash
curl -X POST ${origin}/api/v1/call/ypp.pre_publish_check \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer clab_live_..." \\
  -d '{"channel":"@Fireship","title":"Why MCP Gateways Replace Monthly SaaS","durationSeconds":420}'
\`\`\`
`;
}
