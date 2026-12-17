import { formatCredits, formatMicroUsd } from '../format.js';
import { CLOUD_TOOL_CATALOG } from './catalog.js';

export function renderLlmsTxt(baseUrl: string): string {
  const origin = baseUrl.replace(/\/+$/, '');
  const toolLines = CLOUD_TOOL_CATALOG.map(
    (t) =>
      `- \`${t.id}\` (MCP: \`${t.mcpName}\`) — ${formatCredits(t.priceUsdMicros)} (${formatMicroUsd(t.priceUsdMicros)})/call${t.byokFree ? ' [BYOK Free]' : ''} — ${t.description}`,
  ).join('\n');

  return `# Content Lab — Creator Intelligence & YPP Shield Cloud API

> Hosted YouTube Outlier Research, 9-Signal YPP Safety Audit, and AI Packaging Studio.
> Accessible via Web App, Remote Streamable HTTP MCP, REST API, and CLI.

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

## Credits & Safety Guarantees

- **Creator Credits**: 1 Credit = $0.001 (starting at 2 credits per call). Never expire.
- **Optional BYOK Vault ($0 AI Studio)**: Store your own Gemini / OpenAI / Anthropic / OpenRouter key in Account -> Developer API (\`${origin}/account\`) to run \`ai.analyze_outlier\` at 0 credits.
- **Miss = 0 Credits**: Errors and empty/unavailable lookups automatically waive all charges.
- **Daily Spend Cap Protection**: Default 5,000 credits/day cap (returns HTTP 429 before runaway loops drain balance).

## Available Tools (${CLOUD_TOOL_CATALOG.length} Tools)

${toolLines}
`;
}

export function renderSkillMd(baseUrl: string): string {
  const origin = baseUrl.replace(/\/+$/, '');
  return `---
name: content-lab-cloud-api
description: Use Content Lab's hosted YPP Safety Audit, Outlier Finder, Retention Heatmap, Comment Miner, Sponsor Intel, and AI Packaging Studio via Remote MCP, CLI, or REST.
---

# Content Lab Cloud API & Remote MCP Guide

Base URL: \`${origin}\`

## 1. Authentication & Credits

- Send \`Authorization: Bearer clab_live_...\` (or \`X-ContentLab-Token: clab_live_...\`) on Remote HTTP MCP (\`${origin}/mcp\`) or REST (\`${origin}/api/v1/call/:toolId\`).
- Check tool credit costs before running batch operations via \`catalog_search\` / \`catalog_get_tool\` (MCP) or \`GET ${origin}/api/v1/catalog\`.
- **Miss = 0 credits**: Upstream errors or empty results never deduct credits.
- **HTTP 402**: Insufficient credits -> add credits or upgrade in \`${origin}/account\`.
- **HTTP 429**: Daily spend cap reached -> adjust cap in \`${origin}/account\`.

## 2. Core Workflows

### A. YPP Safety Check
1. \`ypp.audit_channel\` (\`audit_channel_demonetization\`) — Full 9-signal YPP risk check (visual \`dHash\` thumbnail similarity, title formula overlap, duration CV, cadence, script opener overlap, AI tone, format diversity, brand identity).
2. \`ypp.pre_publish_check\` (\`pre_publish_ypp_check\`) — Test draft title, script, duration, and thumbnail against the channel's recent uploads before publishing.
3. \`ypp.audit_portfolio\` (\`audit_channel_portfolio\`) — Batch audit up to 25 channels concurrently.

### B. Deep Video & Niche Research
1. \`youtube.search_niche_outliers\` (\`search_niche_outliers\`) — Find breakout videos scored by trimmed-median Outlier Multiplier & VPH.
2. \`youtube.retention_heatmap\` (\`get_video_retention_heatmap\`) — Correlate Most Replayed heatmap peaks with timed transcript moments.
3. \`youtube.mine_comments\` (\`mine_video_comments\`) — Extract unanswered questions, viewer pain points, objections & next-video idea clusters.
4. \`youtube.sponsor_intel\` (\`get_video_sponsor_intel\`) — Identify SponsorBlock segments, brands, promo domains & coupon codes.
5. \`ai.analyze_outlier\` (\`ai_analyze_outlier\`) — Run packaging/thumbnail/hook AI analysis (managed AI included, or 0 credits with BYOK).

## 3. REST Example

\`\`\`bash
curl -X POST ${origin}/api/v1/call/ypp.pre_publish_check \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer clab_live_..." \\
  -d '{"channel":"@Fireship","title":"Why Open-Core Architecture Wins","durationSeconds":420}'
\`\`\`
`;
}
