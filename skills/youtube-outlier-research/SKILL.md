---
name: youtube-outlier-research
description: Discover breakout YouTube outliers, audit channel baselines, and extract repeatable viral video formats using Content Lab MCP tools.
---

# YouTube Outlier Research Skill

Use this workflow when a creator asks you to find winning video ideas in a niche, analyze why a competitor video went viral, or benchmark a YouTube channel.

## Core Principles

1. **Views lie; multiples tell the truth.** Never judge a video by raw view count alone. Always benchmark it against the channel's **trimmed median** of comparable recent uploads (Long-form vs. Long-form; Shorts vs. Shorts).
2. **Velocity catches early winners.** For uploads under 7 days old, inspect `viewsPerHour` and `velocityRatio` rather than lifetime views.
3. **Separate Topic Demand from Packaging.** Look for patterns where *multiple* channels in the same niche scored 3x+ on a similar angle (proven topic) versus a single channel spiking from an unexpected curiosity gap (packaging play).

## Recommended Workflow (via Content Lab MCP)

1. **Discover Niche Outliers**
   - Call `search_niche_outliers` with the creator's topic (`minOutlierScore: 2.0`, `format: 'long'`, `sortBy: 'outlier'`).
   - Identify the top 3–5 videos with `outlierScore >= 3.0` or strong `velocityRatio`.
2. **Audit Peer Channels**
   - Call `analyze_channel_outliers` on the breakout creators' channels (`limit: 25`) to inspect their `baselineLong.medianViews`, `outlierHitRatePercent`, and `titleInsights` (which title structures lift views highest on that channel).
3. **Deep-Dive the Top Outlier**
   - Call `get_video_breakdown` on the #1 outlier (`includeTranscript: true`) to examine its SEO score, any A/B title/thumbnail changes, and its opening 30-second transcript hook.
   - Optionally call `ai_analyze_outlier` (`task: 'outlier_breakdown'`) if the user has configured a BYOK AI provider.
4. **Save Proven References**
   - Offer to save standout winners to the user's Swipe File with `manage_swipe_file` (`action: 'save'`).

## Deliverable Format

Present findings concisely as:
- **Top Outlier Angles Table** (Title, Channel + Subs, Views vs Baseline, Multiplier, VPH)
- **Repeatable Topic Patterns** (what audience desire drove clicks across multiple channels)
- **3 Concrete Video Concepts** adapted to the user's channel size and voice.
